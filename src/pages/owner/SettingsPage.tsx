import React, { useEffect, useState } from 'react';
import {
  Megaphone,
  Save,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Lock,
  User as UserIcon,
  FileText,
  ExternalLink,
  Copy,
  Check,
} from 'lucide-react';
import { updatePassword } from 'firebase/auth';
import { auth } from '../../firebase/config';
import { useApp } from '../../contexts/AppContext';
import { useOwnerData } from '../../contexts/OwnerDataContext';
import {
  createAnnouncement,
  createWorkspaceDocument,
  deleteAnnouncement,
  deleteWorkspaceDocument,
  saveBusinessSettings,
  updatePersonalProfile,
} from '../../firebase/firestoreService';
import {
  BUSINESS_CATEGORIES,
  WEEKDAYS,
  type BusinessCategory,
  type Language,
  type TaskPriority,
  type WorkspaceDocument,
} from '../../types/models';
import { formatIstTime, getIstDateKey } from '../../utils/istTime';
import { deriveWorkspaceCode, isSafeHttpUrl } from '../../utils/workforce';
import { BrandMark } from '../../components/common/BrandMark';
import { AdminAndSessionsSection } from '../../components/owner/AdminAndSessionsSection';

export const SettingsPage: React.FC = () => {
  const { businessId, profile, settings, hasPerm, refreshSettings, firebaseUser, t } = useApp();
  const { activeWorkers, announcements, documents } = useOwnerData();
  const canManageSettings = hasPerm('manageSettings');

  // Business customisation state
  const [bizName, setBizName] = useState(settings.businessName);
  const [category, setCategory] = useState<BusinessCategory>(settings.category);
  const [bizType, setBizType] = useState(settings.businessType);
  const [address, setAddress] = useState(settings.address);
  const [contactNumber, setContactNumber] = useState(settings.contactNumber);
  const [logoUrl, setLogoUrl] = useState(settings.logoUrl || '');
  const [shiftStartIst, setShiftStartIst] = useState(settings.shiftStartIst);
  const [shiftEndIst, setShiftEndIst] = useState(settings.shiftEndIst);
  const [gracePeriodMinutes, setGracePeriodMinutes] = useState(String(settings.gracePeriodMinutes));
  const [standardWorkMinutes, setStandardWorkMinutes] = useState(String(settings.standardWorkMinutes));
  const [overtimeEnabled, setOvertimeEnabled] = useState(settings.overtimeEnabled);
  const [weeklyHolidays, setWeeklyHolidays] = useState<string[]>(settings.weeklyHolidays || ['Sunday']);
  const [defaultTaskPriority, setDefaultTaskPriority] = useState<TaskPriority>(
    settings.defaultTaskPriority || 'normal'
  );
  const [defaultLanguage, setDefaultLanguage] = useState<Language>(settings.defaultLanguage || 'en');
  const [allowWorkerSelfCheckIn, setAllowWorkerSelfCheckIn] = useState(
    settings.allowWorkerSelfCheckIn !== false
  );
  const [lateArrivalAction, setLateArrivalAction] = useState<'flag' | 'notify_owner'>(
    settings.lateArrivalAction || 'flag'
  );

  // Separate Owner personal profile state
  const [ownerName, setOwnerName] = useState(profile?.name || '');
  const [ownerPhone, setOwnerPhone] = useState(profile?.phone || '');
  const [ownerPhotoUrl, setOwnerPhotoUrl] = useState(profile?.photoUrl || '');

  // Workspace Documents state
  const [docTitle, setDocTitle] = useState('');
  const [docCat, setDocCat] = useState<WorkspaceDocument['category']>('safety');
  const [docUrl, setDocUrl] = useState('');
  const [docNotes, setDocNotes] = useState('');

  // Announcements state
  const [annTitle, setAnnTitle] = useState('');
  const [annMsg, setAnnMsg] = useState('');
  const [annPriority, setAnnPriority] = useState<'normal' | 'important'>('normal');

  // Password state
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setBizName(settings.businessName);
    setCategory(settings.category);
    setBizType(settings.businessType);
    setAddress(settings.address);
    setContactNumber(settings.contactNumber);
    setLogoUrl(settings.logoUrl || '');
    setShiftStartIst(settings.shiftStartIst);
    setShiftEndIst(settings.shiftEndIst);
    setGracePeriodMinutes(String(settings.gracePeriodMinutes));
    setStandardWorkMinutes(String(settings.standardWorkMinutes));
    setOvertimeEnabled(settings.overtimeEnabled);
    setWeeklyHolidays(settings.weeklyHolidays || ['Sunday']);
    setDefaultTaskPriority(settings.defaultTaskPriority || 'normal');
    setDefaultLanguage(settings.defaultLanguage || 'en');
    setAllowWorkerSelfCheckIn(settings.allowWorkerSelfCheckIn !== false);
    setLateArrivalAction(settings.lateArrivalAction || 'flag');
  }, [settings]);

  useEffect(() => {
    if (profile) {
      setOwnerName(profile.name || '');
      setOwnerPhone(profile.phone || '');
      setOwnerPhotoUrl(profile.photoUrl || '');
    }
  }, [profile]);

  const wsCode = deriveWorkspaceCode(settings.businessName);
  const isPasswordUser = firebaseUser?.providerData.some((p) => p.providerId === 'password');

  const toggleHoliday = (day: string) => {
    setWeeklyHolidays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(wsCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !businessId) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      await saveBusinessSettings(
        businessId,
        {
          businessName: bizName,
          category,
          businessType: bizType,
          address,
          contactNumber,
          logoUrl: logoUrl.trim(),
          shiftStartIst,
          shiftEndIst,
          gracePeriodMinutes: Number(gracePeriodMinutes) || 0,
          standardWorkMinutes: Number(standardWorkMinutes) || 480,
          overtimeEnabled,
          weeklyHolidays,
          defaultTaskPriority,
          defaultLanguage,
          allowWorkerSelfCheckIn,
          lateArrivalAction,
          ownerUid: settings.ownerUid || profile.uid,
        },
        { uid: profile.uid, name: profile.name }
      );
      await refreshSettings();
      setStatusMsg({ type: 'ok', text: 'Business settings & customization saved.' });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Save failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSavePersonalProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !businessId) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      await updatePersonalProfile(businessId, profile.uid, {
        name: ownerName,
        phone: ownerPhone,
        photoUrl: ownerPhotoUrl.trim(),
      });
      setStatusMsg({ type: 'ok', text: 'Personal profile updated.' });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Profile update failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleAddDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !businessId || !docTitle.trim()) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      await createWorkspaceDocument(
        businessId,
        { title: docTitle, category: docCat, url: docUrl.trim(), notes: docNotes },
        { uid: profile.uid, name: profile.name }
      );
      setDocTitle('');
      setDocUrl('');
      setDocNotes('');
      setStatusMsg({ type: 'ok', text: 'Document shared with workspace team.' });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Failed to add document.' });
    } finally {
      setBusy(false);
    }
  };

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !businessId || !annTitle.trim() || !annMsg.trim()) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      await createAnnouncement(
        businessId,
        annTitle,
        annMsg,
        annPriority,
        { uid: profile.uid, name: profile.name },
        activeWorkers.map((w) => w.uid)
      );
      setAnnTitle('');
      setAnnMsg('');
      setAnnPriority('normal');
      setStatusMsg({ type: 'ok', text: 'Announcement published to all active workers.' });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Publish failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser || newPassword.trim().length < 6) {
      setStatusMsg({ type: 'err', text: 'Password must be at least 6 characters.' });
      return;
    }
    setBusy(true);
    try {
      await updatePassword(auth.currentUser, newPassword.trim());
      setNewPassword('');
      setStatusMsg({ type: 'ok', text: 'Password updated successfully.' });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not change password. Please sign in again and retry.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {statusMsg && (
        <div
          role="status"
          className={`p-3.5 rounded-lg border text-sm flex items-center gap-2 ${
            statusMsg.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-[#15803D]'
              : 'bg-red-50 border-red-200 text-[#B91C1C]'
          }`}
        >
          {statusMsg.type === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* Workspace Identifier Banner */}
      <section className="bg-[#F0F5F9] border border-[#B9CFE1] rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[#1E4E79]">Worker Login Workspace Code</p>
          <p className="text-xs text-[#334E68] mt-0.5">
            Share this code with workers who sign in with a Worker ID instead of email.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <code className="px-3 py-1.5 rounded-lg bg-white border border-[#B9CFE1] font-mono text-sm font-bold text-[#1E4E79]">
            {wsCode}
          </code>
          <button
            type="button"
            onClick={() => void handleCopyCode()}
            className="min-h-[38px] px-3 rounded-lg border border-[#B9CFE1] bg-white text-xs font-semibold text-[#1E4E79] inline-flex items-center gap-1.5 hover:bg-[#E2ECF4]"
          >
            {copiedCode ? <Check className="w-3.5 h-3.5 text-[#15803D]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedCode ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </section>

      {/* Business Customization & Shift Rules */}
      <section className="bg-white border border-[#E2E6EC] rounded-xl p-6">
        <div className="flex items-start gap-4 pb-4 border-b border-[#E2E6EC]">
          <BrandMark size={44} logoUrl={logoUrl.trim() && isSafeHttpUrl(logoUrl.trim()) ? logoUrl.trim() : undefined} />
          <div>
            <h2 className="font-display text-lg font-bold text-[#182026]">
              Business Details & Workspace Rules (IST)
            </h2>
            <p className="text-xs text-[#52606D] mt-0.5">
              Customize your business identity, working hours, holidays, and attendance policies.
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleSaveSettings(e)} className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="s-name" className="block text-xs font-semibold text-[#52606D] mb-1">Business Name</label>
            <input id="s-name" value={bizName} onChange={(e) => setBizName(e.target.value)} className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] text-sm" />
          </div>
          <div>
            <label htmlFor="s-cat" className="block text-xs font-semibold text-[#52606D] mb-1">Business Category</label>
            <select id="s-cat" value={category} onChange={(e) => setCategory(e.target.value as BusinessCategory)} className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] bg-white text-sm">
              {BUSINESS_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="s-type" className="block text-xs font-semibold text-[#52606D] mb-1">Business Description / Services</label>
            <input id="s-type" value={bizType} onChange={(e) => setBizType(e.target.value)} className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] text-sm" />
          </div>
          <div>
            <label htmlFor="s-addr" className="block text-xs font-semibold text-[#52606D] mb-1">Address</label>
            <input id="s-addr" value={address} onChange={(e) => setAddress(e.target.value)} className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] text-sm" />
          </div>
          <div>
            <label htmlFor="s-phone" className="block text-xs font-semibold text-[#52606D] mb-1">Contact Number</label>
            <input id="s-phone" value={contactNumber} onChange={(e) => setContactNumber(e.target.value)} className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] font-mono text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="s-logo" className="block text-xs font-semibold text-[#52606D] mb-1">Business Logo URL (optional)</label>
            <input id="s-logo" type="url" value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} placeholder="https://..." className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] text-sm" />
          </div>
          <div>
            <label htmlFor="s-start" className="block text-xs font-semibold text-[#52606D] mb-1">Shift Start (IST)</label>
            <input id="s-start" type="time" value={shiftStartIst} onChange={(e) => setShiftStartIst(e.target.value)} className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] font-mono text-sm" />
          </div>
          <div>
            <label htmlFor="s-end" className="block text-xs font-semibold text-[#52606D] mb-1">Shift End (IST)</label>
            <input id="s-end" type="time" value={shiftEndIst} onChange={(e) => setShiftEndIst(e.target.value)} className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] font-mono text-sm" />
          </div>
          <div>
            <label htmlFor="s-grace" className="block text-xs font-semibold text-[#52606D] mb-1">Late Grace Period (minutes)</label>
            <input id="s-grace" type="number" min="0" max="180" value={gracePeriodMinutes} onChange={(e) => setGracePeriodMinutes(e.target.value)} className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] font-mono text-sm" />
          </div>
          <div>
            <label htmlFor="s-std" className="block text-xs font-semibold text-[#52606D] mb-1">Standard Shift Duration (minutes)</label>
            <input id="s-std" type="number" min="60" max="960" value={standardWorkMinutes} onChange={(e) => setStandardWorkMinutes(e.target.value)} className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] font-mono text-sm" />
          </div>
          <div>
            <label htmlFor="s-late" className="block text-xs font-semibold text-[#52606D] mb-1">Late Arrival Rule</label>
            <select id="s-late" value={lateArrivalAction} onChange={(e) => setLateArrivalAction(e.target.value as 'flag' | 'notify_owner')} className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] bg-white text-sm">
              <option value="flag">Flag as Late in Attendance</option>
              <option value="notify_owner">Flag & Notify Owner</option>
            </select>
          </div>
          <div>
            <label htmlFor="s-prio" className="block text-xs font-semibold text-[#52606D] mb-1">Default Task Priority</label>
            <select id="s-prio" value={defaultTaskPriority} onChange={(e) => setDefaultTaskPriority(e.target.value as TaskPriority)} className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] bg-white text-sm">
              <option value="normal">Normal</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </select>
          </div>
          <div>
            <label htmlFor="s-lang" className="block text-xs font-semibold text-[#52606D] mb-1">Default Workspace Language</label>
            <select id="s-lang" value={defaultLanguage} onChange={(e) => setDefaultLanguage(e.target.value as Language)} className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] bg-white text-sm">
              <option value="en">English</option>
              <option value="ta">தமிழ் (Tamil)</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <p className="text-xs font-semibold text-[#52606D] mb-2">Weekly Holidays</p>
            <div className="flex flex-wrap gap-2">
              {WEEKDAYS.map((day) => {
                const selected = weeklyHolidays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleHoliday(day)}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-medium border transition-colors ${
                      selected
                        ? 'bg-[#1E4E79] text-white border-[#1E4E79]'
                        : 'bg-white text-[#52606D] border-[#CBD2D9] hover:bg-[#F0F5F9]'
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="sm:col-span-2 space-y-2 pt-1">
            <label className="flex items-center gap-2.5 text-sm text-[#182026]">
              <input type="checkbox" checked={overtimeEnabled} onChange={(e) => setOvertimeEnabled(e.target.checked)} className="w-4 h-4 accent-[#1E4E79]" />
              <span>Enable overtime tracking in Reports</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm text-[#182026]">
              <input type="checkbox" checked={allowWorkerSelfCheckIn} onChange={(e) => setAllowWorkerSelfCheckIn(e.target.checked)} className="w-4 h-4 accent-[#1E4E79]" />
              <span>Allow workers to self check-in & check-out from their portal</span>
            </label>
          </div>

          <div className="sm:col-span-2 pt-2">
            {canManageSettings ? (
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-lg bg-[#1E4E79] text-white text-sm font-semibold hover:bg-[#163B5C] disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                <span>{t('save')}</span>
              </button>
            ) : (
              <p className="text-xs text-[#52606D] bg-[#F8FAFC] border border-[#E2E6EC] rounded-lg px-3 py-2">
                View only: Ask the Primary Owner to enable &ldquo;Manage Business Settings&rdquo; if you need to edit business details or shift rules.
              </p>
            )}
          </div>
        </form>
      </section>

      <AdminAndSessionsSection />

      {/* Owner Personal Profile (Separate from Business Details) */}
      <section className="bg-white border border-[#E2E6EC] rounded-xl p-6">
        <h2 className="font-display text-lg font-bold text-[#182026] flex items-center gap-2">
          <UserIcon className="w-5 h-5 text-[#1E4E79]" />
          <span>Owner Personal Profile</span>
        </h2>
        <p className="text-xs text-[#52606D] mt-1">
          Changes here update only your personal account and do not modify your business details.
        </p>
        <form onSubmit={(e) => void handleSavePersonalProfile(e)} className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="op-name" className="block text-xs font-semibold text-[#52606D] mb-1">Full Name</label>
            <input id="op-name" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] text-sm" />
          </div>
          <div>
            <label htmlFor="op-phone" className="block text-xs font-semibold text-[#52606D] mb-1">Personal Phone</label>
            <input id="op-phone" value={ownerPhone} onChange={(e) => setOwnerPhone(e.target.value)} className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] font-mono text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="op-photo" className="block text-xs font-semibold text-[#52606D] mb-1">Profile Photo URL (optional)</label>
            <input id="op-photo" type="url" value={ownerPhotoUrl} onChange={(e) => setOwnerPhotoUrl(e.target.value)} placeholder="https://..." className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] text-sm" />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={busy}
              className="min-h-[42px] px-5 rounded-lg border border-[#1E4E79] text-[#1E4E79] text-sm font-semibold hover:bg-[#F0F5F9] disabled:opacity-60"
            >
              Update Personal Profile
            </button>
          </div>
        </form>
      </section>

      {/* Workspace Documents */}
      <section className="bg-white border border-[#E2E6EC] rounded-xl p-6">
        <h2 className="font-display text-lg font-bold text-[#182026] flex items-center gap-2">
          <FileText className="w-5 h-5 text-[#1E4E79]" />
          <span>Workspace Documents & Policies</span>
        </h2>
        <p className="text-xs text-[#52606D] mt-1">
          Share safety guides, blueprints, or policy links privately with members of this business.
        </p>

        <form onSubmit={(e) => void handleAddDocument(e)} className="mt-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input placeholder="Document title" value={docTitle} onChange={(e) => setDocTitle(e.target.value)} className="sm:col-span-2 min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] text-sm" />
            <select value={docCat} onChange={(e) => setDocCat(e.target.value as WorkspaceDocument['category'])} className="min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] bg-white text-sm">
              <option value="safety">Safety Guide</option>
              <option value="policy">Company Policy</option>
              <option value="hr">HR / Onboarding</option>
              <option value="other">Other</option>
            </select>
          </div>
          <input type="url" placeholder="Link URL (https://... optional)" value={docUrl} onChange={(e) => setDocUrl(e.target.value)} className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] text-sm" />
          <textarea rows={2} placeholder="Short note for workers..." value={docNotes} onChange={(e) => setDocNotes(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#CBD2D9] text-sm" />
          <button type="submit" disabled={busy || !docTitle.trim()} className="min-h-[42px] px-5 rounded-lg bg-[#1E4E79] text-white text-sm font-semibold hover:bg-[#163B5C] disabled:opacity-60">
            Add Document
          </button>
        </form>

        <div className="mt-5 divide-y divide-[#E2E6EC] border-t border-[#E2E6EC]">
          {documents.length === 0 ? (
            <p className="py-5 text-sm text-[#52606D]">No documents added yet.</p>
          ) : (
            documents.map((d) => (
              <div key={d.docId} className="py-3.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#182026]">
                    {d.title} <span className="text-xs font-normal text-[#7B8794]">· {d.category}</span>
                  </p>
                  {d.notes && <p className="text-xs text-[#52606D] mt-0.5">{d.notes}</p>}
                  {d.url && isSafeHttpUrl(d.url) && (
                    <a href={d.url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-[#1E4E79] hover:underline">
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open link</span>
                    </a>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!businessId) return;
                    void deleteWorkspaceDocument(businessId, d.docId)
                      .then(() => setStatusMsg({ type: 'ok', text: 'Document removed.' }))
                      .catch((err) => setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Delete failed.' }));
                  }}
                  aria-label={`Delete ${d.title}`}
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#7B8794] hover:text-[#B91C1C] hover:bg-red-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Announcements */}
      <section className="bg-white border border-[#E2E6EC] rounded-xl p-6">
        <h2 className="font-display text-lg font-bold text-[#182026] flex items-center gap-2">
          <Megaphone className="w-5 h-5 text-[#1E4E79]" />
          <span>{t('announcements')}</span>
        </h2>

        <form onSubmit={(e) => void handlePublishAnnouncement(e)} className="mt-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input placeholder="Announcement title" value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} className="sm:col-span-2 min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] text-sm" />
            <select value={annPriority} onChange={(e) => setAnnPriority(e.target.value as 'normal' | 'important')} className="min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] bg-white text-sm">
              <option value="normal">Normal Notice</option>
              <option value="important">Important Notice</option>
            </select>
          </div>
          <textarea rows={2} placeholder="Message sent to all active workers in your business" value={annMsg} onChange={(e) => setAnnMsg(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#CBD2D9] text-sm" />
          <button type="submit" disabled={busy || !annTitle.trim() || !annMsg.trim()} className="min-h-[42px] px-5 rounded-lg bg-[#1E4E79] text-white text-sm font-semibold hover:bg-[#163B5C] disabled:opacity-60">
            Publish Announcement
          </button>
        </form>

        <div className="mt-5 divide-y divide-[#E2E6EC] border-t border-[#E2E6EC]">
          {announcements.length === 0 ? (
            <p className="py-5 text-sm text-[#52606D]">No announcements posted yet.</p>
          ) : (
            announcements.map((a) => (
              <div key={a.announcementId} className="py-3.5 flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[#182026]">
                    {a.title}{' '}
                    {a.priority === 'important' && (
                      <span className="text-xs font-semibold text-[#B91C1C] ml-1">· Important</span>
                    )}
                  </p>
                  <p className="text-xs text-[#52606D] mt-0.5">{a.message}</p>
                  <p className="text-[11px] font-mono text-[#7B8794] mt-1">
                    {a.createdAt
                      ? `${getIstDateKey(a.createdAt.toDate())} ${formatIstTime(a.createdAt.toDate())}`
                      : 'Just now'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!businessId) return;
                    void deleteAnnouncement(businessId, a.announcementId)
                      .then(() => setStatusMsg({ type: 'ok', text: 'Announcement deleted.' }))
                      .catch((err) =>
                        setStatusMsg({
                          type: 'err',
                          text: err instanceof Error ? err.message : 'Unable to delete announcement.',
                        })
                      );
                  }}
                  aria-label={`Delete ${a.title}`}
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#7B8794] hover:text-[#B91C1C] hover:bg-red-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Password Change */}
      {isPasswordUser && (
        <section className="bg-white border border-[#E2E6EC] rounded-xl p-6">
          <h2 className="font-display text-lg font-bold text-[#182026] flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#1E4E79]" />
            <span>{t('changePassword')}</span>
          </h2>
          <form onSubmit={(e) => void handlePasswordChange(e)} className="mt-4 flex flex-col sm:flex-row gap-3">
            <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="New password (min 6 characters)" className="flex-1 min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] text-sm" />
            <button type="submit" disabled={busy} className="min-h-[42px] px-5 rounded-lg border border-[#1E4E79] text-[#1E4E79] text-sm font-semibold hover:bg-[#F0F5F9]">
              Update Password
            </button>
          </form>
        </section>
      )}
    </div>
  );
};
