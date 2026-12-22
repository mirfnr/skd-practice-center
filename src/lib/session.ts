import type { ExamConfig, ExamSession, OptKey, UserAnswer } from '../types';
import { scoreSession } from './scoring';
import type { Question } from './scoring';
import { computeDeadline } from './timer';

export function answerId(sessionId: string, questionId: string): string {
  return `${sessionId}:${questionId}`;
}

export function createSession(id: string, config: ExamConfig, questionIds: string[], now: number): ExamSession {
  return {
    id,
    category: config.category,
    selected_subtopics: config.subtopics.slice(),
    config: { ...config, count: questionIds.length },
    question_ids: questionIds,
    total_questions: questionIds.length,
    duration: config.durationMin,
    start_time: now,
    end_time: computeDeadline(now, config.durationMin),
    submitted_at: null,
    auto_submitted: false,
    current_index: 0,
    total_score: null,
    max_score: null,
    category_scores: null,
    status: 'in_progress',
  };
}

export function emptyAnswers(session: ExamSession): UserAnswer[] {
  return session.question_ids.map((qid) => ({
    id: answerId(session.id, qid),
    session_id: session.id,
    question_id: qid,
    selected_answer: null,
    is_marked: false,
    score: null,
  }));
}

/**
 * Score and close a session. Questions missing from the bank (e.g. removed in a
 * later import) are skipped from scoring.
 */
export function finalizeSession(
  session: ExamSession,
  answers: UserAnswer[],
  questionsById: Map<string, Question>,
  now: number,
  auto: boolean,
): { session: ExamSession; answers: UserAnswer[] } {
  const qs = session.question_ids.map((id) => questionsById.get(id)).filter((q): q is Question => !!q);
  const byQ = new Map(answers.map((a) => [a.question_id, a]));
  const selected: Record<string, OptKey | null> = {};
  for (const id of session.question_ids) selected[id] = byQ.get(id)?.selected_answer ?? null;
  const result = scoreSession(qs, selected);
  const scoredAnswers: UserAnswer[] = session.question_ids.map((qid) => {
    const a = byQ.get(qid) ?? { id: answerId(session.id, qid), session_id: session.id, question_id: qid, selected_answer: null, is_marked: false, score: null };
    return { ...a, score: result.perQuestion[qid]?.score ?? 0 };
  });
  return {
    session: {
      ...session,
      status: 'completed',
      submitted_at: Math.min(now, session.end_time),
      auto_submitted: auto,
      total_score: result.total,
      max_score: result.max,
      category_scores: result.perCategory,
    },
    answers: scoredAnswers,
  };
}
