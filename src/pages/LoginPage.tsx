import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  signInWithEmailAndPassword,
  signInWithPopup,
  sendPasswordResetEmail,
} from 'firebase/auth';
import {
  ShieldCheck,
  HardHat,
  Building2,
  HelpCircle,
  X,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  Clock,
  Users,
  BarChart3,
} from 'lucide-react';
import { auth, googleProvider } from '../firebase/config';
import { useApp } from '../contexts/AppContext';
import { normalizeWorkerIdToEmail } from '../utils/workforce';
import { BrandMark } from '../components/common/BrandMark';
import { LanguageToggle } from '../components/common/LanguageToggle';
import { PWAInstallButton } from '../components/common/PWAInstallButton';
import { OfflineBanner } from '../components/common/OfflineBanner';

const HERO_IMAGE = '/src/assets/images/hero_steel_fabrication_1798046508047.jpg';

export const LoginPage: React.FC = () => {
  const { t, language } = useApp();
  const [portalTab, setPortalTab] = useState<'worker' | 'owner'>('owner');
  const [identifier, setIdentifier] = useState('');
  const [workspaceCode, setWorkspaceCode] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [imageError, setImageError] = useState(false);

  // Recovery modal state
  const [showRecovery, setShowRecovery] = useState(false);
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [recoveryStatus, setRecoveryStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [recoveryMsg, setRecoveryMsg] = useState('');

  const handleGoogleSignIn = async () => {
    setError('');
    setBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        setError(
          language === 'ta'
            ? 'Google உள்நுழைவு சாளரம் மூடப்பட்டது.'
            : 'Sign-in window was closed. Please try again.'
        );
      } else {
        setError(
          language === 'ta'
            ? 'Google மூலம் உள்நுழைய முடியவில்லை. மீண்டும் முயற்சிக்கவும்.'
            : `Unable to sign in with Google (${code || 'error'}).`
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const trimmedId = identifier.trim();
    const trimmedPwd = password.trim();

    if (!trimmedId || !trimmedPwd) {
      setError(
        language === 'ta'
          ? 'பணியாளர் எண்/மின்னஞ்சல் மற்றும் கடவுச்சொல் அவசியம்.'
          : 'Please enter both your login ID/email and password.'
      );
      return;
    }

    setBusy(true);
    try {
      const email =
        portalTab === 'worker'
          ? normalizeWorkerIdToEmail(trimmedId, 'workers.local', workspaceCode.trim())
          : normalizeWorkerIdToEmail(trimmedId);
      await signInWithEmailAndPassword(auth, email, trimmedPwd);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setError(
          language === 'ta'
            ? 'கடவுச்சொல் உள்நுழைவு இன்னும் செயல்படுத்தப்படவில்லை. உரிமையாளரைத் தொடர்பு கொள்ளவும் அல்லது Google மூலம் உள்நுழையவும்.'
            : 'Password sign-in is not yet enabled in Firebase Console (Authentication → Sign-in method → Email/Password). Use Google Sign-In or contact your owner.'
        );
      } else if (
        code === 'auth/invalid-credential' ||
        code === 'auth/user-not-found' ||
        code === 'auth/wrong-password'
      ) {
        setError(
          trimmedId.includes('@')
            ? language === 'ta'
              ? 'தவறான மின்னஞ்சல் அல்லது கடவுச்சொல். உங்கள் உரிமையாளர் உங்கள் மின்னஞ்சலைச் சேர்த்திருந்தால் Google மூலம் உள்நுழையவும்.'
              : 'Invalid email or password. If your business owner added your email without a password, click "Sign in with Google" above using that same email.'
            : language === 'ta'
              ? 'தவறான பணியாளர் எண், வணிகக் குறியீடு அல்லது கடவுச்சொல்.'
              : 'Invalid Worker ID, workspace code, or password. Please check and try again.'
        );
      } else {
        setError(
          language === 'ta'
            ? 'உள்நுழைவதில் பிழை ஏற்பட்டது.'
            : `Sign-in failed (${code || 'network error'}).`
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSendReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recoveryEmail.trim() || !recoveryEmail.includes('@')) {
      setRecoveryStatus('error');
      setRecoveryMsg(
        language === 'ta'
          ? 'சரியான மின்னஞ்சல் முகவரியை உள்ளிடவும்.'
          : 'Please enter a valid registered email address.'
      );
      return;
    }
    setRecoveryStatus('sending');
    setRecoveryMsg('');
    try {
      await sendPasswordResetEmail(auth, recoveryEmail.trim());
      setRecoveryStatus('sent');
      setRecoveryMsg(
        language === 'ta'
          ? 'கடவுச்சொல் மீட்பு இணைப்பு உங்கள் மின்னஞ்சலுக்கு அனுப்பப்பட்டுள்ளது.'
          : 'Password reset link sent to your email address.'
      );
    } catch (err) {
      setRecoveryStatus('error');
      setRecoveryMsg(
        err instanceof Error
          ? err.message
          : 'Could not send reset email. Please contact your business owner for help.'
      );
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F6F8]">
      <OfflineBanner />

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* Left Platform Visual Panel (desktop) */}
        <div className="relative hidden lg:flex lg:col-span-6 xl:col-span-7 overflow-hidden bg-[#0F2940]">
          {!imageError ? (
            <img
              src={HERO_IMAGE}
              alt="Industrial workshop team managing daily operations"
              referrerPolicy="no-referrer"
              onError={() => setImageError(true)}
              className="absolute inset-0 w-full h-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-[#0F2940] via-[#1E4E79] to-[#245B8C]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-[#0F2940]/85 via-[#0F2940]/45 to-[#0F2940]/92" />

          <div className="relative z-10 flex flex-col justify-between p-10 xl:p-14 w-full text-white">
            <div className="flex items-center gap-3">
              <BrandMark size={44} />
              <div>
                <p className="font-display text-lg font-bold tracking-tight leading-tight">
                  {t('brandName')}
                </p>
                <p className="text-xs text-[#D4E3F0]">{t('brandSubtitle')}</p>
              </div>
            </div>

            <div className="max-w-lg">
              <h1
                className="font-display text-4xl xl:text-5xl font-bold tracking-tight leading-tight text-white"
                style={{ textWrap: 'balance' }}
              >
                {language === 'ta'
                  ? 'ஒவ்வொரு வணிகத்திற்கும் தனித்தனி பணியாளர் மேலாண்மை'
                  : 'Independent Workspaces for Every Growing Business'}
              </h1>
              <p className="mt-4 text-base text-[#E2ECF4] leading-relaxed">
                {language === 'ta'
                  ? 'வருகைப் பதிவு, குரல் குறிப்புடன் கூடிய பணி ஒதுக்கீடு மற்றும் மாத அறிக்கைகளை ஒரே பாதுகாப்பான தளத்தில் நிர்வகிக்கவும்.'
                  : 'Track attendance, assign daily jobs with voice instructions, and run clear reports inside your business’s private workspace.'}
              </p>

              <div className="mt-8 pt-6 border-t border-white/20 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-[#D4E3F0]">
                <span className="inline-flex items-center gap-2">
                  <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>IST Shift Tracking</span>
                </span>
                <span className="inline-flex items-center gap-2">
                  <Users className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Isolated Teams</span>
                </span>
                <span className="inline-flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Instant Reports</span>
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Sign-In Column */}
        <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-between p-5 sm:p-8 lg:p-12 bg-white lg:border-l border-[#E2E6EC]">
          {/* Top Utility Bar */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 lg:hidden min-w-0">
              <BrandMark size={36} />
              <div className="min-w-0">
                <p className="font-display text-sm font-bold text-[#182026] leading-tight truncate">
                  {t('brandName')}
                </p>
                <p className="text-xs text-[#52606D] truncate">{t('brandSubtitle')}</p>
              </div>
            </div>
            <div className="hidden lg:block text-xs text-[#52606D]">
              Multi-Business Workforce Platform
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <div className="hidden sm:block">
                <PWAInstallButton compact />
              </div>
              <LanguageToggle />
            </div>
          </div>

          {/* Sign-In Form */}
          <main className="w-full max-w-md mx-auto my-8 lg:my-auto">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#182026] tracking-tight">
              {t('loginHeading')}
            </h2>
            <p className="mt-1.5 text-sm text-[#52606D]">{t('loginSub')}</p>

            {/* Role Portal Selector */}
            <div
              role="tablist"
              aria-label="Portal selection"
              className="mt-6 grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F0F5F9] border border-[#E2E6EC]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={portalTab === 'owner'}
                onClick={() => {
                  setPortalTab('owner');
                  setError('');
                }}
                className={`flex items-center justify-center gap-1.5 min-h-[44px] min-w-0 px-2.5 sm:px-3 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                  portalTab === 'owner'
                    ? 'bg-white text-[#1E4E79] shadow-xs'
                    : 'text-[#52606D] hover:text-[#182026]'
                }`}
              >
                <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{t('ownerLogin')}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={portalTab === 'worker'}
                onClick={() => {
                  setPortalTab('worker');
                  setError('');
                }}
                className={`flex items-center justify-center gap-1.5 min-h-[44px] min-w-0 px-2.5 sm:px-3 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                  portalTab === 'worker'
                    ? 'bg-white text-[#1E4E79] shadow-xs'
                    : 'text-[#52606D] hover:text-[#182026]'
                }`}
              >
                <HardHat className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{t('workerLogin')}</span>
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-[#B91C1C]"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            {/* Primary Google Sign-In */}
            <div className="mt-6">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGoogleSignIn()}
                className="w-full min-h-[48px] px-4 py-3 rounded-lg bg-[#1E4E79] text-white text-sm font-semibold hover:bg-[#163B5C] transition-colors flex items-center justify-center gap-2.5 disabled:opacity-60"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z"
                  />
                </svg>
                <span>{busy ? t('loading') : t('signInGoogle')}</span>
              </button>
              <p className="mt-2 text-xs text-[#52606D] text-center">
                {portalTab === 'owner'
                  ? language === 'ta'
                    ? 'உங்கள் உரிமையாளர் Google கணக்கு மூலம் உள்நுழையவும்.'
                    : 'Sign in with your business owner Google account.'
                  : language === 'ta'
                    ? 'உரிமையாளர் சேர்த்த அதே மின்னஞ்சல் மூலம் Google-இல் உள்நுழையவும்.'
                    : 'Sign in with Google using the exact email your owner added.'}
              </p>
            </div>

            {/* Divider */}
            <div className="relative my-6">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-[#E2E6EC]" />
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="bg-white px-3 text-[#52606D]">
                  {portalTab === 'owner'
                    ? language === 'ta'
                      ? 'அல்லது மின்னஞ்சல் / கடவுச்சொல்'
                      : 'Or sign in with Email / Password'
                    : language === 'ta'
                      ? 'அல்லது பணியாளர் எண் / கடவுச்சொல்'
                      : 'Or sign in with Worker ID / Password'}
                </span>
              </div>
            </div>

            {/* Email / Worker ID + Password / PIN form */}
            <form onSubmit={(e) => void handleCredentialsSubmit(e)} className="space-y-4">
              {portalTab === 'worker' && (
                <div>
                  <label
                    htmlFor="login-workspace"
                    className="block text-sm font-medium text-[#182026] mb-1.5"
                  >
                    {t('workspaceCodeOptional')}
                  </label>
                  <input
                    id="login-workspace"
                    type="text"
                    placeholder="e.g. ABC (skip if using email)"
                    value={workspaceCode}
                    onChange={(e) => setWorkspaceCode(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-lg border border-[#CBD2D9] bg-white font-mono text-sm text-[#182026] placeholder:text-[#7B8794] focus:border-[#1E4E79]"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="login-identifier"
                  className="block text-sm font-medium text-[#182026] mb-1.5"
                >
                  {portalTab === 'owner'
                    ? language === 'ta'
                      ? 'மின்னஞ்சல் முகவரி'
                      : 'Email Address'
                    : t('workerIdOrEmail')}
                </label>
                <input
                  id="login-identifier"
                  type="text"
                  autoComplete="username"
                  placeholder={portalTab === 'worker' ? 'W01 or worker@email.com' : 'owner@business.com'}
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-lg border border-[#CBD2D9] bg-white text-sm text-[#182026] placeholder:text-[#7B8794] focus:border-[#1E4E79]"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-sm font-medium text-[#182026] mb-1.5"
                >
                  {t('passwordOrPin')}
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full min-h-[46px] pl-3.5 pr-11 rounded-lg border border-[#CBD2D9] bg-white text-sm text-[#182026] placeholder:text-[#7B8794] focus:border-[#1E4E79]"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-0 top-0 h-[46px] w-[46px] flex items-center justify-center text-[#52606D] hover:text-[#182026]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-lg border border-[#1E4E79] bg-white text-[#1E4E79] text-sm font-semibold hover:bg-[#F0F5F9] transition-colors disabled:opacity-60"
              >
                {t('signIn')}
              </button>
            </form>

            {/* Create Business Account CTA */}
            <div className="mt-6 pt-5 border-t border-[#E2E6EC]">
              <Link
                to="/register"
                className="w-full min-h-[46px] px-4 py-2.5 rounded-lg bg-[#F0F5F9] border border-[#B9CFE1] text-[#1E4E79] text-sm font-semibold hover:bg-[#E2ECF4] transition-colors flex items-center justify-center gap-2"
              >
                <Building2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{t('createBusinessAccount')}</span>
              </Link>
            </div>

            <div className="mt-4 flex flex-col items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowRecovery(true);
                  setRecoveryStatus('idle');
                  setRecoveryMsg('');
                }}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1E4E79] hover:underline"
              >
                <HelpCircle className="w-4 h-4" aria-hidden="true" />
                <span>{t('forgotPassword')}</span>
              </button>
              <div className="sm:hidden">
                <PWAInstallButton compact />
              </div>
            </div>
          </main>

          {/* Footer Platform Info */}
          <footer className="pt-6 border-t border-[#E2E6EC] text-xs text-[#52606D] flex flex-wrap items-center justify-between gap-2">
            <span>{t('brandName')} · IST</span>
            <span>Secure Multi-Tenant Workspaces</span>
          </footer>
        </div>
      </div>

      {/* Recovery Modal */}
      {showRecovery && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="recovery-title"
        >
          <div className="w-full max-w-md bg-white border border-[#E2E6EC] rounded-xl p-6">
            <div className="flex items-start justify-between gap-3">
              <h2 id="recovery-title" className="font-display text-lg font-semibold text-[#182026]">
                {language === 'ta' ? 'கணக்கு மீட்பு உதவி' : 'Account Recovery Help'}
              </h2>
              <button
                type="button"
                aria-label={t('close')}
                onClick={() => setShowRecovery(false)}
                className="min-h-[40px] min-w-[40px] -m-2 flex items-center justify-center rounded-lg text-[#52606D] hover:text-[#182026]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="mt-2 text-sm text-[#52606D]">
              {language === 'ta'
                ? 'உங்கள் மின்னஞ்சலுக்கு மீட்பு இணைப்பைப் பெற கீழே உள்ளிடவும். பணியாளர் எண் (Worker ID) பயன்படுத்துபவர்கள் உங்கள் வணிக உரிமையாளரைத் தொடர்பு கொள்ளவும்.'
                : 'Enter your registered email to receive a password reset link. If you log in with a Worker ID without an email inbox, contact your business owner to reset access.'}
            </p>

            <form onSubmit={(e) => void handleSendReset(e)} className="mt-4 space-y-3">
              <div>
                <label htmlFor="recovery-email" className="block text-sm font-medium text-[#182026] mb-1">
                  {language === 'ta' ? 'மின்னஞ்சல் முகவரி' : 'Email Address'}
                </label>
                <input
                  id="recovery-email"
                  type="email"
                  value={recoveryEmail}
                  onChange={(e) => setRecoveryEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full min-h-[44px] px-3.5 rounded-lg border border-[#CBD2D9] text-sm text-[#182026]"
                />
              </div>

              {recoveryStatus === 'sent' && (
                <div className="flex items-center gap-2 text-sm text-[#15803D]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{recoveryMsg}</span>
                </div>
              )}
              {recoveryStatus === 'error' && (
                <div className="flex items-center gap-2 text-sm text-[#B91C1C]">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{recoveryMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={recoveryStatus === 'sending'}
                className="w-full min-h-[44px] rounded-lg bg-[#1E4E79] text-white text-sm font-semibold hover:bg-[#163B5C] transition-colors disabled:opacity-60"
              >
                {recoveryStatus === 'sending'
                  ? t('loading')
                  : language === 'ta'
                    ? 'மீட்பு இணைப்பு அனுப்பு'
                    : 'Send Reset Email'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
