import type { Category, ExamConfig, QuestionRef as Question } from '../types';
import { CATEGORIES } from '../types';
import type { QuestionHistory } from './history';
import { isSeen, wasWrong } from './history';

export type Rng = () => number;

export function shuffle<T>(arr: readonly T[], rng: Rng = Math.random): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Deterministic PRNG (mulberry32), handy for tests. */
export function seededRng(seed: number): Rng {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export type PoolFilter = Pick<ExamConfig, 'category' | 'subtopics' | 'sourceMode' | 'pdfs' | 'difficulties' | 'includeNeedsReview'>;

/** Questions eligible for an exam with the given filters (before count capping). */
export function filterPool(questions: Question[], f: PoolFilter, history: QuestionHistory = {}): Question[] {
  const subs = new Set(f.subtopics);
  const pdfs = new Set(f.pdfs);
  const diffs = new Set(f.difficulties);
  return questions.filter((q) => {
    if (!f.includeNeedsReview && q.needsReview) return false;
    if (f.category !== 'MIXED' && q.category !== f.category) return false;
    if (subs.size && !subs.has(q.subtopic)) return false;
    if (diffs.size && (!q.difficulty || !diffs.has(q.difficulty))) return false;
    if (f.sourceMode === 'pdf' && !pdfs.has(q.pdf)) return false;
    if (f.sourceMode === 'unseen' && isSeen(history, q.id)) return false;
    if (f.sourceMode === 'wrong' && !wasWrong(history, q.id)) return false;
    return true;
  });
}

export function countByCategory(pool: Question[]): Record<Category, number> {
  const c: Record<Category, number> = { TIU: 0, TWK: 0, TKP: 0 };
  for (const q of pool) c[q.category] += 1;
  return c;
}

/**
 * Split `count` across categories proportionally to `available` (largest remainder),
 * never exceeding what is available per category.
 */
export function proportionalSplit(count: number, available: Record<Category, number>): Record<Category, number> {
  const out: Record<Category, number> = { TIU: 0, TWK: 0, TKP: 0 };
  const totalAvail = CATEGORIES.reduce((s, c) => s + available[c], 0);
  const target = Math.max(0, Math.min(Math.floor(count), totalAvail));
  if (!target) return out;
  const raw = CATEGORIES.map((c) => ({ c, exact: (target * available[c]) / totalAvail }));
  for (const r of raw) out[r.c] = Math.min(available[r.c], Math.floor(r.exact));
  let left = target - CATEGORIES.reduce((s, c) => s + out[c], 0);
  const order = raw.sort((a, b) => b.exact - Math.floor(b.exact) - (a.exact - Math.floor(a.exact)));
  while (left > 0) {
    let progressed = false;
    for (const r of order) {
      if (left > 0 && out[r.c] < available[r.c]) {
        out[r.c] += 1;
        left -= 1;
        progressed = true;
      }
    }
    if (!progressed) break;
  }
  return out;
}

/** How many questions per category the config will actually draw. */
export function plannedCounts(config: ExamConfig, pool: Question[]): Record<Category, number> {
  const avail = countByCategory(pool);
  if (config.category !== 'MIXED') {
    const out: Record<Category, number> = { TIU: 0, TWK: 0, TKP: 0 };
    out[config.category] = Math.max(0, Math.min(Math.floor(config.count), avail[config.category]));
    return out;
  }
  if (config.distribution === 'manual') {
    const out: Record<Category, number> = { TIU: 0, TWK: 0, TKP: 0 };
    for (const c of CATEGORIES) out[c] = Math.max(0, Math.min(Math.floor(config.manualCounts[c] || 0), avail[c]));
    return out;
  }
  return proportionalSplit(config.count, avail);
}

export function plannedTotal(config: ExamConfig, pool: Question[]): number {
  const p = plannedCounts(config, pool);
  return p.TIU + p.TWK + p.TKP;
}

/** Round-robin across subtopics so every subtopic is represented as evenly as possible. */
function pickPerSubtopic(qs: Question[], n: number, rng: Rng): Question[] {
  const groups = new Map<string, Question[]>();
  for (const q of shuffle(qs, rng)) {
    const g = groups.get(q.subtopic) ?? [];
    g.push(q);
    groups.set(q.subtopic, g);
  }
  const lists = shuffle([...groups.values()], rng);
  const out: Question[] = [];
  let i = 0;
  while (out.length < n && lists.some((l) => l.length)) {
    const l = lists[i % lists.length];
    const q = l.shift();
    if (q) out.push(q);
    i++;
  }
  return out;
}

function naturalOrder(a: Question, b: Question): number {
  return a.pdf - b.pdf || a.number - b.number || a.id.localeCompare(b.id);
}

/**
 * Choose question ids for an exam. Questions are grouped by category in SKD order
 * (TWK, TIU, TKP); within a category the order is shuffled when `config.shuffle`,
 * otherwise kept in source order. Option order is never changed.
 */
export function selectQuestions(questions: Question[], config: ExamConfig, history: QuestionHistory = {}, rng: Rng = Math.random): string[] {
  const pool = filterPool(questions, config, history);
  const counts = plannedCounts(config, pool);
  const ids: string[] = [];
  for (const c of CATEGORIES) {
    const n = counts[c];
    if (!n) continue;
    const catPool = pool.filter((q) => q.category === c);
    const picked = config.sourceMode === 'random-subtopic' ? pickPerSubtopic(catPool, n, rng) : shuffle(catPool, rng).slice(0, n);
    const ordered = config.shuffle ? shuffle(picked, rng) : picked.slice().sort(naturalOrder);
    ids.push(...ordered.map((q) => q.id));
  }
  return ids;
}
