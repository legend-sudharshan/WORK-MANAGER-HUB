import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { signInWithPopup } from 'firebase/auth';
import {
  ArrowLeft,
  Building2,
  User as UserIcon,
  AlertCircle,
  Eye,
  EyeOff,
  CheckCircle2,
} from 'lucide-react';
import { auth, googleProvider } from '../firebase/config';
import { useApp } from '../contexts/AppContext';
import { registerBusinessWorkspace } from '../firebase/firestoreService';
import { BUSINESS_CATEGORIES, type BusinessCategory } from '../types/models';
import { BrandMark } from '../components/common/BrandMark';
import { LanguageToggle } from '../components/common/LanguageToggle';
import { OfflineBanner } from '../components/common/OfflineBanner';
import { isSafeHttpUrl } from '../utils/workforce';

export const RegisterBusinessPage: React.FC = () => {
  const { firebaseUser, language, t, completeBusinessRegistration, signOut } = useApp();
  const navigate = useNavigate();

  const [ownerName, setOwnerName] = useState(firebaseUser?.displayName || '');
  const [ownerEmail, setOwnerEmail] = useState(firebaseUser?.email || '');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [businessName, setBusinessName] = useState('');
  const [category, setCategory] = useState<BusinessCategory>('Steel Fabrication');
  const [address, setAddress] = useState('');
  const [businessPhone, setBusinessPhone] = useState('');
  const [logoUrl, setLogoUrl] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [successInfo, setSuccessInfo] = useState('');

  const isExistingUser = Boolean(firebaseUser);

  const handleGoogleContinue = async () => {
    setError('');
    setBusy(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred.user.displayName && !ownerName) setOwnerName(cred.user.displayName);
      if (cred.user.email) setOwnerEmail(cred.user.email);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        setError(
          language === 'ta'
            ? 'Google உள்நுழைவு சாளரம் மூடப்பட்டது.'
            : 'Google sign-in window was closed. Please try again.'
        );
      } else {
        setError(
          language === 'ta'
            ? 'Google மூலம் இணைக்க முடியவில்லை.'
            : `Unable to sign in with Google (${code || 'error'}).`
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessInfo('');

    if (!isExistingUser && password !== confirmPassword) {
      setError(
        language === 'ta'
          ? 'கடவுச்சொற்கள் பொருந்தவில்லை.'
          : 'Passwords do not match. Please re-enter them.'
      );
      return;
    }

    if (logoUrl.trim() && !isSafeHttpUrl(logoUrl.trim())) {
      setError('Logo URL must start with http:// or https://.');
      return;
    }

    setBusy(true);
    try {
      const result = await registerBusinessWorkspace({
        ownerName,
        ownerEmail: firebaseUser?.email || ownerEmail,
        ownerPhone,
        password: isExistingUser ? undefined : password,
        businessName,
        category,
        address,
        businessPhone: businessPhone || ownerPhone,
        logoUrl: logoUrl.trim(),
        language,
        existingUserUid: firebaseUser?.uid,
        authMode: isExistingUser ? 'google' : 'password',
      });

      completeBusinessRegistration(result.business, result.profile);
      if (result.verificationSent) {
        setSuccessInfo('Workspace created! Check your email inbox to verify your address.');
      }
      navigate('/owner', { replace: true });
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setError(
          'Email/Password registration is not yet enabled in Firebase Console (Authentication → Sign-in method). Click "Continue with Google" above to create your business workspace right now.'
        );
      } else if (code === 'auth/email-already-in-use') {
        setError(
          'An account with this email already exists. Go to Owner Login to sign in instead.'
        );
      } else if (code === 'auth/weak-password') {
        setError('Please choose a stronger password (at least 6 characters).');
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Could not create your business workspace. Please try again.'
        );
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F6F8]">
      <OfflineBanner />

      <header className="bg-white border-b border-[#E2E6EC] px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg text-sm font-medium text-[#52606D] hover:bg-[#F0F5F9] hover:text-[#182026]"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">{t('ownerLogin')}</span>
          </Link>
          <div className="h-5 w-px bg-[#E2E6EC] hidden sm:block" />
          <div className="flex items-center gap-2 min-w-0">
            <BrandMark size={30} />
            <span className="font-display text-sm font-bold text-[#182026] truncate">
              {t('brandName')}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <LanguageToggle />
          {isExistingUser && (
            <button
              type="button"
              onClick={() => void signOut()}
              className="min-h-[38px] px-3 rounded-lg border border-[#E2E6EC] text-xs font-medium text-[#52606D] hover:text-[#B91C1C]"
            >
              {t('logout')}
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto p-4 sm:p-8">
        <div className="bg-white border border-[#E2E6EC] rounded-2xl p-5 sm:p-8">
          <div className="flex items-start gap-4 pb-6 border-b border-[#E2E6EC]">
            <BrandMark size={48} logoUrl={logoUrl.trim() && isSafeHttpUrl(logoUrl.trim()) ? logoUrl.trim() : undefined} />
            <div className="min-w-0">
              <h1 className="font-display text-2xl font-bold text-[#182026] tracking-tight">
                {t('createBusinessHeading')}
              </h1>
              <p className="mt-1 text-sm text-[#52606D]">{t('createBusinessSub')}</p>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="mt-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-[#B91C1C] flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {successInfo && (
            <div
              role="status"
              className="mt-5 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-[#15803D] flex items-start gap-2.5"
            >
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{successInfo}</span>
            </div>
          )}

          {!isExistingUser ? (
            <div className="mt-6">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGoogleContinue()}
                className="w-full min-h-[46px] px-4 rounded-lg border border-[#1E4E79] bg-[#F0F5F9] text-[#1E4E79] text-sm font-semibold hover:bg-[#E2ECF4] transition-colors flex items-center justify-center gap-2.5 disabled:opacity-60"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z"
                  />
                </svg>
                <span>
                  {language === 'ta'
                    ? 'Google கணக்குடன் தொடரவும் (பரிந்துரைக்கப்படுகிறது)'
                    : 'Continue with Google (Recommended)'}
                </span>
              </button>
              <div className="relative my-5">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-[#E2E6EC]" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-white px-3 text-[#52606D]">
                    {language === 'ta'
                      ? 'அல்லது மின்னஞ்சல் & கடவுச்சொல் மூலம் பதிவு செய்க'
                      : 'Or register with Email & Password'}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-5 p-3.5 rounded-lg bg-[#F0F5F9] border border-[#B9CFE1] text-sm text-[#1E4E79] flex flex-wrap items-center justify-between gap-2">
              <span>
                Signed in as <strong>{firebaseUser?.email}</strong>
              </span>
              <span className="text-xs font-medium">Ready to create workspace</span>
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-7">
            {/* Owner Information */}
            <section className="space-y-4">
              <h2 className="font-display text-base font-bold text-[#182026] flex items-center gap-2">
                <UserIcon className="w-4 h-4 text-[#1E4E79]" />
                <span>{language === 'ta' ? 'உரிமையாளர் விவரங்கள்' : 'Owner Information'}</span>
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="reg-owner-name" className="block text-xs font-semibold text-[#52606D] mb-1">
                    Full Name *
                  </label>
                  <input
                    id="reg-owner-name"
                    required
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    placeholder="Your full name"
                    className="w-full min-h-[44px] px-3.5 rounded-lg border border-[#CBD2D9] text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="reg-owner-phone" className="block text-xs font-semibold text-[#52606D] mb-1">
                    Phone Number *
                  </label>
                  <input
                    id="reg-owner-phone"
                    type="tel"
                    required
                    value={ownerPhone}
                    onChange={(e) => setOwnerPhone(e.target.value)}
                    placeholder="e.g. 9876543210"
                    className="w-full min-h-[44px] px-3.5 rounded-lg border border-[#CBD2D9] font-mono text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="reg-owner-email" className="block text-xs font-semibold text-[#52606D] mb-1">
                    Email Address *
                  </label>
                  <input
                    id="reg-owner-email"
                    type="email"
                    required
                    disabled={isExistingUser}
                    value={isExistingUser ? firebaseUser?.email || '' : ownerEmail}
                    onChange={(e) => setOwnerEmail(e.target.value)}
                    placeholder="owner@yourbusiness.com"
                    className="w-full min-h-[44px] px-3.5 rounded-lg border border-[#CBD2D9] text-sm disabled:bg-[#F4F6F8]"
                  />
                </div>
                {!isExistingUser && (
                  <>
                    <div>
                      <label htmlFor="reg-pwd" className="block text-xs font-semibold text-[#52606D] mb-1">
                        Password *
                      </label>
                      <div className="relative">
                        <input
                          id="reg-pwd"
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Min 6 characters"
                          className="w-full min-h-[44px] pl-3.5 pr-11 rounded-lg border border-[#CBD2D9] text-sm"
                        />
                        <button
                          type="button"
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          onClick={() => setShowPassword((prev) => !prev)}
                          className="absolute right-0 top-0 h-[44px] w-[44px] flex items-center justify-center text-[#52606D]"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                    <div>
                      <label htmlFor="reg-pwd2" className="block text-xs font-semibold text-[#52606D] mb-1">
                        Confirm Password *
                      </label>
                      <input
                        id="reg-pwd2"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter password"
                        className="w-full min-h-[44px] px-3.5 rounded-lg border border-[#CBD2D9] text-sm"
                      />
                    </div>
                  </>
                )}
              </div>
            </section>

            {/* Business Information */}
            <section className="space-y-4 pt-6 border-t border-[#E2E6EC]">
              <h2 className="font-display text-base font-bold text-[#182026] flex items-center gap-2">
                <Building2 className="w-4 h-4 text-[#1E4E79]" />
                <span>{language === 'ta' ? 'வணிக விவரங்கள்' : 'Business Information'}</span>
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="reg-biz-name" className="block text-xs font-semibold text-[#52606D] mb-1">
                    Business Name *
                  </label>
                  <input
                    id="reg-biz-name"
                    required
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="e.g. ABC Fabrication"
                    className="w-full min-h-[44px] px-3.5 rounded-lg border border-[#CBD2D9] text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="reg-biz-cat" className="block text-xs font-semibold text-[#52606D] mb-1">
                    Business Category *
                  </label>
                  <select
                    id="reg-biz-cat"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as BusinessCategory)}
                    className="w-full min-h-[44px] px-3.5 rounded-lg border border-[#CBD2D9] bg-white text-sm"
                  >
                    {BUSINESS_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="reg-biz-addr" className="block text-xs font-semibold text-[#52606D] mb-1">
                    Business Address *
                  </label>
                  <input
                    id="reg-biz-addr"
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Street, area, city"
                    className="w-full min-h-[44px] px-3.5 rounded-lg border border-[#CBD2D9] text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="reg-biz-phone" className="block text-xs font-semibold text-[#52606D] mb-1">
                    Business Phone Number *
                  </label>
                  <input
                    id="reg-biz-phone"
                    type="tel"
                    required
                    value={businessPhone}
                    onChange={(e) => setBusinessPhone(e.target.value)}
                    placeholder="Workshop contact number"
                    className="w-full min-h-[44px] px-3.5 rounded-lg border border-[#CBD2D9] font-mono text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="reg-biz-logo" className="block text-xs font-semibold text-[#52606D] mb-1">
                    Business Logo URL (optional)
                  </label>
                  <input
                    id="reg-biz-logo"
                    type="url"
                    value={logoUrl}
                    onChange={(e) => setLogoUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full min-h-[44px] px-3.5 rounded-lg border border-[#CBD2D9] text-sm"
                  />
                </div>
              </div>
            </section>

            <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <p className="text-xs text-[#52606D]">
                Your workspace will be completely private and isolated from all other businesses.
              </p>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[48px] px-6 rounded-lg bg-[#1E4E79] text-white text-sm font-semibold hover:bg-[#163B5C] transition-colors whitespace-nowrap disabled:opacity-60"
              >
                {busy
                  ? t('loading')
                  : language === 'ta'
                    ? 'வணிகக் கணக்கை உருவாக்கு'
                    : 'Create Business Workspace'}
              </button>
            </div>
          </form>

          <p className="mt-6 pt-5 border-t border-[#E2E6EC] text-xs text-center text-[#52606D]">
            Already have a business account?{' '}
            <Link to="/login" className="font-semibold text-[#1E4E79] hover:underline">
              {t('ownerLogin')}
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
};
