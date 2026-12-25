import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  Home,
  ClipboardList,
  Clock,
  Bell,
  LogOut,
  CheckCircle2,
  Play,
  Square,
  AlertCircle,
  Megaphone,
  Lock,
  Volume2,
  FileText,
  ExternalLink,
} from 'lucide-react';
import { updatePassword } from 'firebase/auth';
import { auth, db, handleFirestoreError, OperationType } from '../../firebase/config';
import { useApp } from '../../contexts/AppContext';
import {
  addTaskVoiceNote,
  clearMustChangePassword,
  markAllNotificationsRead,
  markNotificationRead,
  workerCheckIn,
  workerCheckOut,
  workerUpdateTaskProgress,
  type VoiceNoteDraft,
} from '../../firebase/firestoreService';
import type {
  Announcement,
  AttendanceRecord,
  NotificationItem,
  WorkTask,
  WorkspaceDocument,
} from '../../types/models';
import {
  calculateWorkingMinutes,
  formatDuration,
  formatIstDate,
  formatIstTime,
  getIstDateKey,
} from '../../utils/istTime';
import { canWorkerTransitionTask, isSafeHttpUrl } from '../../utils/workforce';
import { BrandMark } from '../../components/common/BrandMark';
import { LanguageToggle } from '../../components/common/LanguageToggle';
import { PWAInstallButton } from '../../components/common/PWAInstallButton';
import { OfflineBanner } from '../../components/common/OfflineBanner';
import { StatusText } from '../../components/common/StatusText';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { VoiceNoteRecorder } from '../../components/common/VoiceNoteRecorder';
import { TaskVoiceNotesPanel } from '../../components/common/TaskVoiceNotesPanel';

type WorkerTab = 'home' | 'work' | 'attendance' | 'alerts';

export const WorkerPortal: React.FC = () => {
  const { businessId, profile, firebaseUser, settings, language, t, signOut, isOnline } = useApp();
  const [tab, setTab] = useState<WorkerTab>('home');
  const [now, setNow] = useState(() => new Date());

  const [attendanceList, setAttendanceList] = useState<AttendanceRecord[]>([]);
  const [tasks, setTasks] = useState<WorkTask[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [documents, setDocuments] = useState<WorkspaceDocument[]>([]);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmCheckOut, setConfirmCheckOut] = useState(false);

  // Task completion note editor
  const [activeNoteTask, setActiveNoteTask] = useState<WorkTask | null>(null);
  const [noteText, setNoteText] = useState('');
  const [voiceReplyDraft, setVoiceReplyDraft] = useState<VoiceNoteDraft | null>(null);
  const [progressVal, setProgressVal] = useState(100);
  const [newPwd, setNewPwd] = useState('');

  const uid = profile?.uid ?? '';
  const todayKey = getIstDateKey(now);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!uid || !businessId) return;

    const unsubAtt = onSnapshot(
      query(
        collection(db, 'businesses', businessId, 'attendance'),
        where('workerUid', '==', uid),
        limit(500)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({
          ...(d.data() as AttendanceRecord),
          hasPendingWrites: d.metadata.hasPendingWrites,
        }));
        list.sort((a, b) => b.date.localeCompare(a.date));
        setAttendanceList(list);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, `businesses/${businessId}/attendance`);
        } catch {
          setFeedback({ type: 'err', text: 'Unable to sync attendance right now.' });
        }
      }
    );

    const unsubTasks = onSnapshot(
      query(
        collection(db, 'businesses', businessId, 'tasks'),
        where('assignedWorkerUids', 'array-contains', uid),
        limit(200)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({
          ...(d.data() as WorkTask),
          hasPendingWrites: d.metadata.hasPendingWrites,
        }));
        list.sort((a, b) => b.assignedDate.localeCompare(a.assignedDate));
        setTasks(list);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, `businesses/${businessId}/tasks`);
        } catch {
          setFeedback({ type: 'err', text: 'Unable to sync assigned work right now.' });
        }
      }
    );

    const unsubNotifs = onSnapshot(
      query(
        collection(db, 'businesses', businessId, 'notifications'),
        where('recipientUid', '==', uid),
        limit(150)
      ),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as NotificationItem);
        list.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setNotifications(list);
      },
      (err) => {
        console.error('Notifications snapshot error:', err.message);
      }
    );

    const unsubAnn = onSnapshot(
      query(collection(db, 'businesses', businessId, 'announcements'), limit(25)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Announcement);
        list.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setAnnouncements(list);
      },
      (err) => {
        console.error('Announcements snapshot error:', err.message);
      }
    );

    const unsubDocs = onSnapshot(
      query(collection(db, 'businesses', businessId, 'documents'), limit(40)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as WorkspaceDocument);
        list.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setDocuments(list);
      },
      (err) => {
        console.error('Documents snapshot error:', err.message);
      }
    );

    return () => {
      unsubAtt();
      unsubTasks();
      unsubNotifs();
      unsubAnn();
      unsubDocs();
    };
  }, [uid, businessId]);

  const todayRecord = useMemo(
    () => attendanceList.find((a) => a.date === todayKey) ?? null,
    [attendanceList, todayKey]
  );

  const liveWorkingMinutes = useMemo(() => {
    if (!todayRecord?.checkInAt) return 0;
    if (todayRecord.checkOutAt) return todayRecord.totalWorkingMinutes;
    return calculateWorkingMinutes(todayRecord.checkInAt.toDate(), now);
  }, [todayRecord, now]);

  const activeTasks = useMemo(
    () => tasks.filter((tk) => tk.status !== 'approved' && tk.status !== 'completed'),
    [tasks]
  );

  const unreadCount = notifications.filter((n) => !n.read).length;
  const isPasswordUser = firebaseUser?.providerData.some((p) => p.providerId === 'password');

  const handleCheckIn = async () => {
    if (!profile || !businessId) return;
    setBusy(true);
    setFeedback(null);
    try {
      await workerCheckIn(businessId, profile, settings);
      setFeedback({
        type: 'ok',
        text: isOnline
          ? language === 'ta'
            ? 'இன்றைய வருகை பதிவு செய்யப்பட்டது!'
            : 'Checked in successfully for today.'
          : t('offlineTitle'),
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to check in.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCheckOut = async () => {
    if (!profile || !todayRecord || !businessId) return;
    setBusy(true);
    setFeedback(null);
    try {
      await workerCheckOut(businessId, todayRecord, profile, settings);
      setFeedback({
        type: 'ok',
        text: isOnline
          ? language === 'ta'
            ? 'வெளியேறல் நேரம் பதிவு செய்யப்பட்டது!'
            : 'Checked out successfully. Good work today!'
          : t('offlineTitle'),
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to check out.',
      });
    } finally {
      setBusy(false);
      setConfirmCheckOut(false);
    }
  };

  const handleTaskAction = async (
    task: WorkTask,
    nextStatus: 'accepted' | 'in_progress' | 'completed',
    progress: number,
    notes: string,
    voiceDraft?: VoiceNoteDraft | null
  ) => {
    if (!profile || !businessId) return;
    if (!canWorkerTransitionTask(task.status, nextStatus)) {
      setFeedback({ type: 'err', text: 'This status change is not allowed.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await workerUpdateTaskProgress(
        businessId,
        task,
        nextStatus,
        progress,
        notes,
        profile,
        settings.ownerUid
      );
      let voiceWarning = '';
      if (voiceDraft) {
        try {
          await addTaskVoiceNote(
            businessId,
            {
              ...task,
              status: nextStatus,
            },
            voiceDraft,
            'progress',
            profile,
            settings.ownerUid
          );
        } catch (vErr) {
          voiceWarning = vErr instanceof Error ? vErr.message : 'voice reply failed';
        }
      }
      setFeedback({
        type: voiceWarning ? 'err' : 'ok',
        text: voiceWarning
          ? `Progress saved, but your voice reply could not be sent (${voiceWarning}). You can try again inside the task.`
          : nextStatus === 'completed'
            ? language === 'ta'
              ? voiceDraft
                ? 'பணி முடிந்தது மற்றும் குரல் பதில் அனுப்பப்பட்டது.'
                : 'பணி முடிந்தது என அனுப்பப்பட்டது.'
              : voiceDraft
                ? 'Task marked completed with your voice reply.'
                : 'Task marked completed and sent to owner for approval.'
            : language === 'ta'
              ? voiceDraft
                ? 'பணி நிலை மற்றும் குரல் பதில் புதுப்பிக்கப்பட்டது.'
                : 'பணி நிலை புதுப்பிக்கப்பட்டது.'
              : voiceDraft
                ? 'Task progress updated with your voice reply.'
                : 'Task progress updated.',
      });
      setActiveNoteTask(null);
      setNoteText('');
      setVoiceReplyDraft(null);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to update task.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser || !profile || newPwd.trim().length < 6) {
      setFeedback({ type: 'err', text: 'Password must be at least 6 characters.' });
      return;
    }
    setBusy(true);
    try {
      await updatePassword(auth.currentUser, newPwd.trim());
      if (profile.mustChangePassword && businessId) await clearMustChangePassword(businessId, profile.uid);
      setNewPwd('');
      setFeedback({ type: 'ok', text: 'Password updated successfully.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Please sign in again and retry.',
      });
    } finally {
      setBusy(false);
    }
  };

  if (!profile) return null;

  return (
    <div className="min-h-screen bg-[#F4F6F8] flex flex-col pb-20 lg:pb-8">
      <OfflineBanner />

      {/* Compact Sticky Top Bar */}
      <header className="sticky top-0 z-30 h-14 bg-white border-b border-[#E2E6EC] px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <BrandMark size={32} logoUrl={settings.logoUrl || undefined} />
          <div className="min-w-0">
            <p className="font-display text-sm font-bold text-[#182026] truncate">
              {profile.name}
            </p>
            <p className="text-[11px] text-[#52606D] truncate">
              {settings.businessName} · <span className="font-mono">{profile.workerId}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden sm:block">
            <PWAInstallButton compact />
          </div>
          <LanguageToggle />
          <button
            type="button"
            onClick={() => void signOut()}
            aria-label={t('logout')}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-[#E2E6EC] text-[#52606D] hover:text-[#B91C1C]"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Desktop Inline Nav */}
      <div className="hidden lg:block bg-white border-b border-[#E2E6EC]">
        <div className="max-w-5xl mx-auto px-6 flex items-center gap-6">
          {(
            [
              { id: 'home', label: t('home'), icon: Home },
              { id: 'work', label: t('myWork'), icon: ClipboardList },
              { id: 'attendance', label: t('attendance'), icon: Clock },
              { id: 'alerts', label: t('alerts'), icon: Bell },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-2 py-3.5 text-sm font-semibold border-b-2 transition-colors ${
                  tab === item.id
                    ? 'border-[#1E4E79] text-[#1E4E79]'
                    : 'border-transparent text-[#52606D] hover:text-[#182026]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
                {item.id === 'alerts' && unreadCount > 0 && (
                  <span className="font-mono text-xs text-[#B91C1C]">({unreadCount})</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-5xl mx-auto p-4 sm:p-6 space-y-5">
        {feedback && (
          <div
            role="status"
            className={`p-3.5 rounded-xl border text-sm flex items-start gap-2.5 ${
              feedback.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-[#15803D]'
                : 'bg-red-50 border-red-200 text-[#B91C1C]'
            }`}
          >
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* HOME TAB */}
        {tab === 'home' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Big Attendance Action Card */}
            <section className="lg:col-span-7 bg-white border border-[#E2E6EC] rounded-2xl p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-[#52606D]">
                    {formatIstDate(now)} · IST
                  </p>
                  <p className="font-mono text-3xl font-bold text-[#182026] tabular-nums mt-1">
                    {formatIstTime(now)}
                  </p>
                </div>
                <StatusText
                  status={todayRecord ? todayRecord.status : 'notCheckedIn'}
                  pendingSync={todayRecord?.hasPendingWrites}
                />
              </div>

              <div className="mt-6 grid grid-cols-2 gap-4 py-4 border-y border-[#E2E6EC]">
                <div>
                  <p className="text-xs text-[#52606D]">{t('checkedInAt')}</p>
                  <p className="mt-1 font-mono text-lg font-semibold text-[#182026] tabular-nums">
                    {todayRecord?.checkInAt ? formatIstTime(todayRecord.checkInAt.toDate()) : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#52606D]">{t('workingHours')}</p>
                  <p className="mt-1 font-mono text-lg font-semibold text-[#1E4E79] tabular-nums">
                    {todayRecord ? formatDuration(liveWorkingMinutes) : '0m'}
                  </p>
                </div>
              </div>

              <div className="mt-6">
                {!todayRecord ? (
                  <>
                    <p className="text-sm text-[#52606D] mb-3">{t('oneTapCheckIn')}</p>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleCheckIn()}
                      className="w-full min-h-[60px] rounded-xl bg-[#15803D] text-white text-lg font-bold hover:bg-[#166534] transition-colors flex items-center justify-center gap-3 disabled:opacity-60"
                    >
                      <Play className="w-6 h-6" fill="currentColor" />
                      <span>{busy ? t('loading') : t('checkIn')}</span>
                    </button>
                  </>
                ) : !todayRecord.checkOutAt ? (
                  <>
                    <p className="text-sm text-[#52606D] mb-3">{t('oneTapCheckOut')}</p>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmCheckOut(true)}
                      className="w-full min-h-[60px] rounded-xl bg-[#B91C1C] text-white text-lg font-bold hover:bg-[#991B1B] transition-colors flex items-center justify-center gap-3 disabled:opacity-60"
                    >
                      <Square className="w-5 h-5" fill="currentColor" />
                      <span>{t('checkOut')}</span>
                    </button>
                  </>
                ) : (
                  <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-center">
                    <p className="text-sm font-semibold text-[#15803D]">
                      {language === 'ta'
                        ? 'இன்றைய வருகை முடிந்தது!'
                        : 'Today’s shift completed!'}
                    </p>
                    <p className="text-xs font-mono text-[#166534] mt-1 tabular-nums">
                      {t('checkedOutAt')}: {formatIstTime(todayRecord.checkOutAt.toDate())} ·{' '}
                      {formatDuration(todayRecord.totalWorkingMinutes)}
                    </p>
                  </div>
                )}
              </div>
            </section>

            {/* Quick Tasks & Announcements */}
            <section className="lg:col-span-5 space-y-5">
              <div className="bg-white border border-[#E2E6EC] rounded-2xl p-5">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="font-display text-lg font-bold text-[#182026]">
                    {t('todaysTasks')}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setTab('work')}
                    className="text-xs font-semibold text-[#1E4E79] hover:underline"
                  >
                    {t('myWork')} →
                  </button>
                </div>
                {activeTasks.length === 0 ? (
                  <p className="text-sm text-[#52606D] py-4">{t('noData')}</p>
                ) : (
                  <div className="divide-y divide-[#E2E6EC]">
                    {activeTasks.slice(0, 3).map((task) => (
                      <div key={task.taskId} className="py-3">
                        <p className="text-sm font-semibold text-[#182026]">{task.title}</p>
                        <div className="mt-1 flex items-center justify-between gap-2 text-xs text-[#52606D]">
                          <div className="flex items-center gap-2">
                            <span className="font-mono">{task.code}</span>
                            {(task.ownerVoiceCount ?? 0) > 0 && (
                              <span className="inline-flex items-center gap-1 text-[#1E4E79] font-medium">
                                <Volume2 className="w-3.5 h-3.5" />
                                <span>{t('voiceNotes')}</span>
                              </span>
                            )}
                          </div>
                          <StatusText status={task.status} pendingSync={task.hasPendingWrites} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {announcements[0] && (
                <div className="bg-[#F0F5F9] border border-[#B9CFE1] rounded-2xl p-5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#1E4E79]">
                    <Megaphone className="w-4 h-4" />
                    <span>{t('announcements')}</span>
                  </div>
                  <p className="mt-2 text-sm font-semibold text-[#182026]">
                    {announcements[0].title}
                  </p>
                  <p className="mt-1 text-xs text-[#52606D] leading-relaxed">
                    {announcements[0].message}
                  </p>
                </div>
              )}

              <div className="sm:hidden flex justify-center">
                <PWAInstallButton />
              </div>
            </section>
          </div>
        )}

        {/* MY WORK TAB */}
        {tab === 'work' && (
          <div className="space-y-4">
            <h2 className="font-display text-xl font-bold text-[#182026]">{t('myWork')}</h2>
            {tasks.length === 0 ? (
              <div className="bg-white border border-[#E2E6EC] rounded-2xl p-8 text-center text-sm text-[#52606D]">
                {t('noData')}
              </div>
            ) : (
              tasks.map((task) => (
                <div key={task.taskId} className="bg-white border border-[#E2E6EC] rounded-2xl p-5 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-mono text-[#52606D]">
                        {task.code} · {t('deadline')}: {task.deadline}
                      </p>
                      <h3 className="mt-1 font-display text-lg font-bold text-[#182026]">
                        {task.title}
                      </h3>
                    </div>
                    <StatusText status={task.status} pendingSync={task.hasPendingWrites} />
                  </div>

                  {task.description && (
                    <p className="text-sm text-[#52606D] leading-relaxed">{task.description}</p>
                  )}

                  {task.ownerFeedback && (
                    <p className="text-xs bg-[#F0F5F9] text-[#1E4E79] p-3 rounded-lg">
                      <strong>{t('ownerFeedback')}:</strong> {task.ownerFeedback}
                    </p>
                  )}

                  {businessId && (
                    <TaskVoiceNotesPanel
                      businessId={businessId}
                      task={task}
                      actor={profile}
                      ownerUid={settings.ownerUid}
                      autoExpandWithNotes={(task.ownerVoiceCount ?? 0) > 0 || (task.workerVoiceCount ?? 0) > 0}
                      onNotify={(type, text) => setFeedback({ type, text })}
                    />
                  )}

                  {/* Progress bar */}
                  <div className="flex items-center gap-3">
                    <div className="flex-1 h-2.5 rounded-full bg-[#E9EEF3] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          task.status === 'approved' || task.status === 'completed'
                            ? 'bg-[#15803D]'
                            : 'bg-[#1E4E79]'
                        }`}
                        style={{ width: `${task.progressPercent}%` }}
                      />
                    </div>
                    <span className="font-mono text-xs font-semibold tabular-nums text-[#182026]">
                      {task.progressPercent}%
                    </span>
                  </div>

                  {/* Large Touch-Friendly Worker Buttons (NO Approve button!) */}
                  {task.status !== 'approved' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2">
                      {(task.status === 'assigned' || task.status === 'rejected') && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleTaskAction(task, 'accepted', 10, task.completionNotes)}
                          className="min-h-[48px] rounded-xl border border-[#1E4E79] text-[#1E4E79] text-sm font-semibold hover:bg-[#F0F5F9]"
                        >
                          {t('acceptTask')}
                        </button>
                      )}
                      {task.status !== 'in_progress' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleTaskAction(task, 'in_progress', Math.max(25, task.progressPercent), task.completionNotes)}
                          className="min-h-[48px] rounded-xl bg-[#1E4E79] text-white text-sm font-semibold hover:bg-[#163B5C]"
                        >
                          {t('startWork')}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setActiveNoteTask(task);
                          setNoteText(task.completionNotes || '');
                          setVoiceReplyDraft(null);
                          setProgressVal(100);
                        }}
                        className="min-h-[48px] rounded-xl bg-[#15803D] text-white text-sm font-semibold hover:bg-[#166534]"
                      >
                        {t('markCompleted')}
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {/* ATTENDANCE HISTORY TAB */}
        {tab === 'attendance' && (
          <div className="space-y-4">
            <h2 className="font-display text-xl font-bold text-[#182026]">
              {t('previousAttendance')}
            </h2>
            <div className="bg-white border border-[#E2E6EC] rounded-2xl divide-y divide-[#E2E6EC]">
              {attendanceList.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#52606D]">{t('noData')}</div>
              ) : (
                attendanceList.map((a) => (
                  <div key={a.attendanceId} className="p-4 flex items-center justify-between gap-3">
                    <div>
                      <p className="font-mono text-sm font-semibold text-[#182026]">{a.date}</p>
                      <p className="text-xs font-mono text-[#52606D] tabular-nums mt-0.5">
                        {a.checkInAt ? formatIstTime(a.checkInAt.toDate()) : '—'} –{' '}
                        {a.checkOutAt ? formatIstTime(a.checkOutAt.toDate()) : '—'}
                      </p>
                    </div>
                    <div className="text-right">
                      <StatusText status={a.status} pendingSync={a.hasPendingWrites} />
                      <p className="font-mono text-xs text-[#52606D] tabular-nums mt-0.5">
                        {a.totalWorkingMinutes > 0 ? formatDuration(a.totalWorkingMinutes) : '—'}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ALERTS & PROFILE TAB */}
        {tab === 'alerts' && (
          <div className="space-y-5">
            <div className="bg-white border border-[#E2E6EC] rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E2E6EC] flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-[#182026]">
                  {t('notifications')}
                </h2>
                {unreadCount > 0 && businessId && (
                  <button
                    type="button"
                    onClick={() => void markAllNotificationsRead(businessId, notifications)}
                    className="text-xs font-semibold text-[#1E4E79] hover:underline"
                  >
                    {t('markAllRead')}
                  </button>
                )}
              </div>
              <div className="divide-y divide-[#E2E6EC]">
                {notifications.length === 0 ? (
                  <p className="p-6 text-center text-sm text-[#52606D]">{t('noData')}</p>
                ) : (
                  notifications.map((n) => (
                    <button
                      key={n.notificationId}
                      type="button"
                      onClick={() => !n.read && businessId && void markNotificationRead(businessId, n.notificationId)}
                      className={`w-full text-left px-5 py-3.5 ${n.read ? 'bg-white' : 'bg-[#F0F5F9]/70'}`}
                    >
                      <p className="text-sm font-semibold text-[#182026]">{n.title}</p>
                      <p className="text-xs text-[#52606D] mt-0.5">{n.message}</p>
                    </button>
                  ))
                )}
              </div>
            </div>

            {documents.length > 0 && (
              <div className="bg-white border border-[#E2E6EC] rounded-2xl overflow-hidden">
                <div className="px-5 py-4 border-b border-[#E2E6EC] flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#1E4E79]" />
                  <h3 className="font-display text-base font-bold text-[#182026]">
                    {language === 'ta' ? 'பணியிட ஆவணங்கள்' : 'Workspace Documents'}
                  </h3>
                </div>
                <div className="divide-y divide-[#E2E6EC]">
                  {documents.map((d) => (
                    <div key={d.docId} className="px-5 py-3.5">
                      <p className="text-sm font-semibold text-[#182026]">
                        {d.title} <span className="text-xs font-normal text-[#7B8794]">· {d.category}</span>
                      </p>
                      {d.notes && <p className="text-xs text-[#52606D] mt-0.5">{d.notes}</p>}
                      {d.url && isSafeHttpUrl(d.url) && (
                        <a
                          href={d.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[#1E4E79] hover:underline"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Open link</span>
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {isPasswordUser && (
              <div className="bg-white border border-[#E2E6EC] rounded-2xl p-5">
                <h3 className="font-display text-base font-bold text-[#182026] flex items-center gap-2">
                  <Lock className="w-4 h-4 text-[#1E4E79]" />
                  <span>{t('changePassword')}</span>
                </h3>
                <form onSubmit={(e) => void handlePasswordChange(e)} className="mt-3 flex flex-col sm:flex-row gap-3">
                  <input
                    type="password"
                    value={newPwd}
                    onChange={(e) => setNewPwd(e.target.value)}
                    placeholder="New password / PIN (min 6 chars)"
                    className="flex-1 min-h-[46px] px-3.5 rounded-xl border border-[#CBD2D9] text-sm"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-[46px] px-5 rounded-xl bg-[#1E4E79] text-white text-sm font-semibold"
                  >
                    {t('save')}
                  </button>
                </form>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Mobile Fixed Bottom Tab Bar (under 15% height cap) */}
      <nav
        aria-label="Worker navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white border-t border-[#E2E6EC] grid grid-cols-4"
      >
        {(
          [
            { id: 'home', label: t('home'), icon: Home },
            { id: 'work', label: t('myWork'), icon: ClipboardList },
            { id: 'attendance', label: t('attendance'), icon: Clock },
            { id: 'alerts', label: t('alerts'), icon: Bell },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex flex-col items-center justify-center gap-1 min-h-[48px] text-[11px] font-semibold ${
                active ? 'text-[#1E4E79]' : 'text-[#52606D]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="truncate max-w-[80px]">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Complete Task Note Modal */}
      {activeNoteTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md bg-white border border-[#E2E6EC] rounded-2xl p-6">
            <h2 className="font-display text-lg font-bold text-[#182026]">
              {t('markCompleted')}
            </h2>
            <p className="text-xs text-[#52606D] mt-1">{activeNoteTask.title}</p>

            <div className="mt-4 space-y-4">
              <div>
                <label htmlFor="w-prog" className="block text-xs font-semibold text-[#52606D] mb-1">
                  Progress: <span className="font-mono">{progressVal}%</span>
                </label>
                <input
                  id="w-prog"
                  type="range"
                  min="10"
                  max="100"
                  step="5"
                  value={progressVal}
                  onChange={(e) => setProgressVal(Number(e.target.value))}
                  className="w-full accent-[#1E4E79]"
                />
              </div>

              <div>
                <label htmlFor="w-note" className="block text-xs font-semibold text-[#52606D] mb-1">
                  {t('completionNotes')}
                </label>
                <textarea
                  id="w-note"
                  rows={3}
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder={language === 'ta' ? 'பணி குறிப்புகளை எழுதுங்கள்...' : 'Add notes about the finished work...'}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#CBD2D9] text-sm"
                />
              </div>

              <VoiceNoteRecorder
                compact
                label={t('voiceReplyOptional')}
                draft={voiceReplyDraft}
                onChange={setVoiceReplyDraft}
                disabled={busy}
              />

              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setActiveNoteTask(null);
                    setVoiceReplyDraft(null);
                  }}
                  className="min-h-[46px] px-4 rounded-xl border border-[#CBD2D9] text-sm font-medium"
                >
                  {t('cancel')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void handleTaskAction(
                      activeNoteTask,
                      progressVal === 100 ? 'completed' : 'in_progress',
                      progressVal,
                      noteText,
                      voiceReplyDraft
                    )
                  }
                  className="min-h-[46px] px-5 rounded-xl bg-[#15803D] text-white text-sm font-bold"
                >
                  {busy ? t('loading') : progressVal === 100 ? t('markCompleted') : t('updateProgress')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmCheckOut}
        title={t('checkOut')}
        message={
          language === 'ta'
            ? `இன்றைய வேலை நேரம் ${formatDuration(liveWorkingMinutes)}. இப்போது வெளியேற வேண்டுமா?`
            : `Your working duration so far is ${formatDuration(liveWorkingMinutes)}. Check out now?`
        }
        confirmLabel={t('checkOut')}
        destructive
        busy={busy}
        onConfirm={() => void handleCheckOut()}
        onCancel={() => setConfirmCheckOut(false)}
      />
    </div>
  );
};
