import React, { useEffect, useMemo, useState } from 'react';
import { Edit3, X, AlertTriangle, CheckCircle2, FileText } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { useOwnerData } from '../../contexts/OwnerDataContext';
import { listAuditLogs, ownerCorrectAttendance } from '../../firebase/firestoreService';
import type { AttendanceStatus, AuditLog, UserProfile } from '../../types/models';
import {
  formatDuration,
  formatIstTime,
  getIstDateKey,
  getIstMonthKey,
  getIstTime24,
} from '../../utils/istTime';
import { StatusText } from '../../components/common/StatusText';

type TabKey = 'today' | 'month' | 'absent' | 'late' | 'missed' | 'audit';

export const AttendancePage: React.FC = () => {
  const { businessId, profile, settings, hasPerm, t } = useApp();
  const { workers, activeWorkers, attendance } = useOwnerData();
  const canManageAttendance = hasPerm('manageAttendance');
  const canViewAuditLogs = hasPerm('viewAuditLogs');

  const todayKey = getIstDateKey();
  const [tab, setTab] = useState<TabKey>('today');
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [selectedMonth, setSelectedMonth] = useState(getIstMonthKey());
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  // Correction modal state
  const [corrTarget, setCorrTarget] = useState<{ worker: UserProfile; dateKey: string } | null>(null);
  const [corrIn, setCorrIn] = useState('08:30');
  const [corrOut, setCorrOut] = useState('17:30');
  const [corrStatus, setCorrStatus] = useState<AttendanceStatus>('corrected');
  const [corrReason, setCorrReason] = useState('');
  const [modalErr, setModalErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (tab !== 'audit' || !businessId || !canViewAuditLogs) return;
    void listAuditLogs(businessId)
      .then(setAuditLogs)
      .catch((err) => {
        setMsg({
          type: 'err',
          text: err instanceof Error ? err.message : 'Unable to load audit log.',
        });
      });
  }, [tab, businessId, canViewAuditLogs]);

  const dayMap = useMemo(() => {
    const map = new Map<string, (typeof attendance)[number]>();
    for (const rec of attendance) {
      if (rec.date === selectedDate) map.set(rec.workerUid, rec);
    }
    return map;
  }, [attendance, selectedDate]);

  const absentWorkers = useMemo(
    () =>
      activeWorkers.filter((w) => {
        const rec = dayMap.get(w.uid);
        return !rec || rec.status === 'absent';
      }),
    [activeWorkers, dayMap]
  );

  const safeMonth = /^\d{4}-\d{2}$/.test(selectedMonth) ? selectedMonth : getIstMonthKey();

  const lateRecords = useMemo(
    () => attendance.filter((a) => a.date.startsWith(safeMonth) && a.isLate),
    [attendance, safeMonth]
  );

  const missedRecords = useMemo(
    () =>
      attendance.filter(
        (a) => a.missedCheckout || (a.date < todayKey && !a.checkOutAt && a.status !== 'absent')
      ),
    [attendance, todayKey]
  );

  const monthlyDays = useMemo(() => {
    const [yr, mo] = safeMonth.split('-').map(Number);
    const totalDays = new Date(yr, mo, 0).getDate();
    if (!Number.isFinite(totalDays) || totalDays < 1) return [];
    return Array.from({ length: totalDays }, (_, i) => {
      const dayStr = String(i + 1).padStart(2, '0');
      return `${safeMonth}-${dayStr}`;
    });
  }, [safeMonth]);

  const openCorrection = (worker: UserProfile, dateKey: string) => {
    if (!canManageAttendance) return;
    const existing = attendance.find((a) => a.workerUid === worker.uid && a.date === dateKey);
    setCorrTarget({ worker, dateKey });
    setCorrIn(existing?.checkInAt ? getIstTime24(existing.checkInAt.toDate()) : settings.shiftStartIst);
    setCorrOut(existing?.checkOutAt ? getIstTime24(existing.checkOutAt.toDate()) : settings.shiftEndIst);
    setCorrStatus(existing?.status === 'absent' ? 'absent' : 'corrected');
    setCorrReason('');
    setModalErr('');
    setMsg(null);
  };

  const handleSaveCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!corrTarget || !profile || !businessId) return;
    if (!corrReason.trim()) {
      setModalErr('Please enter a reason for this attendance correction.');
      return;
    }
    setBusy(true);
    setModalErr('');
    setMsg(null);
    try {
      await ownerCorrectAttendance(
        businessId,
        corrTarget.worker,
        corrTarget.dateKey,
        corrIn,
        corrStatus === 'absent' || corrStatus === 'working' || corrStatus === 'missed_checkout'
          ? null
          : corrOut,
        corrStatus,
        corrReason,
        settings,
        { uid: profile.uid, name: profile.name }
      );
      setMsg({ type: 'ok', text: `Attendance updated for ${corrTarget.worker.name} (${corrTarget.dateKey}) with audit log.` });
      setCorrTarget(null);
    } catch (err) {
      setModalErr(err instanceof Error ? err.message : 'Unable to save correction.');
    } finally {
      setBusy(false);
    }
  };

  const tabs: Array<{ id: TabKey; label: string; badge?: number }> = [
    { id: 'today', label: 'Daily Sheet' },
    { id: 'month', label: 'Monthly Calendar' },
    { id: 'absent', label: 'Absent List', badge: absentWorkers.length },
    { id: 'late', label: 'Late Arrivals', badge: lateRecords.length },
    { id: 'missed', label: 'Missed Check-Out', badge: missedRecords.length },
    ...(canViewAuditLogs ? [{ id: 'audit' as TabKey, label: 'Audit Log' }] : []),
  ];

  return (
    <div className="space-y-5">
      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-white border border-[#E2E6EC]">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`min-h-[38px] px-3.5 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              tab === item.id
                ? 'bg-[#1E4E79] text-white'
                : 'text-[#52606D] hover:bg-[#F4F6F8] hover:text-[#182026]'
            }`}
          >
            <span>{item.label}</span>
            {item.badge !== undefined && item.badge > 0 && (
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  tab === item.id ? 'text-[#D4E3F0]' : 'text-[#B91C1C]'
                }`}
              >
                ({item.badge})
              </span>
            )}
          </button>
        ))}
      </div>

      {msg && (
        <div
          role="status"
          className={`p-3.5 rounded-lg border text-sm flex items-center justify-between gap-3 ${
            msg.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-[#15803D]'
              : 'bg-red-50 border-red-200 text-[#B91C1C]'
          }`}
        >
          <span className="flex items-center gap-2">
            {msg.type === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
            {msg.text}
          </span>
          <button type="button" onClick={() => setMsg(null)} aria-label={t('close')}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Date / Month Controls */}
      {(tab === 'today' || tab === 'absent') && (
        <div className="flex items-center gap-3">
          <label htmlFor="att-date" className="text-sm font-medium text-[#52606D]">
            Date (IST):
          </label>
          <input
            id="att-date"
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="min-h-[40px] px-3 rounded-lg border border-[#CBD2D9] bg-white font-mono text-sm"
          />
        </div>
      )}

      {(tab === 'month' || tab === 'late') && (
        <div className="flex items-center gap-3">
          <label htmlFor="att-month" className="text-sm font-medium text-[#52606D]">
            Month (IST):
          </label>
          <input
            id="att-month"
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="min-h-[40px] px-3 rounded-lg border border-[#CBD2D9] bg-white font-mono text-sm"
          />
        </div>
      )}

      {/* Daily Sheet */}
      {tab === 'today' && (
        <div className="bg-white border border-[#E2E6EC] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E6EC] text-xs font-semibold text-[#52606D]">
                <tr>
                  <th className="px-5 py-3">Worker</th>
                  <th className="px-4 py-3">Check In</th>
                  <th className="px-4 py-3">Check Out</th>
                  <th className="px-4 py-3 text-right">Duration</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Note</th>
                  <th className="px-5 py-3 text-right">Edit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E6EC]">
                {activeWorkers.map((worker) => {
                  const rec = dayMap.get(worker.uid);
                  return (
                    <tr key={worker.uid} className="hover:bg-[#F8FAFC]">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-[#182026]">{worker.name}</p>
                        <p className="font-mono text-xs text-[#7B8794]">
                          {worker.workerId} · {worker.designation}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs tabular-nums whitespace-nowrap">
                        {rec?.checkInAt ? formatIstTime(rec.checkInAt.toDate()) : '—'}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs tabular-nums whitespace-nowrap">
                        {rec?.checkOutAt ? formatIstTime(rec.checkOutAt.toDate()) : '—'}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs tabular-nums text-right whitespace-nowrap">
                        {rec?.totalWorkingMinutes ? formatDuration(rec.totalWorkingMinutes) : '—'}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <StatusText
                          status={rec ? rec.status : 'absent'}
                          pendingSync={rec?.hasPendingWrites}
                        />
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#52606D] max-w-[200px] truncate">
                        {rec?.correctionReason
                          ? rec.correctionReason
                          : rec?.isLate
                            ? `Late ${rec.lateMinutes}m`
                            : '—'}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        {canManageAttendance ? (
                          <button
                            type="button"
                            onClick={() => openCorrection(worker, selectedDate)}
                            className="inline-flex items-center gap-1 min-h-[36px] px-3 rounded-lg border border-[#CBD2D9] bg-white text-xs font-medium text-[#182026] hover:bg-[#F0F5F9]"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Correct</span>
                          </button>
                        ) : (
                          <span className="text-xs text-[#7B8794]">View only</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {activeWorkers.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-5 py-8 text-center text-[#52606D]">
                      Add workers first to begin tracking daily attendance.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Monthly Calendar Grid */}
      {tab === 'month' && (
        <div className="bg-white border border-[#E2E6EC] rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E2E6EC] text-xs text-[#52606D] flex flex-wrap gap-4">
            <span><strong className="text-[#15803D]">P</strong> = Present / Checked Out</span>
            <span><strong className="text-[#C2410C]">L</strong> = Late</span>
            <span><strong className="text-[#1E4E79]">W</strong> = Working</span>
            <span><strong className="text-[#B91C1C]">M</strong> = Missed Out</span>
            <span><strong className="text-[#7B8794]">·</strong> = No Record / Absent</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E6EC]">
                <tr>
                  <th className="px-4 py-2.5 text-left font-semibold text-[#52606D] sticky left-0 bg-[#F8FAFC]">
                    Worker
                  </th>
                  {monthlyDays.map((d) => (
                    <th key={d} className="px-1.5 py-2.5 font-mono text-[10px] text-[#52606D] text-center">
                      {d.slice(-2)}
                    </th>
                  ))}
                  <th className="px-3 py-2.5 text-right font-semibold text-[#52606D]">Days</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E6EC]">
                {activeWorkers.map((w) => {
                  const recs = attendance.filter((a) => a.workerUid === w.uid && a.date.startsWith(safeMonth));
                  const byDate = new Map(recs.map((r) => [r.date, r]));
                  const presentDays = recs.filter((r) => r.status !== 'absent').length;
                  return (
                    <tr key={w.uid}>
                      <td className="px-4 py-2.5 font-medium text-[#182026] whitespace-nowrap sticky left-0 bg-white">
                        {w.name}
                      </td>
                      {monthlyDays.map((d) => {
                        const r = byDate.get(d);
                        let code = '·';
                        let color = 'text-[#CBD2D9]';
                        if (r) {
                          if (r.status === 'absent') {
                            code = 'A';
                            color = 'text-[#B91C1C] font-semibold';
                          } else if (r.missedCheckout || (r.date < todayKey && !r.checkOutAt)) {
                            code = 'M';
                            color = 'text-[#B91C1C] font-semibold';
                          } else if (r.isLate) {
                            code = 'L';
                            color = 'text-[#C2410C] font-semibold';
                          } else if (r.status === 'working') {
                            code = 'W';
                            color = 'text-[#1E4E79] font-semibold';
                          } else {
                            code = 'P';
                            color = 'text-[#15803D] font-semibold';
                          }
                        }
                        return (
                          <td key={d} className={`px-1 py-2 text-center font-mono ${color}`}>
                            <button
                              type="button"
                              onClick={() => openCorrection(w, d)}
                              title={`${w.name} · ${d}`}
                              className="w-6 h-6 rounded hover:bg-[#F0F5F9]"
                            >
                              {code}
                            </button>
                          </td>
                        );
                      })}
                      <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-[#182026]">
                        {presentDays}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Absent List */}
      {tab === 'absent' && (
        <div className="bg-white border border-[#E2E6EC] rounded-xl divide-y divide-[#E2E6EC]">
          {absentWorkers.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#15803D]">
              All active workers are marked present on {selectedDate}.
            </div>
          ) : (
            absentWorkers.map((w) => (
              <div key={w.uid} className="p-4 flex items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-sm text-[#182026]">{w.name}</p>
                  <p className="font-mono text-xs text-[#7B8794]">
                    {w.workerId} · {w.designation} · {w.phone}
                  </p>
                </div>
                {canManageAttendance && (
                  <button
                    type="button"
                    onClick={() => openCorrection(w, selectedDate)}
                    className="min-h-[38px] px-3.5 rounded-lg border border-[#CBD2D9] text-xs font-medium text-[#182026] hover:bg-[#F0F5F9]"
                  >
                    Mark Manually
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Late Arrivals */}
      {tab === 'late' && (
        <div className="bg-white border border-[#E2E6EC] rounded-xl divide-y divide-[#E2E6EC]">
          {lateRecords.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#52606D]">
              No late arrivals recorded in {selectedMonth}.
            </div>
          ) : (
            lateRecords.map((a) => (
              <div key={a.attendanceId} className="p-4 flex items-center justify-between gap-3 text-sm">
                <div>
                  <p className="font-semibold text-[#182026]">{a.workerName}</p>
                  <p className="font-mono text-xs text-[#52606D]">
                    {a.date} · Check-in {a.checkInAt ? formatIstTime(a.checkInAt.toDate()) : '—'}
                  </p>
                </div>
                <span className="font-mono text-xs font-semibold text-[#C2410C]">
                  +{a.lateMinutes}m late
                </span>
              </div>
            ))
          )}
        </div>
      )}

      {/* Missed Check-Outs */}
      {tab === 'missed' && (
        <div className="bg-white border border-[#E2E6EC] rounded-xl divide-y divide-[#E2E6EC]">
          {missedRecords.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#15803D]">
              No missed check-outs pending correction.
            </div>
          ) : (
            missedRecords.map((a) => {
              const w = workers.find((x) => x.uid === a.workerUid);
              return (
                <div key={a.attendanceId} className="p-4 flex items-center justify-between gap-3 text-sm">
                  <div>
                    <p className="font-semibold text-[#182026]">{a.workerName}</p>
                    <p className="font-mono text-xs text-[#B91C1C]">
                      {a.date} · Checked in {a.checkInAt ? formatIstTime(a.checkInAt.toDate()) : '—'} (no checkout)
                    </p>
                  </div>
                  {w && canManageAttendance && (
                    <button
                      type="button"
                      onClick={() => openCorrection(w, a.date)}
                      className="min-h-[38px] px-3.5 rounded-lg bg-[#1E4E79] text-white text-xs font-semibold hover:bg-[#163B5C]"
                    >
                      Fix Check-Out
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Audit Log */}
      {tab === 'audit' && (
        <div className="bg-white border border-[#E2E6EC] rounded-xl divide-y divide-[#E2E6EC]">
          {auditLogs.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#52606D] flex flex-col items-center gap-2">
              <FileText className="w-5 h-5 text-[#7B8794]" />
              <span>No administrative audit records yet.</span>
            </div>
          ) : (
            auditLogs.map((log) => (
              <div key={log.logId} className="p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#182026]">{log.action}</span>
                  <span className="font-mono text-xs text-[#7B8794]">
                    {log.createdAt ? `${getIstDateKey(log.createdAt.toDate())} ${formatIstTime(log.createdAt.toDate())}` : '—'}
                  </span>
                </div>
                <p className="text-xs text-[#52606D] mt-1">{log.summary}</p>
                <p className="text-xs text-[#7B8794] mt-0.5">
                  By {log.actorName} · Reason: {log.reason}
                </p>
              </div>
            ))
          )}
        </div>
      )}

      {/* Manual Correction Modal */}
      {corrTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md bg-white border border-[#E2E6EC] rounded-xl p-6">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#182026]">
                  Correct Attendance
                </h2>
                <p className="text-xs text-[#52606D] font-mono">
                  {corrTarget.worker.name} · {corrTarget.dateKey} (IST)
                </p>
              </div>
              <button type="button" aria-label={t('close')} onClick={() => setCorrTarget(null)}>
                <X className="w-5 h-5 text-[#52606D]" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveCorrection(e)} className="space-y-4">
              {modalErr && (
                <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-[#B91C1C]">
                  {modalErr}
                </div>
              )}
              <div>
                <label htmlFor="c-status" className="block text-xs font-semibold text-[#52606D] mb-1">
                  Attendance Status
                </label>
                <select
                  id="c-status"
                  value={corrStatus}
                  onChange={(e) => setCorrStatus(e.target.value as AttendanceStatus)}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] bg-white text-sm"
                >
                  <option value="corrected">Corrected (Present & Checked Out)</option>
                  <option value="checked_out">Checked Out</option>
                  <option value="working">Currently Working (No Check-Out)</option>
                  <option value="late">Late</option>
                  <option value="missed_checkout">Missed Check-Out</option>
                  <option value="absent">Absent</option>
                </select>
              </div>

              {corrStatus !== 'absent' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="c-in" className="block text-xs font-semibold text-[#52606D] mb-1">
                      Check-In (IST)
                    </label>
                    <input
                      id="c-in"
                      type="time"
                      value={corrIn}
                      onChange={(e) => setCorrIn(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] font-mono text-sm"
                    />
                  </div>
                  {corrStatus !== 'working' && corrStatus !== 'missed_checkout' && (
                    <div>
                      <label htmlFor="c-out" className="block text-xs font-semibold text-[#52606D] mb-1">
                        Check-Out (IST)
                      </label>
                      <input
                        id="c-out"
                        type="time"
                        value={corrOut}
                        onChange={(e) => setCorrOut(e.target.value)}
                        className="w-full min-h-[42px] px-3 rounded-lg border border-[#CBD2D9] font-mono text-sm"
                      />
                    </div>
                  )}
                </div>
              )}

              <div>
                <label htmlFor="c-reason" className="block text-xs font-semibold text-[#52606D] mb-1">
                  Mandatory Audit Reason *
                </label>
                <textarea
                  id="c-reason"
                  required
                  rows={2}
                  value={corrReason}
                  onChange={(e) => setCorrReason(e.target.value)}
                  placeholder="e.g., Worker forgot to check out after gate welding"
                  className="w-full px-3 py-2 rounded-lg border border-[#CBD2D9] text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setCorrTarget(null)}
                  className="min-h-[42px] px-4 rounded-lg border border-[#CBD2D9] text-sm font-medium"
                >
                  {t('cancel')}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[42px] px-5 rounded-lg bg-[#1E4E79] text-white text-sm font-semibold hover:bg-[#163B5C] disabled:opacity-60"
                >
                  {busy ? t('loading') : 'Save & Log Audit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
