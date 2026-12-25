import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  writeBatch,
  increment,
  Timestamp,
  type QueryConstraint,
} from 'firebase/firestore';
import {
  createUserWithEmailAndPassword,
  signOut as firebaseSignOut,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
} from 'firebase/auth';
import { db, auth, getSecondaryAuth, OperationType, handleFirestoreError } from './config';
import {
  DEFAULT_WORKSPACE_SETTINGS,
  FULL_ADMIN_PERMISSIONS,
  businessProfileToSettings,
  type AdminInvite,
  type AdminInviteIndexEntry,
  type AdminPermissions,
  type Announcement,
  type AttendanceRecord,
  type AttendanceStatus,
  type AuditLog,
  type BusinessCategory,
  type BusinessProfile,
  type BusinessSettings,
  type BusinessWorkspaceSettings,
  type Designation,
  type Language,
  type NotificationItem,
  type NotificationType,
  type SavedReportRecord,
  type TaskPriority,
  type TaskStatus,
  type TaskVoiceNote,
  type UserIndexRecord,
  type UserProfile,
  type UserSessionRecord,
  type VoiceNoteKind,
  type WorkerCompensation,
  type WorkerInvite,
  type WorkTask,
  type WorkspaceDocument,
} from '../types/models';
import {
  calculateWorkingMinutes,
  evaluateLateArrival,
  getIstDateKey,
  istDateTimeToDate,
} from '../utils/istTime';
import {
  deriveWorkspaceCode,
  generateBusinessId,
  generateSecureInviteToken,
  isAdminRole,
  isRealEmailAddress,
  isSafeHttpUrl,
  normalizeEmail,
  normalizeWorkerIdToEmail,
  parseDeviceInfo,
  sanitizeId,
  validateAdminInviteAcceptance,
  validateBusinessRegistration,
} from '../utils/workforce';
import { sanitizeAudioMimeType, validateVoiceNotePayload } from '../utils/voiceNote';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`;
}

function clampStr(value: string, max: number): string {
  return value.trim().slice(0, max);
}

function bizCol(businessId: string, sub: string) {
  return collection(db, 'businesses', businessId, sub);
}

function bizDoc(businessId: string, sub: string, id: string) {
  return doc(db, 'businesses', businessId, sub, id);
}

// -----------------------------------------------------------------------------
// Tenant Routing & Business Registration
// -----------------------------------------------------------------------------

export async function fetchUserIndex(uid: string): Promise<UserIndexRecord | null> {
  try {
    const snap = await getDoc(doc(db, 'userIndex', uid));
    return snap.exists() ? (snap.data() as UserIndexRecord) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `userIndex/${uid}`);
  }
}

export async function fetchBusinessProfile(businessId: string): Promise<BusinessProfile | null> {
  try {
    const snap = await getDoc(doc(db, 'businesses', businessId));
    return snap.exists() ? (snap.data() as BusinessProfile) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `businesses/${businessId}`);
  }
}

export async function fetchBusinessSettings(businessId: string): Promise<BusinessSettings | null> {
  const biz = await fetchBusinessProfile(businessId);
  return biz ? businessProfileToSettings(biz) : null;
}

export interface RegisterBusinessInput {
  ownerName: string;
  ownerEmail: string;
  ownerPhone: string;
  password?: string;
  businessName: string;
  category: BusinessCategory;
  businessType?: string;
  address: string;
  businessPhone: string;
  logoUrl?: string;
  language?: Language;
  /** Pass when registering a business using an already-signed-in Firebase user (e.g. Google). */
  existingUserUid?: string;
  authMode?: 'google' | 'password';
  customBusinessId?: string;
}

export async function registerBusinessWorkspace(
  input: RegisterBusinessInput
): Promise<{ business: BusinessProfile; profile: UserProfile; verificationSent: boolean }> {
  const check = validateBusinessRegistration({
    ownerName: input.ownerName,
    ownerEmail: input.ownerEmail,
    ownerPhone: input.ownerPhone,
    password: input.password,
    requirePassword: !input.existingUserUid,
    businessName: input.businessName,
    address: input.address,
    businessPhone: input.businessPhone,
    logoUrl: input.logoUrl,
  });
  if (!check.ok) {
    throw new Error(check.error);
  }

  let uid = input.existingUserUid || '';
  let resolvedEmail = normalizeEmail(input.ownerEmail);
  let verificationSent = false;
  const authMode = input.authMode || (input.existingUserUid ? 'google' : 'password');

  if (!uid) {
    const cred = await createUserWithEmailAndPassword(
      auth,
      resolvedEmail,
      input.password!.trim()
    );
    await updateProfile(cred.user, { displayName: clampStr(input.ownerName, 100) });
    uid = cred.user.uid;
    resolvedEmail = normalizeEmail(cred.user.email || resolvedEmail);
    try {
      await sendEmailVerification(cred.user);
      verificationSent = true;
    } catch {
      // Non-fatal if verification email cannot send
    }
  }

  const businessId = input.customBusinessId
    ? sanitizeId(input.customBusinessId.toLowerCase()).slice(0, 64)
    : generateBusinessId(input.businessName);
  const wsCode = deriveWorkspaceCode(input.businessName);
  const ownerWorkerId = `${wsCode}-OWN1`.slice(0, 32);
  const today = getIstDateKey();

  const settingsPayload: BusinessWorkspaceSettings = {
    ...DEFAULT_WORKSPACE_SETTINGS,
    defaultLanguage: input.language || 'en',
  };

  const business: BusinessProfile = {
    businessId,
    businessName: clampStr(input.businessName, 120),
    category: input.category,
    businessType: clampStr(input.businessType || input.category, 160),
    address: clampStr(input.address, 240),
    phone: clampStr(input.businessPhone, 24),
    logoUrl: clampStr(input.logoUrl || '', 500),
    ownerUid: uid,
    active: true,
    settings: settingsPayload,
  };

  const profile: UserProfile = {
    uid,
    businessId,
    workerId: ownerWorkerId,
    name: clampStr(input.ownerName, 100),
    phone: clampStr(input.ownerPhone || input.businessPhone, 24),
    email: clampStr(resolvedEmail, 160),
    role: 'primary_owner',
    designation: 'Owner',
    active: true,
    joiningDate: today,
    photoUrl: '',
    language: input.language || 'en',
    mustChangePassword: false,
    authMode,
    invitedBy: null,
    permissions: FULL_ADMIN_PERMISSIONS,
  };

  try {
    // Atomic 3-document commit satisfies strict getAfter()/existsAfter() rules
    const batch = writeBatch(db);
    batch.set(doc(db, 'businesses', businessId), {
      ...business,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(bizDoc(businessId, 'members', uid), {
      ...profile,
      joinedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'userIndex', uid), {
      uid,
      businessId,
      role: 'primary_owner',
      workerId: ownerWorkerId,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { business, profile, verificationSent };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `businesses/${businessId}`);
  }
}

export async function fetchMemberProfile(
  businessId: string,
  uid: string
): Promise<UserProfile | null> {
  try {
    const snap = await getDoc(bizDoc(businessId, 'members', uid));
    return snap.exists() ? (snap.data() as UserProfile) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `businesses/${businessId}/members/${uid}`);
  }
}

export async function updateUserLanguage(
  businessId: string,
  uid: string,
  language: Language
): Promise<void> {
  try {
    await updateDoc(bizDoc(businessId, 'members', uid), {
      language,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/members/${uid}`);
  }
}

export async function updatePersonalProfile(
  businessId: string,
  uid: string,
  updates: { name: string; phone: string; photoUrl?: string }
): Promise<void> {
  if (updates.name.trim().length < 2) {
    throw new Error('Full name must be at least 2 characters.');
  }
  if (updates.photoUrl && !isSafeHttpUrl(updates.photoUrl)) {
    throw new Error('Profile photo URL must start with http:// or https://.');
  }
  try {
    await updateDoc(bizDoc(businessId, 'members', uid), {
      name: clampStr(updates.name, 100),
      phone: clampStr(updates.phone, 24),
      photoUrl: clampStr(updates.photoUrl || '', 500),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/members/${uid}`);
  }
}

export async function clearMustChangePassword(businessId: string, uid: string): Promise<void> {
  try {
    await updateDoc(bizDoc(businessId, 'members', uid), {
      mustChangePassword: false,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/members/${uid}`);
  }
}

// -----------------------------------------------------------------------------
// Business Settings & Customization
// -----------------------------------------------------------------------------

export async function saveBusinessSettings(
  businessId: string,
  settings: Omit<BusinessSettings, 'updatedAt'>,
  actor: { uid: string; name: string }
): Promise<void> {
  if (settings.businessName.trim().length < 2) {
    throw new Error('Business name must be at least 2 characters.');
  }
  if (settings.address.trim().length < 2) {
    throw new Error('Business address is required.');
  }
  if (settings.contactNumber.trim().length < 6) {
    throw new Error('Contact phone number must be at least 6 digits.');
  }
  if (settings.logoUrl && !isSafeHttpUrl(settings.logoUrl)) {
    throw new Error('Logo URL must start with http:// or https://.');
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'businesses', businessId), {
      businessName: clampStr(settings.businessName, 120),
      category: settings.category,
      businessType: clampStr(settings.businessType || settings.category, 160),
      address: clampStr(settings.address, 240),
      phone: clampStr(settings.contactNumber, 24),
      logoUrl: clampStr(settings.logoUrl || '', 500),
      settings: {
        shiftStartIst: settings.shiftStartIst,
        shiftEndIst: settings.shiftEndIst,
        gracePeriodMinutes: Math.max(0, Math.min(180, Number(settings.gracePeriodMinutes) || 0)),
        standardWorkMinutes: Math.max(60, Math.min(960, Number(settings.standardWorkMinutes) || 480)),
        overtimeEnabled: Boolean(settings.overtimeEnabled),
        weeklyHolidays: (settings.weeklyHolidays || []).slice(0, 7),
        defaultTaskPriority: settings.defaultTaskPriority || 'normal',
        defaultLanguage: settings.defaultLanguage || 'en',
        allowWorkerSelfCheckIn: Boolean(settings.allowWorkerSelfCheckIn),
        lateArrivalAction: settings.lateArrivalAction || 'flag',
      },
      updatedAt: serverTimestamp(),
    });

    const logId = makeId('log');
    batch.set(bizDoc(businessId, 'auditLogs', logId), {
      logId,
      businessId,
      actorUid: actor.uid,
      actorName: clampStr(actor.name, 100),
      action: 'UPDATE_SETTINGS',
      targetType: 'settings',
      targetId: businessId,
      reason: 'Business customization & shift rules updated',
      summary: `${clampStr(settings.businessName, 60)} · ${settings.shiftStartIst}-${settings.shiftEndIst} IST, grace ${settings.gracePeriodMinutes}m`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}`);
  }
}

// -----------------------------------------------------------------------------
// Worker Management (Business Owner Only)
// -----------------------------------------------------------------------------

export interface CreateWorkerInput {
  workerId: string;
  name: string;
  phone: string;
  designation: Designation;
  joiningDate: string;
  dailyWage: number;
  overtimeRateHourly: number;
  notes: string;
  email?: string;
  photoUrl?: string;
  initialPassword?: string;
  existingUid?: string;
}

export async function createWorkerAccount(
  businessId: string,
  businessName: string,
  input: CreateWorkerInput,
  actor: { uid: string; name: string },
  includeCompensation = true
): Promise<{ uid: string; authCreated: boolean; inviteReady: boolean; loginEmail: string; warning?: string }> {
  const safeWorkerId = sanitizeId(input.workerId.toUpperCase());
  if (safeWorkerId.length < 2) {
    throw new Error('Worker ID must be at least 2 letters/numbers (e.g. W01).');
  }
  if (input.name.trim().length < 2) {
    throw new Error('Full Name must be at least 2 characters.');
  }
  if (input.photoUrl && !isSafeHttpUrl(input.photoUrl)) {
    throw new Error('Profile photo URL must start with http:// or https://.');
  }

  const wsCode = deriveWorkspaceCode(businessName);
  let targetUid = input.existingUid ? sanitizeId(input.existingUid) : '';
  let authCreated = false;
  let warning: string | undefined;
  let authMode: 'google' | 'password' | 'pending_link' = targetUid ? 'google' : 'pending_link';
  const resolvedEmail = input.email?.trim()
    ? normalizeEmail(input.email)
    : normalizeWorkerIdToEmail(safeWorkerId, 'workers.local', wsCode);
  const isRealEmail = isRealEmailAddress(resolvedEmail);

  if (!targetUid && input.initialPassword && input.initialPassword.trim().length >= 6) {
    const secondaryAuth = getSecondaryAuth();
    try {
      const cred = await createUserWithEmailAndPassword(
        secondaryAuth,
        resolvedEmail,
        input.initialPassword.trim()
      );
      await updateProfile(cred.user, { displayName: clampStr(input.name, 100) });
      targetUid = cred.user.uid;
      authCreated = true;
      authMode = 'password';
    } catch (authErr) {
      const msg = authErr instanceof Error ? authErr.message : String(authErr);
      if (msg.includes('operation-not-allowed')) {
        warning = isRealEmail
          ? `Email/Password sign-in is not enabled in Firebase Console yet. ${input.name} can still sign in right now using Google Sign-In with ${resolvedEmail}.`
          : 'Email/Password sign-in is not yet enabled in Firebase Console. Enable Email/Password under Authentication → Sign-in method or add the worker’s Google email address.';
      } else if (msg.includes('email-already-in-use') && isRealEmail) {
        warning = `${resolvedEmail} already has a login account. Profile saved with an email invite so ${input.name} can sign in with Google using ${resolvedEmail}.`;
      } else {
        throw new Error(`Could not create login account: ${msg}`);
      }
    } finally {
      try {
        await firebaseSignOut(secondaryAuth);
      } catch {
        // ignore cleanup error
      }
    }
  }

  if (!targetUid) {
    targetUid = makeId('wkr');
  }

  const inviteReady = isRealEmail && !authCreated && !input.existingUid;

  try {
    let existingInviteExists = false;
    if (inviteReady) {
      try {
        const existingInviteSnap = await getDoc(doc(db, 'workerInviteIndex', resolvedEmail));
        if (existingInviteSnap.exists()) {
          const invData = existingInviteSnap.data() as WorkerInvite;
          if (invData.businessId && invData.businessId !== businessId) {
            throw new Error('This email address is already registered with another business workspace.');
          }
          existingInviteExists = true;
        }
      } catch (invErr) {
        if (invErr instanceof Error && invErr.message.includes('already registered with another business')) {
          throw invErr;
        }
        const msg = invErr instanceof Error ? invErr.message : String(invErr);
        if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
          throw new Error('This email address is already registered with another business workspace.');
        }
        throw invErr;
      }
    }

    const batch = writeBatch(db);
    batch.set(bizDoc(businessId, 'members', targetUid), {
      uid: targetUid,
      businessId,
      workerId: safeWorkerId,
      name: clampStr(input.name, 100),
      phone: clampStr(input.phone, 24),
      email: clampStr(resolvedEmail, 160),
      role: 'worker',
      designation: input.designation,
      active: true,
      joiningDate: input.joiningDate,
      photoUrl: clampStr(input.photoUrl || '', 500),
      language: 'en',
      mustChangePassword: authMode === 'password',
      authMode,
      joinedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Only write userIndex for real Auth UIDs so placeholder docs don't occupy index unnecessarily
    if (!targetUid.startsWith('wkr-')) {
      batch.set(doc(db, 'userIndex', targetUid), {
        uid: targetUid,
        businessId,
        role: 'worker',
        workerId: safeWorkerId,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (includeCompensation) {
      batch.set(bizDoc(businessId, 'workerCompensation', targetUid), {
        uid: targetUid,
        workerId: safeWorkerId,
        dailyWage: Math.max(0, Math.min(100000, Number(input.dailyWage) || 0)),
        overtimeRateHourly: Math.max(0, Math.min(20000, Number(input.overtimeRateHourly) || 0)),
        notes: clampStr(input.notes || '', 500),
        updatedBy: actor.uid,
        updatedAt: serverTimestamp(),
      });
    }

    if (inviteReady) {
      const inviteRef = doc(db, 'workerInviteIndex', resolvedEmail);
      const inviteFields = {
        businessId,
        placeholderUid: targetUid,
        workerId: safeWorkerId,
        name: clampStr(input.name, 100),
        phone: clampStr(input.phone, 24),
        designation: input.designation === 'Owner' ? 'Other' : input.designation,
        joiningDate: input.joiningDate,
        photoUrl: clampStr(input.photoUrl || '', 500),
        active: true,
        claimed: false,
        claimedByUid: null,
        updatedAt: serverTimestamp(),
      };
      if (existingInviteExists) {
        batch.update(inviteRef, inviteFields);
      } else {
        batch.set(inviteRef, {
          email: clampStr(resolvedEmail, 160),
          ...inviteFields,
          createdBy: actor.uid,
          createdAt: serverTimestamp(),
        });
      }
    }

    const logId = makeId('log');
    batch.set(bizDoc(businessId, 'auditLogs', logId), {
      logId,
      businessId,
      actorUid: actor.uid,
      actorName: clampStr(actor.name, 100),
      action: 'CREATE_WORKER',
      targetType: 'worker',
      targetId: targetUid,
      reason: 'Added new worker',
      summary: `Created ${safeWorkerId} (${clampStr(input.name, 60)}, ${input.designation})`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return { uid: targetUid, authCreated, inviteReady, loginEmail: resolvedEmail, warning };
  } catch (err) {
    if (err instanceof Error && err.message.includes('already registered with another business')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `businesses/${businessId}/members/${targetUid}`);
  }
}

export async function updateWorkerDetails(
  businessId: string,
  workerUid: string,
  updates: {
    workerId: string;
    name: string;
    phone: string;
    email?: string;
    previousEmail?: string;
    active?: boolean;
    designation: Designation;
    joiningDate: string;
    photoUrl?: string;
    dailyWage: number;
    overtimeRateHourly: number;
    notes: string;
  },
  actor: { uid: string; name: string },
  includeCompensation = true
): Promise<void> {
  if (updates.name.trim().length < 2) {
    throw new Error('Full Name must be at least 2 characters.');
  }
  if (updates.photoUrl && !isSafeHttpUrl(updates.photoUrl)) {
    throw new Error('Profile photo URL must start with http:// or https://.');
  }
  const safeWorkerId = sanitizeId(updates.workerId.toUpperCase());
  if (safeWorkerId.length < 2) {
    throw new Error('Worker ID must be at least 2 letters/numbers.');
  }

  const cleanEmail = normalizeEmail(updates.email);
  const prevEmail = normalizeEmail(updates.previousEmail);
  const isRealEmail = isRealEmailAddress(cleanEmail);
  const nextActive = updates.active ?? true;

  try {
    const batch = writeBatch(db);
    batch.update(bizDoc(businessId, 'members', workerUid), {
      workerId: safeWorkerId,
      name: clampStr(updates.name, 100),
      phone: clampStr(updates.phone, 24),
      email: clampStr(cleanEmail, 160),
      designation: updates.designation,
      joiningDate: updates.joiningDate,
      photoUrl: clampStr(updates.photoUrl || '', 500),
      updatedAt: serverTimestamp(),
    });

    if (!workerUid.startsWith('wkr-')) {
      batch.update(doc(db, 'userIndex', workerUid), {
        workerId: safeWorkerId,
        active: nextActive,
        updatedAt: serverTimestamp(),
      });
    }

    if (includeCompensation) {
      batch.set(bizDoc(businessId, 'workerCompensation', workerUid), {
        uid: workerUid,
        workerId: safeWorkerId,
        dailyWage: Math.max(0, Math.min(100000, Number(updates.dailyWage) || 0)),
        overtimeRateHourly: Math.max(0, Math.min(20000, Number(updates.overtimeRateHourly) || 0)),
        notes: clampStr(updates.notes || '', 500),
        updatedBy: actor.uid,
        updatedAt: serverTimestamp(),
      });
    }

    if (workerUid.startsWith('wkr-')) {
      if (isRealEmailAddress(prevEmail) && prevEmail !== cleanEmail) {
        const prevRef = doc(db, 'workerInviteIndex', prevEmail);
        const prevSnap = await getDoc(prevRef).catch(() => null);
        if (prevSnap?.exists()) {
          const prevData = prevSnap.data() as WorkerInvite;
          if (!prevData.claimed && prevData.businessId === businessId && prevData.placeholderUid === workerUid) {
            batch.delete(prevRef);
          }
        }
      }
      if (isRealEmail) {
        const inviteRef = doc(db, 'workerInviteIndex', cleanEmail);
        let existingInvite;
        try {
          existingInvite = await getDoc(inviteRef);
        } catch (invErr) {
          const msg = invErr instanceof Error ? invErr.message : String(invErr);
          if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
            throw new Error('This email address is already registered with another business workspace.');
          }
          throw invErr;
        }
        const fields = {
          businessId,
          placeholderUid: workerUid,
          workerId: safeWorkerId,
          name: clampStr(updates.name, 100),
          phone: clampStr(updates.phone, 24),
          designation: updates.designation === 'Owner' ? 'Other' : updates.designation,
          joiningDate: updates.joiningDate,
          photoUrl: clampStr(updates.photoUrl || '', 500),
          active: nextActive,
          updatedAt: serverTimestamp(),
        };
        if (existingInvite.exists()) {
          const data = existingInvite.data() as WorkerInvite;
          if (data.businessId === businessId) {
            const reassigned = data.placeholderUid !== workerUid;
            batch.update(inviteRef, {
              ...fields,
              ...(reassigned ? { claimed: false, claimedByUid: null } : {}),
            });
          } else {
            throw new Error('This email address is already registered with another business workspace.');
          }
        } else {
          batch.set(inviteRef, {
            email: clampStr(cleanEmail, 160),
            ...fields,
            claimed: false,
            claimedByUid: null,
            createdBy: actor.uid,
            createdAt: serverTimestamp(),
          });
        }
      }
    }

    const logId = makeId('log');
    batch.set(bizDoc(businessId, 'auditLogs', logId), {
      logId,
      businessId,
      actorUid: actor.uid,
      actorName: clampStr(actor.name, 100),
      action: 'UPDATE_WORKER',
      targetType: 'worker',
      targetId: workerUid,
      reason: 'Updated profile/compensation',
      summary: `Updated ${safeWorkerId} (${clampStr(updates.name, 60)})`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    if (err instanceof Error && err.message.includes('already registered with another business')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/members/${workerUid}`);
  }
}

export async function resetOrRepairWorkerInvite(
  businessId: string,
  worker: UserProfile,
  actor: { uid: string; name: string }
): Promise<void> {
  const email = normalizeEmail(worker.email);
  if (!isRealEmailAddress(email)) {
    throw new Error('Add a valid email address for this worker before syncing their Google invite.');
  }
  const inviteRef = doc(db, 'workerInviteIndex', email);
  try {
    let existing;
    try {
      existing = await getDoc(inviteRef);
    } catch (invErr) {
      const msg = invErr instanceof Error ? invErr.message : String(invErr);
      if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
        throw new Error('This email belongs to another business workspace.');
      }
      throw invErr;
    }
    const fields = {
      businessId,
      placeholderUid: worker.uid,
      workerId: worker.workerId,
      name: clampStr(worker.name, 100),
      phone: clampStr(worker.phone, 24),
      designation: worker.designation === 'Owner' ? 'Other' : worker.designation,
      joiningDate: worker.joiningDate,
      photoUrl: clampStr(worker.photoUrl || '', 500),
      active: worker.active,
      claimed: false,
      claimedByUid: null,
      updatedAt: serverTimestamp(),
    };
    const batch = writeBatch(db);
    if (existing.exists()) {
      const existingData = existing.data() as WorkerInvite;
      if (existingData.businessId && existingData.businessId !== businessId) {
        throw new Error('This email belongs to another business workspace.');
      }
      batch.update(inviteRef, fields);
    } else {
      batch.set(inviteRef, {
        email: clampStr(email, 160),
        ...fields,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });
    }

    const logId = makeId('log');
    batch.set(bizDoc(businessId, 'auditLogs', logId), {
      logId,
      businessId,
      actorUid: actor.uid,
      actorName: clampStr(actor.name, 100),
      action: 'RESET_WORKER_INVITE',
      targetType: 'worker',
      targetId: worker.uid,
      reason: 'Repaired/reset Google sign-in invite',
      summary: `Reset email invite for ${worker.workerId} (${email})`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    if (err instanceof Error && err.message.includes('another business')) throw err;
    handleFirestoreError(err, OperationType.WRITE, `workerInviteIndex/${email}`);
  }
}

export type ClaimInviteStatus =
  | 'claimed'
  | 'no_invite'
  | 'already_claimed'
  | 'unverified_email'
  | 'error';

export interface ClaimInviteResult {
  status: ClaimInviteStatus;
  profile: UserProfile | null;
  businessId: string | null;
  message?: string;
}

export async function claimWorkerInviteForUser(
  uid: string,
  email: string,
  emailVerified: boolean
): Promise<ClaimInviteResult> {
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail || !normalizedEmail.includes('@')) {
    return { status: 'no_invite', profile: null, businessId: null };
  }
  if (!emailVerified) {
    return {
      status: 'unverified_email',
      profile: null,
      businessId: null,
      message:
        'Your email address is not verified yet. Sign in with Google using this exact email to activate your worker account automatically.',
    };
  }

  const inviteRef = doc(db, 'workerInviteIndex', normalizedEmail);
  let invite: WorkerInvite | null = null;
  try {
    let snap;
    try {
      snap = await getDocFromServer(inviteRef);
    } catch {
      snap = await getDoc(inviteRef);
    }
    if (!snap.exists()) {
      return {
        status: 'no_invite',
        profile: null,
        businessId: null,
        message: `No pending worker invite found for ${normalizedEmail}. Ask your business owner to add this email under Workers, or register your own business.`,
      };
    }
    invite = snap.data() as WorkerInvite;
  } catch (err) {
    return {
      status: 'error',
      profile: null,
      businessId: null,
      message: err instanceof Error ? err.message : 'Unable to verify your worker invite.',
    };
  }

  if (!invite.businessId) {
    return {
      status: 'error',
      profile: null,
      businessId: null,
      message: 'This invite is missing a workspace ID. Ask your owner to reset the invite.',
    };
  }

  if (invite.claimed) {
    return {
      status: 'already_claimed',
      profile: null,
      businessId: null,
      message: `The invite for ${normalizedEmail} is already linked to an account. Ask your business owner to reset it if needed.`,
    };
  }

  const profile: UserProfile = {
    uid,
    businessId: invite.businessId,
    workerId: invite.workerId,
    name: invite.name,
    phone: invite.phone,
    email: normalizedEmail,
    role: 'worker',
    designation: invite.designation,
    active: invite.active,
    joiningDate: invite.joiningDate,
    photoUrl: invite.photoUrl || '',
    language: 'en',
    mustChangePassword: false,
    authMode: 'google',
  };

  try {
    const batch = writeBatch(db);
    batch.set(bizDoc(invite.businessId, 'members', uid), {
      ...profile,
      joinedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'userIndex', uid), {
      uid,
      businessId: invite.businessId,
      role: 'worker',
      workerId: invite.workerId,
      active: invite.active,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(inviteRef, {
      claimed: true,
      claimedByUid: uid,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { status: 'claimed', profile, businessId: invite.businessId };
  } catch (err) {
    return {
      status: 'error',
      profile: null,
      businessId: null,
      message:
        err instanceof Error
          ? `Could not activate your worker profile: ${err.message}`
          : 'Could not activate your worker profile.',
    };
  }
}

export interface SyncInvitesSummary {
  synced: number;
  repaired: number;
  reconciled: number;
  errors: string[];
}

export async function syncAndReconcileWorkerInvites(
  businessId: string,
  workers: UserProfile[],
  actor: { uid: string; name: string }
): Promise<SyncInvitesSummary> {
  const summary: SyncInvitesSummary = { synced: 0, repaired: 0, reconciled: 0, errors: [] };

  const inviteByEmail = new Map<string, WorkerInvite>();
  try {
    const invitesSnap = await getDocs(
      query(collection(db, 'workerInviteIndex'), where('businessId', '==', businessId), limit(100))
    );
    for (const d of invitesSnap.docs) {
      inviteByEmail.set(d.id, d.data() as WorkerInvite);
    }
  } catch (err) {
    summary.errors.push(err instanceof Error ? err.message : 'Unable to read worker invites.');
    return summary;
  }

  for (const w of workers) {
    if (!w.uid.startsWith('wkr-')) continue;
    const email = normalizeEmail(w.email);
    if (!isRealEmailAddress(email)) continue;

    const targetDesignation = w.designation === 'Owner' ? 'Other' : w.designation;
    const existing = inviteByEmail.get(email);
    try {
      if (!existing) {
        const newInviteData = {
          email: clampStr(email, 160),
          businessId,
          placeholderUid: w.uid,
          workerId: w.workerId,
          name: clampStr(w.name, 100),
          phone: clampStr(w.phone, 24),
          designation: targetDesignation,
          joiningDate: w.joiningDate,
          photoUrl: clampStr(w.photoUrl || '', 500),
          active: w.active,
          claimed: false,
          claimedByUid: null,
          createdBy: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(doc(db, 'workerInviteIndex', email), newInviteData);
        inviteByEmail.set(email, { ...newInviteData, createdAt: undefined, updatedAt: undefined } as WorkerInvite);
        summary.synced += 1;
      } else if (
        !existing.claimed &&
        (existing.placeholderUid !== w.uid ||
          existing.workerId !== w.workerId ||
          existing.designation !== targetDesignation ||
          existing.active !== w.active ||
          existing.name !== clampStr(w.name, 100) ||
          existing.phone !== clampStr(w.phone, 24) ||
          existing.joiningDate !== w.joiningDate)
      ) {
        await updateDoc(doc(db, 'workerInviteIndex', email), {
          placeholderUid: w.uid,
          workerId: w.workerId,
          name: clampStr(w.name, 100),
          phone: clampStr(w.phone, 24),
          designation: targetDesignation,
          joiningDate: w.joiningDate,
          photoUrl: clampStr(w.photoUrl || '', 500),
          active: w.active,
          updatedAt: serverTimestamp(),
        });
        summary.repaired += 1;
      }
    } catch (err) {
      summary.errors.push(`${w.workerId}: ${err instanceof Error ? err.message : 'sync failed'}`);
    }
  }

  const workerUidSet = new Set(workers.map((w) => w.uid));
  for (const inv of inviteByEmail.values()) {
    if (
      !inv.claimed ||
      !inv.claimedByUid ||
      inv.placeholderUid === inv.claimedByUid ||
      !workerUidSet.has(inv.placeholderUid) ||
      !workerUidSet.has(inv.claimedByUid)
    ) {
      continue;
    }

    try {
      const batch = writeBatch(db);
      const oldCompRef = bizDoc(businessId, 'workerCompensation', inv.placeholderUid);
      const newCompRef = bizDoc(businessId, 'workerCompensation', inv.claimedByUid);
      const [oldCompSnap, newCompSnap] = await Promise.all([getDoc(oldCompRef), getDoc(newCompRef)]);
      if (oldCompSnap.exists()) {
        if (!newCompSnap.exists()) {
          const oldComp = oldCompSnap.data() as WorkerCompensation;
          batch.set(newCompRef, {
            ...oldComp,
            uid: inv.claimedByUid,
            updatedBy: actor.uid,
            updatedAt: serverTimestamp(),
          });
        }
        batch.delete(oldCompRef);
      }

      const attSnap = await getDocs(
        query(bizCol(businessId, 'attendance'), where('workerUid', '==', inv.placeholderUid), limit(60))
      );
      for (const aDoc of attSnap.docs) {
        const aData = aDoc.data() as AttendanceRecord;
        const targetAttId = `${inv.claimedByUid}_${aData.date}`;
        const targetAttRef = bizDoc(businessId, 'attendance', targetAttId);
        const targetAttSnap = await getDoc(targetAttRef);
        if (!targetAttSnap.exists()) {
          batch.set(targetAttRef, {
            ...aData,
            attendanceId: targetAttId,
            workerUid: inv.claimedByUid,
            updatedAt: serverTimestamp(),
          });
        }
        batch.delete(aDoc.ref);
      }

      const tasksSnap = await getDocs(
        query(bizCol(businessId, 'tasks'), where('assignedWorkerUids', 'array-contains', inv.placeholderUid), limit(50))
      );
      for (const tDoc of tasksSnap.docs) {
        const tData = tDoc.data() as WorkTask;
        const nextUids = Array.from(
          new Set(
            tData.assignedWorkerUids.map((id) =>
              id === inv.placeholderUid ? inv.claimedByUid! : id
            )
          )
        );
        batch.update(tDoc.ref, {
          assignedWorkerUids: nextUids,
          updatedAt: serverTimestamp(),
        });
      }

      batch.delete(bizDoc(businessId, 'members', inv.placeholderUid));
      await batch.commit();
      summary.reconciled += 1;
    } catch (err) {
      summary.errors.push(`Merge ${inv.workerId}: ${err instanceof Error ? err.message : 'reconcile failed'}`);
    }
  }

  return summary;
}

export async function toggleWorkerActive(
  businessId: string,
  worker: UserProfile,
  active: boolean,
  actor: { uid: string; name: string }
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(bizDoc(businessId, 'members', worker.uid), {
      active,
      updatedAt: serverTimestamp(),
    });
    if (!worker.uid.startsWith('wkr-')) {
      batch.update(doc(db, 'userIndex', worker.uid), {
        active,
        updatedAt: serverTimestamp(),
      });
    }
    const cleanEmail = normalizeEmail(worker.email);
    if (isRealEmailAddress(cleanEmail)) {
      const inviteRef = doc(db, 'workerInviteIndex', cleanEmail);
      const inviteSnap = await getDoc(inviteRef).catch(() => null);
      if (inviteSnap?.exists() && (inviteSnap.data() as WorkerInvite).businessId === businessId) {
        batch.update(inviteRef, { active, updatedAt: serverTimestamp() });
      }
    }
    const logId = makeId('log');
    batch.set(bizDoc(businessId, 'auditLogs', logId), {
      logId,
      businessId,
      actorUid: actor.uid,
      actorName: clampStr(actor.name, 100),
      action: active ? 'ACTIVATE_WORKER' : 'DEACTIVATE_WORKER',
      targetType: 'worker',
      targetId: worker.uid,
      reason: active ? 'Account reactivated' : 'Account deactivated',
      summary: `${active ? 'Activated' : 'Deactivated'} ${worker.workerId} (${worker.name})`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/members/${worker.uid}`);
  }
}

export async function triggerWorkerPasswordReset(
  businessId: string,
  worker: UserProfile,
  actor: { uid: string; name: string }
): Promise<void> {
  if (!worker.email || worker.email.endsWith('.local')) {
    throw new Error(
      'This worker uses an internal Worker ID without a real email inbox. Update their email address first or reset their access manually.'
    );
  }
  await sendPasswordResetEmail(auth, worker.email);
  try {
    const logId = makeId('log');
    await setDoc(bizDoc(businessId, 'auditLogs', logId), {
      logId,
      businessId,
      actorUid: actor.uid,
      actorName: clampStr(actor.name, 100),
      action: 'RESET_CREDENTIALS',
      targetType: 'worker',
      targetId: worker.uid,
      reason: 'Password reset link emailed',
      summary: `Sent reset email to ${worker.workerId}`,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `businesses/${businessId}/auditLogs`);
  }
}

// -----------------------------------------------------------------------------
// Attendance (Tenant-Scoped)
// -----------------------------------------------------------------------------

export async function workerCheckIn(
  businessId: string,
  worker: UserProfile,
  settings: BusinessSettings
): Promise<void> {
  if (!settings.allowWorkerSelfCheckIn) {
    throw new Error('Self check-in is currently disabled by your business owner.');
  }
  const now = new Date();
  const dateKey = getIstDateKey(now);
  const attendanceId = `${worker.uid}_${dateKey}`;
  const ref = bizDoc(businessId, 'attendance', attendanceId);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      throw new Error('You have already checked in for today.');
    }

    const lateCheck = evaluateLateArrival(now, settings.shiftStartIst, settings.gracePeriodMinutes);
    const safeLateMinutes = Math.max(0, Math.min(1440, Math.round(lateCheck.lateMinutes)));
    const status: AttendanceStatus = lateCheck.isLate ? 'late' : 'working';

    const batch = writeBatch(db);
    batch.set(ref, {
      attendanceId,
      businessId,
      workerUid: worker.uid,
      workerId: worker.workerId,
      workerName: clampStr(worker.name, 100),
      designation: worker.designation,
      date: dateKey,
      checkInAt: serverTimestamp(),
      checkOutAt: null,
      totalWorkingMinutes: 0,
      status,
      isLate: lateCheck.isLate,
      lateMinutes: safeLateMinutes,
      missedCheckout: false,
      correctionReason: null,
      correctedBy: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const notifId = makeId('notif');
    batch.set(bizDoc(businessId, 'notifications', notifId), {
      notificationId: notifId,
      businessId,
      recipientId: 'OWNER',
      recipientUid: settings.ownerUid || 'OWNER',
      title: clampStr(`${worker.name} checked in`, 140),
      message: clampStr(
        `${worker.workerId} (${worker.designation})${lateCheck.isLate ? ` — Late by ${safeLateMinutes}m` : ' — On time'}`,
        500
      ),
      type: 'check_in',
      relatedId: attendanceId,
      read: false,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    if (err instanceof Error && err.message.includes('already checked in')) throw err;
    handleFirestoreError(err, OperationType.WRITE, `businesses/${businessId}/attendance/${attendanceId}`);
  }
}

export async function workerCheckOut(
  businessId: string,
  record: AttendanceRecord,
  worker: UserProfile,
  settings: BusinessSettings
): Promise<void> {
  if (record.checkOutAt) {
    throw new Error('You have already checked out for this session.');
  }
  const now = new Date();
  const checkInDate = record.checkInAt ? record.checkInAt.toDate() : now;
  const totalWorkingMinutes = Math.max(0, Math.min(1440, calculateWorkingMinutes(checkInDate, now)));

  try {
    const batch = writeBatch(db);
    batch.update(bizDoc(businessId, 'attendance', record.attendanceId), {
      checkOutAt: serverTimestamp(),
      totalWorkingMinutes,
      status: 'checked_out',
      missedCheckout: false,
      updatedAt: serverTimestamp(),
    });

    const notifId = makeId('notif');
    batch.set(bizDoc(businessId, 'notifications', notifId), {
      notificationId: notifId,
      businessId,
      recipientId: 'OWNER',
      recipientUid: settings.ownerUid || 'OWNER',
      title: clampStr(`${worker.name} checked out`, 140),
      message: clampStr(
        `${worker.workerId} completed ${Math.floor(totalWorkingMinutes / 60)}h ${totalWorkingMinutes % 60}m today`,
        500
      ),
      type: 'check_out',
      relatedId: record.attendanceId,
      read: false,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/attendance/${record.attendanceId}`);
  }
}

export async function ownerCorrectAttendance(
  businessId: string,
  worker: UserProfile,
  dateKey: string,
  checkInTime24: string,
  checkOutTime24: string | null,
  status: AttendanceStatus,
  reason: string,
  settings: BusinessSettings,
  actor: { uid: string; name: string }
): Promise<void> {
  if (!reason.trim()) {
    throw new Error('Audit reason is required for manual attendance corrections.');
  }
  const attendanceId = `${worker.uid}_${dateKey}`;
  const ref = bizDoc(businessId, 'attendance', attendanceId);

  const checkInDate = status === 'absent' ? null : istDateTimeToDate(dateKey, checkInTime24);
  const checkOutDate =
    status === 'absent' || !checkOutTime24 ? null : istDateTimeToDate(dateKey, checkOutTime24);

  if (status !== 'absent' && !checkInDate) {
    throw new Error('Please enter a valid check-in time (IST).');
  }
  if (checkInDate && checkOutDate && checkOutDate.getTime() <= checkInDate.getTime()) {
    throw new Error('Check-out time must be later than check-in time.');
  }

  const lateCheck = checkInDate
    ? evaluateLateArrival(checkInDate, settings.shiftStartIst, settings.gracePeriodMinutes)
    : { isLate: false, lateMinutes: 0 };
  const safeLateMinutes = Math.max(0, Math.min(1440, Math.round(lateCheck.lateMinutes)));
  const totalWorkingMinutes =
    checkInDate && checkOutDate
      ? Math.max(0, Math.min(1440, calculateWorkingMinutes(checkInDate, checkOutDate)))
      : 0;

  try {
    const existingSnap = await getDoc(ref);
    const batch = writeBatch(db);
    const payload = {
      attendanceId,
      businessId,
      workerUid: worker.uid,
      workerId: worker.workerId,
      workerName: clampStr(worker.name, 100),
      designation: worker.designation,
      date: dateKey,
      checkInAt: checkInDate ? Timestamp.fromDate(checkInDate) : null,
      checkOutAt: checkOutDate ? Timestamp.fromDate(checkOutDate) : null,
      totalWorkingMinutes,
      status,
      isLate: lateCheck.isLate,
      lateMinutes: safeLateMinutes,
      missedCheckout: status === 'missed_checkout',
      correctionReason: clampStr(reason, 400),
      correctedBy: actor.uid,
      updatedAt: serverTimestamp(),
    };
    if (existingSnap.exists()) {
      batch.update(ref, payload);
    } else {
      batch.set(ref, { ...payload, createdAt: serverTimestamp() });
    }

    const logId = makeId('log');
    batch.set(bizDoc(businessId, 'auditLogs', logId), {
      logId,
      businessId,
      actorUid: actor.uid,
      actorName: clampStr(actor.name, 100),
      action: 'CORRECT_ATTENDANCE',
      targetType: 'attendance',
      targetId: attendanceId,
      reason: clampStr(reason, 400),
      summary: `Corrected ${worker.workerId} on ${dateKey} to ${status}`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `businesses/${businessId}/attendance/${attendanceId}`);
  }
}

export async function listAttendanceRecords(
  businessId: string,
  options: { workerUid?: string; limitCount?: number }
): Promise<AttendanceRecord[]> {
  try {
    const constraints: QueryConstraint[] = [];
    if (options.workerUid) constraints.push(where('workerUid', '==', options.workerUid));
    constraints.push(limit(options.limitCount ?? 200));
    const snap = await getDocs(query(bizCol(businessId, 'attendance'), ...constraints));
    const items = snap.docs.map((d) => ({
      ...(d.data() as AttendanceRecord),
      hasPendingWrites: d.metadata.hasPendingWrites,
    }));
    return items.sort((a, b) => b.date.localeCompare(a.date));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `businesses/${businessId}/attendance`);
  }
}

// -----------------------------------------------------------------------------
// Tasks & Voice Notes (Tenant-Scoped)
// -----------------------------------------------------------------------------

export async function createWorkTask(
  businessId: string,
  input: {
    code: string;
    title: string;
    description: string;
    assignedWorkers: UserProfile[];
    assignedDate: string;
    deadline: string;
    priority: TaskPriority;
  },
  actor: { uid: string; name: string }
): Promise<string> {
  const taskId = makeId('task');
  const code = sanitizeId(input.code.toUpperCase()) || `JOB-${String(Date.now()).slice(-4)}`;

  try {
    const batch = writeBatch(db);
    batch.set(bizDoc(businessId, 'tasks', taskId), {
      taskId,
      businessId,
      code: code.slice(0, 24),
      title: clampStr(input.title, 140),
      description: clampStr(input.description, 1500),
      assignedWorkerUids: input.assignedWorkers.map((w) => w.uid).slice(0, 20),
      assignedWorkerNames: input.assignedWorkers.map((w) => clampStr(w.name, 80)).slice(0, 20),
      assignedDate: input.assignedDate,
      deadline: input.deadline,
      priority: input.priority,
      status: 'assigned',
      progressPercent: 0,
      completionNotes: '',
      ownerFeedback: '',
      createdBy: actor.uid,
      approvedBy: null,
      approvedAt: null,
      completedAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (const worker of input.assignedWorkers.slice(0, 10)) {
      const notifId = makeId('notif');
      batch.set(bizDoc(businessId, 'notifications', notifId), {
        notificationId: notifId,
        businessId,
        recipientId: worker.uid,
        recipientUid: worker.uid,
        title: `New Job: ${clampStr(input.title, 90)}`,
        message: `${code} · Due ${input.deadline} · Priority: ${input.priority}`,
        type: 'task_assigned',
        relatedId: taskId,
        read: false,
        createdAt: serverTimestamp(),
      });
    }

    const logId = makeId('log');
    batch.set(bizDoc(businessId, 'auditLogs', logId), {
      logId,
      businessId,
      actorUid: actor.uid,
      actorName: clampStr(actor.name, 100),
      action: 'CREATE_TASK',
      targetType: 'task',
      targetId: taskId,
      reason: 'Assigned new job',
      summary: `Created ${code}: ${clampStr(input.title, 80)}`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return taskId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `businesses/${businessId}/tasks/${taskId}`);
  }
}

export async function ownerUpdateTask(
  businessId: string,
  task: WorkTask,
  updates: {
    title?: string;
    description?: string;
    assignedWorkers?: UserProfile[];
    deadline?: string;
    priority?: TaskPriority;
    status?: TaskStatus;
    ownerFeedback?: string;
  },
  actor: { uid: string; name: string },
  auditReason: string
): Promise<void> {
  try {
    const batch = writeBatch(db);
    const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.title !== undefined) patch.title = clampStr(updates.title, 140);
    if (updates.description !== undefined) patch.description = clampStr(updates.description, 1500);
    if (updates.deadline !== undefined) patch.deadline = updates.deadline;
    if (updates.priority !== undefined) patch.priority = updates.priority;
    if (updates.ownerFeedback !== undefined) patch.ownerFeedback = clampStr(updates.ownerFeedback, 600);
    if (updates.assignedWorkers) {
      patch.assignedWorkerUids = updates.assignedWorkers.map((w) => w.uid).slice(0, 20);
      patch.assignedWorkerNames = updates.assignedWorkers.map((w) => clampStr(w.name, 80)).slice(0, 20);
    }
    if (updates.status !== undefined) {
      patch.status = updates.status;
      if (updates.status === 'approved') {
        patch.approvedBy = actor.uid;
        patch.approvedAt = serverTimestamp();
        patch.progressPercent = 100;
      } else if (updates.status === 'rejected') {
        patch.progressPercent = Math.min(task.progressPercent, 80);
      }
    }

    batch.update(bizDoc(businessId, 'tasks', task.taskId), patch);

    const recipients = updates.assignedWorkers
      ? updates.assignedWorkers.map((w) => w.uid)
      : task.assignedWorkerUids;

    const notifType: NotificationType =
      updates.status === 'approved'
        ? 'task_approved'
        : updates.status === 'rejected'
          ? 'task_rejected'
          : 'task_updated';

    for (const uid of recipients.slice(0, 10)) {
      const notifId = makeId('notif');
      batch.set(bizDoc(businessId, 'notifications', notifId), {
        notificationId: notifId,
        businessId,
        recipientId: uid,
        recipientUid: uid,
        title:
          updates.status === 'approved'
            ? `Work Approved: ${task.code}`
            : updates.status === 'rejected'
              ? `Correction Needed: ${task.code}`
              : `Job Updated: ${task.code}`,
        message: clampStr(updates.ownerFeedback || task.title, 200),
        type: notifType,
        relatedId: task.taskId,
        read: false,
        createdAt: serverTimestamp(),
      });
    }

    const logId = makeId('log');
    batch.set(bizDoc(businessId, 'auditLogs', logId), {
      logId,
      businessId,
      actorUid: actor.uid,
      actorName: clampStr(actor.name, 100),
      action: updates.status ? `TASK_${updates.status.toUpperCase()}` : 'UPDATE_TASK',
      targetType: 'task',
      targetId: task.taskId,
      reason: clampStr(auditReason, 400),
      summary: `${task.code}: ${clampStr(updates.ownerFeedback || auditReason, 160)}`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/tasks/${task.taskId}`);
  }
}

export async function workerUpdateTaskProgress(
  businessId: string,
  task: WorkTask,
  nextStatus: 'accepted' | 'in_progress' | 'completed',
  progressPercent: number,
  completionNotes: string,
  worker: UserProfile,
  ownerUid: string
): Promise<void> {
  if (task.status === 'approved') {
    throw new Error('This job has already been approved and cannot be modified.');
  }
  const safeProgress =
    nextStatus === 'completed' ? 100 : Math.max(0, Math.min(99, Math.round(progressPercent)));

  try {
    const batch = writeBatch(db);
    const patch: Record<string, unknown> = {
      status: nextStatus,
      progressPercent: safeProgress,
      completionNotes: clampStr(completionNotes, 1000),
      updatedAt: serverTimestamp(),
    };
    if (nextStatus === 'completed') patch.completedAt = serverTimestamp();
    batch.update(bizDoc(businessId, 'tasks', task.taskId), patch);

    const notifId = makeId('notif');
    batch.set(bizDoc(businessId, 'notifications', notifId), {
      notificationId: notifId,
      businessId,
      recipientId: 'OWNER',
      recipientUid: ownerUid || 'OWNER',
      title:
        nextStatus === 'completed'
          ? `${worker.name} completed ${task.code}`
          : `${worker.name} updated ${task.code}`,
      message: `${task.title} — ${safeProgress}%${completionNotes ? ` · ${clampStr(completionNotes, 120)}` : ''}`,
      type: nextStatus === 'completed' ? 'task_completed' : 'task_updated',
      relatedId: task.taskId,
      read: false,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/tasks/${task.taskId}`);
  }
}

export interface VoiceNoteDraft {
  audioBase64: string;
  mimeType: string;
  durationSeconds: number;
  caption?: string;
}

export async function addTaskVoiceNote(
  businessId: string,
  task: Pick<WorkTask, 'taskId' | 'code' | 'title' | 'assignedWorkerUids' | 'status'>,
  draft: VoiceNoteDraft,
  kind: VoiceNoteKind,
  actor: Pick<UserProfile, 'uid' | 'name' | 'role'>,
  ownerUid: string
): Promise<string> {
  const check = validateVoiceNotePayload(draft);
  if (!check.ok) throw new Error(check.reason);
  if (actor.role === 'worker' && task.status === 'approved') {
    throw new Error('This job has already been approved and cannot receive new replies.');
  }

  const noteId = makeId('vn');
  const safeMime = sanitizeAudioMimeType(draft.mimeType);
  const safeDuration = Math.max(0, Math.min(120, Math.round(draft.durationSeconds)));
  const safeCaption = clampStr(draft.caption || '', 240);

  try {
    const batch = writeBatch(db);
    const noteRef = doc(db, 'businesses', businessId, 'tasks', task.taskId, 'voiceNotes', noteId);
    batch.set(noteRef, {
      noteId,
      taskId: task.taskId,
      senderUid: actor.uid,
      senderName: clampStr(actor.name, 100),
      senderRole: actor.role,
      kind,
      mimeType: safeMime,
      audioBase64: draft.audioBase64.trim(),
      durationSeconds: safeDuration,
      caption: safeCaption,
      createdAt: serverTimestamp(),
    });

    const taskRef = bizDoc(businessId, 'tasks', task.taskId);
    if (isAdminRole(actor.role)) {
      batch.update(taskRef, { ownerVoiceCount: increment(1), updatedAt: serverTimestamp() });
      for (const uid of task.assignedWorkerUids.slice(0, 10)) {
        const notifId = makeId('notif');
        batch.set(bizDoc(businessId, 'notifications', notifId), {
          notificationId: notifId,
          businessId,
          recipientId: uid,
          recipientUid: uid,
          title: clampStr(`Voice note on ${task.code}`, 140),
          message: clampStr(safeCaption || `${actor.name} shared a ${safeDuration}s voice note on ${task.title}`, 500),
          type: 'task_updated',
          relatedId: task.taskId,
          read: false,
          createdAt: serverTimestamp(),
        });
      }
    } else {
      batch.update(taskRef, { workerVoiceCount: increment(1), updatedAt: serverTimestamp() });
      const notifId = makeId('notif');
      batch.set(bizDoc(businessId, 'notifications', notifId), {
        notificationId: notifId,
        businessId,
        recipientId: 'OWNER',
        recipientUid: ownerUid || 'OWNER',
        title: clampStr(`${actor.name} sent a voice reply`, 140),
        message: clampStr(`${task.code}: ${safeCaption || `${safeDuration}s progress voice note`}`, 500),
        type: 'task_updated',
        relatedId: task.taskId,
        read: false,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return noteId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `businesses/${businessId}/tasks/${task.taskId}/voiceNotes/${noteId}`);
  }
}

export async function deleteTaskVoiceNote(
  businessId: string,
  taskId: string,
  note: TaskVoiceNote
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'businesses', businessId, 'tasks', taskId, 'voiceNotes', note.noteId));
    const countField = isAdminRole(note.senderRole) ? 'ownerVoiceCount' : 'workerVoiceCount';
    const taskRef = bizDoc(businessId, 'tasks', taskId);
    const taskSnap = await getDoc(taskRef);
    if (taskSnap.exists()) {
      const current = Number((taskSnap.data() as WorkTask)[countField] ?? 0);
      batch.update(taskRef, { [countField]: Math.max(0, current - 1), updatedAt: serverTimestamp() });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `businesses/${businessId}/tasks/${taskId}/voiceNotes/${note.noteId}`);
  }
}

export async function deleteWorkTask(
  businessId: string,
  task: WorkTask,
  actor: { uid: string; name: string }
): Promise<void> {
  try {
    const voiceSnap = await getDocs(
      query(collection(db, 'businesses', businessId, 'tasks', task.taskId, 'voiceNotes'), limit(400))
    );
    const batch = writeBatch(db);
    for (const vnDoc of voiceSnap.docs) batch.delete(vnDoc.ref);
    batch.delete(bizDoc(businessId, 'tasks', task.taskId));
    const logId = makeId('log');
    batch.set(bizDoc(businessId, 'auditLogs', logId), {
      logId,
      businessId,
      actorUid: actor.uid,
      actorName: clampStr(actor.name, 100),
      action: 'DELETE_TASK',
      targetType: 'task',
      targetId: task.taskId,
      reason: 'Deleted by owner',
      summary: `Deleted ${task.code}: ${task.title}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `businesses/${businessId}/tasks/${task.taskId}`);
  }
}

// -----------------------------------------------------------------------------
// Announcements, Notifications, Reports, Documents & Audit Logs
// -----------------------------------------------------------------------------

export async function createAnnouncement(
  businessId: string,
  title: string,
  message: string,
  priority: 'normal' | 'important',
  actor: { uid: string; name: string },
  activeWorkerUids: string[]
): Promise<void> {
  const announcementId = makeId('ann');
  try {
    const batch = writeBatch(db);
    batch.set(bizDoc(businessId, 'announcements', announcementId), {
      announcementId,
      businessId,
      title: clampStr(title, 140),
      message: clampStr(message, 1000),
      priority,
      createdBy: actor.uid,
      createdByName: clampStr(actor.name, 100),
      createdAt: serverTimestamp(),
    });
    for (const uid of activeWorkerUids.slice(0, 20)) {
      const notifId = makeId('notif');
      batch.set(bizDoc(businessId, 'notifications', notifId), {
        notificationId: notifId,
        businessId,
        recipientId: uid,
        recipientUid: uid,
        title: clampStr(title, 120),
        message: clampStr(message, 250),
        type: 'announcement',
        relatedId: announcementId,
        read: false,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `businesses/${businessId}/announcements/${announcementId}`);
  }
}

export async function deleteAnnouncement(businessId: string, announcementId: string): Promise<void> {
  try {
    await deleteDoc(bizDoc(businessId, 'announcements', announcementId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `businesses/${businessId}/announcements/${announcementId}`);
  }
}

export async function markNotificationRead(businessId: string, notificationId: string): Promise<void> {
  try {
    await updateDoc(bizDoc(businessId, 'notifications', notificationId), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/notifications/${notificationId}`);
  }
}

export async function markAllNotificationsRead(
  businessId: string,
  items: NotificationItem[]
): Promise<void> {
  const unread = items.filter((n) => !n.read).slice(0, 50);
  if (unread.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const item of unread) {
      batch.update(bizDoc(businessId, 'notifications', item.notificationId), { read: true });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/notifications`);
  }
}

export async function listAuditLogs(businessId: string): Promise<AuditLog[]> {
  try {
    const snap = await getDocs(
      query(bizCol(businessId, 'auditLogs'), orderBy('createdAt', 'desc'), limit(80))
    );
    return snap.docs.map((d) => d.data() as AuditLog);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `businesses/${businessId}/auditLogs`);
  }
}

export async function saveReportSnapshot(
  businessId: string,
  report: Omit<SavedReportRecord, 'reportId' | 'businessId' | 'createdAt' | 'createdBy' | 'createdByName'>,
  actor: { uid: string; name: string }
): Promise<string> {
  const reportId = makeId('rpt');
  try {
    await setDoc(bizDoc(businessId, 'reports', reportId), {
      reportId,
      businessId,
      ...report,
      title: clampStr(report.title, 160),
      periodKey: clampStr(report.periodKey, 32),
      createdBy: actor.uid,
      createdByName: clampStr(actor.name, 100),
      createdAt: serverTimestamp(),
    });
    return reportId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `businesses/${businessId}/reports/${reportId}`);
  }
}

export async function deleteReportSnapshot(businessId: string, reportId: string): Promise<void> {
  try {
    await deleteDoc(bizDoc(businessId, 'reports', reportId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `businesses/${businessId}/reports/${reportId}`);
  }
}

export async function createWorkspaceDocument(
  businessId: string,
  input: { title: string; category: WorkspaceDocument['category']; url: string; notes: string },
  actor: { uid: string; name: string }
): Promise<void> {
  if (input.title.trim().length < 2) throw new Error('Document title must be at least 2 characters.');
  if (input.url && !isSafeHttpUrl(input.url)) throw new Error('Document link must start with http:// or https://.');
  const docId = makeId('doc');
  try {
    await setDoc(bizDoc(businessId, 'documents', docId), {
      docId,
      businessId,
      title: clampStr(input.title, 140),
      category: input.category,
      url: clampStr(input.url, 500),
      notes: clampStr(input.notes, 600),
      uploadedBy: actor.uid,
      uploadedByName: clampStr(actor.name, 100),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `businesses/${businessId}/documents/${docId}`);
  }
}

export async function deleteWorkspaceDocument(businessId: string, docId: string): Promise<void> {
  try {
    await deleteDoc(bizDoc(businessId, 'documents', docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `businesses/${businessId}/documents/${docId}`);
  }
}

// -----------------------------------------------------------------------------
// Legacy Data Detection, JSON Backup & Safe Copy Migration
// -----------------------------------------------------------------------------

export async function isLegacyAdminAccount(uid: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export interface LegacySnapshotBundle {
  exportedAt: string;
  settings: Record<string, unknown> | null;
  users: Record<string, unknown>[];
  workerCompensation: Record<string, unknown>[];
  workerInvites: Record<string, unknown>[];
  attendance: Record<string, unknown>[];
  tasks: Record<string, unknown>[];
  voiceNotesByTask: Record<string, Record<string, unknown>[]>;
  notifications: Record<string, unknown>[];
  announcements: Record<string, unknown>[];
  auditLogs: Record<string, unknown>[];
}

export async function fetchLegacyDataBundle(): Promise<LegacySnapshotBundle> {
  const [
    settingsSnap,
    usersSnap,
    compSnap,
    invitesSnap,
    attSnap,
    tasksSnap,
    notifsSnap,
    annSnap,
    logsSnap,
  ] = await Promise.all([
    getDoc(doc(db, 'settings', 'business')),
    getDocs(query(collection(db, 'users'), limit(200))),
    getDocs(query(collection(db, 'workerCompensation'), limit(200))),
    getDocs(query(collection(db, 'workerInvites'), limit(200))),
    getDocs(query(collection(db, 'attendance'), limit(500))),
    getDocs(query(collection(db, 'tasks'), limit(300))),
    getDocs(query(collection(db, 'notifications'), limit(300))),
    getDocs(query(collection(db, 'announcements'), limit(100))),
    getDocs(query(collection(db, 'auditLogs'), limit(200))),
  ]);

  const voiceNotesByTask: Record<string, Record<string, unknown>[]> = {};
  for (const tDoc of tasksSnap.docs) {
    const vnSnap = await getDocs(query(collection(db, 'tasks', tDoc.id, 'voiceNotes'), limit(200)));
    if (vnSnap.docs.length > 0) {
      voiceNotesByTask[tDoc.id] = vnSnap.docs.map((d) => d.data() as Record<string, unknown>);
    }
  }

  return {
    exportedAt: new Date().toISOString(),
    settings: settingsSnap.exists() ? (settingsSnap.data() as Record<string, unknown>) : null,
    users: usersSnap.docs.map((d) => d.data() as Record<string, unknown>),
    workerCompensation: compSnap.docs.map((d) => d.data() as Record<string, unknown>),
    workerInvites: invitesSnap.docs.map((d) => d.data() as Record<string, unknown>),
    attendance: attSnap.docs.map((d) => d.data() as Record<string, unknown>),
    tasks: tasksSnap.docs.map((d) => d.data() as Record<string, unknown>),
    voiceNotesByTask,
    notifications: notifsSnap.docs.map((d) => d.data() as Record<string, unknown>),
    announcements: annSnap.docs.map((d) => d.data() as Record<string, unknown>),
    auditLogs: logsSnap.docs.map((d) => d.data() as Record<string, unknown>),
  };
}

export async function migrateLegacyBusinessToWorkspace(
  ownerUid: string,
  ownerEmail: string,
  ownerName: string,
  targetBusinessId = 'sri-periyanayagi-industries'
): Promise<{
  businessId: string;
  migratedCounts: Record<string, number>;
}> {
  const bundle = await fetchLegacyDataBundle();
  const s = bundle.settings || {};
  const businessName = String(s.businessName || 'SRI PERIYANAYAGI INDUSTRIES');
  const address = String(s.address || '21 Kadai Vethi, LF Road, Kodavasal');
  const phone = String(s.contactNumber || '8940572123');
  const businessType = String(s.businessType || 'Steel Fabrication, Welding and Industrial Works');
  const safeBizId = sanitizeId(targetBusinessId.toLowerCase()).slice(0, 64);

  // Step 1: Atomically create workspace root + owner member + owner userIndex (if not already present)
  const existingIndex = await fetchUserIndex(ownerUid);
  let activeBizId = existingIndex?.businessId || safeBizId;
  let existingBiz: BusinessProfile | null = null;

  if (existingIndex?.businessId) {
    existingBiz = await fetchBusinessProfile(existingIndex.businessId).catch(() => null);
  } else {
    try {
      const snap = await getDoc(doc(db, 'businesses', safeBizId));
      existingBiz = snap.exists() ? (snap.data() as BusinessProfile) : null;
    } catch {
      existingBiz = null;
    }
  }

  // If safeBizId already belongs to another user, avoid colliding by creating a unique workspace id
  if (!existingIndex && existingBiz && existingBiz.ownerUid !== ownerUid) {
    activeBizId = `${safeBizId.slice(0, 52)}-${Date.now().toString(36).slice(-6)}`;
    existingBiz = null;
  }

  const validTime = (val: unknown, fallback: string) =>
    typeof val === 'string' && /^\d{2}:\d{2}$/.test(val) ? val : fallback;
  const clampNum = (val: unknown, fallback: number, min: number, max: number) => {
    const n = Number(val);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };
  const validDate = (val: unknown) =>
    typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val) ? val : getIstDateKey();

  if (!existingIndex && !existingBiz) {
    const ownerBatch = writeBatch(db);
    ownerBatch.set(doc(db, 'businesses', activeBizId), {
      businessId: activeBizId,
      businessName: clampStr(businessName, 120) || 'SRI PERIYANAYAGI INDUSTRIES',
      category: 'Steel Fabrication',
      businessType: clampStr(businessType, 160),
      address: clampStr(address, 240) || 'Address not set',
      phone: clampStr(phone, 24) || '0000000000',
      logoUrl: '',
      ownerUid,
      active: true,
      settings: {
        ...DEFAULT_WORKSPACE_SETTINGS,
        shiftStartIst: validTime(s.shiftStartIst, '08:30'),
        shiftEndIst: validTime(s.shiftEndIst, '17:30'),
        gracePeriodMinutes: clampNum(s.gracePeriodMinutes, 15, 0, 180),
        standardWorkMinutes: clampNum(s.standardWorkMinutes, 480, 60, 960),
        overtimeEnabled: s.overtimeEnabled !== false,
      },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    ownerBatch.set(bizDoc(activeBizId, 'members', ownerUid), {
      uid: ownerUid,
      businessId: activeBizId,
      workerId: 'OWNER-01',
      name: clampStr(ownerName || 'Owner / Admin', 100),
      phone: clampStr(phone, 24),
      email: clampStr(ownerEmail, 160),
      role: 'owner',
      designation: 'Owner',
      active: true,
      joiningDate: getIstDateKey(),
      photoUrl: '',
      language: 'en',
      mustChangePassword: false,
      authMode: 'google',
      joinedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    ownerBatch.set(doc(db, 'userIndex', ownerUid), {
      uid: ownerUid,
      businessId: activeBizId,
      role: 'owner',
      workerId: 'OWNER-01',
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await ownerBatch.commit();
  }

  // Helper to commit in chunks of <= 200 writes (Firestore max batch is 500)
  const commitOps = async (ops: Array<(b: ReturnType<typeof writeBatch>) => void>) => {
    for (let i = 0; i < ops.length; i += 200) {
      const b = writeBatch(db);
      for (const fn of ops.slice(i, i + 200)) fn(b);
      await b.commit();
    }
  };

  const counts: Record<string, number> = {
    workers: 0,
    invites: 0,
    attendance: 0,
    tasks: 0,
    voiceNotes: 0,
    notifications: 0,
    announcements: 0,
    auditLogs: 0,
  };

  const sanitizeWorkerId = (val: unknown) => {
    const cleaned = String(val || 'W01').replace(/[^a-zA-Z0-9_-]/g, '');
    return cleaned.length >= 2 ? cleaned.slice(0, 32) : 'W01';
  };
  const sanitizeDocId = (val: unknown) => {
    const cleaned = String(val || '').replace(/[^a-zA-Z0-9_-]/g, '');
    return cleaned.length >= 1 ? cleaned.slice(0, 160) : '';
  };

  // Step 2: Copy workers + userIndex (for non-placeholder UIDs) + compensation + invites
  const workerOps: Array<(b: ReturnType<typeof writeBatch>) => void> = [];
  for (const u of bundle.users) {
    const uUid = sanitizeDocId(u.uid);
    if (!uUid || uUid === ownerUid || u.role === 'owner') continue;
    const workerId = sanitizeWorkerId(u.workerId);
    workerOps.push((b) => {
      b.set(bizDoc(activeBizId, 'members', uUid), {
        uid: uUid,
        businessId: activeBizId,
        workerId,
        name: clampStr(String(u.name || 'Worker'), 100) || 'Worker',
        phone: clampStr(String(u.phone || ''), 24),
        email: clampStr(String(u.email || ''), 160),
        role: 'worker',
        designation: (u.designation === 'Welder' || u.designation === 'General Labourer' || u.designation === 'Other')
          ? u.designation
          : 'Other',
        active: u.active !== false,
        joiningDate: validDate(u.joiningDate),
        photoUrl: clampStr(String(u.photoUrl || ''), 500),
        language: u.language === 'ta' ? 'ta' : 'en',
        mustChangePassword: Boolean(u.mustChangePassword),
        authMode: (u.authMode === 'google' || u.authMode === 'password' || u.authMode === 'pending_link')
          ? u.authMode
          : 'pending_link',
        joinedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    if (!uUid.startsWith('wkr-')) {
      const existingWorkerIdx = await getDoc(doc(db, 'userIndex', uUid)).catch(() => null);
      if (!existingWorkerIdx || !existingWorkerIdx.exists()) {
        workerOps.push((b) => {
          b.set(doc(db, 'userIndex', uUid), {
            uid: uUid,
            businessId: activeBizId,
            role: 'worker',
            workerId,
            active: u.active !== false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
      }
    }
    counts.workers += 1;
  }
  for (const c of bundle.workerCompensation) {
    const cUid = sanitizeDocId(c.uid);
    if (!cUid) continue;
    workerOps.push((b) => {
      b.set(bizDoc(activeBizId, 'workerCompensation', cUid), {
        uid: cUid,
        workerId: sanitizeWorkerId(c.workerId),
        dailyWage: clampNum(c.dailyWage, 0, 0, 100000),
        overtimeRateHourly: clampNum(c.overtimeRateHourly, 0, 0, 20000),
        notes: clampStr(String(c.notes || ''), 500),
        updatedBy: ownerUid,
        updatedAt: serverTimestamp(),
      });
    });
  }
  for (const inv of bundle.workerInvites) {
    const invEmail = normalizeEmail(String(inv.email || ''));
    if (!isRealEmailAddress(invEmail)) continue;
    const existingInv = await getDoc(doc(db, 'workerInviteIndex', invEmail)).catch(() => null);
    if (existingInv?.exists()) {
      counts.invites += 1;
      continue;
    }
    const placeholderUid = sanitizeDocId(inv.placeholderUid) || makeId('wkr');
    const claimedByUid = inv.claimedByUid ? sanitizeDocId(inv.claimedByUid) || null : null;
    workerOps.push((b) => {
      b.set(doc(db, 'workerInviteIndex', invEmail), {
        email: invEmail,
        businessId: activeBizId,
        placeholderUid,
        workerId: sanitizeWorkerId(inv.workerId),
        name: clampStr(String(inv.name || 'Worker'), 100) || 'Worker',
        phone: clampStr(String(inv.phone || ''), 24),
        designation: (inv.designation === 'Welder' || inv.designation === 'General Labourer' || inv.designation === 'Other')
          ? inv.designation
          : 'Other',
        joiningDate: validDate(inv.joiningDate),
        photoUrl: clampStr(String(inv.photoUrl || ''), 500),
        active: inv.active !== false,
        claimed: Boolean(inv.claimed),
        claimedByUid,
        createdBy: ownerUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    counts.invites += 1;
  }
  await commitOps(workerOps);

  // Step 3: Copy attendance, tasks, notifications, announcements, auditLogs with strict schema allowlists
  const allowedDesignations = ['Owner', 'Welder', 'General Labourer', 'Other'] as const;
  const allowedAttendanceStatuses = ['working', 'checked_out', 'late', 'absent', 'missed_checkout', 'corrected'] as const;
  const allowedTaskPriorities = ['normal', 'high', 'urgent'] as const;
  const allowedTaskStatuses = ['assigned', 'accepted', 'in_progress', 'completed', 'approved', 'rejected'] as const;
  const allowedNotifTypes = [
    'check_in', 'check_out', 'task_assigned', 'task_updated', 'task_completed',
    'task_approved', 'task_rejected', 'missed_checkout', 'announcement', 'reminder',
  ] as const;
  const allowedTargetTypes = ['worker', 'attendance', 'task', 'settings', 'announcement', 'document', 'report', 'business'] as const;

  const dataOps: Array<(b: ReturnType<typeof writeBatch>) => void> = [];
  for (const a of bundle.attendance) {
    const aid = sanitizeDocId(a.attendanceId);
    const workerUid = sanitizeDocId(a.workerUid);
    if (!aid || !workerUid) continue;
    const desig = allowedDesignations.includes(a.designation as typeof allowedDesignations[number])
      ? (a.designation as typeof allowedDesignations[number])
      : 'Other';
    const status = allowedAttendanceStatuses.includes(a.status as typeof allowedAttendanceStatuses[number])
      ? (a.status as typeof allowedAttendanceStatuses[number])
      : 'checked_out';
    dataOps.push((b) => {
      b.set(bizDoc(activeBizId, 'attendance', aid), {
        attendanceId: aid,
        businessId: activeBizId,
        workerUid,
        workerId: sanitizeWorkerId(a.workerId),
        workerName: clampStr(String(a.workerName || 'Worker'), 100) || 'Worker',
        designation: desig,
        date: validDate(a.date),
        checkInAt: a.checkInAt ?? null,
        checkOutAt: a.checkOutAt ?? null,
        totalWorkingMinutes: clampNum(a.totalWorkingMinutes, 0, 0, 1440),
        status,
        isLate: Boolean(a.isLate),
        lateMinutes: clampNum(a.lateMinutes, 0, 0, 1440),
        missedCheckout: Boolean(a.missedCheckout),
        correctionReason: a.correctionReason ? clampStr(String(a.correctionReason), 400) : null,
        correctedBy: a.correctedBy ? clampStr(String(a.correctedBy), 128) : null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    counts.attendance += 1;
  }

  const migratedTaskIds = new Set<string>();
  for (const tk of bundle.tasks) {
    const tid = sanitizeDocId(tk.taskId);
    if (!tid) continue;
    const rawCode = String(tk.code || tid.slice(0, 10)).replace(/[^a-zA-Z0-9_-]/g, '');
    const code = rawCode.length >= 2 ? rawCode.slice(0, 24) : 'TASK';
    const priority = allowedTaskPriorities.includes(tk.priority as typeof allowedTaskPriorities[number])
      ? (tk.priority as typeof allowedTaskPriorities[number])
      : 'normal';
    const status = allowedTaskStatuses.includes(tk.status as typeof allowedTaskStatuses[number])
      ? (tk.status as typeof allowedTaskStatuses[number])
      : 'assigned';
    const assignedWorkerUids = Array.isArray(tk.assignedWorkerUids)
      ? tk.assignedWorkerUids.map((x) => String(x)).filter(Boolean).slice(0, 20)
      : [];
    const assignedWorkerNames = Array.isArray(tk.assignedWorkerNames)
      ? tk.assignedWorkerNames.map((x) => String(x)).filter(Boolean).slice(0, 20)
      : [];
    dataOps.push((b) => {
      b.set(bizDoc(activeBizId, 'tasks', tid), {
        taskId: tid,
        businessId: activeBizId,
        code,
        title: clampStr(String(tk.title || 'Work Task'), 140) || 'Work Task',
        description: clampStr(String(tk.description || ''), 1500),
        assignedWorkerUids,
        assignedWorkerNames,
        assignedDate: validDate(tk.assignedDate),
        deadline: validDate(tk.deadline),
        priority,
        status,
        progressPercent: clampNum(tk.progressPercent, 0, 0, 100),
        completionNotes: clampStr(String(tk.completionNotes || ''), 1000),
        ownerFeedback: clampStr(String(tk.ownerFeedback || ''), 600),
        createdBy: ownerUid,
        approvedBy: tk.approvedBy ? clampStr(String(tk.approvedBy), 128) : null,
        approvedAt: tk.approvedAt ?? null,
        completedAt: tk.completedAt ?? null,
        ownerVoiceCount: clampNum(tk.ownerVoiceCount, 0, 0, 200),
        workerVoiceCount: clampNum(tk.workerVoiceCount, 0, 0, 200),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    migratedTaskIds.add(tid);
    counts.tasks += 1;
  }

  for (const n of bundle.notifications) {
    const nid = sanitizeDocId(n.notificationId);
    if (!nid) continue;
    const type = allowedNotifTypes.includes(n.type as typeof allowedNotifTypes[number])
      ? (n.type as typeof allowedNotifTypes[number])
      : 'reminder';
    dataOps.push((b) => {
      b.set(bizDoc(activeBizId, 'notifications', nid), {
        notificationId: nid,
        businessId: activeBizId,
        recipientId: clampStr(String(n.recipientId || 'OWNER'), 128) || 'OWNER',
        recipientUid: clampStr(String(n.recipientUid || ownerUid), 128) || ownerUid,
        title: clampStr(String(n.title || 'Notification'), 140) || 'Notification',
        message: clampStr(String(n.message || 'Activity update'), 500) || 'Activity update',
        type,
        relatedId: clampStr(String(n.relatedId || ''), 160),
        read: Boolean(n.read),
        createdAt: serverTimestamp(),
      });
    });
    counts.notifications += 1;
  }

  for (const ann of bundle.announcements) {
    const annId = sanitizeDocId(ann.announcementId);
    if (!annId) continue;
    dataOps.push((b) => {
      b.set(bizDoc(activeBizId, 'announcements', annId), {
        announcementId: annId,
        businessId: activeBizId,
        title: clampStr(String(ann.title || 'Announcement'), 140) || 'Announcement',
        message: clampStr(String(ann.message || 'Update'), 1000) || 'Update',
        priority: ann.priority === 'important' ? 'important' : 'normal',
        createdBy: ownerUid,
        createdByName: clampStr(String(ann.createdByName || ownerName || 'Owner'), 100) || 'Owner',
        createdAt: serverTimestamp(),
      });
    });
    counts.announcements += 1;
  }

  for (const log of bundle.auditLogs) {
    const logId = sanitizeDocId(log.logId);
    if (!logId) continue;
    const targetType = allowedTargetTypes.includes(log.targetType as typeof allowedTargetTypes[number])
      ? (log.targetType as typeof allowedTargetTypes[number])
      : 'business';
    dataOps.push((b) => {
      b.set(bizDoc(activeBizId, 'auditLogs', logId), {
        logId,
        businessId: activeBizId,
        actorUid: ownerUid,
        actorName: clampStr(String(log.actorName || ownerName || 'Owner'), 100) || 'Owner',
        action: clampStr(String(log.action || 'migrated'), 64) || 'migrated',
        targetType,
        targetId: clampStr(String(log.targetId || ''), 160),
        reason: clampStr(String(log.reason || ''), 400),
        summary: clampStr(String(log.summary || ''), 500),
        createdAt: serverTimestamp(),
      });
    });
    counts.auditLogs += 1;
  }
  await commitOps(dataOps);

  // Step 4: Copy task voice notes AFTER tasks are committed so rules exists(.../tasks/{taskId}) passes
  const voiceOps: Array<(b: ReturnType<typeof writeBatch>) => void> = [];
  for (const [rawTid, vns] of Object.entries(bundle.voiceNotesByTask)) {
    const tid = sanitizeDocId(rawTid);
    if (!tid || !migratedTaskIds.has(tid)) continue;
    for (const vn of vns) {
      const nid = sanitizeDocId(vn.noteId);
      const senderUid = sanitizeDocId(vn.senderUid) || ownerUid;
      const audioBase64 = typeof vn.audioBase64 === 'string' ? vn.audioBase64 : '';
      if (!nid || audioBase64.length < 100 || audioBase64.length > 450000) continue;
      const rawMime = typeof vn.mimeType === 'string' ? vn.mimeType : 'audio/webm';
      const mimeType = /^audio\/[a-zA-Z0-9.+-]+(;.*)?$/.test(rawMime) ? rawMime.slice(0, 80) : 'audio/webm';
      const senderRole = vn.senderRole === 'worker' ? 'worker' : 'owner';
      const kind = vn.kind === 'progress' || vn.kind === 'feedback' ? vn.kind : 'assignment';
      voiceOps.push((b) => {
        b.set(doc(db, 'businesses', activeBizId, 'tasks', tid, 'voiceNotes', nid), {
          noteId: nid,
          taskId: tid,
          senderUid,
          senderName: clampStr(String(vn.senderName || 'User'), 100) || 'User',
          senderRole,
          kind,
          mimeType,
          audioBase64,
          durationSeconds: clampNum(vn.durationSeconds, 0, 0, 120),
          caption: clampStr(String(vn.caption || ''), 240),
          createdAt: serverTimestamp(),
        });
      });
      counts.voiceNotes += 1;
    }
  }
  await commitOps(voiceOps);

  return { businessId: activeBizId, migratedCounts: counts };
}

// =============================================================================
// MULTI-ADMIN INVITATION, PERMISSIONS, OWNERSHIP TRANSFER & SESSION REGISTRY
// =============================================================================

export async function createAdminInvite(
  businessId: string,
  businessName: string,
  input: {
    name: string;
    email: string;
    phone: string;
    permissions: AdminPermissions;
    expiresInDays?: number;
  },
  actor: { uid: string; name: string }
): Promise<{ invite: AdminInvite; inviteUrl: string }> {
  const email = normalizeEmail(input.email);
  if (input.name.trim().length < 2) {
    throw new Error('Administrator full name must be at least 2 characters.');
  }
  if (!isRealEmailAddress(email)) {
    throw new Error('Please enter a valid email address for the administrator.');
  }

  // Ensure email doesn't already have an active invite in another business
  try {
    const existingIdx = await getDoc(doc(db, 'adminInviteIndex', email));
    if (existingIdx.exists()) {
      const data = existingIdx.data() as AdminInviteIndexEntry;
      if (data.businessId !== businessId && !data.revoked && !data.claimed) {
        throw new Error('This email already has a pending admin invite for another business.');
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('another business')) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
      throw new Error('This email already has an admin invitation in another business workspace.');
    }
    throw err;
  }

  const token = generateSecureInviteToken();
  const days = Math.min(30, Math.max(1, Number(input.expiresInDays) || 7));
  const expiresAtMs = Date.now() + days * 24 * 60 * 60 * 1000;
  const expiresAt = Timestamp.fromMillis(expiresAtMs);

  const inviteData: AdminInvite = {
    token,
    email,
    businessId,
    businessName: clampStr(businessName, 120) || 'Workspace',
    name: clampStr(input.name, 100),
    phone: clampStr(input.phone || '', 24),
    role: 'business_admin',
    permissions: { ...input.permissions },
    active: true,
    claimed: false,
    revoked: false,
    claimedByUid: null,
    expiresAtMs,
    expiresAt,
    invitedBy: actor.uid,
    invitedByName: clampStr(actor.name || 'Primary Owner', 100),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'adminInvites', token), {
      ...inviteData,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'adminInviteIndex', email), {
      email,
      token,
      businessId,
      businessName: inviteData.businessName,
      role: 'business_admin',
      claimed: false,
      revoked: false,
      expiresAtMs,
      invitedBy: actor.uid,
      updatedAt: serverTimestamp(),
    });
    const logId = makeId('log');
    batch.set(bizDoc(businessId, 'auditLogs', logId), {
      logId,
      businessId,
      actorUid: actor.uid,
      actorName: clampStr(actor.name || 'Primary Owner', 100),
      action: 'INVITE_ADMIN',
      targetType: 'admin',
      targetId: email,
      reason: `Invited as Business Admin (expires in ${days}d)`,
      summary: `Invited ${inviteData.name} (${email}) as Business Admin`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();

    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const inviteUrl = `${origin}/join-admin?token=${encodeURIComponent(token)}`;
    return { invite: inviteData, inviteUrl };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `adminInvites/${token}`);
  }
}

export async function revokeAdminInvite(
  businessId: string,
  invite: AdminInvite,
  actor: { uid: string; name: string }
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'adminInvites', invite.token), {
      revoked: true,
      active: false,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'adminInviteIndex', invite.email), {
      revoked: true,
      updatedAt: serverTimestamp(),
    });
    const logId = makeId('log');
    batch.set(bizDoc(businessId, 'auditLogs', logId), {
      logId,
      businessId,
      actorUid: actor.uid,
      actorName: clampStr(actor.name || 'Primary Owner', 100),
      action: 'REVOKE_ADMIN_INVITE',
      targetType: 'admin',
      targetId: invite.email,
      reason: 'Invitation revoked by primary owner',
      summary: `Revoked pending admin invite for ${invite.name} (${invite.email})`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `adminInvites/${invite.token}`);
  }
}

export async function fetchAdminInviteByToken(token: string): Promise<AdminInvite | null> {
  const clean = token.trim();
  if (clean.length < 24 || clean.length > 96) return null;
  try {
    const snap = await getDoc(doc(db, 'adminInvites', clean));
    return snap.exists() ? (snap.data() as AdminInvite) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `adminInvites/${clean}`);
  }
}

export async function fetchAdminInviteIndex(email: string): Promise<AdminInviteIndexEntry | null> {
  const norm = normalizeEmail(email);
  if (!isRealEmailAddress(norm)) return null;
  try {
    const snap = await getDoc(doc(db, 'adminInviteIndex', norm));
    return snap.exists() ? (snap.data() as AdminInviteIndexEntry) : null;
  } catch {
    return null;
  }
}

export async function claimAdminInvite(
  token: string,
  user: { uid: string; email: string; emailVerified: boolean; displayName?: string | null }
): Promise<{ businessId: string; profile: UserProfile }> {
  const normEmail = normalizeEmail(user.email);
  const existingIdx = await fetchUserIndex(user.uid).catch(() => null);
  if (existingIdx?.businessId) {
    throw new Error('This account is already linked to a business workspace. Sign in with a separate account to accept this admin invite.');
  }

  let invite: AdminInvite | null = null;
  try {
    invite = await fetchAdminInviteByToken(token);
  } catch {
    throw new Error('Unable to access this invitation. Make sure you are signed in with the exact invited email address.');
  }

  const check = validateAdminInviteAcceptance(invite, normEmail, user.emailVerified);
  if (!check.ok || !invite) {
    throw new Error(check.ok ? 'Invalid invitation.' : check.error);
  }

  const adminId = `ADMIN-${user.uid.slice(0, 6).toUpperCase()}`;
  const memberProfile: UserProfile = {
    uid: user.uid,
    businessId: invite.businessId,
    workerId: adminId,
    name: clampStr(invite.name || user.displayName || 'Business Admin', 100),
    phone: clampStr(invite.phone || '', 24),
    email: normEmail,
    role: 'business_admin',
    designation: 'Admin',
    active: true,
    joiningDate: getIstDateKey(),
    photoUrl: '',
    language: 'en',
    mustChangePassword: false,
    authMode: 'google',
    invitedBy: invite.invitedBy,
    permissions: { ...invite.permissions },
  };

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'adminInvites', invite.token), {
      claimed: true,
      claimedByUid: user.uid,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'adminInviteIndex', normEmail), {
      claimed: true,
      updatedAt: serverTimestamp(),
    });
    batch.set(bizDoc(invite.businessId, 'members', user.uid), {
      ...memberProfile,
      joinedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'userIndex', user.uid), {
      uid: user.uid,
      businessId: invite.businessId,
      role: 'business_admin',
      workerId: adminId,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { businessId: invite.businessId, profile: memberProfile };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `businesses/${invite.businessId}/members/${user.uid}`);
  }
}

export async function updateBusinessAdminPermissions(
  businessId: string,
  adminMember: UserProfile,
  permissions: AdminPermissions,
  actor: { uid: string; name: string }
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(bizDoc(businessId, 'members', adminMember.uid), {
      permissions: { ...permissions },
      updatedAt: serverTimestamp(),
    });
    const logId = makeId('log');
    batch.set(bizDoc(businessId, 'auditLogs', logId), {
      logId,
      businessId,
      actorUid: actor.uid,
      actorName: clampStr(actor.name || 'Primary Owner', 100),
      action: 'UPDATE_ADMIN_PERMISSIONS',
      targetType: 'admin',
      targetId: adminMember.uid,
      reason: 'Updated Business Admin permissions',
      summary: `Updated permissions for ${adminMember.name} (${adminMember.email || adminMember.workerId})`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/members/${adminMember.uid}`);
  }
}

export async function toggleBusinessAdminActive(
  businessId: string,
  adminMember: UserProfile,
  active: boolean,
  actor: { uid: string; name: string }
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(bizDoc(businessId, 'members', adminMember.uid), {
      active,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'userIndex', adminMember.uid), {
      active,
      updatedAt: serverTimestamp(),
    });
    const logId = makeId('log');
    batch.set(bizDoc(businessId, 'auditLogs', logId), {
      logId,
      businessId,
      actorUid: actor.uid,
      actorName: clampStr(actor.name || 'Primary Owner', 100),
      action: active ? 'RESTORE_ADMIN' : 'REVOKE_ADMIN',
      targetType: 'admin',
      targetId: adminMember.uid,
      reason: active ? 'Admin access restored' : 'Admin access revoked',
      summary: `${active ? 'Restored' : 'Revoked'} admin access for ${adminMember.name}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/members/${adminMember.uid}`);
  }
}

export async function removeBusinessAdmin(
  businessId: string,
  adminMember: UserProfile,
  actor: { uid: string; name: string },
  sessionsToRevoke: UserSessionRecord[] = []
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(bizDoc(businessId, 'members', adminMember.uid));
    batch.delete(doc(db, 'userIndex', adminMember.uid));
    for (const s of sessionsToRevoke) {
      if (s.uid === adminMember.uid && !s.revoked) {
        batch.update(bizDoc(businessId, 'sessions', s.sessionId), {
          revoked: true,
          revokedAt: serverTimestamp(),
          revokedBy: actor.uid,
        });
      }
    }
    const logId = makeId('log');
    batch.set(bizDoc(businessId, 'auditLogs', logId), {
      logId,
      businessId,
      actorUid: actor.uid,
      actorName: clampStr(actor.name || 'Primary Owner', 100),
      action: 'REMOVE_ADMIN',
      targetType: 'admin',
      targetId: adminMember.uid,
      reason: 'Removed administrator from business workspace',
      summary: `Removed admin ${adminMember.name} (${adminMember.email || adminMember.workerId})`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `businesses/${businessId}/members/${adminMember.uid}`);
  }
}

export async function transferPrimaryOwnership(
  businessId: string,
  currentOwner: { uid: string; name: string },
  targetAdmin: UserProfile
): Promise<void> {
  if (targetAdmin.uid === currentOwner.uid) {
    throw new Error('You are already the Primary Owner.');
  }
  if (!targetAdmin.active) {
    throw new Error('Ownership can only be transferred to an active Business Admin.');
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'businesses', businessId), {
      ownerUid: targetAdmin.uid,
      updatedAt: serverTimestamp(),
    });
    batch.update(bizDoc(businessId, 'members', targetAdmin.uid), {
      role: 'primary_owner',
      designation: 'Owner',
      permissions: FULL_ADMIN_PERMISSIONS,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'userIndex', targetAdmin.uid), {
      role: 'primary_owner',
      updatedAt: serverTimestamp(),
    });
    batch.update(bizDoc(businessId, 'members', currentOwner.uid), {
      role: 'business_admin',
      designation: 'Admin',
      permissions: FULL_ADMIN_PERMISSIONS,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'userIndex', currentOwner.uid), {
      role: 'business_admin',
      updatedAt: serverTimestamp(),
    });
    const logId = makeId('log');
    batch.set(bizDoc(businessId, 'auditLogs', logId), {
      logId,
      businessId,
      actorUid: currentOwner.uid,
      actorName: clampStr(currentOwner.name || 'Primary Owner', 100),
      action: 'TRANSFER_OWNERSHIP',
      targetType: 'business',
      targetId: targetAdmin.uid,
      reason: 'Primary ownership transferred',
      summary: `Transferred primary ownership from ${currentOwner.name} to ${targetAdmin.name}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}`);
  }
}

export async function registerUserSession(
  businessId: string,
  user: { uid: string; name: string; email: string },
  sessionId: string
): Promise<UserSessionRecord> {
  const ref = bizDoc(businessId, 'sessions', sessionId);
  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      const existing = existingSnap.data() as UserSessionRecord;
      if (existing.uid === user.uid) {
        if (existing.revoked) {
          return existing;
        }
        const nowMs = Date.now();
        await updateDoc(ref, {
          lastActiveAt: serverTimestamp(),
          lastActiveAtMs: nowMs,
        }).catch(() => undefined);
        return { ...existing, lastActiveAtMs: nowMs };
      }
    }
  } catch {
    // Proceed to create if read fails due to missing doc
  }

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const info = parseDeviceInfo(ua);
  const nowMs = Date.now();
  const record: UserSessionRecord = {
    sessionId,
    uid: user.uid,
    userName: clampStr(user.name || 'User', 100),
    userEmail: clampStr(user.email || '', 160),
    businessId,
    deviceLabel: info.deviceLabel,
    browser: info.browser,
    os: info.os,
    loginAtMs: nowMs,
    lastActiveAtMs: nowMs,
    revoked: false,
    revokedAt: null,
    revokedBy: null,
  };
  await setDoc(ref, {
    ...record,
    loginAt: serverTimestamp(),
    lastActiveAt: serverTimestamp(),
  });
  return record;
}

export async function heartbeatUserSession(businessId: string, sessionId: string): Promise<void> {
  try {
    await updateDoc(bizDoc(businessId, 'sessions', sessionId), {
      lastActiveAt: serverTimestamp(),
      lastActiveAtMs: Date.now(),
    });
  } catch {
    // Non-fatal offline/transient heartbeat error
  }
}

export async function revokeUserSession(
  businessId: string,
  sessionId: string,
  actorUid: string
): Promise<void> {
  try {
    await updateDoc(bizDoc(businessId, 'sessions', sessionId), {
      revoked: true,
      revokedAt: serverTimestamp(),
      revokedBy: actorUid,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/sessions/${sessionId}`);
  }
}

export async function revokeOtherUserSessions(
  businessId: string,
  uid: string,
  currentSessionId: string,
  allSessions: UserSessionRecord[]
): Promise<number> {
  const targets = allSessions.filter((s) => s.uid === uid && s.sessionId !== currentSessionId && !s.revoked);
  if (targets.length === 0) return 0;
  try {
    const batch = writeBatch(db);
    for (const s of targets) {
      batch.update(bizDoc(businessId, 'sessions', s.sessionId), {
        revoked: true,
        revokedAt: serverTimestamp(),
        revokedBy: uid,
      });
    }
    await batch.commit();
    return targets.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/sessions`);
  }
}
