import type { ExamSession, UserAnswer } from '../types';
import type { Outcome } from './scoring';

export interface QuestionHistoryEntry {
  attempts: number; // times answered (non-blank) in completed sessions
  correct: number;
  wrong: number;
  blank: number;
  lastOutcome: Outcome;
  lastAt: number;
}

export type QuestionHistory = Record<string, QuestionHistoryEntry>;

/** Outcome of a stored, scored answer. Correct (TIU/TWK) and optimal (TKP) are both worth 5 points. */
export function answerOutcome(a: Pick<UserAnswer, 'selected_answer' | 'score'>): Outcome {
  if (!a.selected_answer) return 'blank';
  return a.score === 5 ? 'correct' : 'wrong';
}

/** Build per-question history from completed sessions only. */
export function buildHistory(sessions: ExamSession[], answers: UserAnswer[]): QuestionHistory {
  const done = new Map(sessions.filter((s) => s.status === 'completed').map((s) => [s.id, s]));
  const h: QuestionHistory = {};
  for (const a of answers) {
    const s = done.get(a.session_id);
    if (!s) continue;
    const at = s.submitted_at ?? s.end_time;
    const e = (h[a.question_id] ??= { attempts: 0, correct: 0, wrong: 0, blank: 0, lastOutcome: 'blank', lastAt: 0 });
    const o = answerOutcome(a);
    if (o === 'blank') e.blank += 1;
    else {
      e.attempts += 1;
      if (o === 'correct') e.correct += 1;
      else e.wrong += 1;
    }
    if (at >= e.lastAt) {
      e.lastAt = at;
      e.lastOutcome = o;
    }
  }
  return h;
}

/** A question counts as "dikerjakan" once it was answered (not left blank) in a completed session. */
export function isSeen(h: QuestionHistory, id: string): boolean {
  return (h[id]?.attempts ?? 0) > 0;
}

export function wasWrong(h: QuestionHistory, id: string): boolean {
  return (h[id]?.wrong ?? 0) > 0;
}

export function wasCorrect(h: QuestionHistory, id: string): boolean {
  return (h[id]?.correct ?? 0) > 0;
}
