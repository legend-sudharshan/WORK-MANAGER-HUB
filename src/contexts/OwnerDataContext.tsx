import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import {
  syncAndReconcileWorkerInvites,
  type SyncInvitesSummary,
} from '../firebase/firestoreService';
import { useApp } from './AppContext';
import { isAdminRole } from '../utils/workforce';
import type {
  AdminInvite,
  Announcement,
  AttendanceRecord,
  AuditLog,
  NotificationItem,
  SavedReportRecord,
  UserProfile,
  UserSessionRecord,
  WorkerCompensation,
  WorkerInvite,
  WorkTask,
  WorkspaceDocument,
} from '../types/models';

interface OwnerDataContextValue {
  users: UserProfile[];
  admins: UserProfile[];
  workers: UserProfile[];
  activeWorkers: UserProfile[];
  invites: Record<string, WorkerInvite>;
  adminInvites: AdminInvite[];
  inviteSyncError: string;
  resyncInvites: () => Promise<SyncInvitesSummary>;
  compensation: Record<string, WorkerCompensation>;
  attendance: AttendanceRecord[];
  tasks: WorkTask[];
  notifications: NotificationItem[];
  announcements: Announcement[];
  savedReports: SavedReportRecord[];
  documents: WorkspaceDocument[];
  auditLogs: AuditLog[];
  sessions: UserSessionRecord[];
  unreadCount: number;
  loading: boolean;
}

const OwnerDataContext = createContext<OwnerDataContextValue | null>(null);

export const OwnerDataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { authReady, businessId, profile, isPrimaryOwner, hasPerm } = useApp();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [invites, setInvites] = useState<Record<string, WorkerInvite>>({});
  const [adminInvites, setAdminInvites] = useState<AdminInvite[]>([]);
  const [inviteSyncError, setInviteSyncError] = useState('');
  const [compensation, setCompensation] = useState<Record<string, WorkerCompensation>>({});
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [tasks, setTasks] = useState<WorkTask[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [savedReports, setSavedReports] = useState<SavedReportRecord[]>([]);
  const [documents, setDocuments] = useState<WorkspaceDocument[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [sessions, setSessions] = useState<UserSessionRecord[]>([]);
  const [loadedFlags, setLoadedFlags] = useState({
    users: false,
    att: false,
    tasks: false,
  });

  const isAdmin = Boolean(authReady && businessId && isAdminRole(profile?.role) && profile?.active);
  const canManageWorkers = hasPerm('manageWorkers');
  const canManageCompensation = hasPerm('manageCompensation');
  const canViewReports = hasPerm('viewReports');
  const canViewAuditLogs = hasPerm('viewAuditLogs');
  const profileUid = profile?.uid || '';

  useEffect(() => {
    if (!isAdmin || !businessId) return;

    setLoadedFlags({ users: false, att: false, tasks: false });

    const unsubUsers = onSnapshot(
      query(collection(db, 'businesses', businessId, 'members'), limit(200)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as UserProfile);
        list.sort((a, b) => a.workerId.localeCompare(b.workerId));
        setUsers(list);
        setLoadedFlags((p) => ({ ...p, users: true }));
      },
      (err) => {
        console.error('Members snapshot error:', err.message);
        setLoadedFlags((p) => ({ ...p, users: true }));
      }
    );

    const unsubInvites = onSnapshot(
      query(
        collection(db, 'workerInviteIndex'),
        where('businessId', '==', businessId),
        limit(150)
      ),
      (snap) => {
        const map: Record<string, WorkerInvite> = {};
        for (const d of snap.docs) {
          map[d.id] = d.data() as WorkerInvite;
        }
        setInvites(map);
      },
      (err) => {
        setInviteSyncError(err.message);
      }
    );

    let unsubAdminInvites = () => {};
    if (isPrimaryOwner) {
      unsubAdminInvites = onSnapshot(
        query(collection(db, 'adminInvites'), where('businessId', '==', businessId), limit(50)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as AdminInvite);
          list.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
          setAdminInvites(list);
        },
        (err) => console.error('Admin invites snapshot error:', err.message)
      );
    } else {
      setAdminInvites([]);
    }

    let unsubComp = () => {};
    if (canManageCompensation) {
      unsubComp = onSnapshot(
        query(collection(db, 'businesses', businessId, 'workerCompensation'), limit(200)),
        (snap) => {
          const map: Record<string, WorkerCompensation> = {};
          for (const d of snap.docs) {
            map[d.id] = d.data() as WorkerCompensation;
          }
          setCompensation(map);
        },
        (err) => console.error('Compensation snapshot error:', err.message)
      );
    } else {
      setCompensation({});
    }

    const unsubAtt = onSnapshot(
      query(collection(db, 'businesses', businessId, 'attendance'), orderBy('date', 'desc'), limit(400)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          ...(d.data() as AttendanceRecord),
          hasPendingWrites: d.metadata.hasPendingWrites,
        }));
        setAttendance(list);
        setLoadedFlags((p) => ({ ...p, att: true }));
      },
      (err) => {
        console.error('Attendance snapshot error:', err.message);
        setLoadedFlags((p) => ({ ...p, att: true }));
      }
    );

    const unsubTasks = onSnapshot(
      query(collection(db, 'businesses', businessId, 'tasks'), orderBy('assignedDate', 'desc'), limit(200)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          ...(d.data() as WorkTask),
          hasPendingWrites: d.metadata.hasPendingWrites,
        }));
        setTasks(list);
        setLoadedFlags((p) => ({ ...p, tasks: true }));
      },
      (err) => {
        console.error('Tasks snapshot error:', err.message);
        setLoadedFlags((p) => ({ ...p, tasks: true }));
      }
    );

    const unsubNotifs = onSnapshot(
      query(
        collection(db, 'businesses', businessId, 'notifications'),
        where('recipientId', '==', 'OWNER'),
        limit(250)
      ),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as NotificationItem);
        list.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setNotifications(list);
      },
      (err) => console.error('Notifications snapshot error:', err.message)
    );

    const unsubAnn = onSnapshot(
      query(collection(db, 'businesses', businessId, 'announcements'), limit(40)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Announcement);
        list.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setAnnouncements(list);
      },
      (err) => console.error('Announcements snapshot error:', err.message)
    );

    let unsubReports = () => {};
    if (canViewReports) {
      unsubReports = onSnapshot(
        query(collection(db, 'businesses', businessId, 'reports'), limit(60)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as SavedReportRecord);
          list.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
          setSavedReports(list);
        },
        (err) => console.error('Reports snapshot error:', err.message)
      );
    } else {
      setSavedReports([]);
    }

    const unsubDocs = onSnapshot(
      query(collection(db, 'businesses', businessId, 'documents'), limit(60)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as WorkspaceDocument);
        list.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setDocuments(list);
      },
      (err) => console.error('Documents snapshot error:', err.message)
    );

    let unsubAudit = () => {};
    if (canViewAuditLogs) {
      unsubAudit = onSnapshot(
        query(collection(db, 'businesses', businessId, 'auditLogs'), limit(100)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as AuditLog);
          list.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
          setAuditLogs(list);
        },
        (err) => console.error('Audit logs snapshot error:', err.message)
      );
    } else {
      setAuditLogs([]);
    }

    let unsubSessions = () => {};
    if (isPrimaryOwner) {
      unsubSessions = onSnapshot(
        query(collection(db, 'businesses', businessId, 'sessions'), limit(100)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as UserSessionRecord);
          list.sort((a, b) => (b.lastActiveAtMs || 0) - (a.lastActiveAtMs || 0));
          setSessions(list);
        },
        (err) => console.error('Sessions snapshot error:', err.message)
      );
    } else if (profileUid) {
      unsubSessions = onSnapshot(
        query(
          collection(db, 'businesses', businessId, 'sessions'),
          where('uid', '==', profileUid),
          limit(30)
        ),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as UserSessionRecord);
          list.sort((a, b) => (b.lastActiveAtMs || 0) - (a.lastActiveAtMs || 0));
          setSessions(list);
        },
        (err) => console.error('Own sessions snapshot error:', err.message)
      );
    }

    return () => {
      unsubUsers();
      unsubInvites();
      unsubAdminInvites();
      unsubComp();
      unsubAtt();
      unsubTasks();
      unsubNotifs();
      unsubAnn();
      unsubReports();
      unsubDocs();
      unsubAudit();
      unsubSessions();
    };
  }, [isAdmin, businessId, isPrimaryOwner, canManageCompensation, canViewReports, canViewAuditLogs, profileUid]);

  const admins = users.filter((u) => isAdminRole(u.role));
  const workers = users.filter((u) => u.role === 'worker');
  const activeWorkers = workers.filter((u) => u.active);
  const unreadCount = notifications.filter((n) => !n.read).length;
  const loading = !(loadedFlags.users && loadedFlags.att && loadedFlags.tasks);

  const resyncInvites = useCallback(async (): Promise<SyncInvitesSummary> => {
    if (!profile || !businessId || !canManageWorkers) {
      return { synced: 0, repaired: 0, reconciled: 0, errors: [] };
    }
    const summary = await syncAndReconcileWorkerInvites(businessId, workers, {
      uid: profile.uid,
      name: profile.name,
    });
    setInviteSyncError(summary.errors.join(' | '));
    return summary;
  }, [profile, businessId, canManageWorkers, workers]);

  const lastSyncRef = useRef('');
  useEffect(() => {
    if (!isAdmin || !canManageWorkers || !businessId || !loadedFlags.users || !profile || workers.length === 0) return;
    const signature =
      `${businessId}::` +
      workers
        .map((w) => `${w.uid}:${w.workerId}:${w.email || ''}:${w.designation}:${w.active}:${w.name}`)
        .sort()
        .join('|');
    if (signature === lastSyncRef.current) return;

    let cancelled = false;
    void syncAndReconcileWorkerInvites(businessId, workers, {
      uid: profile.uid,
      name: profile.name,
    }).then((summary) => {
      if (cancelled) return;
      setInviteSyncError(summary.errors.join(' | '));
      if (summary.errors.length === 0) {
        lastSyncRef.current = signature;
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isAdmin, canManageWorkers, businessId, loadedFlags.users, profile, workers]);

  return (
    <OwnerDataContext.Provider
      value={{
        users,
        admins,
        workers,
        activeWorkers,
        invites,
        adminInvites,
        inviteSyncError,
        resyncInvites,
        compensation,
        attendance,
        tasks,
        notifications,
        announcements,
        savedReports,
        documents,
        auditLogs,
        sessions,
        unreadCount,
        loading,
      }}
    >
      {children}
    </OwnerDataContext.Provider>
  );
};

export function useOwnerData(): OwnerDataContextValue {
  const ctx = useContext(OwnerDataContext);
  if (!ctx) throw new Error('useOwnerData must be used inside OwnerDataProvider');
  return ctx;
}
