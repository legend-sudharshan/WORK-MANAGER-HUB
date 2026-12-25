import React, { useEffect, useState } from 'react';
import { Trash2, Volume2 } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import type { TaskVoiceNote } from '../../types/models';
import { formatIstTime } from '../../utils/istTime';
import { base64ToAudioBlob, formatVoiceDuration } from '../../utils/voiceNote';
import { isAdminRole } from '../../utils/workforce';

interface VoiceNotePlayerProps {
  note: TaskVoiceNote;
  canDelete?: boolean;
  onDelete?: (note: TaskVoiceNote) => void;
}

export const VoiceNotePlayer: React.FC<VoiceNotePlayerProps> = ({
  note,
  canDelete = false,
  onDelete,
}) => {
  const { language, t } = useApp();
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    let url: string | null = null;
    try {
      const blob = base64ToAudioBlob(note.audioBase64, note.mimeType);
      url = URL.createObjectURL(blob);
      setAudioUrl(url);
    } catch {
      setAudioUrl(null);
    }
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [note.audioBase64, note.mimeType]);

  const isOwner = isAdminRole(note.senderRole);
  const kindLabel = isOwner
    ? note.kind === 'feedback'
      ? language === 'ta'
        ? 'உரிமையாளர் கருத்து'
        : 'Owner Feedback'
      : t('ownerVoiceNote')
    : t('workerVoiceReplies');

  const createdDate = note.createdAt?.toDate?.();
  const timeText = createdDate ? formatIstTime(createdDate) : '';

  return (
    <div
      className={`rounded-lg border p-3 space-y-2 ${
        isOwner
          ? 'bg-[#F0F5F9]/75 border-[#B9CFE1]'
          : 'bg-emerald-50/50 border-emerald-200'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
            <Volume2
              className={`w-3.5 h-3.5 shrink-0 ${
                isOwner ? 'text-[#1E4E79]' : 'text-[#15803D]'
              }`}
            />
            <span className="font-semibold text-[#182026] truncate">
              {note.senderName}
            </span>
            <span className="text-[#7B8794]" aria-hidden="true">·</span>
            <span
              className={`font-medium ${
                isOwner ? 'text-[#1E4E79]' : 'text-[#15803D]'
              }`}
            >
              {kindLabel}
            </span>
          </div>
          <p className="text-[11px] font-mono tabular-nums text-[#52606D] mt-0.5">
            {formatVoiceDuration(note.durationSeconds)}
            {timeText ? ` · ${timeText}` : ''}
          </p>
        </div>

        {canDelete && onDelete && (
          confirmingDelete ? (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onDelete(note)}
                className="min-h-[30px] px-2 rounded bg-[#B91C1C] text-white text-[11px] font-semibold"
              >
                {t('delete')}
              </button>
              <button
                type="button"
                onClick={() => setConfirmingDelete(false)}
                className="min-h-[30px] px-2 rounded border border-[#CBD2D9] bg-white text-[11px] font-medium text-[#52606D]"
              >
                {t('cancel')}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              aria-label={t('delete')}
              className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-[#52606D] hover:text-[#B91C1C] hover:bg-red-50 shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )
        )}
      </div>

      {note.caption && (
        <p className="text-xs text-[#182026] leading-relaxed">{note.caption}</p>
      )}

      {audioUrl ? (
        <audio
          controls
          preload="metadata"
          src={audioUrl}
          className="w-full h-10"
        />
      ) : (
        <p className="text-xs text-[#B91C1C]">Audio unavailable on this device.</p>
      )}
    </div>
  );
};
