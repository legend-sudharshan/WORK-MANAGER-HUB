import React, { useMemo, useState } from 'react';
import { Download, Printer, Save, Trash2, CheckCircle2, AlertCircle } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { useOwnerData } from '../../contexts/OwnerDataContext';
import { deleteReportSnapshot, saveReportSnapshot } from '../../firebase/firestoreService';
import {
  calculateOvertimeMinutes,
  formatDuration,
  getIstDateKey,
  getIstMonthKey,
  getRecentDateKeys,
} from '../../utils/istTime';
import { buildCsvDocument, generateBusinessSlug } from '../../utils/workforce';
import { SimpleBarChart } from '../../components/common/SimpleBarChart';

type ReportMode = 'daily' | 'weekly' | 'monthly';

export const ReportsPage: React.FC = () => {
  const { businessId, profile, settings, hasPerm, t } = useApp();
  const { workers, attendance, tasks, savedReports } = useOwnerData();
  const canViewReports = hasPerm('viewReports');

  const [mode, setMode] = useState<ReportMode>('monthly');
  const [selectedDate, setSelectedDate] = useState(getIstDateKey());
  const [selectedMonth, setSelectedMonth] = useState(getIstMonthKey());
  const [workerFilter, setWorkerFilter] = useState('ALL');
  const [designationFilter, setDesignationFilter] = useState('ALL');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const scopedWorkers = useMemo(() => {
    return workers.filter((w) => {
      if (workerFilter !== 'ALL' && w.uid !== workerFilter) return false;
      if (designationFilter !== 'ALL' && w.designation !== designationFilter) return false;
      return true;
    });
  }, [workers, workerFilter, designationFilter]);

  const safeMonth = /^\d{4}-\d{2}$/.test(selectedMonth) ? selectedMonth : getIstMonthKey();

  const dateKeysInRange = useMemo(() => {
    if (mode === 'daily') return [selectedDate || getIstDateKey()];
    if (mode === 'weekly') return getRecentDateKeys(7);
    const [yr, mo] = safeMonth.split('-').map(Number);
    const totalDays = new Date(yr, mo, 0).getDate();
    if (!Number.isFinite(totalDays) || totalDays < 1) return [];
    return Array.from({ length: totalDays }, (_, i) => `${safeMonth}-${String(i + 1).padStart(2, '0')}`);
  }, [mode, selectedDate, safeMonth]);

  const rangeSet = useMemo(() => new Set(dateKeysInRange), [dateKeysInRange]);

  const rows = useMemo(() => {
    return scopedWorkers.map((worker) => {
      const workerAtt = attendance.filter((a) => a.workerUid === worker.uid && rangeSet.has(a.date));
      const presentDays = workerAtt.filter((a) => a.status !== 'absent').length;
      const lateDays = workerAtt.filter((a) => a.isLate).length;
      const totalMinutes = workerAtt.reduce((sum, a) => sum + (a.totalWorkingMinutes || 0), 0);
      const overtimeMinutes = workerAtt.reduce(
        (sum, a) =>
          sum +
          calculateOvertimeMinutes(
            a.totalWorkingMinutes || 0,
            settings.standardWorkMinutes,
            settings.overtimeEnabled
          ),
        0
      );
      const workerTasks = tasks.filter(
        (tk) => tk.assignedWorkerUids.includes(worker.uid) && rangeSet.has(tk.assignedDate)
      );
      const completedTasks = workerTasks.filter(
        (tk) => tk.status === 'completed' || tk.status === 'approved'
      ).length;
      const pendingTasks = workerTasks.filter(
        (tk) => tk.status !== 'completed' && tk.status !== 'approved'
      ).length;

      const denominator = Math.max(1, mode === 'monthly' ? Math.min(dateKeysInRange.length, 26) : dateKeysInRange.length);
      const attendancePct = Math.min(100, Math.round((presentDays / denominator) * 100));

      return {
        worker,
        presentDays,
        lateDays,
        totalMinutes,
        overtimeMinutes,
        assignedTasks: workerTasks.length,
        completedTasks,
        pendingTasks,
        attendancePct,
      };
    });
  }, [scopedWorkers, attendance, tasks, rangeSet, settings, mode, dateKeysInRange.length]);

  const totals = useMemo(() => {
    const present = rows.reduce((s, r) => s + r.presentDays, 0);
    const totalMins = rows.reduce((s, r) => s + r.totalMinutes, 0);
    const otMins = rows.reduce((s, r) => s + r.overtimeMinutes, 0);
    const doneTasks = rows.reduce((s, r) => s + r.completedTasks, 0);
    const pendTasks = rows.reduce((s, r) => s + r.pendingTasks, 0);
    return { present, totalMins, otMins, doneTasks, pendTasks };
  }, [rows]);

  const chartData = useMemo(() => {
    return rows.slice(0, 10).map((r) => ({
      label: r.worker.name.split(' ')[0] || r.worker.workerId,
      value: Number((r.totalMinutes / 60).toFixed(1)),
      secondaryValue: r.completedTasks,
    }));
  }, [rows]);

  const handleExportCsv = () => {
    const headers = [
      'Worker ID',
      'Name',
      'Designation',
      'Present Days',
      'Attendance %',
      'Late Days',
      'Total Hours',
      'Overtime Hours',
      'Tasks Assigned',
      'Tasks Completed',
      'Tasks Pending',
    ];
    const csvRows = rows.map((r) => [
      r.worker.workerId,
      r.worker.name,
      r.worker.designation,
      r.presentDays,
      `${r.attendancePct}%`,
      r.lateDays,
      (r.totalMinutes / 60).toFixed(2),
      (r.overtimeMinutes / 60).toFixed(2),
      r.assignedTasks,
      r.completedTasks,
      r.pendingTasks,
    ]);
    const csv = buildCsvDocument(headers, csvRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const tag = mode === 'daily' ? selectedDate : mode === 'monthly' ? selectedMonth : 'weekly';
    const slug = generateBusinessSlug(settings.businessName);
    a.download = `${slug}-${mode}-${tag}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleSaveSnapshot = async () => {
    if (!businessId || !profile) return;
    setSaving(true);
    setStatusMsg(null);
    const periodKey = mode === 'daily' ? selectedDate : mode === 'monthly' ? selectedMonth : `weekly-${getIstDateKey()}`;
    try {
      await saveReportSnapshot(
        businessId,
        {
          title: `${mode.toUpperCase()} Report · ${periodKey}`,
          mode,
          periodKey,
          totalWorkers: scopedWorkers.length,
          presentDays: totals.present,
          totalHours: Number((totals.totalMins / 60).toFixed(1)),
          overtimeHours: Number((totals.otMins / 60).toFixed(1)),
          completedTasks: totals.doneTasks,
          pendingTasks: totals.pendTasks,
        },
        { uid: profile.uid, name: profile.name }
      );
      setStatusMsg({ type: 'ok', text: `Saved snapshot "${mode.toUpperCase()} Report · ${periodKey}".` });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Unable to save report snapshot.' });
    } finally {
      setSaving(false);
    }
  };

  if (!canViewReports) {
    return (
      <div className="bg-white border border-[#E2E6EC] rounded-xl p-8 text-center">
        <AlertCircle className="w-6 h-6 text-[#C2410C] mx-auto mb-2" />
        <h2 className="font-display text-lg font-bold text-[#182026]">Reports Access Restricted</h2>
        <p className="text-sm text-[#52606D] mt-1">
          Your Business Admin account does not have permission to view reports. Contact the Primary Owner to enable &ldquo;View Reports&rdquo;.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Print Header (only visible when printing PDF) */}
      <div className="hidden print-only mb-4 pb-3 border-b border-black">
        <h1 className="text-xl font-bold">{settings.businessName}</h1>
        <p className="text-xs">{settings.address} · Ph: {settings.contactNumber}</p>
        <p className="text-sm font-semibold mt-2">
          {mode.toUpperCase()} WORKFORCE REPORT —{' '}
          {mode === 'daily' ? selectedDate : mode === 'monthly' ? selectedMonth : 'Last 7 Days'} (IST)
        </p>
      </div>

      {/* Controls */}
      <div className="no-print bg-white border border-[#E2E6EC] rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex p-1 rounded-lg bg-[#F0F5F9] border border-[#E2E6EC]">
            {(['daily', 'weekly', 'monthly'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`min-h-[36px] px-3.5 rounded-md text-xs font-semibold capitalize transition-colors ${
                  mode === m ? 'bg-white text-[#1E4E79] shadow-xs' : 'text-[#52606D]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          {mode === 'daily' && (
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              aria-label="Report date"
              className="min-h-[38px] px-3 rounded-lg border border-[#CBD2D9] font-mono text-xs"
            />
          )}
          {mode === 'monthly' && (
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              aria-label="Report month"
              className="min-h-[38px] px-3 rounded-lg border border-[#CBD2D9] font-mono text-xs"
            />
          )}

          <select
            value={designationFilter}
            onChange={(e) => setDesignationFilter(e.target.value)}
            aria-label="Filter designation"
            className="min-h-[38px] px-3 rounded-lg border border-[#CBD2D9] bg-white text-xs"
          >
            <option value="ALL">All Categories</option>
            <option value="Welder">Welder</option>
            <option value="General Labourer">General Labourer</option>
            <option value="Other">Other</option>
          </select>

          <select
            value={workerFilter}
            onChange={(e) => setWorkerFilter(e.target.value)}
            aria-label="Filter worker"
            className="min-h-[38px] px-3 rounded-lg border border-[#CBD2D9] bg-white text-xs"
          >
            <option value="ALL">All Workers</option>
            {workers.map((w) => (
              <option key={w.uid} value={w.uid}>
                {w.name} ({w.workerId})
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveSnapshot()}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-lg border border-[#1E4E79] bg-white text-xs font-semibold text-[#1E4E79] hover:bg-[#F0F5F9] disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? t('loading') : 'Save Snapshot'}</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-lg border border-[#CBD2D9] bg-white text-xs font-semibold text-[#182026] hover:bg-[#F0F5F9]"
          >
            <Download className="w-4 h-4" />
            <span>{t('exportCsv')}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-lg bg-[#1E4E79] text-white text-xs font-semibold hover:bg-[#163B5C]"
          >
            <Printer className="w-4 h-4" />
            <span>{t('exportPdf')}</span>
          </button>
        </div>
      </div>

      {statusMsg && (
        <div
          role="status"
          className={`no-print p-3 rounded-lg border text-xs flex items-center gap-2 ${
            statusMsg.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-[#15803D]'
              : 'bg-red-50 border-red-200 text-[#B91C1C]'
          }`}
        >
          {statusMsg.type === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* Summary Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          { label: 'Total Attendance', value: totals.present, unit: ' days' },
          { label: 'Total Working Hours', value: formatDuration(totals.totalMins), unit: '' },
          { label: 'Overtime Hours', value: settings.overtimeEnabled ? formatDuration(totals.otMins) : 'Off', unit: '' },
          { label: 'Tasks Completed', value: totals.doneTasks, unit: '' },
          { label: 'Tasks Pending', value: totals.pendTasks, unit: '' },
        ].map((card) => (
          <div key={card.label} className="bg-white border border-[#E2E6EC] rounded-xl p-4 print-break-inside-avoid">
            <p className="text-xs text-[#52606D]">{card.label}</p>
            <p className="mt-2 font-mono text-xl font-semibold tabular-nums text-[#182026]">
              {card.value}
              {card.unit}
            </p>
          </div>
        ))}
      </div>

      {/* Hours Chart */}
      <div className="bg-white border border-[#E2E6EC] rounded-xl p-5 print-break-inside-avoid">
        <h2 className="font-display text-lg font-semibold text-[#182026] mb-3">
          Hours & Task Completion by Worker
        </h2>
        <SimpleBarChart
          data={chartData}
          primaryLabel="Working Hours"
          secondaryLabel="Completed Tasks"
          primaryColor="#1E4E79"
          secondaryColor="#15803D"
          height={180}
        />
      </div>

      {/* Detailed Table */}
      <div className="bg-white border border-[#E2E6EC] rounded-xl overflow-hidden print-break-inside-avoid">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E6EC] text-xs font-semibold text-[#52606D]">
              <tr>
                <th className="px-5 py-3">Worker</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3 text-right">Days</th>
                <th className="px-4 py-3 text-right">Att %</th>
                <th className="px-4 py-3 text-right">Late</th>
                <th className="px-4 py-3 text-right">Hours</th>
                <th className="px-4 py-3 text-right">Overtime</th>
                <th className="px-5 py-3 text-right">Tasks (Done/Pending)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E6EC]">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-8 text-center text-[#52606D]">
                    {t('noData')}
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.worker.uid} className="hover:bg-[#F8FAFC]">
                    <td className="px-5 py-3">
                      <p className="font-semibold text-[#182026]">{r.worker.name}</p>
                      <p className="font-mono text-xs text-[#7B8794]">{r.worker.workerId}</p>
                    </td>
                    <td className="px-4 py-3 text-[#52606D] whitespace-nowrap">{r.worker.designation}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{r.presentDays}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-medium">
                      {r.attendancePct}%
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#C2410C]">
                      {r.lateDays}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {formatDuration(r.totalMinutes)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#1E4E79]">
                      {settings.overtimeEnabled ? formatDuration(r.overtimeMinutes) : '—'}
                    </td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums">
                      <span className="text-[#15803D]">{r.completedTasks}</span> /{' '}
                      <span className="text-[#C2410C]">{r.pendingTasks}</span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      {/* Saved Report Snapshots */}
      <div className="no-print bg-white border border-[#E2E6EC] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E6EC]">
          <h2 className="font-display text-lg font-semibold text-[#182026]">
            Saved Report Snapshots ({savedReports.length})
          </h2>
        </div>
        {savedReports.length === 0 ? (
          <div className="p-6 text-center text-sm text-[#52606D]">
            No report snapshots saved yet. Click "Save Snapshot" above to archive a period report.
          </div>
        ) : (
          <div className="divide-y divide-[#E2E6EC]">
            {savedReports.map((rep) => (
              <div key={rep.reportId} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-sm">
                <div>
                  <p className="font-semibold text-[#182026]">{rep.title}</p>
                  <p className="text-xs text-[#52606D] font-mono mt-0.5">
                    {rep.totalWorkers} workers · {rep.presentDays} att days · {rep.totalHours}h · OT {rep.overtimeHours}h · {rep.completedTasks}/{rep.pendingTasks} tasks
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!businessId) return;
                    void deleteReportSnapshot(businessId, rep.reportId).catch((err) =>
                      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Delete failed.' })
                    );
                  }}
                  aria-label={`Delete ${rep.title}`}
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#7B8794] hover:text-[#B91C1C] hover:bg-red-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
