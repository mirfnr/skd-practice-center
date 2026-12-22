import type { Category, CategoryScore, OptKey, Question as FullQuestion } from '../types';

/** Fields needed for scoring (full questions satisfy this). */
export type Question = Pick<FullQuestion, 'id' | 'category' | 'subtopic' | 'answer' | 'tkpScores'>;
import { CATEGORIES } from '../types';

export const POINTS_CORRECT = 5;
export const TKP_MAX = 5;

export type Outcome = 'correct' | 'wrong' | 'blank';

export interface QuestionResult {
  score: number;
  outcome: Outcome; // TKP: 'correct' means optimal (score 5)
}

/** Score for one question. TIU/TWK: 5 if correct else 0. TKP: tkpScores[selected] (1–5), blank 0. */
export function scoreQuestion(q: Question, selected: OptKey | null | undefined): QuestionResult {
  if (!selected) return { score: 0, outcome: 'blank' };
  if (q.category === 'TKP') {
    const raw = q.tkpScores?.[selected];
    const score = typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, Math.min(TKP_MAX, raw)) : 0;
    return { score, outcome: score === TKP_MAX ? 'correct' : 'wrong' };
  }
  const ok = q.answer !== undefined && selected === q.answer;
  return { score: ok ? POINTS_CORRECT : 0, outcome: ok ? 'correct' : 'wrong' };
}

export function maxScoreFor(q: Pick<FullQuestion, 'category'>): number {
  return q.category === 'TKP' ? TKP_MAX : POINTS_CORRECT;
}

function emptyCategoryScore(category: Category): CategoryScore {
  const base: CategoryScore = { category, total: 0, answered: 0, blank: 0, correct: 0, wrong: 0, score: 0, maxScore: 0 };
  if (category === 'TKP') base.tkpDistribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  return base;
}

export interface SessionScore {
  total: number;
  max: number;
  perCategory: Partial<Record<Category, CategoryScore>>;
  perQuestion: Record<string, QuestionResult>;
}

/** Score a whole session; each category is accumulated separately (Campuran). */
export function scoreSession(questions: Question[], answers: Record<string, OptKey | null | undefined>): SessionScore {
  const perCategory: Partial<Record<Category, CategoryScore>> = {};
  const perQuestion: Record<string, QuestionResult> = {};
  let total = 0;
  let max = 0;
  for (const q of questions) {
    const cs = (perCategory[q.category] ??= emptyCategoryScore(q.category));
    const r = scoreQuestion(q, answers[q.id]);
    perQuestion[q.id] = r;
    cs.total += 1;
    cs.maxScore += maxScoreFor(q);
    cs.score += r.score;
    if (r.outcome === 'blank') cs.blank += 1;
    else {
      cs.answered += 1;
      if (r.outcome === 'correct') cs.correct += 1;
      else cs.wrong += 1;
      if (q.category === 'TKP' && cs.tkpDistribution) {
        const bucket = Math.round(r.score) as 1 | 2 | 3 | 4 | 5;
        if (bucket >= 1 && bucket <= 5) cs.tkpDistribution[bucket] += 1;
      }
    }
    total += r.score;
    max += maxScoreFor(q);
  }
  return { total, max, perCategory, perQuestion };
}

/** Accuracy (correct / total questions) in percent, 0 when empty. */
export function accuracy(cs: Pick<CategoryScore, 'correct' | 'total'>): number {
  return cs.total ? (cs.correct / cs.total) * 100 : 0;
}

export function completion(cs: Pick<CategoryScore, 'answered' | 'total'>): number {
  return cs.total ? (cs.answered / cs.total) * 100 : 0;
}

/** Sum category scores into overall counts. */
export function overall(perCategory: Partial<Record<Category, CategoryScore>>) {
  const o = { total: 0, answered: 0, blank: 0, correct: 0, wrong: 0, score: 0, maxScore: 0 };
  for (const c of CATEGORIES) {
    const cs = perCategory[c];
    if (!cs) continue;
    o.total += cs.total;
    o.answered += cs.answered;
    o.blank += cs.blank;
    o.correct += cs.correct;
    o.wrong += cs.wrong;
    o.score += cs.score;
    o.maxScore += cs.maxScore;
  }
  return o;
}

/** Per-subtopic performance in percent of max score. */
export function subtopicPerformance(questions: Question[], perQuestion: Record<string, QuestionResult>) {
  const map = new Map<string, { subtopic: string; category: Category; total: number; score: number; max: number; correct: number }>();
  for (const q of questions) {
    const key = `${q.category}::${q.subtopic}`;
    const e = map.get(key) ?? { subtopic: q.subtopic, category: q.category, total: 0, score: 0, max: 0, correct: 0 };
    const r = perQuestion[q.id] ?? { score: 0, outcome: 'blank' };
    e.total += 1;
    e.score += r.score;
    e.max += maxScoreFor(q);
    if (r.outcome === 'correct') e.correct += 1;
    map.set(key, e);
  }
  return [...map.values()].map((e) => ({ ...e, pct: e.max ? (e.score / e.max) * 100 : 0 }));
}
