import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getIstDateKey,
  getIstTime24,
  evaluateLateArrival,
  calculateWorkingMinutes,
  calculateOvertimeMinutes,
  formatDuration,
  istDateTimeToDate,
} from './istTime';

test('converts UTC timestamp to IST date and time correctly (+05:30)', () => {
  // 2026-12-22 20:00 UTC == 2026-12-23 01:30 IST
  const utc = new Date('2026-12-22T20:00:00.000Z');
  assert.equal(getIstDateKey(utc), '2026-12-23');
  assert.equal(getIstTime24(utc), '01:30');
});

test('evaluates late arrival respecting shift start and grace period', () => {
  const onTime = istDateTimeToDate('2026-12-23', '08:30');
  const insideGrace = istDateTimeToDate('2026-12-23', '08:45');
  const late = istDateTimeToDate('2026-12-23', '08:52');
  assert.ok(onTime && insideGrace && late);

  assert.deepEqual(evaluateLateArrival(onTime, '08:30', 15), { isLate: false, lateMinutes: 0 });
  assert.deepEqual(evaluateLateArrival(insideGrace, '08:30', 15), { isLate: false, lateMinutes: 0 });
  assert.deepEqual(evaluateLateArrival(late, '08:30', 15), { isLate: true, lateMinutes: 22 });
});

test('calculates working minutes, duration text, and overtime accurately', () => {
  const start = istDateTimeToDate('2026-12-23', '08:30');
  const end = istDateTimeToDate('2026-12-23', '18:00');
  assert.ok(start && end);

  const mins = calculateWorkingMinutes(start, end);
  assert.equal(mins, 570); // 9h 30m
  assert.equal(formatDuration(mins), '9h 30m');
  assert.equal(calculateOvertimeMinutes(mins, 480, true), 90);
  assert.equal(calculateOvertimeMinutes(mins, 480, false), 0);
  assert.equal(calculateWorkingMinutes(end, start), 0);
});
