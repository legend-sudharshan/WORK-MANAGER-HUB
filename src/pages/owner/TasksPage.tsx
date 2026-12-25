import React, { useMemo, useState } from 'react';
import {
  Plus,
  X,
  CheckCircle2,
  XCircle,
  Edit3,
  Trash2,
  Search,
  AlertCircle,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { useOwnerData } from '../../contexts/OwnerDataContext';
import {
  addTaskVoiceNote,
  createWorkTask,
  deleteWorkTask,
  ownerUpdateTask,
  type VoiceNoteDraft,
} from '../../firebase/firestoreService';
import type { TaskPriority, TaskStatus, WorkTask } from '../../types/models';
import { getIstDateKey } from '../../utils/istTime';
import { StatusText } from '../../components/common/StatusText';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { VoiceNoteRecorder } from '../../components/common/VoiceNoteRecorder';
import { TaskVoiceNotesPanel } from '../../components/common/TaskVoiceNotesPanel';

export const TasksPage: React.FC = () => {
  const { businessId, profile, settings, hasPerm, t } = useApp();
  const { activeWorkers, tasks } = useOwnerData();
  const canManageTasks = hasPerm('manageTasks');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | TaskStatus>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | TaskPriority>('ALL');

  const [showCreate, setShowCreate] = useState(false);
  const [editingTask, setEditingTask] = useState<WorkTask | null>(null);
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [assignedDate, setAssignedDate] = useState(getIstDateKey());
  const [deadline, setDeadline] = useState(getIstDateKey());
  const [priority, setPriority] = useState<TaskPriority>('normal');
  const [taskVoiceDraft, setTaskVoiceDraft] = useState<VoiceNoteDraft | null>(null);

  const [reviewTask, setReviewTask] = useState<{ task: WorkTask; decision: 'approved' | 'rejected' } | null>(null);
  const [feedbackNote, setFeedbackNote] = useState('');
  const [reviewVoiceDraft, setReviewVoiceDraft] = useState<VoiceNoteDraft | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WorkTask | null>(null);
  const [modalErr, setModalErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((item) => {
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (priorityFilter !== 'ALL' && item.priority !== priorityFilter) return false;
      if (q) {
        const hit =
          item.title.toLowerCase().includes(q) ||
          item.code.toLowerCase().includes(q) ||
          item.assignedWorkerNames.some((n) => n.toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });
  }, [tasks, search, statusFilter, priorityFilter]);

  const openNew = () => {
    const maxNum = tasks.reduce((max, item) => {
      const m = /^JOB-(\d+)$/.exec(item.code);
      return m ? Math.max(max, Number(m[1])) : max;
    }, 100);
    setEditingTask(null);
    setCode(`JOB-${String(maxNum + 1)}`);
    setTitle('');
    setDescription('');
    setSelectedUids(activeWorkers.slice(0, 1).map((w) => w.uid));
    setAssignedDate(getIstDateKey());
    setDeadline(getIstDateKey());
    setPriority(settings.defaultTaskPriority || 'normal');
    setTaskVoiceDraft(null);
    setModalErr('');
    setShowCreate(true);
  };

  const openEdit = (task: WorkTask) => {
    setEditingTask(task);
    setCode(task.code);
    setTitle(task.title);
    setDescription(task.description);
    setSelectedUids(task.assignedWorkerUids);
    setAssignedDate(task.assignedDate);
    setDeadline(task.deadline);
    setPriority(task.priority);
    setTaskVoiceDraft(null);
    setModalErr('');
    setShowCreate(true);
  };

  const toggleWorkerUid = (uid: string) => {
    setSelectedUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !businessId) return;
    if (!title.trim()) {
      setModalErr('Task title is required.');
      return;
    }
    const chosenWorkers = activeWorkers.filter((w) => selectedUids.includes(w.uid));
    if (chosenWorkers.length === 0) {
      setModalErr('Assign at least one active worker.');
      return;
    }

    setBusy(true);
    setModalErr('');
    setToast(null);
    try {
      let voiceWarning = '';
      if (editingTask) {
        await ownerUpdateTask(
          businessId,
          editingTask,
          {
            title,
            description,
            assignedWorkers: chosenWorkers,
            deadline,
            priority,
          },
          { uid: profile.uid, name: profile.name },
          'Owner edited/reassigned task'
        );
        if (taskVoiceDraft) {
          try {
            await addTaskVoiceNote(
              businessId,
              {
                taskId: editingTask.taskId,
                code: editingTask.code,
                title,
                assignedWorkerUids: chosenWorkers.map((w) => w.uid),
                status: editingTask.status,
              },
              taskVoiceDraft,
              'assignment',
              profile,
              profile.uid
            );
          } catch (vErr) {
            voiceWarning = vErr instanceof Error ? vErr.message : 'voice note failed to attach';
          }
        }
        setToast({
          type: voiceWarning ? 'err' : 'ok',
          text: voiceWarning
            ? `Updated ${editingTask.code}, but voice note failed (${voiceWarning}). You can record it on the task card.`
            : taskVoiceDraft
              ? `Updated ${editingTask.code} with a voice note.`
              : `Updated ${editingTask.code}.`,
        });
      } else {
        const newTaskId = await createWorkTask(
          businessId,
          {
            code,
            title,
            description,
            assignedWorkers: chosenWorkers,
            assignedDate,
            deadline,
            priority,
          },
          { uid: profile.uid, name: profile.name }
        );
        if (taskVoiceDraft) {
          try {
            await addTaskVoiceNote(
              businessId,
              {
                taskId: newTaskId,
                code: code.toUpperCase(),
                title,
                assignedWorkerUids: chosenWorkers.map((w) => w.uid),
                status: 'assigned',
              },
              taskVoiceDraft,
              'assignment',
              profile,
              profile.uid
            );
          } catch (vErr) {
            voiceWarning = vErr instanceof Error ? vErr.message : 'voice note failed to attach';
          }
        }
        setToast({
          type: voiceWarning ? 'err' : 'ok',
          text: voiceWarning
            ? `Assigned ${code}, but voice note failed (${voiceWarning}). You can record it on the task card.`
            : taskVoiceDraft
              ? `Assigned ${code} with voice instruction to ${chosenWorkers.map((w) => w.name).join(', ')}.`
              : `Assigned ${code} to ${chosenWorkers.map((w) => w.name).join(', ')}.`,
        });
      }
      setTaskVoiceDraft(null);
      setShowCreate(false);
    } catch (err) {
      setModalErr(err instanceof Error ? err.message : 'Unable to save task.');
    } finally {
      setBusy(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTask || !profile || !businessId) return;
    setBusy(true);
    setModalErr('');
    try {
      await ownerUpdateTask(
        businessId,
        reviewTask.task,
        {
          status: reviewTask.decision,
          ownerFeedback:
            feedbackNote.trim() ||
            (reviewVoiceDraft
              ? reviewTask.decision === 'approved'
                ? 'Work approved (see voice feedback).'
                : 'Correction requested (see voice feedback).'
              : reviewTask.decision === 'approved'
                ? 'Work approved.'
                : 'Please review and correct.'),
        },
        { uid: profile.uid, name: profile.name },
        reviewTask.decision === 'approved' ? 'Owner approved work' : 'Owner requested correction'
      );
      let voiceWarning = '';
      if (reviewVoiceDraft) {
        try {
          await addTaskVoiceNote(
            businessId,
            {
              ...reviewTask.task,
              status: reviewTask.decision,
            },
            reviewVoiceDraft,
            'feedback',
            profile,
            profile.uid
          );
        } catch (vErr) {
          voiceWarning = vErr instanceof Error ? vErr.message : 'voice feedback failed';
        }
      }
      setToast({
        type: voiceWarning ? 'err' : 'ok',
        text: voiceWarning
          ? `Review saved for ${reviewTask.task.code}, but voice feedback failed (${voiceWarning}).`
          : reviewTask.decision === 'approved'
            ? `Approved ${reviewTask.task.code}.`
            : `Sent ${reviewTask.task.code} back for correction.`,
      });
      setReviewTask(null);
      setFeedbackNote('');
      setReviewVoiceDraft(null);
    } catch (err) {
      setModalErr(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !profile || !businessId) return;
    setBusy(true);
    try {
      await deleteWorkTask(businessId, deleteTarget, { uid: profile.uid, name: profile.name });
      setToast({ type: 'ok', text: `Deleted ${deleteTarget.code}.` });
    } catch (err) {
      setToast({ type: 'err', text: err instanceof Error ? err.message : 'Delete failed.' });
    } finally {
      setBusy(false);
      setDeleteTarget(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-sm text-[#52606D]">
          <strong className="font-mono tabular-nums text-[#182026]">{tasks.length}</strong> Total Assignments
        </p>
        {canManageTasks && (
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-lg bg-[#1E4E79] text-white text-sm font-semibold hover:bg-[#163B5C] whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>New Work Assignment</span>
          </button>
        )}
      </div>

      {toast && (
        <div
          role="status"
          className={`p-3.5 rounded-lg border text-sm flex items-center justify-between gap-2 ${
            toast.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-[#15803D]'
              : 'bg-red-50 border-red-200 text-[#B91C1C]'
          }`}
        >
          <span className="flex items-center gap-2">
            {toast.type === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
            {toast.text}
          </span>
          <button type="button" onClick={() => setToast(null)} aria-label={t('close')}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filters */}
      <div className="bg-white border border-[#E2E6EC] rounded-xl p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#7B8794] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search job ID, title, or worker..."
            className="w-full min-h-[42px] pl-10 pr-3.5 rounded-lg border border-[#CBD2D9] text-sm"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'ALL' | TaskStatus)}
          aria-label="Filter by status"
          className="min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] bg-white text-sm"
        >
          <option value="ALL">All Statuses</option>
          <option value="assigned">Assigned</option>
          <option value="accepted">Accepted</option>
          <option value="in_progress">In Progress</option>
          <option value="completed">Completed (Review)</option>
          <option value="approved">Approved</option>
          <option value="rejected">Needs Correction</option>
        </select>
        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value as 'ALL' | TaskPriority)}
          aria-label="Filter by priority"
          className="min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] bg-white text-sm"
        >
          <option value="ALL">All Priorities</option>
          <option value="urgent">Urgent</option>
          <option value="high">High</option>
          <option value="normal">Normal</option>
        </select>
      </div>

      {/* Task List */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="bg-white border border-[#E2E6EC] rounded-xl p-10 text-center text-sm text-[#52606D]">
            {tasks.length === 0
              ? 'No work assignments yet. Assign a fabrication or welding job to your team.'
              : 'No assignments match your filters.'}
          </div>
        ) : (
          filtered.map((task) => (
            <div
              key={task.taskId}
              className="bg-white border border-[#E2E6EC] rounded-xl p-5 flex flex-col gap-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#52606D]">
                    <span className="font-mono font-semibold text-[#182026]">{task.code}</span>
                    <span aria-hidden="true">·</span>
                    <StatusText status={task.priority} />
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">Due {task.deadline}</span>
                  </div>
                  <h3 className="mt-1 font-display text-lg font-semibold text-[#182026]">
                    {task.title}
                  </h3>
                  {task.description && (
                    <p className="mt-1 text-sm text-[#52606D] leading-relaxed">{task.description}</p>
                  )}
                </div>
                <div className="shrink-0">
                  <StatusText status={task.status} pendingSync={task.hasPendingWrites} />
                </div>
              </div>

              {/* Assigned Workers & Progress */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#E2E6EC]">
                <div className="text-xs text-[#52606D]">
                  Assigned to:{' '}
                  <span className="font-semibold text-[#182026]">
                    {task.assignedWorkerNames.join(', ') || 'Unassigned'}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-28 h-2 rounded-full bg-[#E9EEF3] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        task.status === 'approved' || task.status === 'completed'
                          ? 'bg-[#15803D]'
                          : 'bg-[#1E4E79]'
                      }`}
                      style={{ width: `${task.progressPercent}%` }}
                    />
                  </div>
                  <span className="font-mono text-xs tabular-nums text-[#182026]">
                    {task.progressPercent}%
                  </span>
                </div>
              </div>

              {task.completionNotes && (
                <p className="text-xs text-[#52606D] bg-[#F8FAFC] px-3 py-2 rounded-lg border border-[#E2E6EC]">
                  <strong className="text-[#182026]">Worker Note:</strong> {task.completionNotes}
                </p>
              )}

              {task.ownerFeedback && (
                <p className="text-xs text-[#1E4E79] bg-[#F0F5F9] px-3 py-2 rounded-lg">
                  <strong>Owner Feedback:</strong> {task.ownerFeedback}
                </p>
              )}

              {profile && businessId && (
                <TaskVoiceNotesPanel
                  businessId={businessId}
                  task={task}
                  actor={profile}
                  ownerUid={profile.uid}
                  autoExpandWithNotes={false}
                  onNotify={(type, text) => setToast({ type, text })}
                />
              )}

              {/* Admin Actions */}
              {canManageTasks && (
                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  {task.status === 'completed' && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setReviewTask({ task, decision: 'approved' });
                          setFeedbackNote('');
                          setReviewVoiceDraft(null);
                        }}
                        className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-lg bg-[#15803D] text-white text-xs font-semibold hover:bg-[#166534]"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{t('approveWork')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setReviewTask({ task, decision: 'rejected' });
                          setFeedbackNote('');
                          setReviewVoiceDraft(null);
                        }}
                        className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-lg border border-red-200 bg-red-50 text-[#B91C1C] text-xs font-semibold hover:bg-red-100"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>{t('requestCorrection')}</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => openEdit(task)}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg border border-[#CBD2D9] bg-white text-xs font-medium text-[#182026] hover:bg-[#F0F5F9]"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit / Reassign</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(task)}
                    aria-label={`Delete ${task.code}`}
                    className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] rounded-lg border border-[#E2E6EC] text-[#52606D] hover:bg-red-50 hover:text-[#B91C1C]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Create / Edit Task Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg bg-white border border-[#E2E6EC] rounded-xl p-6 my-8">
            <div className="flex items-start justify-between gap-3 mb-4">
              <h2 className="font-display text-xl font-bold text-[#182026]">
                {editingTask ? `Edit ${editingTask.code}` : 'Assign New Job'}
              </h2>
              <button type="button" aria-label={t('close')} onClick={() => setShowCreate(false)}>
                <X className="w-5 h-5 text-[#52606D]" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveTask(e)} className="space-y-4">
              {modalErr && (
                <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-[#B91C1C]">
                  {modalErr}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="t-code" className="block text-xs font-semibold text-[#52606D] mb-1">
                    Task ID
                  </label>
                  <input
                    id="t-code"
                    value={code}
                    disabled={Boolean(editingTask)}
                    onChange={(e) => setCode(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] font-mono text-sm disabled:bg-[#F4F6F8]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="t-title" className="block text-xs font-semibold text-[#52606D] mb-1">
                    Job Title *
                  </label>
                  <input
                    id="t-title"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Main Gate Welding & Priming"
                    className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] text-sm"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="t-desc" className="block text-xs font-semibold text-[#52606D] mb-1">
                  Detailed Description
                </label>
                <textarea
                  id="t-desc"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Dimensions, steel grade, site location, safety notes..."
                  className="w-full px-3 py-2 rounded-lg border border-[#CBD2D9] text-sm"
                />
              </div>

              <VoiceNoteRecorder
                compact
                label={t('voiceInstructionOptional')}
                draft={taskVoiceDraft}
                onChange={setTaskVoiceDraft}
                disabled={busy}
              />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="t-date" className="block text-xs font-semibold text-[#52606D] mb-1">
                    Assigned Date
                  </label>
                  <input
                    id="t-date"
                    type="date"
                    value={assignedDate}
                    disabled={Boolean(editingTask)}
                    onChange={(e) => setAssignedDate(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="t-due" className="block text-xs font-semibold text-[#52606D] mb-1">
                    Deadline
                  </label>
                  <input
                    id="t-due"
                    type="date"
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="t-prio" className="block text-xs font-semibold text-[#52606D] mb-1">
                    Priority
                  </label>
                  <select
                    id="t-prio"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as TaskPriority)}
                    className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] bg-white text-sm"
                  >
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-[#52606D] mb-2">
                  Assign Workers * ({selectedUids.length} selected)
                </p>
                {activeWorkers.length === 0 ? (
                  <p className="text-xs text-[#B91C1C]">No active workers available. Add workers first.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto p-2 border border-[#E2E6EC] rounded-lg bg-[#F8FAFC]">
                    {activeWorkers.map((w) => {
                      const checked = selectedUids.includes(w.uid);
                      return (
                        <label
                          key={w.uid}
                          className={`flex items-center gap-2.5 p-2 rounded-lg cursor-pointer text-sm ${
                            checked ? 'bg-white border border-[#1E4E79]' : 'hover:bg-white border border-transparent'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleWorkerUid(w.uid)}
                            className="w-4 h-4 accent-[#1E4E79]"
                          />
                          <span className="truncate">
                            <span className="font-medium text-[#182026]">{w.name}</span>{' '}
                            <span className="text-xs text-[#7B8794]">{w.designation}</span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="min-h-[42px] px-4 rounded-lg border border-[#CBD2D9] text-sm font-medium"
                >
                  {t('cancel')}
                </button>
                <button
                  type="submit"
                  disabled={busy || activeWorkers.length === 0}
                  className="min-h-[42px] px-5 rounded-lg bg-[#1E4E79] text-white text-sm font-semibold hover:bg-[#163B5C] disabled:opacity-60"
                >
                  {busy ? t('loading') : editingTask ? t('save') : 'Assign Work'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Owner Review Modal */}
      {reviewTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md bg-white border border-[#E2E6EC] rounded-xl p-6">
            <h2 className="font-display text-lg font-bold text-[#182026]">
              {reviewTask.decision === 'approved'
                ? `Approve ${reviewTask.task.code}`
                : `Request Correction: ${reviewTask.task.code}`}
            </h2>
            <p className="mt-1 text-sm text-[#52606D]">{reviewTask.task.title}</p>
            <form onSubmit={(e) => void handleReviewSubmit(e)} className="mt-4 space-y-4">
              {modalErr && (
                <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-[#B91C1C]">
                  {modalErr}
                </div>
              )}
              <div>
                <label htmlFor="rev-note" className="block text-xs font-semibold text-[#52606D] mb-1">
                  {reviewTask.decision === 'approved' ? 'Approval Note (optional)' : 'Correction Required *'}
                </label>
                <textarea
                  id="rev-note"
                  rows={3}
                  required={reviewTask.decision === 'rejected' && !reviewVoiceDraft}
                  value={feedbackNote}
                  onChange={(e) => setFeedbackNote(e.target.value)}
                  placeholder={
                    reviewTask.decision === 'approved'
                      ? 'Good weld finish and on-time completion.'
                      : 'Grind corner joints smooth before final coat.'
                  }
                  className="w-full px-3 py-2 rounded-lg border border-[#CBD2D9] text-sm"
                />
              </div>

              <VoiceNoteRecorder
                compact
                label={t('voiceInstructionOptional')}
                draft={reviewVoiceDraft}
                onChange={setReviewVoiceDraft}
                disabled={busy}
              />

              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setReviewTask(null);
                    setReviewVoiceDraft(null);
                  }}
                  className="min-h-[42px] px-4 rounded-lg border border-[#CBD2D9] text-sm font-medium"
                >
                  {t('cancel')}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className={`min-h-[42px] px-5 rounded-lg text-white text-sm font-semibold disabled:opacity-60 ${
                    reviewTask.decision === 'approved'
                      ? 'bg-[#15803D] hover:bg-[#166534]'
                      : 'bg-[#B91C1C] hover:bg-[#991B1B]'
                  }`}
                >
                  {busy ? t('loading') : reviewTask.decision === 'approved' ? t('approveWork') : t('requestCorrection')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Work Assignment?"
        message={`Permanently delete ${deleteTarget?.code} (${deleteTarget?.title})? This action will be recorded in the audit log.`}
        confirmLabel={t('delete')}
        destructive
        busy={busy}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
