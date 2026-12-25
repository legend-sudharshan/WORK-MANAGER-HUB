import type { Timestamp } from 'firebase/firestore';

export type Language = 'en' | 'ta';
export type UserRole = 'owner' | 'primary_owner' | 'business_admin' | 'worker';
export type Designation = 'Owner' | 'Admin' | 'Welder' | 'General Labourer' | 'Other';
export type AuthMode = 'google' | 'password' | 'pending_link';

export interface AdminPermissions {
  manageWorkers: boolean;
  manageTasks: boolean;
  manageAttendance: boolean;
  viewReports: boolean;
  manageSettings: boolean;
  manageCompensation: boolean;
  viewAuditLogs: boolean;
}

export const FULL_ADMIN_PERMISSIONS: AdminPermissions = {
  manageWorkers: true,
  manageTasks: true,
  manageAttendance: true,
  viewReports: true,
  manageSettings: true,
  manageCompensation: true,
  viewAuditLogs: true,
};

export const DEFAULT_BUSINESS_ADMIN_PERMISSIONS: AdminPermissions = {
  manageWorkers: true,
  manageTasks: true,
  manageAttendance: true,
  viewReports: true,
  manageSettings: false,
  manageCompensation: false,
  viewAuditLogs: true,
};

export const BUSINESS_CATEGORIES = [
  'Manufacturing',
  'Steel Fabrication',
  'Welding',
  'Construction',
  'Workshop',
  'Retail',
  'Other',
] as const;

export type BusinessCategory = (typeof BUSINESS_CATEGORIES)[number];

export const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

export type Weekday = (typeof WEEKDAYS)[number];

export type AttendanceStatus =
  | 'working'
  | 'checked_out'
  | 'late'
  | 'absent'
  | 'missed_checkout'
  | 'corrected';

export type TaskPriority = 'normal' | 'high' | 'urgent';
export type TaskStatus =
  | 'assigned'
  | 'accepted'
  | 'in_progress'
  | 'completed'
  | 'approved'
  | 'rejected';

export type NotificationType =
  | 'check_in'
  | 'check_out'
  | 'task_assigned'
  | 'task_updated'
  | 'task_completed'
  | 'task_approved'
  | 'task_rejected'
  | 'missed_checkout'
  | 'announcement'
  | 'reminder';

export const WORKER_EMAIL_DOMAIN = 'workers.local';
export const LEGACY_WORKER_EMAIL_DOMAIN = 'spindustries.local';

export const DEFAULT_WORKSPACE_SETTINGS: BusinessWorkspaceSettings = {
  shiftStartIst: '08:30',
  shiftEndIst: '17:30',
  gracePeriodMinutes: 15,
  standardWorkMinutes: 480,
  overtimeEnabled: true,
  weeklyHolidays: ['Sunday'],
  defaultTaskPriority: 'normal',
  defaultLanguage: 'en',
  allowWorkerSelfCheckIn: true,
  lateArrivalAction: 'flag',
};

export const BUSINESS_DEFAULTS = {
  businessName: 'WorkForce Pro',
  businessType: 'Multi-Business Workforce Management',
  category: 'Manufacturing' as BusinessCategory,
  address: '',
  contactNumber: '',
  logoUrl: '',
  shiftStartIst: '08:30',
  shiftEndIst: '17:30',
  gracePeriodMinutes: 15,
  standardWorkMinutes: 480,
  overtimeEnabled: true,
  weeklyHolidays: ['Sunday'] as Weekday[],
  defaultTaskPriority: 'normal' as TaskPriority,
  defaultLanguage: 'en' as Language,
  allowWorkerSelfCheckIn: true,
  lateArrivalAction: 'flag' as 'flag' | 'notify_owner',
} as const;

export interface BusinessWorkspaceSettings {
  shiftStartIst: string; // HH:MM
  shiftEndIst: string; // HH:MM
  gracePeriodMinutes: number;
  standardWorkMinutes: number;
  overtimeEnabled: boolean;
  weeklyHolidays: string[];
  defaultTaskPriority: TaskPriority;
  defaultLanguage: Language;
  allowWorkerSelfCheckIn: boolean;
  lateArrivalAction: 'flag' | 'notify_owner';
}

export interface BusinessProfile {
  businessId: string;
  businessName: string;
  category: BusinessCategory;
  businessType: string;
  address: string;
  phone: string;
  logoUrl: string;
  ownerUid: string;
  active: boolean;
  settings: BusinessWorkspaceSettings;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserIndexRecord {
  uid: string;
  businessId: string;
  role: UserRole;
  workerId: string;
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserProfile {
  uid: string;
  businessId?: string;
  workerId: string;
  name: string;
  phone: string;
  email?: string;
  role: UserRole;
  designation: Designation;
  active: boolean;
  joiningDate: string; // YYYY-MM-DD
  photoUrl?: string;
  language: Language;
  mustChangePassword?: boolean;
  authMode?: AuthMode;
  invitedBy?: string | null;
  permissions?: AdminPermissions;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  joinedAt?: Timestamp;
}

export interface AdminInvite {
  token: string;
  email: string;
  businessId: string;
  businessName: string;
  name: string;
  phone: string;
  role: 'business_admin';
  permissions: AdminPermissions;
  active: boolean;
  claimed: boolean;
  revoked: boolean;
  claimedByUid?: string | null;
  expiresAtMs: number;
  expiresAt?: Timestamp;
  invitedBy: string;
  invitedByName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AdminInviteIndexEntry {
  email: string;
  token: string;
  businessId: string;
  businessName: string;
  role: 'business_admin';
  claimed: boolean;
  revoked: boolean;
  expiresAtMs: number;
  invitedBy: string;
  updatedAt?: Timestamp;
}

export interface UserSessionRecord {
  sessionId: string;
  uid: string;
  userName: string;
  userEmail: string;
  businessId: string;
  deviceLabel: string;
  browser: string;
  os: string;
  loginAtMs: number;
  lastActiveAtMs: number;
  loginAt?: Timestamp;
  lastActiveAt?: Timestamp;
  revoked: boolean;
  revokedAt?: Timestamp | null;
  revokedBy?: string | null;
}

export interface WorkerCompensation {
  uid: string;
  workerId: string;
  dailyWage: number;
  overtimeRateHourly: number;
  notes: string;
  updatedBy: string;
  updatedAt?: Timestamp;
}

export interface AttendanceRecord {
  attendanceId: string;
  businessId?: string;
  workerUid: string;
  workerId: string;
  workerName: string;
  designation: Designation;
  date: string; // YYYY-MM-DD in IST
  checkInAt?: Timestamp | null;
  checkOutAt?: Timestamp | null;
  totalWorkingMinutes: number;
  status: AttendanceStatus;
  isLate: boolean;
  lateMinutes: number;
  missedCheckout: boolean;
  correctionReason?: string | null;
  correctedBy?: string | null;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  hasPendingWrites?: boolean;
}

export interface WorkTask {
  taskId: string;
  businessId?: string;
  code: string;
  title: string;
  description: string;
  assignedWorkerUids: string[];
  assignedWorkerNames: string[];
  assignedDate: string;
  deadline: string;
  priority: TaskPriority;
  status: TaskStatus;
  progressPercent: number;
  completionNotes: string;
  ownerFeedback: string;
  createdBy: string;
  approvedBy?: string | null;
  approvedAt?: Timestamp | null;
  completedAt?: Timestamp | null;
  ownerVoiceCount?: number;
  workerVoiceCount?: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  hasPendingWrites?: boolean;
}

export interface NotificationItem {
  notificationId: string;
  businessId?: string;
  recipientId: string; // 'OWNER' or worker uid
  recipientUid: string;
  title: string;
  message: string;
  type: NotificationType;
  relatedId: string;
  read: boolean;
  createdAt?: Timestamp;
}

export interface Announcement {
  announcementId: string;
  businessId?: string;
  title: string;
  message: string;
  priority: 'normal' | 'important';
  createdBy: string;
  createdByName: string;
  createdAt?: Timestamp;
}

export interface BusinessSettings {
  businessId?: string;
  businessName: string;
  businessType: string;
  category: BusinessCategory;
  address: string;
  contactNumber: string;
  logoUrl: string;
  shiftStartIst: string; // HH:MM
  shiftEndIst: string; // HH:MM
  gracePeriodMinutes: number;
  standardWorkMinutes: number;
  overtimeEnabled: boolean;
  weeklyHolidays: string[];
  defaultTaskPriority: TaskPriority;
  defaultLanguage: Language;
  allowWorkerSelfCheckIn: boolean;
  lateArrivalAction: 'flag' | 'notify_owner';
  ownerUid: string;
  updatedAt?: Timestamp;
}

export interface AuditLog {
  logId: string;
  businessId?: string;
  actorUid: string;
  actorName: string;
  action: string;
  targetType: 'worker' | 'admin' | 'attendance' | 'task' | 'settings' | 'announcement' | 'document' | 'report' | 'business' | 'session';
  targetId: string;
  reason: string;
  summary: string;
  createdAt?: Timestamp;
}

export interface WorkerInvite {
  email: string;
  businessId?: string;
  placeholderUid: string;
  workerId: string;
  name: string;
  phone: string;
  designation: Exclude<Designation, 'Owner'>;
  joiningDate: string;
  photoUrl?: string;
  active: boolean;
  claimed: boolean;
  claimedByUid?: string | null;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SavedReportRecord {
  reportId: string;
  businessId: string;
  title: string;
  mode: 'daily' | 'weekly' | 'monthly';
  periodKey: string;
  totalWorkers: number;
  presentDays: number;
  totalHours: number;
  overtimeHours: number;
  completedTasks: number;
  pendingTasks: number;
  createdBy: string;
  createdByName: string;
  createdAt?: Timestamp;
}

export interface WorkspaceDocument {
  docId: string;
  businessId: string;
  title: string;
  category: 'policy' | 'safety' | 'hr' | 'other';
  url: string;
  notes: string;
  uploadedBy: string;
  uploadedByName: string;
  createdAt?: Timestamp;
}

export type VoiceNoteKind = 'assignment' | 'progress' | 'feedback';

export interface TaskVoiceNote {
  noteId: string;
  taskId: string;
  senderUid: string;
  senderName: string;
  senderRole: UserRole;
  kind: VoiceNoteKind;
  mimeType: string;
  audioBase64: string;
  durationSeconds: number;
  caption: string;
  createdAt?: Timestamp;
}

export function businessProfileToSettings(biz: BusinessProfile): BusinessSettings {
  return {
    businessId: biz.businessId,
    businessName: biz.businessName,
    businessType: biz.businessType || biz.category,
    category: biz.category,
    address: biz.address,
    contactNumber: biz.phone,
    logoUrl: biz.logoUrl || '',
    shiftStartIst: biz.settings?.shiftStartIst || DEFAULT_WORKSPACE_SETTINGS.shiftStartIst,
    shiftEndIst: biz.settings?.shiftEndIst || DEFAULT_WORKSPACE_SETTINGS.shiftEndIst,
    gracePeriodMinutes: biz.settings?.gracePeriodMinutes ?? DEFAULT_WORKSPACE_SETTINGS.gracePeriodMinutes,
    standardWorkMinutes: biz.settings?.standardWorkMinutes ?? DEFAULT_WORKSPACE_SETTINGS.standardWorkMinutes,
    overtimeEnabled: biz.settings?.overtimeEnabled ?? DEFAULT_WORKSPACE_SETTINGS.overtimeEnabled,
    weeklyHolidays: biz.settings?.weeklyHolidays ?? DEFAULT_WORKSPACE_SETTINGS.weeklyHolidays,
    defaultTaskPriority: biz.settings?.defaultTaskPriority ?? DEFAULT_WORKSPACE_SETTINGS.defaultTaskPriority,
    defaultLanguage: biz.settings?.defaultLanguage ?? DEFAULT_WORKSPACE_SETTINGS.defaultLanguage,
    allowWorkerSelfCheckIn: biz.settings?.allowWorkerSelfCheckIn ?? true,
    lateArrivalAction: biz.settings?.lateArrivalAction ?? 'flag',
    ownerUid: biz.ownerUid,
    updatedAt: biz.updatedAt,
  };
}
