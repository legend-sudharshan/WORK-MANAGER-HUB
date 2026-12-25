/**
 * Pure workforce domain rules, validation, aggregations, and safe CSV utilities.
 */
import type { TaskStatus, AttendanceStatus, AdminPermissions } from '../types/models';
import { DEFAULT_BUSINESS_ADMIN_PERMISSIONS } from '../types/models';

export const WORKER_ID_REGEX = /^[a-zA-Z0-9_-]{2,32}$/;
export const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,160}$/;
export const BUSINESS_ID_REGEX = /^[a-z0-9_-]{3,64}$/;

export function isValidBusinessId(value: string): boolean {
  return BUSINESS_ID_REGEX.test(value.trim());
}

export function generateBusinessSlug(businessName: string): string {
  const base = businessName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  return base.length >= 3 ? base : 'workspace';
}

export function generateBusinessId(businessName: string, randomSuffix?: string): string {
  const slug = generateBusinessSlug(businessName);
  const suffix = (randomSuffix || Math.random().toString(36).slice(2, 8))
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 8);
  return `${slug}-${suffix || '001'}`.slice(0, 64);
}

export function deriveWorkspaceCode(businessName: string): string {
  const words = businessName
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 2) {
    return words
      .slice(0, 4)
      .map((w) => w[0])
      .join('')
      .slice(0, 4);
  }
  return (words[0] || 'BIZ').slice(0, 3);
}

export function validateBusinessRegistration(input: {
  ownerName: string;
  ownerEmail: string;
  ownerPhone: string;
  password?: string;
  requirePassword?: boolean;
  businessName: string;
  address: string;
  businessPhone: string;
  logoUrl?: string;
}): { ok: true } | { ok: false; error: string } {
  if (input.ownerName.trim().length < 2) {
    return { ok: false, error: 'Owner full name must be at least 2 characters.' };
  }
  if (input.ownerEmail && !/^[^/\s@]+@[^/\s@]+\.[^/\s@]+$/.test(normalizeEmail(input.ownerEmail))) {
    return { ok: false, error: 'Please enter a valid owner email address.' };
  }
  if (input.requirePassword && (!input.password || input.password.trim().length < 6)) {
    return { ok: false, error: 'Password must be at least 6 characters.' };
  }
  if (input.businessName.trim().length < 2) {
    return { ok: false, error: 'Business name must be at least 2 characters.' };
  }
  if (input.address.trim().length < 2) {
    return { ok: false, error: 'Business address is required.' };
  }
  if (input.businessPhone.trim().length < 6) {
    return { ok: false, error: 'Business phone number must be at least 6 digits.' };
  }
  if (input.logoUrl && !isSafeHttpUrl(input.logoUrl)) {
    return { ok: false, error: 'Business logo URL must start with http:// or https://.' };
  }
  return { ok: true };
}

export function canAccessTenant(
  callerBusinessId: string | null | undefined,
  targetBusinessId: string | null | undefined
): boolean {
  if (!callerBusinessId || !targetBusinessId) return false;
  return callerBusinessId === targetBusinessId && isValidBusinessId(targetBusinessId);
}

export function isPrimaryOwnerRole(
  role: string | null | undefined,
  uid?: string | null,
  businessOwnerUid?: string | null
): boolean {
  if (businessOwnerUid && uid && uid === businessOwnerUid) return true;
  return role === 'owner' || role === 'primary_owner';
}

export function isAdminRole(role: string | null | undefined): boolean {
  return role === 'owner' || role === 'primary_owner' || role === 'business_admin';
}

export function formatRoleLabel(
  role: string | null | undefined,
  uid?: string | null,
  businessOwnerUid?: string | null
): string {
  if (isPrimaryOwnerRole(role, uid, businessOwnerUid)) return 'Primary Owner';
  if (role === 'business_admin') return 'Business Admin';
  return 'Worker';
}

export function hasAdminPermission(
  profile: { uid?: string; role?: string; active?: boolean; permissions?: Partial<AdminPermissions> } | null | undefined,
  businessOwnerUid: string | null | undefined,
  permission: keyof AdminPermissions
): boolean {
  if (!profile || profile.active === false) return false;
  if (isPrimaryOwnerRole(profile.role, profile.uid, businessOwnerUid)) return true;
  if (profile.role !== 'business_admin') return false;
  const perms = profile.permissions || DEFAULT_BUSINESS_ADMIN_PERMISSIONS;
  return Boolean(perms[permission]);
}

export function canOwnerManageTenant(
  callerUid: string | null | undefined,
  callerRole: string | null | undefined,
  callerBusinessId: string | null | undefined,
  business: { businessId: string; ownerUid: string; active: boolean }
): boolean {
  if (!callerUid || !isAdminRole(callerRole) || !business.active) return false;
  if (!canAccessTenant(callerBusinessId, business.businessId)) return false;
  if (callerUid === business.ownerUid) return true;
  return callerRole === 'business_admin';
}

export function canRevokeAdminMember(
  callerUid: string | null | undefined,
  callerRole: string | null | undefined,
  targetUid: string | null | undefined,
  businessOwnerUid: string | null | undefined
): boolean {
  if (!callerUid || !targetUid || !businessOwnerUid) return false;
  if (callerUid === targetUid) return false;
  if (targetUid === businessOwnerUid) return false;
  return isPrimaryOwnerRole(callerRole, callerUid, businessOwnerUid);
}

export function canTransferOwnership(
  callerUid: string | null | undefined,
  businessOwnerUid: string | null | undefined,
  target: { uid: string; role: string; active: boolean; businessId?: string } | null | undefined,
  businessId: string | null | undefined
): boolean {
  if (!callerUid || !businessOwnerUid || !target || !businessId) return false;
  if (callerUid !== businessOwnerUid) return false;
  if (target.uid === businessOwnerUid) return false;
  if (!target.active) return false;
  if (target.businessId && target.businessId !== businessId) return false;
  return isAdminRole(target.role);
}

export function generateSecureInviteToken(): string {
  const bytes = new Uint8Array(24);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function isInviteExpired(expiresAtMs: number | null | undefined, nowMs = Date.now()): boolean {
  if (!expiresAtMs || !Number.isFinite(expiresAtMs)) return true;
  return nowMs >= expiresAtMs;
}

export function validateAdminInviteAcceptance(
  invite: {
    email: string;
    claimed: boolean;
    revoked: boolean;
    active: boolean;
    expiresAtMs: number;
  } | null | undefined,
  callerEmail: string | null | undefined,
  callerEmailVerified: boolean,
  nowMs = Date.now()
): { ok: true } | { ok: false; error: string } {
  if (!invite) return { ok: false, error: 'Invitation not found or has been deleted.' };
  if (invite.revoked || !invite.active) {
    return { ok: false, error: 'This invitation has been revoked by the primary owner.' };
  }
  if (invite.claimed) {
    return { ok: false, error: 'This invitation has already been used.' };
  }
  if (isInviteExpired(invite.expiresAtMs, nowMs)) {
    return { ok: false, error: 'This invitation link has expired. Ask the primary owner to send a new one.' };
  }
  const normCaller = normalizeEmail(callerEmail);
  const normInvite = normalizeEmail(invite.email);
  if (!normCaller || normCaller !== normInvite) {
    return {
      ok: false,
      error: `This invitation was issued for ${invite.email}. Please sign in with that exact email address.`,
    };
  }
  if (!callerEmailVerified) {
    return {
      ok: false,
      error: 'Please verify your email or sign in with Google using the invited email address.',
    };
  }
  return { ok: true };
}

export function parseDeviceInfo(userAgent: string): {
  deviceLabel: string;
  browser: string;
  os: string;
} {
  const ua = userAgent || '';
  let os = 'Unknown OS';
  if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone/i.test(ua)) os = 'iPhone (iOS)';
  else if (/iPad/i.test(ua)) os = 'iPad (iPadOS)';
  else if (/Windows NT/i.test(ua)) os = 'Windows';
  else if (/Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\//i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  const isMobile = /Android|iPhone|Mobile/i.test(ua);
  const isTablet = /iPad|Tablet/i.test(ua);
  const form = isTablet ? 'Tablet' : isMobile ? 'Phone' : 'Desktop/Laptop';

  return {
    deviceLabel: `${os} · ${browser} (${form})`,
    browser,
    os,
  };
}

const WORKER_ALLOWED_TARGET_STATUSES: ReadonlySet<TaskStatus> = new Set([
  'accepted',
  'in_progress',
  'completed',
]);

export function canWorkerTransitionTask(currentStatus: TaskStatus, nextStatus: TaskStatus): boolean {
  // Approved tasks are terminal-locked against worker changes
  if (currentStatus === 'approved') return false;
  // Workers can NEVER approve or reject their own work
  if (!WORKER_ALLOWED_TARGET_STATUSES.has(nextStatus)) return false;

  const allowedMap: Record<TaskStatus, TaskStatus[]> = {
    assigned: ['accepted', 'in_progress', 'completed'],
    accepted: ['in_progress', 'completed'],
    in_progress: ['completed', 'in_progress'],
    completed: ['in_progress', 'completed'],
    rejected: ['accepted', 'in_progress', 'completed'],
    approved: [],
  };

  return allowedMap[currentStatus].includes(nextStatus);
}

export function isValidWorkerId(value: string): boolean {
  return WORKER_ID_REGEX.test(value.trim());
}

export function normalizeEmail(input: string | null | undefined): string {
  return (input || '').trim().toLowerCase();
}

export function isRealEmailAddress(input: string | null | undefined): boolean {
  const email = normalizeEmail(input);
  if (!email || email.endsWith('.local')) return false;
  return /^[^/\s@]+@[^/\s@]+\.[^/\s@]+$/.test(email);
}

export function normalizeWorkerIdToEmail(
  input: string,
  domain = 'spindustries.local',
  workspaceCode?: string
): string {
  const trimmed = normalizeEmail(input);
  if (trimmed.includes('@')) return trimmed;
  const safeId = trimmed.replace(/[^a-z0-9._-]/g, '');
  if (workspaceCode) {
    const safeWs = workspaceCode.toLowerCase().replace(/[^a-z0-9-]/g, '');
    if (safeWs) {
      return `${safeId}@${safeWs}.workers.local`;
    }
  }
  return `${safeId}@${domain}`;
}

export function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

export type WorkerAccessBadge =
  | 'linked_google'
  | 'password_login'
  | 'awaiting_google'
  | 'invite_missing'
  | 'invite_mismatch'
  | 'invite_claimed_pending_merge'
  | 'no_email';

export interface MinimalInviteForState {
  email: string;
  placeholderUid: string;
  workerId: string;
  designation: string;
  active: boolean;
  claimed: boolean;
  claimedByUid?: string | null;
}

export function deriveWorkerAccessBadge(
  worker: { uid: string; email?: string; workerId: string; designation: string; active: boolean; authMode?: string },
  invite: MinimalInviteForState | undefined
): WorkerAccessBadge {
  const isPlaceholder = worker.uid.startsWith('wkr-');
  if (!isPlaceholder) {
    return worker.authMode === 'password' ? 'password_login' : 'linked_google';
  }
  if (!isRealEmailAddress(worker.email)) {
    return 'no_email';
  }
  if (!invite) {
    return 'invite_missing';
  }
  if (invite.claimed) {
    return 'invite_claimed_pending_merge';
  }
  const fieldsMatch =
    invite.placeholderUid === worker.uid &&
    invite.workerId === worker.workerId &&
    invite.designation === (worker.designation === 'Owner' ? 'Other' : worker.designation) &&
    invite.active === worker.active;
  return fieldsMatch ? 'awaiting_google' : 'invite_mismatch';
}

export function isSafeHttpUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function neutralizeCsvCell(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  // Mitigate CSV formula injection (=, +, -, @, tab, CR)
  const needsPrefix = /^[=+\-@\t\r]/.test(raw);
  const safe = needsPrefix ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildCsvDocument(headers: string[], rows: Array<Array<string | number | boolean | null | undefined>>): string {
  const lines = [headers.map(neutralizeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(neutralizeCsvCell).join(','));
  }
  // UTF-8 BOM so Microsoft Excel properly renders Tamil characters
  return '\uFEFF' + lines.join('\r\n');
}

export interface MinimalAttendance {
  workerUid: string;
  date: string;
  status: AttendanceStatus;
  hasCheckOut: boolean;
  totalWorkingMinutes: number;
  isLate: boolean;
  missedCheckout: boolean;
}

export interface MinimalTask {
  status: TaskStatus;
}

export interface DashboardKpis {
  totalWorkers: number;
  presentToday: number;
  absentToday: number;
  currentlyWorking: number;
  checkedOut: number;
  missedCheckouts: number;
  lateToday: number;
  activeAssignments: number;
  completedAssignments: number;
  pendingAssignments: number;
}

export function computeDashboardKpis(
  activeWorkerUids: string[],
  todayAttendance: MinimalAttendance[],
  allAttendance: MinimalAttendance[],
  tasks: MinimalTask[],
  todayKey: string
): DashboardKpis {
  const activeSet = new Set(activeWorkerUids);
  const presentSet = new Set<string>();
  let currentlyWorking = 0;
  let checkedOut = 0;
  let lateToday = 0;

  for (const rec of todayAttendance) {
    if (!activeSet.has(rec.workerUid)) continue;
    if (rec.status !== 'absent') {
      presentSet.add(rec.workerUid);
    }
    if (rec.isLate) lateToday += 1;
    if (!rec.hasCheckOut && (rec.status === 'working' || rec.status === 'late')) {
      currentlyWorking += 1;
    } else if (rec.hasCheckOut || rec.status === 'checked_out' || rec.status === 'corrected') {
      checkedOut += 1;
    }
  }

  let missedCheckouts = 0;
  for (const rec of allAttendance) {
    if (rec.missedCheckout || (rec.date < todayKey && !rec.hasCheckOut && rec.status !== 'absent')) {
      missedCheckouts += 1;
    }
  }

  let activeAssignments = 0;
  let completedAssignments = 0;
  let pendingAssignments = 0;
  for (const task of tasks) {
    if (task.status === 'in_progress' || task.status === 'accepted') {
      activeAssignments += 1;
    } else if (task.status === 'completed' || task.status === 'approved') {
      completedAssignments += 1;
    } else if (task.status === 'assigned' || task.status === 'rejected') {
      pendingAssignments += 1;
    }
  }

  return {
    totalWorkers: activeWorkerUids.length,
    presentToday: presentSet.size,
    absentToday: Math.max(0, activeWorkerUids.length - presentSet.size),
    currentlyWorking,
    checkedOut,
    missedCheckouts,
    lateToday,
    activeAssignments,
    completedAssignments,
    pendingAssignments,
  };
}
