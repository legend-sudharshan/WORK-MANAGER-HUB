import React, { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { ChevronDown, ChevronUp, Mic, Volume2 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../firebase/config';
import {
  addTaskVoiceNote,
  deleteTaskVoiceNote,
  type VoiceNoteDraft,
} from '../../firebase/firestoreService';
import { useApp } from '../../contexts/AppContext';
import type { TaskVoiceNote, UserProfile, VoiceNoteKind, WorkTask } from '../../types/models';
import { isAdminRole } from '../../utils/workforce';
import { VoiceNotePlayer } from './VoiceNotePlayer';
import { VoiceNoteRecorder } from './VoiceNoteRecorder';

interface TaskVoiceNotesPanelProps {
  businessId: string;
  task: WorkTask;
  actor: UserProfile;
  ownerUid: string;
  defaultExpanded?: boolean;
  autoExpandWithNotes?: boolean;
  onNotify?: (type: 'ok' | 'err', text: string) => void;
}

export const TaskVoiceNotesPanel: React.FC<TaskVoiceNotesPanelProps> = ({
  businessId,
  task,
  actor,
  ownerUid,
  defaultExpanded = false,
  autoExpandWithNotes = false,
  onNotify,
}) => {
  const { t, language, hasPerm } = useApp();
  const ownerCount = task.ownerVoiceCount ?? 0;
  const workerCount = task.workerVoiceCount ?? 0;
  const totalCount = ownerCount + workerCount;

  const [expanded, setExpanded] = useState(
    defaultExpanded || (autoExpandWithNotes && totalCount > 0)
  );
  const [notes, setNotes] = useState<TaskVoiceNote[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!expanded || !businessId) return;
    setLoading(true);
    const q = query(
      collection(db, 'businesses', businessId, 'tasks', task.taskId, 'voiceNotes'),
      orderBy('createdAt', 'asc'),
      limit(50)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const items = snap.docs.map((d) => d.data() as TaskVoiceNote);
        setNotes(items);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        handleFirestoreError(
          err,
          OperationType.LIST,
          `businesses/${businessId}/tasks/${task.taskId}/voiceNotes`
        );
      }
    );
    return () => unsub();
  }, [expanded, businessId, task.taskId]);

  const isOwner = isAdminRole(actor.role);
  const canManageTasks = isOwner ? hasPerm('manageTasks') : false;
  const canRecord = isOwner ? canManageTasks : task.status !== 'approved';
  const recordKind: VoiceNoteKind = isOwner
    ? task.status === 'completed' || task.status === 'rejected'
      ? 'feedback'
      : 'assignment'
    : 'progress';

  const handleSend = async (draft: VoiceNoteDraft) => {
    await addTaskVoiceNote(businessId, task, draft, recordKind, actor, ownerUid);
    onNotify?.('ok', t('voiceSent'));
  };

  const handleDelete = async (note: TaskVoiceNote) => {
    try {
      await deleteTaskVoiceNote(businessId, task.taskId, note);
      onNotify?.(
        'ok',
        language === 'ta' ? 'குரல் குறிப்பு நீக்கப்பட்டது.' : 'Voice note deleted.'
      );
    } catch (err) {
      onNotify?.('err', err instanceof Error ? err.message : 'Unable to delete voice note.');
    }
  };

  return (
    <div className="border border-[#E2E6EC] rounded-lg bg-white overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full min-h-[42px] px-3.5 py-2 flex items-center justify-between gap-2 bg-[#F8FAFC] hover:bg-[#F0F5F9] transition-colors text-left"
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
          {totalCount > 0 ? (
            <Volume2 className="w-4 h-4 text-[#1E4E79] shrink-0" />
          ) : (
            <Mic className="w-4 h-4 text-[#52606D] shrink-0" />
          )}
          <span className="text-xs font-semibold text-[#182026]">{t('voiceNotes')}</span>
          {totalCount > 0 && (
            <span className="font-mono text-[11px] tabular-nums text-[#52606D]">
              ({ownerCount > 0 ? `${t('owner')}: ${ownerCount}` : ''}
              {ownerCount > 0 && workerCount > 0 ? ' · ' : ''}
              {workerCount > 0 ? `${language === 'ta' ? 'பணியாளர்' : 'Worker'}: ${workerCount}` : ''})
            </span>
          )}
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-[#52606D] shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-[#52606D] shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="p-3.5 space-y-3 border-t border-[#E2E6EC]">
          {loading ? (
            <p className="text-xs text-[#52606D]">{t('loading')}</p>
          ) : notes.length === 0 ? (
            <p className="text-xs text-[#7B8794]">{t('noVoiceNotes')}</p>
          ) : (
            <div className="space-y-2">
              {notes.map((note) => (
                <VoiceNotePlayer
                  key={note.noteId}
                  note={note}
                  canDelete={canManageTasks}
                  onDelete={(target) => void handleDelete(target)}
                />
              ))}
            </div>
          )}

          {canRecord && (
            <VoiceNoteRecorder
              compact
              onSend={handleSend}
              sendLabel={isOwner ? (language === 'ta' ? 'குரல் வழிமுறை அனுப்பு' : 'Send Instruction') : t('sendVoiceReply')}
              label={isOwner ? t('voiceInstructionOptional') : t('voiceReplyOptional')}
            />
          )}
        </div>
      )}
    </div>
  );
};
