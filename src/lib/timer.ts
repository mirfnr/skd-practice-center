export type WarningLevel = 'normal' | 'warning' | 'critical' | 'expired';

export function computeDeadline(startMs: number, durationMin: number): number {
  return startMs + Math.round(durationMin * 60_000);
}

export function remainingMs(deadlineMs: number, nowMs: number): number {
  return Math.max(0, deadlineMs - nowMs);
}

export function isExpired(deadlineMs: number, nowMs: number): boolean {
  return nowMs >= deadlineMs;
}

/** Warning level from remaining time and thresholds (in minutes). */
export function warningLevel(remaining: number, warnMinutes: number, criticalMinutes: number): WarningLevel {
  if (remaining <= 0) return 'expired';
  if (remaining <= criticalMinutes * 60_000) return 'critical';
  if (remaining <= warnMinutes * 60_000) return 'warning';
  return 'normal';
}

/** Time actually used by a session, clamped to [0, duration]. */
export function timeUsedMs(startMs: number, deadlineMs: number, submittedMs: number | null, nowMs: number): number {
  const end = Math.min(submittedMs ?? nowMs, deadlineMs);
  return Math.max(0, end - startMs);
}

/** "MM:SS" or "H:MM:SS" (rounded up to whole seconds so 0 is shown only when expired). */
export function formatClock(ms: number): string {
  const total = Math.ceil(Math.max(0, ms) / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Human readable duration in Indonesian, e.g. "12 mnt 05 dtk". */
export function formatDuration(ms: number): string {
  const total = Math.round(Math.max(0, ms) / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h} jam ${m} mnt`;
  if (m > 0) return `${m} mnt ${String(s).padStart(2, '0')} dtk`;
  return `${s} dtk`;
}
