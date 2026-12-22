import type { Category, ExamSession, QuestionRef, UserAnswer, UserStatistics } from '../types';
import { CATEGORIES } from '../types';
import { answerOutcome } from './history';
import { maxScoreFor } from './scoring';

export function pct(score: number | null | undefined, max: number | null | undefined): number {
  return max ? ((score ?? 0) / max) * 100 : 0;
}

export function completedSessions(sessions: ExamSession[]): ExamSession[] {
  return sessions
    .filter((s) => s.status === 'completed')
    .sort((a, b) => (b.submitted_at ?? b.start_time) - (a.submitted_at ?? a.start_time));
}

/** Derived user_statistics. Scores are compared as % of max because sessions differ in size. */
export function computeUserStatistics(sessions: ExamSession[]): UserStatistics {
  const done = completedSessions(sessions);
  const percents = done.map((s) => pct(s.total_score, s.max_score));
  const category_performance: UserStatistics['category_performance'] = {};
  for (const s of done) {
    for (const c of CATEGORIES) {
      const cs = s.category_scores?.[c];
      if (!cs) continue;
      const p = (category_performance[c] ??= { sessions: 0, questions: 0, correct: 0, answered: 0, score: 0, maxScore: 0 });
      p.sessions += 1;
      p.questions += cs.total;
      p.correct += cs.correct;
      p.answered += cs.answered;
      p.score += cs.score;
      p.maxScore += cs.maxScore;
    }
  }
  return {
    total_sessions: done.length,
    average_score: percents.length ? percents.reduce((a, b) => a + b, 0) / percents.length : 0,
    best_score: percents.length ? Math.max(...percents) : 0,
    category_performance,
  };
}

export interface SubtopicStat {
  key: string;
  category: Category;
  subtopic: string;
  attempts: number; // answers in completed sessions (blank included)
  correct: number;
  score: number;
  max: number;
  pct: number; // score / max
}

/** Accuracy per subtopic across all completed sessions, weakest first. */
export function subtopicStats(sessions: ExamSession[], answers: UserAnswer[], questionsById: Map<string, Pick<QuestionRef, 'category' | 'subtopic'>>): SubtopicStat[] {
  const done = new Set(sessions.filter((s) => s.status === 'completed').map((s) => s.id));
  const map = new Map<string, SubtopicStat>();
  for (const a of answers) {
    if (!done.has(a.session_id)) continue;
    const q = questionsById.get(a.question_id);
    if (!q) continue;
    const key = `${q.category}::${q.subtopic}`;
    const e = map.get(key) ?? { key, category: q.category, subtopic: q.subtopic, attempts: 0, correct: 0, score: 0, max: 0, pct: 0 };
    e.attempts += 1;
    e.score += a.score ?? 0;
    e.max += maxScoreFor(q);
    if (answerOutcome(a) === 'correct') e.correct += 1;
    map.set(key, e);
  }
  return [...map.values()].map((e) => ({ ...e, pct: pct(e.score, e.max) })).sort((a, b) => a.pct - b.pct || b.attempts - a.attempts);
}

export const CATEGORY_LABEL: Record<Category | 'MIXED', string> = {
  TWK: 'TWK',
  TIU: 'TIU',
  TKP: 'TKP',
  MIXED: 'Campuran',
};

export const CATEGORY_NAME: Record<Category, string> = {
  TWK: 'Tes Wawasan Kebangsaan',
  TIU: 'Tes Intelegensia Umum',
  TKP: 'Tes Karakteristik Pribadi',
};

/** Validated categorical palette (see dataviz validator): fixed per category, never by rank. */
export const CATEGORY_COLOR: Record<Category, string> = {
  TWK: '#2F66B3',
  TIU: '#C98A00',
  TKP: '#0E9F8E',
};

export function formatDate(ms: number): string {
  return new Date(ms).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function fmtNum(n: number, digits = 0): string {
  return n.toLocaleString('id-ID', { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}
