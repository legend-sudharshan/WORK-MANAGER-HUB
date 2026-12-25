/**
 * Pure Indian Standard Time (Asia/Kolkata) utilities.
 * Decoupled from Firebase and React for deterministic unit testing.
 */

export const IST_TIMEZONE = 'Asia/Kolkata';

const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: IST_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const time24Formatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: IST_TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const time12Formatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});

const fullDateFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_TIMEZONE,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

export function getIstDateKey(date: Date = new Date()): string {
  // en-CA yields YYYY-MM-DD
  const parts = dateFormatter.formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function getIstMonthKey(date: Date = new Date()): string {
  return getIstDateKey(date).slice(0, 7);
}

export function getIstTime24(date: Date = new Date()): string {
  const formatted = time24Formatter.format(date);
  // Some locales format midnight as "24:00"
  return formatted.startsWith('24:') ? `00:${formatted.slice(3)}` : formatted;
}

export function formatIstTime(date: Date | null | undefined): string {
  if (!date || Number.isNaN(date.getTime())) return '—';
  return time12Formatter.format(date).toUpperCase();
}

export function formatIstDate(date: Date | null | undefined): string {
  if (!date || Number.isNaN(date.getTime())) return '—';
  return fullDateFormatter.format(date);
}

export function parseTimeToMinutes(hhmm: string): number {
  const match = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return 0;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return 0;
  return h * 60 + m;
}

/**
 * Computes whether a check-in timestamp is late in IST based on shiftStartIst and gracePeriodMinutes.
 */
export function evaluateLateArrival(
  checkInDate: Date,
  shiftStartIst: string,
  gracePeriodMinutes: number
): { isLate: boolean; lateMinutes: number } {
  const checkInMinutes = parseTimeToMinutes(getIstTime24(checkInDate));
  const shiftStartMinutes = parseTimeToMinutes(shiftStartIst);
  const allowedMinutes = shiftStartMinutes + Math.max(0, Math.floor(gracePeriodMinutes));

  if (checkInMinutes <= allowedMinutes) {
    return { isLate: false, lateMinutes: 0 };
  }
  return {
    isLate: true,
    lateMinutes: checkInMinutes - shiftStartMinutes,
  };
}

/**
 * Calculates working duration in whole minutes, clamped to [0, 1440].
 */
export function calculateWorkingMinutes(checkInDate: Date, checkOutDate: Date): number {
  const diffMs = checkOutDate.getTime() - checkInDate.getTime();
  if (diffMs <= 0) return 0;
  return Math.min(1440, Math.floor(diffMs / 60000));
}

export function formatDuration(totalMinutes: number): string {
  const safe = Math.max(0, Math.floor(totalMinutes));
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export function calculateOvertimeMinutes(
  totalMinutes: number,
  standardWorkMinutes: number,
  overtimeEnabled: boolean
): number {
  if (!overtimeEnabled) return 0;
  return Math.max(0, Math.floor(totalMinutes) - Math.max(0, Math.floor(standardWorkMinutes)));
}

/**
 * Builds an IST Date object from a YYYY-MM-DD date string and HH:MM 24-hour time string.
 */
export function istDateTimeToDate(dateKey: string, hhmm: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !/^\d{2}:\d{2}$/.test(hhmm)) {
    return null;
  }
  const iso = `${dateKey}T${hhmm}:00+05:30`;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function getRecentDateKeys(days: number, fromDate: Date = new Date()): string[] {
  const keys: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(fromDate.getTime() - i * 86400000);
    keys.push(getIstDateKey(d));
  }
  return keys;
}

export function isPastDateKey(dateKey: string, todayKey: string = getIstDateKey()): boolean {
  return dateKey < todayKey;
}
