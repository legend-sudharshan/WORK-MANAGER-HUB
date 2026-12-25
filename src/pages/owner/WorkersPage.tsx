import React, { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Edit3,
  Power,
  KeyRound,
  History,
  X,
  AlertCircle,
  CheckCircle2,
  Phone,
  RefreshCw,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { useOwnerData } from '../../contexts/OwnerDataContext';
import {
  createWorkerAccount,
  resetOrRepairWorkerInvite,
  toggleWorkerActive,
  triggerWorkerPasswordReset,
  updateWorkerDetails,
} from '../../firebase/firestoreService';
import type { Designation, UserProfile } from '../../types/models';
import { formatDuration, formatIstTime, getIstDateKey } from '../../utils/istTime';
import {
  deriveWorkerAccessBadge,
  deriveWorkspaceCode,
  isRealEmailAddress,
  normalizeEmail,
} from '../../utils/workforce';
import { StatusText } from '../../components/common/StatusText';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';

interface FormState {
  workerId: string;
  name: string;
  phone: string;
  email: string;
  designation: Designation;
  joiningDate: string;
  dailyWage: string;
  overtimeRateHourly: string;
  notes: string;
  photoUrl: string;
  initialPassword: string;
  existingUid: string;
}

const emptyForm = (nextNum: number, wsCode: string): FormState => ({
  workerId: `${wsCode}-W${String(nextNum).padStart(2, '0')}`,
  name: '',
  phone: '',
  email: '',
  designation: 'Welder',
  joiningDate: getIstDateKey(),
  dailyWage: '750',
  overtimeRateHourly: '100',
  notes: '',
  photoUrl: '',
  initialPassword: '',
  existingUid: '',
});

export const WorkersPage: React.FC = () => {
  const { businessId, profile, settings, hasPerm, t, language } = useApp();
  const { workers, invites, inviteSyncError, resyncInvites, compensation, attendance, tasks } =
    useOwnerData();
  const wsCode = deriveWorkspaceCode(settings.businessName);
  const canManageWorkers = hasPerm('manageWorkers');
  const canManageComp = hasPerm('manageCompensation');

  const [search, setSearch] = useState('');
  const [designationFilter, setDesignationFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');

  const [showModal, setShowModal] = useState(false);
  const [editingWorker, setEditingWorker] = useState<UserProfile | null>(null);
  const [form, setForm] = useState<FormState>(() => emptyForm(1, wsCode));
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err' | 'warn'; text: string } | null>(null);

  const [confirmToggle, setConfirmToggle] = useState<UserProfile | null>(null);
  const [historyWorker, setHistoryWorker] = useState<UserProfile | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workers.filter((w) => {
      if (designationFilter !== 'ALL' && w.designation !== designationFilter) return false;
      if (statusFilter === 'ACTIVE' && !w.active) return false;
      if (statusFilter === 'INACTIVE' && w.active) return false;
      if (q) {
        const hit =
          w.name.toLowerCase().includes(q) ||
          w.workerId.toLowerCase().includes(q) ||
          w.phone.toLowerCase().includes(q) ||
          (w.email || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [workers, search, designationFilter, statusFilter]);

  const welderCount = workers.filter((w) => w.designation === 'Welder' && w.active).length;
  const labourCount = workers.filter((w) => w.designation === 'General Labourer' && w.active).length;

  const openAdd = () => {
    setEditingWorker(null);
    setForm(emptyForm(workers.length + 1, wsCode));
    setFeedback(null);
    setShowModal(true);
  };

  const openEdit = (worker: UserProfile) => {
    const comp = compensation[worker.uid];
    setEditingWorker(worker);
    setForm({
      workerId: worker.workerId,
      name: worker.name,
      phone: worker.phone,
      email: worker.email || '',
      designation: worker.designation,
      joiningDate: worker.joiningDate,
      dailyWage: String(comp?.dailyWage ?? 0),
      overtimeRateHourly: String(comp?.overtimeRateHourly ?? 0),
      notes: comp?.notes ?? '',
      photoUrl: worker.photoUrl || '',
      initialPassword: '',
      existingUid: '',
    });
    setFeedback(null);
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !businessId) return;
    if (!form.name.trim() || !form.workerId.trim()) {
      setFeedback({ type: 'err', text: 'Worker ID and Full Name are required.' });
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      if (editingWorker) {
        await updateWorkerDetails(
          businessId,
          editingWorker.uid,
          {
            workerId: form.workerId,
            name: form.name,
            phone: form.phone,
            email: form.email,
            previousEmail: editingWorker.email,
            active: editingWorker.active,
            designation: form.designation,
            joiningDate: form.joiningDate,
            photoUrl: form.photoUrl,
            dailyWage: Number(form.dailyWage) || 0,
            overtimeRateHourly: Number(form.overtimeRateHourly) || 0,
            notes: form.notes,
          },
          { uid: profile.uid, name: profile.name },
          canManageComp
        );
        setShowModal(false);
        setFeedback({ type: 'ok', text: `Updated ${form.name} (${form.workerId}).` });
      } else {
        const res = await createWorkerAccount(
          businessId,
          settings.businessName,
          {
            workerId: form.workerId,
            name: form.name,
            phone: form.phone,
            email: form.email,
            designation: form.designation,
            joiningDate: form.joiningDate,
            photoUrl: form.photoUrl,
            dailyWage: Number(form.dailyWage) || 0,
            overtimeRateHourly: Number(form.overtimeRateHourly) || 0,
            notes: form.notes,
            initialPassword: form.initialPassword || undefined,
            existingUid: form.existingUid || undefined,
          },
          { uid: profile.uid, name: profile.name },
          canManageComp
        );
        setShowModal(false);
        if (res.warning) {
          setFeedback({ type: 'warn', text: res.warning });
        } else if (res.authCreated) {
          setFeedback({
            type: 'ok',
            text: `Created worker account for ${form.name}. Login ID: ${form.workerId} (Workspace Code: ${wsCode}) or ${res.loginEmail}.`,
          });
        } else if (res.inviteReady) {
          setFeedback({
            type: 'ok',
            text: `Saved ${form.name}. They can sign in now using Google Sign-In with ${normalizeEmail(form.email)}.`,
          });
        } else {
          setFeedback({
            type: 'ok',
            text: `Saved worker profile for ${form.name}.`,
          });
        }
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save worker.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async () => {
    if (!confirmToggle || !profile || !businessId) return;
    setBusy(true);
    try {
      await toggleWorkerActive(businessId, confirmToggle, !confirmToggle.active, {
        uid: profile.uid,
        name: profile.name,
      });
      setFeedback({
        type: 'ok',
        text: `${confirmToggle.name} marked ${!confirmToggle.active ? 'Active' : 'Inactive'}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to update status.',
      });
    } finally {
      setBusy(false);
      setConfirmToggle(null);
    }
  };

  const handleResetPassword = async (worker: UserProfile) => {
    if (!profile || !businessId) return;
    try {
      await triggerWorkerPasswordReset(businessId, worker, { uid: profile.uid, name: profile.name });
      setFeedback({
        type: 'ok',
        text: `Password reset email sent for ${worker.name} (${worker.email}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not send reset email.',
      });
    }
  };

  const handleRepairInvite = async (worker: UserProfile) => {
    if (!profile || !businessId) return;
    setBusy(true);
    setFeedback(null);
    try {
      await resetOrRepairWorkerInvite(businessId, worker, { uid: profile.uid, name: profile.name });
      setFeedback({
        type: 'ok',
        text: `Google sign-in invite ready for ${worker.name} (${normalizeEmail(worker.email)}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not sync invite.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleResyncAllInvites = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const summary = await resyncInvites();
      if (summary.errors.length > 0) {
        setFeedback({
          type: 'err',
          text: `Invite sync encountered issues: ${summary.errors.join(' | ')}`,
        });
      } else {
        setFeedback({
          type: 'ok',
          text: `Email invites checked (${summary.synced} created, ${summary.repaired} repaired, ${summary.reconciled} merged).`,
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const historyAttendance = useMemo(
    () =>
      historyWorker
        ? attendance.filter((a) => a.workerUid === historyWorker.uid).slice(0, 30)
        : [],
    [historyWorker, attendance]
  );

  const historyTasks = useMemo(
    () =>
      historyWorker
        ? tasks.filter((tItem) => tItem.assignedWorkerUids.includes(historyWorker.uid)).slice(0, 20)
        : [],
    [historyWorker, tasks]
  );

  return (
    <div className="space-y-6">
      {/* Header & Summary */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="text-sm text-[#52606D] flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>
            <strong className="font-mono tabular-nums text-[#182026]">{workers.length}</strong> Total
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="font-mono tabular-nums text-[#182026]">{welderCount}</strong> Welders
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="font-mono tabular-nums text-[#182026]">{labourCount}</strong> General Labourers
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManageWorkers && workers.some((w) => w.uid.startsWith('wkr-') && isRealEmailAddress(w.email)) && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleResyncAllInvites()}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-lg border border-[#CBD2D9] bg-white text-[#182026] text-sm font-medium hover:bg-[#F0F5F9] transition-colors whitespace-nowrap disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
              <span>Sync Invites</span>
            </button>
          )}
          {canManageWorkers && (
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-lg bg-[#1E4E79] text-white text-sm font-semibold hover:bg-[#163B5C] transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{language === 'ta' ? 'பணியாளர் சேர்' : 'Add Worker'}</span>
            </button>
          )}
        </div>
      </div>

      {inviteSyncError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-3.5 rounded-lg border bg-amber-50 border-amber-200 text-sm text-[#9A3412]"
        >
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span className="flex-1">Email invite sync warning: {inviteSyncError}</span>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleResyncAllInvites()}
            className="text-xs font-semibold underline shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className={`flex items-start gap-2.5 p-3.5 rounded-lg border text-sm ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-[#15803D]'
              : feedback.type === 'warn'
                ? 'bg-amber-50 border-amber-200 text-[#9A3412]'
                : 'bg-red-50 border-red-200 text-[#B91C1C]'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          )}
          <span className="flex-1 min-w-0 break-words [overflow-wrap:anywhere]">{feedback.text}</span>
          <button
            type="button"
            aria-label={t('close')}
            onClick={() => setFeedback(null)}
            className="text-current opacity-70 hover:opacity-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search & Filters */}
      <div className="bg-white border border-[#E2E6EC] rounded-xl p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#7B8794] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, Worker ID, or phone..."
            aria-label="Search workers"
            className="w-full min-h-[42px] pl-10 pr-3.5 rounded-lg border border-[#CBD2D9] text-sm text-[#182026]"
          />
        </div>
        <select
          value={designationFilter}
          onChange={(e) => setDesignationFilter(e.target.value)}
          aria-label="Filter by designation"
          className="min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] bg-white text-sm text-[#182026]"
        >
          <option value="ALL">All Categories</option>
          <option value="Welder">Welder</option>
          <option value="General Labourer">General Labourer</option>
          <option value="Other">Other</option>
        </select>
        <div className="inline-flex p-1 rounded-lg bg-[#F0F5F9] border border-[#E2E6EC] shrink-0">
          {(['ALL', 'ACTIVE', 'INACTIVE'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`min-h-[34px] px-3 rounded-md text-xs font-semibold transition-colors ${
                statusFilter === st ? 'bg-white text-[#182026] shadow-xs' : 'text-[#52606D]'
              }`}
            >
              {st === 'ALL' ? 'All' : st === 'ACTIVE' ? t('active') : t('inactive')}
            </button>
          ))}
        </div>
      </div>

      {/* Workers Table */}
      <div className="bg-white border border-[#E2E6EC] rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-[#52606D]">
              {workers.length === 0
                ? 'No workers added yet. Click "Add Worker" to create your first Welder or General Labourer profile.'
                : 'No workers match your search filter.'}
            </p>
            {workers.length === 0 && (
              <button
                type="button"
                onClick={openAdd}
                className="mt-4 inline-flex items-center gap-2 min-h-[42px] px-4 rounded-lg bg-[#1E4E79] text-white text-sm font-semibold hover:bg-[#163B5C]"
              >
                <Plus className="w-4 h-4" />
                <span>Add First Worker</span>
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E6EC] text-xs font-semibold text-[#52606D]">
                <tr>
                  <th className="px-5 py-3">Worker</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Phone</th>
                  {canManageComp && (
                    <th className="px-4 py-3 text-right">Daily Wage (Admin)</th>
                  )}
                  <th className="px-4 py-3">Joining Date</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E6EC]">
                {filtered.map((w) => {
                  const comp = compensation[w.uid];
                  return (
                    <tr key={w.uid} className="hover:bg-[#F8FAFC] transition-colors">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          {w.photoUrl ? (
                            <img
                              src={w.photoUrl}
                              alt={w.name}
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 rounded-full object-cover border border-[#E2E6EC] shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-[#DCE7F0] text-[#1E4E79] font-display font-bold text-xs flex items-center justify-center shrink-0">
                              {w.name.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-[#182026] truncate">{w.name}</p>
                            <p className="font-mono text-xs text-[#7B8794]">{w.workerId}</p>
                            {isRealEmailAddress(w.email) && (
                              <p className="text-[11px] text-[#52606D] truncate max-w-[200px]">
                                {w.email}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-[#52606D] whitespace-nowrap">
                        {w.designation}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-[#182026] whitespace-nowrap">
                        {w.phone ? (
                          <a href={`tel:${w.phone}`} className="inline-flex items-center gap-1 hover:text-[#1E4E79]">
                            <Phone className="w-3 h-3 text-[#7B8794]" />
                            <span>{w.phone}</span>
                          </a>
                        ) : (
                          <span className="text-[#7B8794]">—</span>
                        )}
                      </td>
                      {canManageComp && (
                        <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums text-[#182026] whitespace-nowrap">
                          {comp?.dailyWage ? `₹${comp.dailyWage}` : '—'}
                        </td>
                      )}
                      <td className="px-4 py-3.5 font-mono text-xs tabular-nums text-[#52606D] whitespace-nowrap">
                        {w.joiningDate}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {(() => {
                          const emailKey = normalizeEmail(w.email);
                          const badge = deriveWorkerAccessBadge(w, emailKey ? invites[emailKey] : undefined);
                          return (
                            <div>
                              <span
                                className={`text-xs font-semibold ${
                                  w.active ? 'text-[#15803D]' : 'text-[#B91C1C]'
                                }`}
                              >
                                {w.active ? t('active') : t('inactive')}
                              </span>
                              {badge === 'awaiting_google' && (
                                <p className="text-[11px] text-[#1E4E79] mt-0.5">
                                  Ready for Google sign-in
                                </p>
                              )}
                              {badge === 'linked_google' && (
                                <p className="text-[11px] text-[#52606D] mt-0.5">Google linked</p>
                              )}
                              {badge === 'password_login' && (
                                <p className="text-[11px] text-[#52606D] mt-0.5">Password login</p>
                              )}
                              {(badge === 'invite_missing' ||
                                badge === 'invite_mismatch' ||
                                badge === 'invite_claimed_pending_merge') && (
                                <div className="mt-0.5 flex items-center gap-1.5">
                                  <span className="text-[11px] text-[#C2410C]">
                                    {badge === 'invite_missing'
                                      ? 'Invite missing'
                                      : badge === 'invite_mismatch'
                                        ? 'Invite out of sync'
                                        : 'Invite claimed'}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleRepairInvite(w)}
                                    className="text-[11px] font-semibold text-[#1E4E79] hover:underline disabled:opacity-50"
                                  >
                                    {badge === 'invite_claimed_pending_merge' ? 'Reset' : 'Sync'}
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setHistoryWorker(w)}
                            title="View history"
                            aria-label={`View history for ${w.name}`}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#52606D] hover:bg-[#F0F5F9] hover:text-[#1E4E79]"
                          >
                            <History className="w-4 h-4" />
                          </button>
                          {canManageWorkers && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(w)}
                                title={t('edit')}
                                aria-label={`Edit ${w.name}`}
                                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#52606D] hover:bg-[#F0F5F9] hover:text-[#1E4E79]"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleResetPassword(w)}
                                title="Send password reset"
                                aria-label={`Reset credentials for ${w.name}`}
                                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#52606D] hover:bg-[#F0F5F9] hover:text-[#C2410C]"
                              >
                                <KeyRound className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmToggle(w)}
                                title={w.active ? 'Deactivate' : 'Activate'}
                                aria-label={`${w.active ? 'Deactivate' : 'Activate'} ${w.name}`}
                                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#52606D] hover:bg-red-50 hover:text-[#B91C1C]"
                              >
                                <Power className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Worker Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="worker-modal-title"
        >
          <div className="w-full max-w-xl bg-white border border-[#E2E6EC] rounded-xl p-6 my-8">
            <div className="flex items-start justify-between gap-3 mb-4">
              <h2 id="worker-modal-title" className="font-display text-xl font-bold text-[#182026]">
                {editingWorker ? `Edit ${editingWorker.name}` : 'Add New Worker'}
              </h2>
              <button
                type="button"
                aria-label={t('close')}
                onClick={() => setShowModal(false)}
                className="min-h-[40px] min-w-[40px] -m-2 flex items-center justify-center rounded-lg text-[#52606D]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {feedback && feedback.type === 'err' && (
              <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-[#B91C1C] break-words [overflow-wrap:anywhere] max-h-40 overflow-y-auto">
                {feedback.text}
              </div>
            )}

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="w-id" className="block text-xs font-semibold text-[#52606D] mb-1">
                    Worker ID *
                  </label>
                  <input
                    id="w-id"
                    required
                    value={form.workerId}
                    onChange={(e) => setForm({ ...form, workerId: e.target.value })}
                    placeholder={`${wsCode}-W01`}
                    className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] font-mono text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="w-name" className="block text-xs font-semibold text-[#52606D] mb-1">
                    Full Name *
                  </label>
                  <input
                    id="w-name"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Full name"
                    className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="w-phone" className="block text-xs font-semibold text-[#52606D] mb-1">
                    Phone Number
                  </label>
                  <input
                    id="w-phone"
                    type="tel"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="10-digit mobile"
                    className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] font-mono text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="w-desig" className="block text-xs font-semibold text-[#52606D] mb-1">
                    Job Designation *
                  </label>
                  <select
                    id="w-desig"
                    value={form.designation}
                    onChange={(e) => setForm({ ...form, designation: e.target.value as Designation })}
                    className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] bg-white text-sm"
                  >
                    <option value="Welder">Welder</option>
                    <option value="General Labourer">General Labourer</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="w-join" className="block text-xs font-semibold text-[#52606D] mb-1">
                    Joining Date *
                  </label>
                  <input
                    id="w-join"
                    type="date"
                    required
                    value={form.joiningDate}
                    onChange={(e) => setForm({ ...form, joiningDate: e.target.value })}
                    className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="w-email" className="block text-xs font-semibold text-[#52606D] mb-1">
                    Email (Google Sign-In or Password)
                  </label>
                  <input
                    id="w-email"
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="worker@gmail.com"
                    className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] text-sm"
                  />
                  <p className="mt-1 text-[11px] text-[#52606D]">
                    Workers can sign in directly with Google using this email.
                  </p>
                </div>
                {canManageComp && (
                  <>
                    <div>
                      <label htmlFor="w-wage" className="block text-xs font-semibold text-[#52606D] mb-1">
                        Daily Wage ₹ (Admin Only)
                      </label>
                      <input
                        id="w-wage"
                        type="number"
                        min="0"
                        value={form.dailyWage}
                        onChange={(e) => setForm({ ...form, dailyWage: e.target.value })}
                        className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] font-mono text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="w-ot" className="block text-xs font-semibold text-[#52606D] mb-1">
                        Overtime Rate ₹/hr (Admin Only)
                      </label>
                      <input
                        id="w-ot"
                        type="number"
                        min="0"
                        value={form.overtimeRateHourly}
                        onChange={(e) => setForm({ ...form, overtimeRateHourly: e.target.value })}
                        className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] font-mono text-sm"
                      />
                    </div>
                  </>
                )}
              </div>

              {!editingWorker && (
                <div className="pt-3 border-t border-[#E2E6EC] grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="w-pwd" className="block text-xs font-semibold text-[#52606D] mb-1">
                      Initial Password / 6+ Digit PIN
                    </label>
                    <input
                      id="w-pwd"
                      type="password"
                      value={form.initialPassword}
                      onChange={(e) => setForm({ ...form, initialPassword: e.target.value })}
                      placeholder="Min 6 characters (never stored in DB)"
                      className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="w-uid" className="block text-xs font-semibold text-[#52606D] mb-1">
                      Or Link Existing Google UID
                    </label>
                    <input
                      id="w-uid"
                      value={form.existingUid}
                      onChange={(e) => setForm({ ...form, existingUid: e.target.value })}
                      placeholder="Paste UID from worker screen"
                      className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] font-mono text-xs"
                    />
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="w-photo" className="block text-xs font-semibold text-[#52606D] mb-1">
                  Profile Photo URL (optional)
                </label>
                <input
                  id="w-photo"
                  type="url"
                  value={form.photoUrl}
                  onChange={(e) => setForm({ ...form, photoUrl: e.target.value })}
                  placeholder="https://..."
                  className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] text-sm"
                />
              </div>

              <div>
                <label htmlFor="w-notes" className="block text-xs font-semibold text-[#52606D] mb-1">
                  Private Owner Notes
                </label>
                <textarea
                  id="w-notes"
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Skills, welding certification, or notes (hidden from worker)"
                  className="w-full px-3 py-2 rounded-lg border border-[#CBD2D9] text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="min-h-[44px] px-4 rounded-lg border border-[#CBD2D9] bg-white text-sm font-medium text-[#182026]"
                >
                  {t('cancel')}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[44px] px-5 rounded-lg bg-[#1E4E79] text-white text-sm font-semibold hover:bg-[#163B5C] disabled:opacity-60"
                >
                  {busy ? t('loading') : t('save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Worker History Drawer */}
      {historyWorker && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg bg-white h-full overflow-y-auto p-6 border-l border-[#E2E6EC]">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#E2E6EC]">
              <div>
                <h2 className="font-display text-xl font-bold text-[#182026]">
                  {historyWorker.name}
                </h2>
                <p className="text-xs text-[#52606D] font-mono">
                  {historyWorker.workerId} · {historyWorker.designation}
                </p>
              </div>
              <button
                type="button"
                aria-label={t('close')}
                onClick={() => setHistoryWorker(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#52606D]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-5 space-y-6">
              <div>
                <h3 className="text-sm font-semibold text-[#182026] mb-3">
                  Recent Attendance ({historyAttendance.length})
                </h3>
                {historyAttendance.length === 0 ? (
                  <p className="text-xs text-[#52606D]">No attendance recorded yet.</p>
                ) : (
                  <div className="divide-y divide-[#E2E6EC] border border-[#E2E6EC] rounded-lg">
                    {historyAttendance.map((a) => (
                      <div key={a.attendanceId} className="p-3 flex items-center justify-between gap-2 text-xs">
                        <div>
                          <p className="font-mono font-semibold text-[#182026]">{a.date}</p>
                          <p className="text-[#52606D] font-mono tabular-nums">
                            {a.checkInAt ? formatIstTime(a.checkInAt.toDate()) : '—'} –{' '}
                            {a.checkOutAt ? formatIstTime(a.checkOutAt.toDate()) : '—'}
                          </p>
                        </div>
                        <div className="text-right">
                          <StatusText status={a.status} />
                          <p className="font-mono text-[#52606D] tabular-nums mt-0.5">
                            {a.totalWorkingMinutes > 0 ? formatDuration(a.totalWorkingMinutes) : '—'}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h3 className="text-sm font-semibold text-[#182026] mb-3">
                  Assigned Work ({historyTasks.length})
                </h3>
                {historyTasks.length === 0 ? (
                  <p className="text-xs text-[#52606D]">No tasks assigned yet.</p>
                ) : (
                  <div className="divide-y divide-[#E2E6EC] border border-[#E2E6EC] rounded-lg">
                    {historyTasks.map((tk) => (
                      <div key={tk.taskId} className="p-3 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <p className="font-semibold text-[#182026] truncate">{tk.title}</p>
                          <p className="text-[#52606D] font-mono">{tk.code} · Due {tk.deadline}</p>
                        </div>
                        <StatusText status={tk.status} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmToggle)}
        title={confirmToggle?.active ? 'Deactivate Worker Account?' : 'Activate Worker Account?'}
        message={
          confirmToggle?.active
            ? `${confirmToggle.name} (${confirmToggle.workerId}) will immediately lose access to check-in and assigned tasks until reactivated.`
            : `Restore access for ${confirmToggle?.name} (${confirmToggle?.workerId})?`
        }
        confirmLabel={confirmToggle?.active ? 'Deactivate' : 'Activate'}
        destructive={Boolean(confirmToggle?.active)}
        busy={busy}
        onConfirm={() => void handleToggleActive()}
        onCancel={() => setConfirmToggle(null)}
      />
    </div>
  );
};
