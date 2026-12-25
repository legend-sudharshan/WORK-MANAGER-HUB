import React, { createContext, useContext, useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { onAuthStateChanged, signOut as firebaseSignOut, type User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase/config';
import {
  claimAdminInvite,
  claimWorkerInviteForUser,
  fetchAdminInviteIndex,
  fetchBusinessProfile,
  fetchUserIndex,
  heartbeatUserSession,
  isLegacyAdminAccount,
  migrateLegacyBusinessToWorkspace,
  registerUserSession,
  revokeUserSession,
  updateUserLanguage,
  type ClaimInviteStatus,
} from '../firebase/firestoreService';
import {
  BUSINESS_DEFAULTS,
  businessProfileToSettings,
  type AdminInviteIndexEntry,
  type AdminPermissions,
  type BusinessProfile,
  type BusinessSettings,
  type Language,
  type UserProfile,
  type UserSessionRecord,
  type WorkerInvite,
} from '../types/models';
import { getTranslation, type TranslationKey } from '../i18n/translations';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import {
  hasAdminPermission,
  isAdminRole,
  isInviteExpired,
  isPrimaryOwnerRole,
  normalizeEmail,
} from '../utils/workforce';

export type ProfileState = 'loading' | 'ready' | 'missing' | 'deactivated';

interface AppContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  businessId: string | null;
  business: BusinessProfile | null;
  profile: UserProfile | null;
  profileState: ProfileState;
  isPrimaryOwner: boolean;
  isAdmin: boolean;
  hasPerm: (perm: keyof AdminPermissions) => boolean;
  currentSessionId: string | null;
  pendingAdminInvite: AdminInviteIndexEntry | null;
  needsLegacyMigration: boolean;
  claimStatus: ClaimInviteStatus | null;
  claimError: string;
  settings: BusinessSettings;
  language: Language;
  isOnline: boolean;
  setLanguage: (lang: Language) => void;
  t: (key: TranslationKey) => string;
  refreshSettings: () => Promise<void>;
  retryAccountClaim: () => Promise<void>;
  acceptAdminInviteByToken: (token: string) => Promise<{ businessId: string; profile: UserProfile }>;
  completeBusinessRegistration: (biz: BusinessProfile, member: UserProfile) => void;
  runLegacyMigration: () => Promise<{ businessId: string; migratedCounts: Record<string, number> }>;
  signOut: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

const LANG_STORAGE_KEY = 'wfh_lang_pref';
const SESSION_STORAGE_KEY = 'wfh_device_session_id';

function getOrCreateLocalSessionId(): string {
  try {
    const existing = localStorage.getItem(SESSION_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,128}$/.test(existing)) return existing;
    const next = `sess-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(SESSION_STORAGE_KEY, next);
    return next;
  } catch {
    return `sess-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function clearLocalSessionId(): void {
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

const FALLBACK_SETTINGS: BusinessSettings = {
  businessName: BUSINESS_DEFAULTS.businessName,
  businessType: BUSINESS_DEFAULTS.businessType,
  category: BUSINESS_DEFAULTS.category,
  address: BUSINESS_DEFAULTS.address,
  contactNumber: BUSINESS_DEFAULTS.contactNumber,
  logoUrl: BUSINESS_DEFAULTS.logoUrl,
  shiftStartIst: BUSINESS_DEFAULTS.shiftStartIst,
  shiftEndIst: BUSINESS_DEFAULTS.shiftEndIst,
  gracePeriodMinutes: BUSINESS_DEFAULTS.gracePeriodMinutes,
  standardWorkMinutes: BUSINESS_DEFAULTS.standardWorkMinutes,
  overtimeEnabled: BUSINESS_DEFAULTS.overtimeEnabled,
  weeklyHolidays: [...BUSINESS_DEFAULTS.weeklyHolidays],
  defaultTaskPriority: BUSINESS_DEFAULTS.defaultTaskPriority,
  defaultLanguage: BUSINESS_DEFAULTS.defaultLanguage,
  allowWorkerSelfCheckIn: BUSINESS_DEFAULTS.allowWorkerSelfCheckIn,
  lateArrivalAction: BUSINESS_DEFAULTS.lateArrivalAction,
  ownerUid: '',
};

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [businessId, setBusinessId] = useState<string | null>(null);
  const [business, setBusiness] = useState<BusinessProfile | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileState, setProfileState] = useState<ProfileState>('loading');
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [pendingAdminInvite, setPendingAdminInvite] = useState<AdminInviteIndexEntry | null>(null);
  const [needsLegacyMigration, setNeedsLegacyMigration] = useState(false);
  const [claimStatus, setClaimStatus] = useState<ClaimInviteStatus | null>(null);
  const [claimError, setClaimError] = useState('');
  const [settings, setSettings] = useState<BusinessSettings>(FALLBACK_SETTINGS);
  const [language, setLanguageState] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem(LANG_STORAGE_KEY);
      return saved === 'ta' ? 'ta' : 'en';
    } catch {
      return 'en';
    }
  });
  const isOnline = useOnlineStatus();
  const registeredSessionKeyRef = useRef<string>('');
  const signingOutRef = useRef(false);

  const isPrimaryOwner = useMemo(
    () => Boolean(profile && profile.active && isPrimaryOwnerRole(profile.role, profile.uid, business?.ownerUid)),
    [profile, business?.ownerUid]
  );

  const isAdmin = useMemo(
    () => Boolean(profile && profile.active && isAdminRole(profile.role)),
    [profile]
  );

  const hasPerm = useCallback(
    (perm: keyof AdminPermissions) => hasAdminPermission(profile, business?.ownerUid, perm),
    [profile, business?.ownerUid]
  );

  const applyBusiness = useCallback((biz: BusinessProfile | null) => {
    setBusiness(biz);
    if (biz) {
      setSettings(businessProfileToSettings(biz));
    } else {
      setSettings(FALLBACK_SETTINGS);
    }
  }, []);

  const refreshSettings = useCallback(async () => {
    if (!auth.currentUser || !businessId) return;
    try {
      const next = await fetchBusinessProfile(businessId);
      if (next) applyBusiness(next);
    } catch {
      // Keep current cached values when offline
    }
  }, [businessId, applyBusiness]);

  const completeBusinessRegistration = useCallback(
    (biz: BusinessProfile, member: UserProfile) => {
      setBusinessId(biz.businessId);
      applyBusiness(biz);
      setProfile(member);
      setPendingAdminInvite(null);
      setNeedsLegacyMigration(false);
      setClaimStatus('claimed');
      setClaimError('');
      setProfileState('ready');
    },
    [applyBusiness]
  );

  const acceptAdminInviteByToken = useCallback(async (token: string) => {
    const user = auth.currentUser;
    if (!user || !user.email) {
      throw new Error('Please sign in with Google using your invited email address first.');
    }
    const res = await claimAdminInvite(token, {
      uid: user.uid,
      email: user.email,
      emailVerified: user.emailVerified,
      displayName: user.displayName,
    });
    setPendingAdminInvite(null);
    setBusinessId(res.businessId);
    setProfile(res.profile);
    setClaimStatus('claimed');
    setClaimError('');
    setProfileState('ready');
    return res;
  }, []);

  const checkAdminInviteForUser = useCallback(async (user: User): Promise<boolean> => {
    const email = normalizeEmail(user.email);
    if (!email || !user.emailVerified) {
      setPendingAdminInvite(null);
      return false;
    }
    const inv = await fetchAdminInviteIndex(email);
    if (inv && !inv.claimed && !inv.revoked && !isInviteExpired(inv.expiresAtMs)) {
      setPendingAdminInvite(inv);
      return true;
    }
    setPendingAdminInvite(null);
    return false;
  }, []);

  const attemptInviteClaim = useCallback(async (user: User): Promise<boolean> => {
    const email = normalizeEmail(user.email);
    if (!email) {
      setClaimStatus('no_invite');
      setClaimError('');
      return false;
    }
    const result = await claimWorkerInviteForUser(user.uid, email, user.emailVerified);
    setClaimStatus(result.status);
    setClaimError(result.message || '');
    if (result.status === 'claimed' && result.profile && result.businessId) {
      setBusinessId(result.businessId);
      setProfile(result.profile);
      setPendingAdminInvite(null);
      setProfileState(result.profile.active ? 'ready' : 'deactivated');
      return true;
    }
    return false;
  }, []);

  const retryAccountClaim = useCallback(async () => {
    if (!firebaseUser) return;
    setProfileState('loading');
    setClaimError('');

    const idx = await fetchUserIndex(firebaseUser.uid).catch(() => null);
    if (idx?.businessId) {
      setBusinessId(idx.businessId);
      setNeedsLegacyMigration(false);
      setPendingAdminInvite(null);
      return;
    }

    const legacyAdmin = await isLegacyAdminAccount(firebaseUser.uid);
    if (legacyAdmin) {
      setNeedsLegacyMigration(true);
      setPendingAdminInvite(null);
      setProfileState('missing');
      return;
    }

    const hasAdminInv = await checkAdminInviteForUser(firebaseUser);
    if (hasAdminInv) {
      setProfile(null);
      setBusinessId(null);
      applyBusiness(null);
      setProfileState('missing');
      return;
    }

    const claimed = await attemptInviteClaim(firebaseUser);
    if (!claimed) {
      setProfile(null);
      setBusinessId(null);
      applyBusiness(null);
      setProfileState('missing');
    }
  }, [firebaseUser, attemptInviteClaim, checkAdminInviteForUser, applyBusiness]);

  const runLegacyMigration = useCallback(async () => {
    if (!firebaseUser) throw new Error('Please sign in first.');
    const result = await migrateLegacyBusinessToWorkspace(
      firebaseUser.uid,
      firebaseUser.email || '',
      firebaseUser.displayName || 'Owner / Admin'
    );
    setBusinessId(result.businessId);
    setNeedsLegacyMigration(false);
    setPendingAdminInvite(null);
    setClaimStatus('claimed');
    setClaimError('');
    return result;
  }, [firebaseUser]);

  const signOut = useCallback(async () => {
    if (signingOutRef.current) return;
    signingOutRef.current = true;
    try {
      const uid = auth.currentUser?.uid;
      const activeSess = currentSessionId;
      if (businessId && uid && activeSess) {
        await revokeUserSession(businessId, activeSess, uid).catch(() => undefined);
      }
      clearLocalSessionId();
      registeredSessionKeyRef.current = '';
      setCurrentSessionId(null);
      await firebaseSignOut(auth);
      setBusinessId(null);
      applyBusiness(null);
      setProfile(null);
      setFirebaseUser(null);
      setPendingAdminInvite(null);
      setNeedsLegacyMigration(false);
      setProfileState('missing');
      setClaimStatus(null);
      setClaimError('');
    } finally {
      signingOutRef.current = false;
    }
  }, [businessId, currentSessionId, applyBusiness]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setClaimStatus(null);
      setClaimError('');
      setNeedsLegacyMigration(false);
      setPendingAdminInvite(null);
      if (!user) {
        registeredSessionKeyRef.current = '';
        setCurrentSessionId(null);
        setBusinessId(null);
        applyBusiness(null);
        setProfile(null);
        setProfileState('missing');
        setAuthReady(true);
      } else {
        setProfileState('loading');
        setAuthReady(true);
      }
    });
    return unsub;
  }, [applyBusiness]);

  // Step 1: Resolve authenticated UID -> businessId via /userIndex/{uid} (or legacy/admin/worker invite)
  useEffect(() => {
    if (!firebaseUser) return;
    let active = true;

    const resolveTenant = async () => {
      try {
        const idx = await fetchUserIndex(firebaseUser.uid);
        if (!active) return;

        if (idx?.businessId) {
          setBusinessId(idx.businessId);
          setNeedsLegacyMigration(false);
          setPendingAdminInvite(null);
          if (!idx.active) {
            setProfileState('deactivated');
          }
          return;
        }

        const legacyAdmin = await isLegacyAdminAccount(firebaseUser.uid);
        if (!active) return;
        if (legacyAdmin) {
          setNeedsLegacyMigration(true);
          setBusinessId(null);
          applyBusiness(null);
          setProfile(null);
          setProfileState('missing');
          return;
        }

        // Check for a pending Business Admin invite before falling back to worker invite
        if (firebaseUser.email) {
          const hasAdminInv = await checkAdminInviteForUser(firebaseUser);
          if (!active) return;
          if (hasAdminInv) {
            setBusinessId(null);
            applyBusiness(null);
            setProfile(null);
            setProfileState('missing');
            return;
          }

          const claimed = await attemptInviteClaim(firebaseUser);
          if (!active) return;
          if (claimed) return;
        }

        setBusinessId(null);
        applyBusiness(null);
        setProfile(null);
        setProfileState('missing');
      } catch (err) {
        if (!active) return;
        console.error('Tenant resolution error:', err);
        setClaimStatus('error');
        setClaimError(err instanceof Error ? err.message : 'Unable to resolve workspace access.');
        setProfileState('missing');
      }
    };

    void resolveTenant();
    return () => {
      active = false;
    };
  }, [firebaseUser, attemptInviteClaim, checkAdminInviteForUser, applyBusiness]);

  // Step 2: Once businessId is known, subscribe live to business root + member profile
  useEffect(() => {
    if (!firebaseUser || !businessId) return;
    let active = true;

    const unsubBiz = onSnapshot(
      doc(db, 'businesses', businessId),
      (snap) => {
        if (!active) return;
        if (!snap.exists()) {
          applyBusiness(null);
          return;
        }
        const biz = snap.data() as BusinessProfile;
        applyBusiness(biz);
        if (!biz.active) {
          setProfileState('deactivated');
        }
      },
      (err) => {
        if (!active) return;
        console.error('Business snapshot error:', err.message);
      }
    );

    const unsubMember = onSnapshot(
      doc(db, 'businesses', businessId, 'members', firebaseUser.uid),
      (snap) => {
        if (!active) return;
        if (!snap.exists()) {
          setProfile(null);
          setProfileState('missing');
          return;
        }
        const data = snap.data() as UserProfile;
        setProfile(data);
        setClaimStatus('claimed');
        setClaimError('');
        if (data.language === 'en' || data.language === 'ta') {
          setLanguageState(data.language);
          try {
            localStorage.setItem(LANG_STORAGE_KEY, data.language);
          } catch {
            // ignore
          }
        }
        setProfileState(data.active ? 'ready' : 'deactivated');
      },
      (error) => {
        if (!active) return;
        try {
          handleFirestoreError(error, OperationType.GET, `businesses/${businessId}/members/${firebaseUser.uid}`);
        } catch {
          setClaimStatus('error');
          setClaimError('Unable to verify workspace membership.');
        }
        setProfileState('missing');
      }
    );

    return () => {
      active = false;
      unsubBiz();
      unsubMember();
    };
  }, [firebaseUser, businessId, applyBusiness]);

  // Step 3: Non-locking Multi-Device Session Registry + Live Revocation Watcher
  useEffect(() => {
    if (!firebaseUser || !businessId || profileState !== 'ready' || !profile?.active) return;

    const sessionId = getOrCreateLocalSessionId();
    setCurrentSessionId(sessionId);
    const key = `${businessId}:${firebaseUser.uid}:${sessionId}`;
    let active = true;

    if (registeredSessionKeyRef.current !== key) {
      registeredSessionKeyRef.current = key;
      void registerUserSession(
        businessId,
        {
          uid: firebaseUser.uid,
          name: profile.name || firebaseUser.displayName || 'User',
          email: profile.email || firebaseUser.email || '',
        },
        sessionId
      )
        .then((rec) => {
          if (!active) return;
          if (rec.revoked) {
            clearLocalSessionId();
            void signOut();
          }
        })
        .catch(() => {
          // Non-fatal offline/transient error — never lock user out on transient write errors
        });
    }

    const unsubSession = onSnapshot(
      doc(db, 'businesses', businessId, 'sessions', sessionId),
      (snap) => {
        if (!active || !snap.exists()) return;
        const data = snap.data() as UserSessionRecord;
        if (data.revoked) {
          clearLocalSessionId();
          void signOut();
        }
      },
      () => {
        // Ignore transient offline listener issues
      }
    );

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void heartbeatUserSession(businessId, sessionId);
      }
    }, 5 * 60 * 1000);

    return () => {
      active = false;
      unsubSession();
      window.clearInterval(interval);
    };
  }, [firebaseUser, businessId, profileState, profile?.active, profile?.name, profile?.email, signOut]);

  // Step 4: While a verified user waits for activation, watch /workerInviteIndex/{email} live
  useEffect(() => {
    if (!firebaseUser || profileState !== 'missing' || needsLegacyMigration || businessId || pendingAdminInvite) return;
    const normalizedEmail = normalizeEmail(firebaseUser.email);
    if (!firebaseUser.emailVerified || !normalizedEmail || !normalizedEmail.includes('@')) return;

    let active = true;
    const unsubInvite = onSnapshot(
      doc(db, 'workerInviteIndex', normalizedEmail),
      (snap) => {
        if (!active || !snap.exists()) return;
        const inv = snap.data() as WorkerInvite;
        if (!inv.claimed) {
          void attemptInviteClaim(firebaseUser);
        }
      },
      (err) => {
        if (!active) return;
        console.warn('Live invite watch skipped:', err.message);
      }
    );

    return () => {
      active = false;
      unsubInvite();
    };
  }, [firebaseUser, profileState, needsLegacyMigration, businessId, pendingAdminInvite, attemptInviteClaim]);

  const setLanguage = useCallback(
    (next: Language) => {
      setLanguageState(next);
      try {
        localStorage.setItem(LANG_STORAGE_KEY, next);
      } catch {
        // ignore
      }
      if (firebaseUser && businessId && profile && profile.active) {
        void updateUserLanguage(businessId, firebaseUser.uid, next).catch(() => {
          // Non-fatal offline
        });
      }
    },
    [firebaseUser, businessId, profile]
  );

  const t = useCallback((key: TranslationKey) => getTranslation(language, key), [language]);

  return (
    <AppContext.Provider
      value={{
        authReady,
        firebaseUser,
        businessId,
        business,
        profile,
        profileState,
        isPrimaryOwner,
        isAdmin,
        hasPerm,
        currentSessionId,
        pendingAdminInvite,
        needsLegacyMigration,
        claimStatus,
        claimError,
        settings,
        language,
        isOnline,
        setLanguage,
        t,
        refreshSettings,
        retryAccountClaim,
        acceptAdminInviteByToken,
        completeBusinessRegistration,
        runLegacyMigration,
        signOut,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
