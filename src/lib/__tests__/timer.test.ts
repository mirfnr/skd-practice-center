import { describe, expect, it } from 'vitest';
import { computeDeadline, formatClock, isExpired, remainingMs, timeUsedMs, warningLevel } from '../timer';

describe('timer', () => {
  const start = 1_700_000_000_000;
  const deadline = computeDeadline(start, 30);

  it('computes an absolute deadline', () => {
    expect(deadline - start).toBe(30 * 60_000);
  });
  it('remaining time never goes negative and expiry is inclusive', () => {
    expect(remainingMs(deadline, start)).toBe(1_800_000);
    expect(remainingMs(deadline, deadline + 5000)).toBe(0);
    expect(isExpired(deadline, deadline - 1)).toBe(false);
    expect(isExpired(deadline, deadline)).toBe(true);
    expect(isExpired(deadline, deadline + 1)).toBe(true);
  });
  it('survives "reload": remaining depends only on deadline and now', () => {
    const now = start + 12 * 60_000;
    expect(remainingMs(deadline, now)).toBe(18 * 60_000);
  });
  it('warning levels by thresholds', () => {
    expect(warningLevel(6 * 60_000, 5, 1)).toBe('normal');
    expect(warningLevel(5 * 60_000, 5, 1)).toBe('warning');
    expect(warningLevel(60_000, 5, 1)).toBe('critical');
    expect(warningLevel(1, 5, 1)).toBe('critical');
    expect(warningLevel(0, 5, 1)).toBe('expired');
  });
  it('time used is clamped to the deadline', () => {
    expect(timeUsedMs(start, deadline, start + 60_000, start + 999_999)).toBe(60_000);
    expect(timeUsedMs(start, deadline, null, deadline + 99_999)).toBe(30 * 60_000);
  });
  it('formats the clock', () => {
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(61_000)).toBe('01:01');
    expect(formatClock(59_001)).toBe('01:00');
    expect(formatClock(3_600_000 + 5_000)).toBe('1:00:05');
  });
});
