import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Copy,
  Check,
  LogOut,
  ShieldAlert,
  RefreshCw,
  AlertCircle,
  Building2,
  Download,
  ArrowRight,
  Database,
  CheckCircle2,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { fetchLegacyDataBundle } from '../firebase/firestoreService';
import { BrandMark } from '../components/common/BrandMark';

export const PendingActivationPage: React.FC = () => {
  const {
    firebaseUser,
    profileState,
    needsLegacyMigration,
    claimStatus,
    claimError,
    pendingAdminInvite,
    acceptAdminInviteByToken,
    retryAccountClaim,
    runLegacyMigration,
    signOut,
    language,
    t,
  } = useApp();
  const [copied, setCopied] = useState(false);
  const [checking, setChecking] = useState(false);
  const [acceptingAdmin, setAcceptingAdmin] = useState(false);
  const [adminAcceptErr, setAdminAcceptErr] = useState('');
  const [showUid, setShowUid] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [migrationMsg, setMigrationMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const uid = firebaseUser?.uid || '';
  const email = firebaseUser?.email || '';
  const isDeactivated = profileState === 'deactivated';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(uid);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleRetry = async () => {
    setChecking(true);
    try {
      await retryAccountClaim();
    } finally {
      setChecking(false);
    }
  };

  const handleAcceptAdminInvite = async () => {
    if (!pendingAdminInvite) return;
    setAcceptingAdmin(true);
    setAdminAcceptErr('');
    try {
      await acceptAdminInviteByToken(pendingAdminInvite.token);
    } catch (err) {
      setAdminAcceptErr(
        err instanceof Error ? err.message : 'Unable to accept administrator invitation.'
      );
    } finally {
      setAcceptingAdmin(false);
    }
  };

  const handleDownloadBackup = async () => {
    setExporting(true);
    setMigrationMsg(null);
    try {
      const bundle = await fetchLegacyDataBundle();
      const json = JSON.stringify(bundle, null, 2);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `spi-legacy-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setMigrationMsg({
        type: 'ok',
        text: `Backup downloaded (${bundle.users.length} users, ${bundle.attendance.length} attendance, ${bundle.tasks.length} tasks).`,
      });
    } catch (err) {
      setMigrationMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to export backup JSON.',
      });
    } finally {
      setExporting(false);
    }
  };

  const handleMigrate = async () => {
    setMigrating(true);
    setMigrationMsg(null);
    try {
      const res = await runLegacyMigration();
      setMigrationMsg({
        type: 'ok',
        text: `Workspace "${res.businessId}" migrated (${res.migratedCounts.workers} workers, ${res.migratedCounts.attendance} attendance, ${res.migratedCounts.tasks} tasks). Opening dashboard...`,
      });
    } catch (err) {
      setMigrationMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Migration failed. Legacy data was not modified.',
      });
    } finally {
      setMigrating(false);
    }
  };

  if (needsLegacyMigration) {
    return (
      <div className="min-h-screen bg-[#F4F6F8] flex items-center justify-center p-5">
        <div className="w-full max-w-lg bg-white border border-[#E2E6EC] rounded-2xl p-6 sm:p-8">
          <div className="flex items-center gap-3 pb-4 border-b border-[#E2E6EC]">
            <BrandMark size={44} />
            <div>
              <h1 className="font-display text-xl font-bold text-[#182026]">
                Upgrade Existing Workspace
              </h1>
              <p className="text-xs text-[#52606D]">
                Non-destructive migration to isolated multi-tenant workspace
              </p>
            </div>
          </div>

          <div className="mt-5 p-4 rounded-xl bg-[#F0F5F9] border border-[#B9CFE1] text-sm text-[#1E4E79] space-y-2">
            <div className="flex items-center gap-2 font-semibold">
              <Database className="w-4 h-4 shrink-0" />
              <span>Legacy business records detected</span>
            </div>
            <p className="text-xs leading-relaxed text-[#334E68]">
              Your existing records (workers, invites, attendance, tasks, voice notes, notifications, announcements, and audit logs) will be safely <strong>copied</strong> into your new isolated workspace. Original legacy collections are kept read-only and never deleted.
            </p>
          </div>

          {migrationMsg && (
            <div
              role="status"
              className={`mt-4 p-3 rounded-lg border text-xs flex items-start gap-2 ${
                migrationMsg.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-[#15803D]'
                  : 'bg-red-50 border-red-200 text-[#B91C1C]'
              }`}
            >
              {migrationMsg.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{migrationMsg.text}</span>
            </div>
          )}

          <div className="mt-6 space-y-3">
            <button
              type="button"
              disabled={exporting || migrating}
              onClick={() => void handleDownloadBackup()}
              className="w-full min-h-[46px] px-4 rounded-lg border border-[#1E4E79] bg-white text-[#1E4E79] text-sm font-semibold hover:bg-[#F0F5F9] flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <Download className="w-4 h-4" />
              <span>{exporting ? 'Preparing backup...' : 'Step 1: Download Backup JSON'}</span>
            </button>

            <button
              type="button"
              disabled={migrating || exporting}
              onClick={() => void handleMigrate()}
              className="w-full min-h-[48px] px-4 rounded-lg bg-[#1E4E79] text-white text-sm font-semibold hover:bg-[#163B5C] flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <ArrowRight className="w-4 h-4" />
              <span>
                {migrating ? 'Migrating workspace...' : 'Step 2: Migrate SRI PERIYANAYAGI INDUSTRIES'}
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => void signOut()}
            className="mt-5 w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-lg border border-[#E2E6EC] text-sm font-medium text-[#52606D] hover:bg-[#F4F6F8]"
          >
            <LogOut className="w-4 h-4" />
            <span>{t('logout')}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F6F8] flex items-center justify-center p-5">
      <div className="w-full max-w-md bg-white border border-[#E2E6EC] rounded-2xl p-6 sm:p-8 text-center">
        <div className="flex justify-center mb-4">
          <BrandMark size={44} />
        </div>
        <div className="mx-auto mb-3 w-11 h-11 rounded-lg bg-[#FFF7ED] text-[#C2410C] flex items-center justify-center">
          <ShieldAlert className="w-5 h-5" aria-hidden="true" />
        </div>
        <h1 className="font-display text-xl font-bold text-[#182026]">
          {isDeactivated
            ? language === 'ta'
              ? 'உங்கள் கணக்கு நிறுத்தப்பட்டுள்ளது'
              : 'Account Deactivated'
            : language === 'ta'
              ? 'வணிக இணைப்பு இல்லை'
              : 'Not Linked to a Business Yet'}
        </h1>
        <p className="mt-2 text-sm text-[#52606D] leading-relaxed">
          {isDeactivated
            ? language === 'ta'
              ? 'இந்தக் கணக்கு தற்காலிகமாக நிறுத்தப்பட்டுள்ளது. உங்கள் வணிக உரிமையாளரைத் தொடர்பு கொள்ளவும்.'
              : 'Your account is currently inactive. Contact your business owner to restore workspace access.'
            : language === 'ta'
              ? 'நீங்கள் ஒரு பணியாளராக இருந்தால் உரிமையாளர் உங்கள் மின்னஞ்சலைச் சேர்க்கும் வரை காத்திருக்கவும். அல்லது புதிய வணிகக் கணக்கை உருவாக்கலாம்.'
              : 'If you are a worker, ask your business owner to add this exact email under Workers. If you own a business, create your own independent workspace below.'}
        </p>

        {!isDeactivated && email && (
          <div className="mt-4 p-3 rounded-lg bg-[#F4F6F8] border border-[#E2E6EC] text-left">
            <p className="text-xs font-medium text-[#52606D]">
              {language === 'ta' ? 'உள்நுழைந்த மின்னஞ்சல்' : 'Signed-in email'}
            </p>
            <p className="mt-0.5 font-mono text-xs text-[#182026] break-all">{email}</p>
            {!firebaseUser?.emailVerified && (
              <p className="mt-1.5 text-xs text-[#C2410C]">
                {language === 'ta'
                  ? 'இந்த மின்னஞ்சல் உறுதிப்படுத்தப்படவில்லை. பணியாளர் அழைப்பைப் பெற Google மூலம் உள்நுழையவும்.'
                  : 'Email is not verified. Use "Sign in with Google" to automatically activate a worker invite.'}
              </p>
            )}
          </div>
        )}

        {!isDeactivated && claimError && (
          <div
            role="alert"
            className={`mt-3 p-3 rounded-lg border text-left text-xs flex items-start gap-2 ${
              claimStatus === 'error'
                ? 'bg-red-50 border-red-200 text-[#B91C1C]'
                : 'bg-amber-50 border-amber-200 text-[#9A3412]'
            }`}
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{claimError}</span>
          </div>
        )}

        {!isDeactivated && pendingAdminInvite && (
          <div className="mt-4 p-4 rounded-xl bg-[#F0F5F9] border border-[#1E4E79]/30 text-left space-y-3">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-5 h-5 text-[#1E4E79] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#182026]">
                  You’ve been invited as Business Admin
                </p>
                <p className="text-xs text-[#334E68] mt-0.5">
                  Workspace: <strong>{pendingAdminInvite.businessName}</strong>
                </p>
              </div>
            </div>
            {adminAcceptErr && (
              <div role="alert" className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-[#B91C1C]">
                {adminAcceptErr}
              </div>
            )}
            <button
              type="button"
              disabled={acceptingAdmin}
              onClick={() => void handleAcceptAdminInvite()}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#1E4E79] text-white text-sm font-semibold hover:bg-[#163B5C] disabled:opacity-60"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{acceptingAdmin ? 'Joining workspace...' : 'Accept & Open Dashboard'}</span>
            </button>
          </div>
        )}

        {!isDeactivated && (
          <div className="mt-5 space-y-2.5">
            <Link
              to="/register"
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#1E4E79] text-white text-sm font-semibold hover:bg-[#163B5C] transition-colors"
            >
              <Building2 className="w-4 h-4" aria-hidden="true" />
              <span>{t('createBusinessAccount')}</span>
            </Link>

            <button
              type="button"
              disabled={checking}
              onClick={() => void handleRetry()}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg border border-[#1E4E79] bg-white text-[#1E4E79] text-sm font-semibold hover:bg-[#F0F5F9] transition-colors disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>
                {checking
                  ? t('loading')
                  : language === 'ta'
                    ? 'பணியாளர் அனுமதியைச் சரிபார்க்கவும்'
                    : 'Check Worker Invite Again'}
              </span>
            </button>
          </div>
        )}

        {!isDeactivated && uid && (
          <div className="mt-4 text-left">
            <button
              type="button"
              onClick={() => setShowUid((prev) => !prev)}
              className="text-xs font-medium text-[#52606D] hover:text-[#1E4E79] underline"
            >
              {showUid ? 'Hide Account UID' : 'Need manual linking? Show Account UID'}
            </button>
            {showUid && (
              <div className="mt-2 p-3 rounded-lg bg-[#F4F6F8] border border-[#E2E6EC]">
                <p className="text-[11px] font-medium text-[#52606D] mb-1">
                  {language === 'ta' ? 'கணக்கு குறியீடு (Account UID)' : 'Account UID'}
                </p>
                <div className="flex items-center justify-between gap-2">
                  <code className="font-mono text-xs text-[#182026] break-all">{uid}</code>
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="min-h-[34px] px-2.5 rounded-md border border-[#CBD2D9] bg-white text-xs font-medium text-[#182026] inline-flex items-center gap-1 shrink-0 hover:bg-[#F0F5F9]"
                  >
                    {copied ? (
                      <Check className="w-3.5 h-3.5 text-[#15803D]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => void signOut()}
          className="mt-5 w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg border border-[#CBD2D9] bg-white text-sm font-medium text-[#182026] hover:bg-[#F4F6F8] transition-colors"
        >
          <LogOut className="w-4 h-4" aria-hidden="true" />
          <span>{t('logout')}</span>
        </button>
      </div>
    </div>
  );
};
