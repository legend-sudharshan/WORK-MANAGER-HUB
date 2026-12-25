import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  UserCheck,
  UserX,
  Clock,
  CheckCircle2,
  ClipboardList,
  AlertTriangle,
  ArrowRight,
  Plus,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { useOwnerData } from '../../contexts/OwnerDataContext';
import {
  formatDuration,
  formatIstDate,
  formatIstTime,
  getIstDateKey,
  getRecentDateKeys,
} from '../../utils/istTime';
import { computeDashboardKpis } from '../../utils/workforce';
import { StatusText } from '../../components/common/StatusText';
import { SimpleBarChart } from '../../components/common/SimpleBarChart';

import { BrandMark } from '../../components/common/BrandMark';

const BANNER_IMG = '/src/assets/images/workshop_steel_beams_1798046506799.jpg';

export const OwnerDashboard: React.FC = () => {
  const { t, language, settings } = useApp();
  const { activeWorkers, attendance, tasks, notifications, loading } = useOwnerData();

  const todayKey = getIstDateKey();

  const kpis = useMemo(() => {
    const todayAtt = attendance.filter((a) => a.date === todayKey);
    return computeDashboardKpis(
      activeWorkers.map((w) => w.uid),
      todayAtt.map((a) => ({
        workerUid: a.workerUid,
        date: a.date,
        status: a.status,
        hasCheckOut: Boolean(a.checkOutAt),
        totalWorkingMinutes: a.totalWorkingMinutes,
        isLate: a.isLate,
        missedCheckout: a.missedCheckout,
      })),
      attendance.map((a) => ({
        workerUid: a.workerUid,
        date: a.date,
        status: a.status,
        hasCheckOut: Boolean(a.checkOutAt),
        totalWorkingMinutes: a.totalWorkingMinutes,
        isLate: a.isLate,
        missedCheckout: a.missedCheckout,
      })),
      tasks.map((task) => ({ status: task.status })),
      todayKey
    );
  }, [activeWorkers, attendance, tasks, todayKey]);

  const weeklyChart = useMemo(() => {
    const days = getRecentDateKeys(7);
    return days.map((key) => {
      const dayRecs = attendance.filter((a) => a.date === key && a.status !== 'absent');
      const totalHrs = Number(
        (dayRecs.reduce((sum, r) => sum + (r.totalWorkingMinutes || 0), 0) / 60).toFixed(1)
      );
      return {
        label: key.slice(5), // MM-DD
        value: dayRecs.length,
        secondaryValue: Math.round(totalHrs),
      };
    });
  }, [attendance]);

  const todayRows = useMemo(() => {
    const byUid = new Map(attendance.filter((a) => a.date === todayKey).map((a) => [a.workerUid, a]));
    return activeWorkers.map((worker) => ({
      worker,
      record: byUid.get(worker.uid) ?? null,
    }));
  }, [activeWorkers, attendance, todayKey]);

  const missedAlerts = useMemo(
    () =>
      attendance.filter(
        (a) => a.missedCheckout || (a.date < todayKey && !a.checkOutAt && a.status !== 'absent')
      ),
    [attendance, todayKey]
  );

  const todayTotalMinutes = useMemo(() => {
    return attendance
      .filter((a) => a.date === todayKey && a.status !== 'absent')
      .reduce((sum, a) => sum + (a.totalWorkingMinutes || 0), 0);
  }, [attendance, todayKey]);

  const statCards = [
    { label: t('totalWorkers'), value: kpis.totalWorkers, tone: 'text-[#182026]', icon: Users },
    { label: t('presentToday'), value: kpis.presentToday, tone: 'text-[#15803D]', icon: UserCheck },
    { label: t('absentToday'), value: kpis.absentToday, tone: 'text-[#B91C1C]', icon: UserX },
    { label: t('currentlyWorking'), value: kpis.currentlyWorking, tone: 'text-[#1E4E79]', icon: Clock },
    { label: language === 'ta' ? 'இன்றைய மொத்த நேரம்' : 'Daily Working Hours', value: formatDuration(todayTotalMinutes), tone: 'text-[#1E4E79]', icon: Clock },
    { label: t('activeAssignments'), value: kpis.activeAssignments, tone: 'text-[#1E4E79]', icon: ClipboardList },
    { label: t('completedAssignments'), value: kpis.completedAssignments, tone: 'text-[#15803D]', icon: CheckCircle2 },
    { label: t('pendingAssignments'), value: kpis.pendingAssignments, tone: 'text-[#C2410C]', icon: AlertTriangle },
  ];

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-24 rounded-xl bg-white border border-[#E2E6EC] animate-pulse" />
          ))}
        </div>
        <div className="h-64 rounded-xl bg-white border border-[#E2E6EC] animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Date & Primary Action */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <BrandMark size={40} logoUrl={settings.logoUrl || undefined} />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#182026] truncate">{settings.businessName}</p>
            <p className="text-xs text-[#52606D] truncate">
              {settings.category} · {formatIstDate(new Date())} · {settings.shiftStartIst}–{settings.shiftEndIst} IST
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/owner/tasks"
            className="inline-flex items-center gap-2 min-h-[42px] px-4 rounded-lg bg-[#1E4E79] text-white text-sm font-semibold hover:bg-[#163B5C] transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>{language === 'ta' ? 'புதிய பணி' : 'Assign Work'}</span>
          </Link>
          <Link
            to="/owner/workers"
            className="inline-flex items-center gap-2 min-h-[42px] px-4 rounded-lg border border-[#CBD2D9] bg-white text-sm font-medium text-[#182026] hover:bg-[#F0F5F9] transition-colors whitespace-nowrap"
          >
            <Users className="w-4 h-4" aria-hidden="true" />
            <span>{t('workers')}</span>
          </Link>
        </div>
      </div>

      {/* Missed Check-Out Alert Banner */}
      {missedAlerts.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-[#B91C1C] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-[#B91C1C]">
                {missedAlerts.length} {t('missedCheckout')}
              </p>
              <p className="text-xs text-[#991B1B] mt-0.5">
                {missedAlerts
                  .slice(0, 3)
                  .map((a) => `${a.workerName} (${a.date})`)
                  .join(' · ')}
              </p>
            </div>
          </div>
          <Link
            to="/owner/attendance"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#B91C1C] hover:underline whitespace-nowrap"
          >
            <span>{language === 'ta' ? 'திருத்தவும்' : 'Review & Correct'}</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      )}

      {/* 8 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="bg-white border border-[#E2E6EC] rounded-xl p-4 sm:p-5 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#52606D] truncate">{card.label}</span>
                <Icon className="w-4 h-4 text-[#7B8794] shrink-0" aria-hidden="true" />
              </div>
              <p className={`mt-3 font-mono text-2xl sm:text-3xl font-semibold tabular-nums ${card.tone}`}>
                {card.value}
              </p>
            </div>
          );
        })}
      </div>

      {/* Onboarding Banner if 0 workers yet */}
      {activeWorkers.length === 0 && (
        <div className="bg-white border border-[#E2E6EC] rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-12 items-stretch">
          <div className="md:col-span-5 relative min-h-[180px] bg-[#0F2940]">
            <img
              src={BANNER_IMG}
              alt="Clean steel fabrication bay"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-center">
            <h2 className="font-display text-xl font-bold text-[#182026]">
              {language === 'ta'
                ? 'உங்கள் பணியாளர் பட்டியலை அமைக்கவும்'
                : 'Add Your Workshop Team'}
            </h2>
            <p className="mt-2 text-sm text-[#52606D] leading-relaxed">
              {language === 'ta'
                ? 'உங்கள் பணியாளர்களைச் சேர்த்து வருகை மற்றும் தினசரி பணிகளை உடனே தொடங்குங்கள்.'
                : 'Start by adding your real team members under Workers. Your business workspace is private, empty, and ready for your team.'}
            </p>
            <div className="mt-5">
              <Link
                to="/owner/workers"
                className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-lg bg-[#1E4E79] text-white text-sm font-semibold hover:bg-[#163B5C] transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>{language === 'ta' ? 'பணியாளர்களைச் சேர்' : 'Go to Workers'}</span>
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Attendance Chart + Task Summary Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 bg-white border border-[#E2E6EC] rounded-xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="font-display text-lg font-semibold text-[#182026]">
              {language === 'ta' ? 'கடந்த 7 நாட்கள் வருகை' : 'Last 7 Days Attendance'}
            </h2>
            <span className="text-xs text-[#52606D]">IST</span>
          </div>
          <SimpleBarChart
            data={weeklyChart}
            primaryLabel={t('present')}
            secondaryLabel={language === 'ta' ? 'மணிநேரம்' : 'Total Hours'}
            primaryColor="#1E4E79"
            secondaryColor="#B9CFE1"
            height={190}
          />
        </div>

        <div className="lg:col-span-4 bg-white border border-[#E2E6EC] rounded-xl p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#182026]">
              {language === 'ta' ? 'இன்றைய பணி சுருக்கம்' : 'Work Queue Summary'}
            </h2>
            <div className="mt-4 divide-y divide-[#E2E6EC] text-sm">
              {[
                { label: t('assigned'), count: tasks.filter((x) => x.status === 'assigned').length, color: 'text-[#C2410C]' },
                { label: t('inProgress'), count: tasks.filter((x) => x.status === 'in_progress' || x.status === 'accepted').length, color: 'text-[#1E4E79]' },
                { label: language === 'ta' ? 'அங்கீகாரம் காத்திருப்பு' : 'Awaiting Approval', count: tasks.filter((x) => x.status === 'completed').length, color: 'text-[#15803D]' },
                { label: t('approved'), count: tasks.filter((x) => x.status === 'approved').length, color: 'text-[#15803D]' },
                { label: t('rejected'), count: tasks.filter((x) => x.status === 'rejected').length, color: 'text-[#B91C1C]' },
              ].map((row) => (
                <div key={row.label} className="py-3 flex items-center justify-between">
                  <span className="text-[#52606D]">{row.label}</span>
                  <span className={`font-mono font-semibold tabular-nums ${row.color}`}>
                    {row.count}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <Link
            to="/owner/tasks"
            className="mt-4 inline-flex items-center justify-center gap-1.5 min-h-[42px] rounded-lg border border-[#E2E6EC] text-sm font-medium text-[#1E4E79] hover:bg-[#F0F5F9] transition-colors"
          >
            <span>{t('tasks')}</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>

      {/* Live Attendance Overview Table */}
      <div className="bg-white border border-[#E2E6EC] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E6EC] flex items-center justify-between gap-2">
          <h2 className="font-display text-lg font-semibold text-[#182026]">
            {t('todaysAttendance')}
          </h2>
          <Link
            to="/owner/attendance"
            className="text-sm font-medium text-[#1E4E79] hover:underline whitespace-nowrap"
          >
            {language === 'ta' ? 'அனைத்தையும் பார்' : 'View Full Log'}
          </Link>
        </div>

        {todayRows.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#52606D]">{t('noData')}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E6EC] text-xs font-semibold text-[#52606D]">
                <tr>
                  <th className="px-5 py-3">Worker</th>
                  <th className="px-4 py-3">Designation</th>
                  <th className="px-4 py-3">{t('checkIn')}</th>
                  <th className="px-4 py-3">{t('checkOut')}</th>
                  <th className="px-4 py-3 text-right">{t('workingHours')}</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E6EC]">
                {todayRows.map(({ worker, record }) => (
                  <tr key={worker.uid} className="hover:bg-[#F8FAFC] transition-colors">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-[#182026]">{worker.name}</p>
                      <p className="font-mono text-xs text-[#7B8794]">{worker.workerId}</p>
                    </td>
                    <td className="px-4 py-3.5 text-[#52606D] whitespace-nowrap">
                      {worker.designation}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs tabular-nums text-[#182026] whitespace-nowrap">
                      {record?.checkInAt ? formatIstTime(record.checkInAt.toDate()) : '—'}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs tabular-nums text-[#182026] whitespace-nowrap">
                      {record?.checkOutAt ? formatIstTime(record.checkOutAt.toDate()) : '—'}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs tabular-nums text-right text-[#182026] whitespace-nowrap">
                      {record && record.totalWorkingMinutes > 0
                        ? formatDuration(record.totalWorkingMinutes)
                        : record?.checkInAt && !record.checkOutAt
                          ? 'In progress'
                          : '—'}
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <StatusText
                        status={record ? record.status : 'absent'}
                        pendingSync={record?.hasPendingWrites}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {/* Recent Activities Feed */}
      <div className="bg-white border border-[#E2E6EC] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E6EC]">
          <h2 className="font-display text-lg font-semibold text-[#182026]">
            {language === 'ta' ? 'சமீபத்திய செயல்பாடுகள்' : 'Recent Activities'}
          </h2>
        </div>
        {notifications.length === 0 ? (
          <div className="p-6 text-center text-sm text-[#52606D]">{t('noData')}</div>
        ) : (
          <div className="divide-y divide-[#E2E6EC]">
            {notifications.slice(0, 6).map((n) => (
              <div key={n.notificationId} className="px-5 py-3.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#182026] truncate">{n.title}</p>
                  <p className="text-xs text-[#52606D] mt-0.5 truncate">{n.message}</p>
                </div>
                <span className="font-mono text-[11px] text-[#7B8794] whitespace-nowrap shrink-0">
                  {n.createdAt ? formatIstTime(n.createdAt.toDate()) : 'Just now'}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
