import { describe, expect, it } from 'vitest';
import { parseRichText, plainText } from '../richtext';
import { normalizeIndex, normalizeQuestion } from '../bank';
import { LocalStorageRepository, MemoryStore } from '../storage';
import { createSession, emptyAnswers, finalizeSession } from '../session';
import { buildHistory } from '../history';
import { computeUserStatistics } from '../stats';
import type { ExamConfig, RawQuestion } from '../../types';
import { fakeQuestion } from './fixtures';

describe('parseRichText', () => {
  it('splits text and GitHub pipe tables', () => {
    const blocks = parseRichText('Intro line\n| a | b |\n|---|:-:|\n| 1 | 2 |\n| 3 | 4 |\nOutro');
    expect(blocks).toEqual([
      { type: 'text', text: 'Intro line' },
      { type: 'table', header: ['a', 'b'], align: [null, 'center'], rows: [['1', '2'], ['3', '4']] },
      { type: 'text', text: 'Outro' },
    ]);
    expect(plainText('x\n| a | b |')).toBe('x a b');
  });
  it('tables without separator have no header', () => {
    expect(parseRichText('| 1 | 2 |\n| 3 | 4 |')[0]).toMatchObject({ header: null, rows: [['1', '2'], ['3', '4']] });
  });
});

describe('bank normalization (synthetic records)', () => {
  it('normalizes index entries and flags review', () => {
    const { index, invalid } = normalizeIndex({
      questions: [
        { id: 'a', category: 'TIU', subtopic: 'X', source_pdf: 3, source_question_number: 2, difficulty: 'Sulit', display: 'pdf', snippet: 's', review: ['uncertain'] },
        { id: 'b', category: 'TKP', subtopic: 'Y', source_pdf: 4, source_question_number: 1, difficulty: null, review: [] },
        { id: 'bad', category: 'XYZ', source_pdf: 1 },
      ],
      pdfs: [{ pdf: 4, file: 'f.pdf', title: 'T', count: 1 }],
    });
    expect(invalid).toBe(1);
    expect(index.questions[0]).toMatchObject({ id: 'a', pdf: 3, number: 2, difficulty: 'sulit', display: 'pdf', needsReview: true });
    expect(index.questions[1]).toMatchObject({ needsReview: false, difficulty: undefined, display: 'text' });
    expect(index.pdfs[0]).toMatchObject({ pdf: 4, file: 'f.pdf', categories: [] });
  });
  it('normalizes a full question: 0-based pages → 1-based, keys-only options for PDF display', () => {
    const raw: RawQuestion = {
      id: 'q', category: 'TKP', subtopic: 'Y', source_pdf: 4, source_file: 'f.pdf', source_question_number: 1, display: 'pdf',
      question_text: 'messy', options: null, tkp_scores: { A: 1, B: 2, C: 3, D: 4, E: 5 },
      question_regions: [{ page: 0, y0: 10, y1: 90 }], explanation_pages: [5], page_width: 595, needs_review: [],
    };
    const q = normalizeQuestion(raw)!;
    expect(q.questionRegions).toEqual([{ file: 'f.pdf', page: 1, y0: 10, y1: 90, pageWidth: 595 }]);
    expect(q.explanationRegions).toEqual([{ file: 'f.pdf', page: 6 }]);
    expect(q.options.map((o) => o.key)).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(q.options.every((o) => o.text === '')).toBe(true);
    expect(q.display).toBe('pdf');
  });
  it('falls back to text display when a pdf question has no regions', () => {
    const q = normalizeQuestion({ id: 'q', category: 'TIU', subtopic: 'X', source_pdf: 1, source_file: 'f.pdf', source_question_number: 1, display: 'pdf', options: { A: 'a', B: 'b' }, correct_answer: 'B' })!;
    expect(q.display).toBe('text');
    expect(q.answer).toBe('B');
    expect(q.options).toEqual([{ key: 'A', text: 'a' }, { key: 'B', text: 'b' }]);
  });
});

describe('session lifecycle + storage', () => {
  const config: ExamConfig = {
    category: 'MIXED', subtopics: [], count: 2, durationMin: 10, sourceMode: 'all', pdfs: [], difficulties: [],
    distribution: 'proportional', manualCounts: { TIU: 0, TWK: 0, TKP: 0 }, shuffle: false, includeNeedsReview: false,
  };
  const qs = [fakeQuestion('t', 'TIU', { answer: 'A' }), fakeQuestion('k', 'TKP', { tkpScores: { A: 2, B: 5 } })];
  const byId = new Map(qs.map((q) => [q.id, q]));

  it('finalizes, scores, and persists through the repository', async () => {
    const repo = new LocalStorageRepository(new MemoryStore());
    const s = createSession('s1', config, ['t', 'k'], 1000);
    expect(s.end_time).toBe(1000 + 600_000);
    const ans = emptyAnswers(s);
    ans[0] = { ...ans[0], selected_answer: 'A' };
    ans[1] = { ...ans[1], selected_answer: 'A', is_marked: true };
    await repo.saveSession(s);
    await repo.saveAnswers(ans);
    const res = finalizeSession(s, await repo.getAnswers('s1'), byId, 999_999_999, true);
    expect(res.session.status).toBe('completed');
    expect(res.session.submitted_at).toBe(s.end_time); // clamped to deadline
    expect(res.session.total_score).toBe(7);
    expect(res.session.max_score).toBe(10);
    expect(res.answers.map((a) => a.score)).toEqual([5, 2]);
    await repo.saveSession(res.session);
    await repo.saveAnswers(res.answers);

    const h = buildHistory(await repo.listSessions(), await repo.listAnswers());
    expect(h.t).toMatchObject({ attempts: 1, correct: 1, lastOutcome: 'correct' });
    expect(h.k).toMatchObject({ attempts: 1, wrong: 1, lastOutcome: 'wrong' });

    const st = computeUserStatistics(await repo.listSessions());
    expect(st.total_sessions).toBe(1);
    expect(st.average_score).toBe(70);
    expect(st.category_performance.TKP).toMatchObject({ score: 2, maxScore: 5 });

    const exported = await repo.exportAll();
    const repo2 = new LocalStorageRepository(new MemoryStore());
    await repo2.importAll(exported);
    expect(await repo2.listSessions()).toHaveLength(1);
    await expect(repo2.importAll({ nope: true } as never)).rejects.toThrow();
    await repo2.resetAll();
    expect(await repo2.listSessions()).toHaveLength(0);
  });
});
