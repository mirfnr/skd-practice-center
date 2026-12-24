/** Soft badge colours for TKP scores, from red (1) to green (5). */
const TONES: Record<number, string> = {
  1: 'bg-red-100 text-red-800',
  2: 'bg-orange-100 text-orange-800',
  3: 'bg-amber-100 text-amber-800',
  4: 'bg-lime-100 text-lime-800',
  5: 'bg-green-200 text-green-900',
};

export function scoreTone(score: number | null | undefined): string {
  return TONES[score ?? 0] ?? 'bg-slate-100 text-slate-600';
}
