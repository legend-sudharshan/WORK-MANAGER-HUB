import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  LogOut,
  Building2,
} from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../firebase/config';
import { useApp } from '../contexts/AppContext';
import { fetchAdminInviteByToken } from '../firebase/firestoreService';
import type { AdminInvite } from '../types/models';
import { validateAdminInviteAcceptance } from '../utils/workforce';
import { BrandMark } from '../components/common/BrandMark';

const PERMISSION_LABELS: Record<string, string> = {
  manageWorkers: 'Manage Workers',
  manageTasks: 'Assign & Approve Tasks',
  manageAttendance: 'Monitor & Correct Attendance',
  viewReports: 'View Reports & Export',
  manageSettings: 'Edit Business Settings',
  manageCompensation: 'View & Edit Wages / OT',
  viewAuditLogs: 'View Audit Activity Logs',
};

export const JoinAdminPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { firebaseUser, profileState, acceptAdminInviteByToken, signOut } = useApp();

  const token = (searchParams.get('token') || '').trim();
  const [invite, setInvite] = useState<AdminInvite | null>(null);
  const [loadingInvite, setLoadingInvite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (!token || !firebaseUser) {
      setInvite(null);
      return;
    }
    if (token.length < 24 || token.length > 96) {
      setError('This administrator invitation link is invalid or incomplete.');
      setInvite(null);
      return;
    }

    let active = true;
    setLoadingInvite(true);
    setError('');
    void fetchAdminInviteByToken(token)
      .then((data) => {
        if (!active) return;
        if (!data) {
          setError('Invitation not found, already deleted, or expired.');
          setInvite(null);
          return;
        }
        setInvite(data);
        const check = validateAdminInviteAcceptance(
          data,
          firebaseUser.email,
          firebaseUser.emailVerified
        );
        if (!check.ok) {
          setError(check.error);
        }
      })
      .catch(() => {
        if (!active) return;
        setError(
          'Unable to open this invitation with the signed-in account. Please sign in with Google using the exact email address invited by the primary owner.'
        );
      })
      .finally(() => {
        if (active) setLoadingInvite(false);
      });

    return () => {
      active = false;
    };
  }, [token, firebaseUser]);

  const handleGoogleSignIn = async () => {
    setBusy(true);
    setError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleAccept = async () => {
    if (!token) return;
    setBusy(true);
    setError('');
    try {
      const res = await acceptAdminInviteByToken(token);
      setSuccessMsg(`Welcome, ${res.profile.name}! Opening your business dashboard...`);
      setTimeout(() => {
        navigate('/owner', { replace: true });
      }, 600);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to accept administrator invitation.');
    } finally {
      setBusy(false);
    }
  };

  const canAccept =
    Boolean(firebaseUser && invite) &&
    validateAdminInviteAcceptance(invite, firebaseUser?.email, Boolean(firebaseUser?.emailVerified)).ok &&
    !successMsg;

  return (
    <div className="min-h-screen bg-[#F4F6F8] flex items-center justify-center p-5">
      <div className="w-full max-w-md bg-white border border-[#E2E6EC] rounded-2xl p-6 sm:p-8">
        <div className="flex items-center gap-3 pb-4 border-b border-[#E2E6EC]">
          <BrandMark size={42} />
          <div>
            <h1 className="font-display text-xl font-bold text-[#182026]">
              Business Admin Invitation
            </h1>
            <p className="text-xs text-[#52606D]">
              Join an existing business workspace with your own account
            </p>
          </div>
        </div>

        {!token ? (
          <div className="mt-5 space-y-4">
            <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-[#B91C1C] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Missing invitation token. Please open the complete link sent by your business owner.</span>
            </div>
            <Link
              to="/login"
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg border border-[#CBD2D9] text-sm font-medium text-[#182026] hover:bg-[#F4F6F8]"
            >
              Back to Sign In
            </Link>
          </div>
        ) : !firebaseUser ? (
          <div className="mt-5 space-y-4">
            <div className="p-4 rounded-xl bg-[#F0F5F9] border border-[#B9CFE1] text-sm text-[#1E4E79] space-y-1.5">
              <div className="flex items-center gap-2 font-semibold">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Sign in with your invited Google account</span>
              </div>
              <p className="text-xs text-[#334E68] leading-relaxed">
                Each administrator uses their own individual account. Never share a password or Google login. Sign in with the exact email address where you received this invite.
              </p>
            </div>

            {error && (
              <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-[#B91C1C] flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleGoogleSignIn()}
              className="w-full min-h-[46px] px-4 rounded-lg bg-[#1E4E79] text-white text-sm font-semibold hover:bg-[#163B5C] flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <span>{busy ? 'Signing in...' : 'Continue with Google'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <Link
              to="/login"
              className="block text-center text-xs font-medium text-[#52606D] hover:text-[#1E4E79]"
            >
              Return to login page
            </Link>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <div className="p-3 rounded-lg bg-[#F4F6F8] border border-[#E2E6EC] text-xs">
              <p className="text-[#52606D]">Signed in as</p>
              <p className="font-mono font-semibold text-[#182026] break-all mt-0.5">
                {firebaseUser.email || firebaseUser.uid}
              </p>
            </div>

            {profileState === 'ready' && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-[#9A3412] flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  This account is already linked to a business workspace. Sign out and use a separate account to accept this admin invitation.
                </span>
              </div>
            )}

            {loadingInvite && (
              <div className="py-4 text-center text-sm text-[#52606D]">
                Verifying invitation details...
              </div>
            )}

            {invite && (
              <div className="p-4 rounded-xl bg-[#F0F5F9] border border-[#B9CFE1] space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-bold text-[#1E4E79]">
                  <Building2 className="w-4 h-4 shrink-0" />
                  <span>{invite.businessName}</span>
                </div>
                <p className="text-xs text-[#334E68]">
                  Invited by <strong>{invite.invitedByName}</strong> as <strong>Business Admin</strong> for{' '}
                  <span className="font-mono">{invite.email}</span>.
                </p>
                <div className="pt-2 border-t border-[#CBDCEB]">
                  <p className="text-[11px] font-semibold text-[#1E4E79] mb-1.5">Granted Permissions</p>
                  <ul className="grid grid-cols-1 gap-1 text-xs text-[#334E68]">
                    {Object.entries(invite.permissions).map(([key, enabled]) => (
                      <li key={key} className="flex items-center gap-1.5">
                        <span className={enabled ? 'text-[#15803D] font-bold' : 'text-[#9AA5B1]'}>
                          {enabled ? '✓' : '—'}
                        </span>
                        <span className={enabled ? 'text-[#182026]' : 'text-[#7B8794]'}>
                          {PERMISSION_LABELS[key] || key}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {error && (
              <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-[#B91C1C] flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {successMsg && (
              <div role="status" className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-[#15803D] flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{successMsg}</span>
              </div>
            )}

            {canAccept && profileState !== 'ready' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleAccept()}
                className="w-full min-h-[46px] px-4 rounded-lg bg-[#1E4E79] text-white text-sm font-semibold hover:bg-[#163B5C] flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{busy ? 'Joining workspace...' : 'Accept Admin Invitation'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void signOut()}
              className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-lg border border-[#CBD2D9] text-sm font-medium text-[#52606D] hover:bg-[#F4F6F8]"
            >
              <LogOut className="w-4 h-4" />
              <span>Switch Account / Sign Out</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
