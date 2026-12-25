import React, { useState } from 'react';
import {
  ShieldCheck,
  UserPlus,
  Copy,
  Check,
  Trash2,
  Power,
  ArrowRightLeft,
  MonitorSmartphone,
  LogOut,
  History,
  X,
  AlertCircle,
  CheckCircle2,
  Crown,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { useOwnerData } from '../../contexts/OwnerDataContext';
import {
  createAdminInvite,
  removeBusinessAdmin,
  revokeAdminInvite,
  revokeOtherUserSessions,
  revokeUserSession,
  toggleBusinessAdminActive,
  transferPrimaryOwnership,
  updateBusinessAdminPermissions,
} from '../../firebase/firestoreService';
import {
  DEFAULT_BUSINESS_ADMIN_PERMISSIONS,
  type AdminInvite,
  type AdminPermissions,
  type UserProfile,
} from '../../types/models';
import {
  canRevokeAdminMember,
  canTransferOwnership,
  formatRoleLabel,
  isInviteExpired,
  isPrimaryOwnerRole,
} from '../../utils/workforce';
import { formatIstTime, getIstDateKey } from '../../utils/istTime';
import { ConfirmDialog } from '../common/ConfirmDialog';

const PERM_ITEMS: Array<{ key: keyof AdminPermissions; label: string; hint: string }> = [
  { key: 'manageWorkers', label: 'Manage Workers', hint: 'Add, edit, activate/deactivate workers' },
  { key: 'manageTasks', label: 'Manage & Approve Tasks', hint: 'Assign, edit, voice notes, approve/reject' },
  { key: 'manageAttendance', label: 'Manage Attendance', hint: 'Correct attendance with audit log' },
  { key: 'viewReports', label: 'View Reports', hint: 'View, export CSV/PDF, save snapshots' },
  { key: 'viewAuditLogs', label: 'View Audit Logs', hint: 'Inspect administrative activity history' },
  { key: 'manageSettings', label: 'Manage Business Settings', hint: 'Edit business name, shifts, holidays' },
  { key: 'manageCompensation', label: 'Manage Wages & OT', hint: 'View & edit daily wage and overtime rates' },
];

export const AdminAndSessionsSection: React.FC = () => {
  const { businessId, business, profile, isPrimaryOwner, hasPerm, currentSessionId, settings } = useApp();
  const { admins, adminInvites, auditLogs, sessions } = useOwnerData();

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Invite modal state
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [invName, setInvName] = useState('');
  const [invEmail, setInvEmail] = useState('');
  const [invPhone, setInvPhone] = useState('');
  const [invDays, setInvDays] = useState('7');
  const [invPerms, setInvPerms] = useState<AdminPermissions>({ ...DEFAULT_BUSINESS_ADMIN_PERMISSIONS });
  const [createdInviteUrl, setCreatedInviteUrl] = useState('');
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  // Edit permissions modal
  const [editPermTarget, setEditPermTarget] = useState<UserProfile | null>(null);
  const [draftPerms, setDraftPerms] = useState<AdminPermissions>({ ...DEFAULT_BUSINESS_ADMIN_PERMISSIONS });

  // Confirmations
  const [confirmToggleAdmin, setConfirmToggleAdmin] = useState<UserProfile | null>(null);
  const [confirmRemoveAdmin, setConfirmRemoveAdmin] = useState<UserProfile | null>(null);
  const [confirmTransferTarget, setConfirmTransferTarget] = useState<UserProfile | null>(null);

  const canViewAuditLogs = hasPerm('viewAuditLogs');

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedToken(key);
      setTimeout(() => setCopiedToken(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessId || !profile) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await createAdminInvite(
        businessId,
        settings.businessName,
        {
          name: invName,
          email: invEmail,
          phone: invPhone,
          permissions: invPerms,
          expiresInDays: Number(invDays) || 7,
        },
        { uid: profile.uid, name: profile.name }
      );
      setCreatedInviteUrl(res.inviteUrl);
      setMsg({
        type: 'ok',
        text: `Invite created for ${res.invite.name} (${res.invite.email}). Share the link below so they can join with their own Google account.`,
      });
      setInvName('');
      setInvEmail('');
      setInvPhone('');
      setInvDays('7');
      setInvPerms({ ...DEFAULT_BUSINESS_ADMIN_PERMISSIONS });
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Unable to create admin invite.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeInvite = async (invite: AdminInvite) => {
    if (!businessId || !profile) return;
    setBusy(true);
    setMsg(null);
    try {
      await revokeAdminInvite(businessId, invite, { uid: profile.uid, name: profile.name });
      setMsg({ type: 'ok', text: `Revoked pending invitation for ${invite.email}.` });
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Unable to revoke invitation.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSavePermissions = async () => {
    if (!businessId || !profile || !editPermTarget) return;
    setBusy(true);
    setMsg(null);
    try {
      await updateBusinessAdminPermissions(
        businessId,
        editPermTarget,
        draftPerms,
        { uid: profile.uid, name: profile.name }
      );
      setMsg({ type: 'ok', text: `Updated permissions for ${editPermTarget.name}.` });
      setEditPermTarget(null);
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Permission update failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAdmin = async () => {
    if (!businessId || !profile || !confirmToggleAdmin) return;
    setBusy(true);
    setMsg(null);
    try {
      await toggleBusinessAdminActive(
        businessId,
        confirmToggleAdmin,
        !confirmToggleAdmin.active,
        { uid: profile.uid, name: profile.name }
      );
      setMsg({
        type: 'ok',
        text: `${confirmToggleAdmin.name} is now ${!confirmToggleAdmin.active ? 'active' : 'revoked (blocked by Firestore Rules immediately)'}.`,
      });
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Unable to update admin status.' });
    } finally {
      setBusy(false);
      setConfirmToggleAdmin(null);
    }
  };

  const handleRemoveAdmin = async () => {
    if (!businessId || !profile || !confirmRemoveAdmin) return;
    setBusy(true);
    setMsg(null);
    try {
      await removeBusinessAdmin(
        businessId,
        confirmRemoveAdmin,
        { uid: profile.uid, name: profile.name },
        sessions
      );
      setMsg({ type: 'ok', text: `Removed administrator ${confirmRemoveAdmin.name} and revoked their active sessions.` });
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Unable to remove administrator.' });
    } finally {
      setBusy(false);
      setConfirmRemoveAdmin(null);
    }
  };

  const handleTransferOwnership = async () => {
    if (!businessId || !profile || !confirmTransferTarget) return;
    setBusy(true);
    setMsg(null);
    try {
      await transferPrimaryOwnership(
        businessId,
        { uid: profile.uid, name: profile.name },
        confirmTransferTarget
      );
      setMsg({
        type: 'ok',
        text: `Primary ownership transferred to ${confirmTransferTarget.name}. You remain an active Business Admin with full permissions.`,
      });
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Ownership transfer failed.' });
    } finally {
      setBusy(false);
      setConfirmTransferTarget(null);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    if (!businessId || !profile) return;
    setBusy(true);
    setMsg(null);
    try {
      await revokeUserSession(businessId, sessionId, profile.uid);
      setMsg({ type: 'ok', text: 'Device session revoked. That browser will be signed out immediately.' });
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Unable to revoke session.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeOthers = async () => {
    if (!businessId || !profile || !currentSessionId) return;
    setBusy(true);
    setMsg(null);
    try {
      const count = await revokeOtherUserSessions(businessId, profile.uid, currentSessionId, sessions);
      setMsg({
        type: 'ok',
        text: count > 0 ? `Signed out ${count} other active session${count > 1 ? 's' : ''}.` : 'No other active sessions found.',
      });
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Unable to sign out other sessions.' });
    } finally {
      setBusy(false);
    }
  };

  const pendingInvites = adminInvites.filter((i) => !i.claimed && !i.revoked);
  const myOtherActiveSessions = sessions.filter(
    (s) => s.uid === profile?.uid && s.sessionId !== currentSessionId && !s.revoked
  );

  return (
    <div className="space-y-6">
      {msg && (
        <div
          role="status"
          className={`p-3.5 rounded-lg border text-sm flex items-start gap-2 ${
            msg.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-[#15803D]'
              : 'bg-red-50 border-red-200 text-[#B91C1C]'
          }`}
        >
          {msg.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span className="flex-1 min-w-0 break-words">{msg.text}</span>
          <button type="button" onClick={() => setMsg(null)} aria-label="Dismiss">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Admin Management Section */}
      <section className="bg-white border border-[#E2E6EC] rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E2E6EC]">
          <div>
            <h2 className="font-display text-lg font-bold text-[#182026] flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#1E4E79]" />
              <span>Admin Management</span>
            </h2>
            <p className="text-xs text-[#52606D] mt-0.5">
              Multiple administrators can manage this business simultaneously using their own separate Google accounts and devices.
            </p>
          </div>
          {isPrimaryOwner && (
            <button
              type="button"
              onClick={() => {
                setCreatedInviteUrl('');
                setShowInviteModal(true);
              }}
              className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 rounded-lg bg-[#1E4E79] text-white text-sm font-semibold hover:bg-[#163B5C] whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-4 h-4" />
              <span>Add Business Admin</span>
            </button>
          )}
        </div>

        {/* Active Administrators List */}
        <div className="mt-4 divide-y divide-[#E2E6EC]">
          {admins.map((admin) => {
            const isOwnerRow = isPrimaryOwnerRole(admin.role, admin.uid, business?.ownerUid);
            const isSelfRow = admin.uid === profile?.uid;
            const canRevoke = canRevokeAdminMember(profile?.uid, profile?.role, admin.uid, business?.ownerUid);
            const canTransfer = canTransferOwnership(profile?.uid, business?.ownerUid, admin, businessId);
            const perms = admin.permissions || DEFAULT_BUSINESS_ADMIN_PERMISSIONS;

            return (
              <div key={admin.uid} className="py-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-sm text-[#182026]">{admin.name}</span>
                    <span
                      className={`text-xs font-semibold inline-flex items-center gap-1 ${
                        isOwnerRow ? 'text-[#1E4E79]' : 'text-[#52606D]'
                      }`}
                    >
                      {isOwnerRow && <Crown className="w-3.5 h-3.5" />}
                      {formatRoleLabel(admin.role, admin.uid, business?.ownerUid)}
                    </span>
                    {isSelfRow && <span className="text-[11px] font-mono text-[#7B8794]">(You)</span>}
                    {!admin.active && <span className="text-xs font-semibold text-[#B91C1C]">· Revoked</span>}
                  </div>
                  <p className="text-xs text-[#52606D] mt-0.5 break-all">
                    {admin.email || admin.workerId}
                    {admin.phone ? ` · ${admin.phone}` : ''}
                  </p>
                  {!isOwnerRow && (
                    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[#52606D]">
                      {PERM_ITEMS.filter((p) => perms[p.key]).map((p) => (
                        <span key={p.key} className="text-[#15803D]">
                          ✓ {p.label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {isPrimaryOwner && !isOwnerRow && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setEditPermTarget(admin);
                        setDraftPerms({ ...DEFAULT_BUSINESS_ADMIN_PERMISSIONS, ...(admin.permissions || {}) });
                      }}
                      className="min-h-[36px] px-3 rounded-lg border border-[#CBD2D9] bg-white text-xs font-medium text-[#182026] hover:bg-[#F0F5F9]"
                    >
                      Permissions
                    </button>
                    {canTransfer && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmTransferTarget(admin)}
                        className="inline-flex items-center gap-1 min-h-[36px] px-3 rounded-lg border border-[#1E4E79]/40 bg-[#F0F5F9] text-xs font-semibold text-[#1E4E79] hover:bg-[#E2ECF4]"
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5" />
                        <span>Transfer Owner</span>
                      </button>
                    )}
                    {canRevoke && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmToggleAdmin(admin)}
                          className="inline-flex items-center gap-1 min-h-[36px] px-3 rounded-lg border border-[#CBD2D9] bg-white text-xs font-medium text-[#52606D] hover:bg-amber-50 hover:text-[#9A3412]"
                        >
                          <Power className="w-3.5 h-3.5" />
                          <span>{admin.active ? 'Revoke' : 'Restore'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmRemoveAdmin(admin)}
                          aria-label={`Remove ${admin.name}`}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-[#E2E6EC] text-[#52606D] hover:bg-red-50 hover:text-[#B91C1C]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Pending Invitations (Primary Owner only) */}
        {isPrimaryOwner && pendingInvites.length > 0 && (
          <div className="mt-5 pt-4 border-t border-[#E2E6EC]">
            <h3 className="text-xs font-bold uppercase tracking-wide text-[#52606D] mb-3">
              Pending Admin Invitations ({pendingInvites.length})
            </h3>
            <div className="space-y-2.5">
              {pendingInvites.map((inv) => {
                const expired = isInviteExpired(inv.expiresAtMs);
                const inviteUrl = `${typeof window !== 'undefined' ? window.location.origin : ''}/join-admin?token=${encodeURIComponent(inv.token)}`;
                return (
                  <div
                    key={inv.token}
                    className="p-3.5 rounded-lg border border-[#E2E6EC] bg-[#F8FAFC] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#182026]">
                        {inv.name}{' '}
                        <span className="font-mono text-xs font-normal text-[#52606D]">
                          ({inv.email})
                        </span>
                      </p>
                      <p className={`text-xs mt-0.5 ${expired ? 'text-[#B91C1C] font-medium' : 'text-[#52606D]'}`}>
                        {expired ? 'Expired' : `Expires ${getIstDateKey(new Date(inv.expiresAtMs))} ${formatIstTime(new Date(inv.expiresAtMs))} IST`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {!expired && (
                        <button
                          type="button"
                          onClick={() => void copyText(inviteUrl, inv.token)}
                          className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border border-[#1E4E79]/40 bg-white text-xs font-semibold text-[#1E4E79] hover:bg-[#F0F5F9]"
                        >
                          {copiedToken === inv.token ? (
                            <Check className="w-3.5 h-3.5 text-[#15803D]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedToken === inv.token ? 'Copied' : 'Copy Link'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRevokeInvite(inv)}
                        className="min-h-[36px] px-3 rounded-lg border border-red-200 bg-white text-xs font-semibold text-[#B91C1C] hover:bg-red-50"
                      >
                        Revoke
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Session Management Section */}
      <section className="bg-white border border-[#E2E6EC] rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E2E6EC]">
          <div>
            <h2 className="font-display text-lg font-bold text-[#182026] flex items-center gap-2">
              <MonitorSmartphone className="w-5 h-5 text-[#1E4E79]" />
              <span>Active Devices & Sessions</span>
            </h2>
            <p className="text-xs text-[#52606D] mt-0.5">
              Simultaneous logins across phones, tablets, laptops, and browsers are enabled with no single-device lock.
            </p>
          </div>
          {myOtherActiveSessions.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRevokeOthers()}
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 rounded-lg border border-red-200 bg-red-50 text-xs font-semibold text-[#B91C1C] hover:bg-red-100 whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out All Other Sessions</span>
            </button>
          )}
        </div>

        <p className="mt-3 text-[11px] text-[#52606D] bg-[#F8FAFC] border border-[#E2E6EC] rounded-lg px-3 py-2">
          Security note: Revoking an administrator immediately blocks database access at the Firestore Rules layer. Revoking a single device session triggers immediate live sign-out on that open browser/device.
        </p>

        <div className="mt-4 divide-y divide-[#E2E6EC]">
          {sessions.length === 0 ? (
            <p className="py-4 text-sm text-[#52606D]">No device sessions recorded yet.</p>
          ) : (
            sessions.slice(0, 30).map((s) => {
              const isCurrent = s.sessionId === currentSessionId;
              const loginText = s.loginAtMs
                ? `${getIstDateKey(new Date(s.loginAtMs))} ${formatIstTime(new Date(s.loginAtMs))}`
                : '—';
              const activeText = s.lastActiveAtMs
                ? `${getIstDateKey(new Date(s.lastActiveAtMs))} ${formatIstTime(new Date(s.lastActiveAtMs))}`
                : '—';
              return (
                <div key={s.sessionId} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-semibold text-[#182026]">{s.deviceLabel}</span>
                      {isCurrent && (
                        <span className="text-xs font-semibold text-[#15803D]">· This device</span>
                      )}
                      {s.revoked && (
                        <span className="text-xs font-semibold text-[#B91C1C]">· Signed out</span>
                      )}
                    </div>
                    <p className="text-xs text-[#52606D] mt-0.5 break-all">
                      {s.userName} ({s.userEmail || s.uid.slice(0, 8)})
                    </p>
                    <p className="text-[11px] font-mono text-[#7B8794] mt-0.5">
                      Login: {loginText} · Last active: {activeText} IST
                    </p>
                  </div>
                  {!s.revoked && !isCurrent && (isPrimaryOwner || s.uid === profile?.uid) && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRevokeSession(s.sessionId)}
                      className="min-h-[36px] px-3 rounded-lg border border-red-200 bg-white text-xs font-semibold text-[#B91C1C] hover:bg-red-50 shrink-0"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Administrative Activity Log */}
      {canViewAuditLogs && (
        <section className="bg-white border border-[#E2E6EC] rounded-xl p-6">
          <h2 className="font-display text-lg font-bold text-[#182026] flex items-center gap-2 pb-4 border-b border-[#E2E6EC]">
            <History className="w-5 h-5 text-[#1E4E79]" />
            <span>Administrative Activity Log</span>
          </h2>
          <div className="mt-2 divide-y divide-[#E2E6EC] max-h-96 overflow-y-auto">
            {auditLogs.length === 0 ? (
              <p className="py-5 text-sm text-[#52606D]">No administrative actions recorded yet.</p>
            ) : (
              auditLogs.slice(0, 40).map((log) => (
                <div key={log.logId} className="py-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[#182026] text-xs font-mono">{log.action}</span>
                    <span className="font-mono text-[11px] text-[#7B8794]">
                      {log.createdAt
                        ? `${getIstDateKey(log.createdAt.toDate())} ${formatIstTime(log.createdAt.toDate())} IST`
                        : 'Just now'}
                    </span>
                  </div>
                  <p className="text-xs text-[#52606D] mt-0.5">{log.summary}</p>
                  <p className="text-[11px] text-[#7B8794]">By {log.actorName}</p>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* Invite Business Admin Modal */}
      {showInviteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg bg-white border border-[#E2E6EC] rounded-xl p-6 my-8">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h2 className="font-display text-xl font-bold text-[#182026]">Add Business Admin</h2>
                <p className="text-xs text-[#52606D] mt-0.5">
                  Creates a secure, single-use, time-limited invite tied to their personal email.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setShowInviteModal(false)}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-[#52606D]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {createdInviteUrl ? (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-[#15803D] space-y-2">
                  <p className="font-semibold">Invitation Link Ready</p>
                  <p className="text-xs text-[#166534]">
                    Send this link to the invited administrator. They must sign in with Google using that exact email address to join.
                  </p>
                  <code className="block p-2.5 rounded-lg bg-white border border-emerald-200 font-mono text-xs text-[#182026] break-all">
                    {createdInviteUrl}
                  </code>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => void copyText(createdInviteUrl, 'modal')}
                    className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-lg bg-[#1E4E79] text-white text-sm font-semibold hover:bg-[#163B5C]"
                  >
                    {copiedToken === 'modal' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedToken === 'modal' ? 'Copied Link' : 'Copy Invite Link'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowInviteModal(false)}
                    className="min-h-[42px] px-4 rounded-lg border border-[#CBD2D9] text-sm font-medium"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={(e) => void handleCreateInvite(e)} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="adm-name" className="block text-xs font-semibold text-[#52606D] mb-1">Full Name *</label>
                    <input
                      id="adm-name"
                      required
                      value={invName}
                      onChange={(e) => setInvName(e.target.value)}
                      placeholder="e.g., Arjun Kumar"
                      className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="adm-phone" className="block text-xs font-semibold text-[#52606D] mb-1">Phone</label>
                    <input
                      id="adm-phone"
                      type="tel"
                      value={invPhone}
                      onChange={(e) => setInvPhone(e.target.value)}
                      placeholder="10-digit mobile"
                      className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] font-mono text-sm"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label htmlFor="adm-email" className="block text-xs font-semibold text-[#52606D] mb-1">Google Email Address *</label>
                    <input
                      id="adm-email"
                      type="email"
                      required
                      value={invEmail}
                      onChange={(e) => setInvEmail(e.target.value)}
                      placeholder="admin@gmail.com"
                      className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="adm-exp" className="block text-xs font-semibold text-[#52606D] mb-1">Expires (days)</label>
                    <input
                      id="adm-exp"
                      type="number"
                      min="1"
                      max="30"
                      value={invDays}
                      onChange={(e) => setInvDays(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] font-mono text-sm"
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-[#E2E6EC]">
                  <p className="text-xs font-semibold text-[#52606D] mb-2">Role Permissions</p>
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {PERM_ITEMS.map((item) => (
                      <label key={item.key} className="flex items-start gap-2.5 text-sm cursor-pointer">
                        <input
                          type="checkbox"
                          checked={invPerms[item.key]}
                          onChange={(e) => setInvPerms((p) => ({ ...p, [item.key]: e.target.checked }))}
                          className="w-4 h-4 mt-0.5 accent-[#1E4E79]"
                        />
                        <span>
                          <span className="font-medium text-[#182026] block leading-tight">{item.label}</span>
                          <span className="text-[11px] text-[#7B8794]">{item.hint}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowInviteModal(false)}
                    className="min-h-[42px] px-4 rounded-lg border border-[#CBD2D9] text-sm font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-[42px] px-5 rounded-lg bg-[#1E4E79] text-white text-sm font-semibold hover:bg-[#163B5C] disabled:opacity-60"
                  >
                    {busy ? 'Creating...' : 'Create Invite Link'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Edit Permissions Modal */}
      {editPermTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md bg-white border border-[#E2E6EC] rounded-xl p-6">
            <h2 className="font-display text-lg font-bold text-[#182026]">
              Permissions: {editPermTarget.name}
            </h2>
            <p className="text-xs text-[#52606D] mt-0.5">{editPermTarget.email}</p>
            <div className="mt-4 space-y-2.5 max-h-64 overflow-y-auto">
              {PERM_ITEMS.map((item) => (
                <label key={item.key} className="flex items-start gap-2.5 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draftPerms[item.key]}
                    onChange={(e) => setDraftPerms((p) => ({ ...p, [item.key]: e.target.checked }))}
                    className="w-4 h-4 mt-0.5 accent-[#1E4E79]"
                  />
                  <span>
                    <span className="font-medium text-[#182026] block leading-tight">{item.label}</span>
                    <span className="text-[11px] text-[#7B8794]">{item.hint}</span>
                  </span>
                </label>
              ))}
            </div>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditPermTarget(null)}
                className="min-h-[40px] px-4 rounded-lg border border-[#CBD2D9] text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSavePermissions()}
                className="min-h-[40px] px-4 rounded-lg bg-[#1E4E79] text-white text-sm font-semibold hover:bg-[#163B5C] disabled:opacity-60"
              >
                Save Permissions
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmToggleAdmin)}
        title={confirmToggleAdmin?.active ? 'Revoke Admin Access?' : 'Restore Admin Access?'}
        message={
          confirmToggleAdmin?.active
            ? `${confirmToggleAdmin.name} will immediately lose all dashboard and Firestore database access until restored.`
            : `Restore dashboard access for ${confirmToggleAdmin?.name}?`
        }
        confirmLabel={confirmToggleAdmin?.active ? 'Revoke Access' : 'Restore Access'}
        destructive={Boolean(confirmToggleAdmin?.active)}
        busy={busy}
        onConfirm={() => void handleToggleAdmin()}
        onCancel={() => setConfirmToggleAdmin(null)}
      />

      <ConfirmDialog
        open={Boolean(confirmRemoveAdmin)}
        title="Remove Administrator?"
        message={`Permanently remove ${confirmRemoveAdmin?.name} from this business and revoke all their active sessions? This is recorded in the audit log.`}
        confirmLabel="Remove Admin"
        destructive
        busy={busy}
        onConfirm={() => void handleRemoveAdmin()}
        onCancel={() => setConfirmRemoveAdmin(null)}
      />

      <ConfirmDialog
        open={Boolean(confirmTransferTarget)}
        title="Transfer Primary Ownership?"
        message={`Transfer primary ownership of ${settings.businessName} to ${confirmTransferTarget?.name}? They will become the Primary Owner and can manage or remove other admins. You will remain an active Business Admin with full permissions.`}
        confirmLabel="Transfer Ownership"
        destructive
        busy={busy}
        onConfirm={() => void handleTransferOwnership()}
        onCancel={() => setConfirmTransferTarget(null)}
      />
    </div>
  );
};
