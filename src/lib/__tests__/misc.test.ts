import { describe, expect, it } from 'vitest';
import { parseInline, parseRichText, plainText } from '../richtext';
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

describe('rich markup (synthetic strings)', () => {
  it('parses fractions, superscripts and bold inline', () => {
    expect(parseInline('a {{frac:7 × 2|3}} b^{2} **c**')).toEqual([
      { type: 'text', text: 'a ' },
      { type: 'frac', num: '7 × 2', den: '3' },
      { type: 'text', text: ' b' },
      { type: 'sup', text: '2' },
      { type: 'text', text: ' ' },
      { type: 'bold', children: [{ type: 'text', text: 'c' }] },
    ]);
  });
  it('keeps fraction pipes inside table cells and reads figures', () => {
    const blocks = parseRichText('| {{frac:1|2}} | x |\n| 3 | 4 |\nTanya?\n\n![gambar](img/a.png)');
    expect(blocks[0]).toMatchObject({ type: 'table', header: null, rows: [['{{frac:1|2}}', 'x'], ['3', '4']] });
    expect(blocks[1]).toEqual({ type: 'text', text: 'Tanya?' });
    expect(blocks[2]).toEqual({ type: 'image', src: 'img/a.png', alt: 'gambar' });
    expect(plainText('{{frac:6|3}} = **2** ![g](img/a.png)')).toBe('(6)/(3) = 2 ![g](img/a.png)');
  });
});

describe('bank normalization (synthetic records)', () => {
  it('normalizes index entries and flags review', () => {
    const { index, invalid } = normalizeIndex({
      questions: [
        { id: 'a', category: 'TIU', subtopic: 'X', source_pdf: 3, source_question_number: 2, difficulty: 'Sulit', display: 'text', snippet: 's', review: ['uncertain'] },
        { id: 'b', category: 'TKP', subtopic: 'Y', source_pdf: 4, source_question_number: 1, difficulty: null, review: [] },
        { id: 'bad', category: 'XYZ', source_pdf: 1 },
      ],
      pdfs: [{ pdf: 4, file: 'f.pdf', title: 'T', count: 1 }],
    });
    expect(invalid).toBe(1);
    expect(index.questions[0]).toMatchObject({ id: 'a', pdf: 3, number: 2, difficulty: 'sulit', display: 'text', needsReview: true });
    expect(index.questions[1]).toMatchObject({ needsReview: false, difficulty: undefined, display: 'text' });
    expect(index.pdfs[0]).toMatchObject({ pdf: 4, file: 'f.pdf', categories: [] });
  });
  it('normalizes a figural question: keys-only options, plain snippet', () => {
    const raw: RawQuestion = {
      id: 'q', category: 'TIU', subtopic: 'Y', source_pdf: 4, source_file: 'f.pdf', source_question_number: 1, display: 'text',
      question_text: 'Lihat **gambar**\n\n![gambar](img/q-1.png)', options: null, correct_answer: 'C', needs_review: [],
    };
    const q = normalizeQuestion(raw)!;
    expect(q.options.map((o) => o.key)).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(q.options.every((o) => o.text === '')).toBe(true);
    expect(q.snippet).toBe('Lihat gambar [gambar]');
  });
  it('keeps text options and the answer key', () => {
    const q = normalizeQuestion({ id: 'q', category: 'TIU', subtopic: 'X', source_pdf: 1, source_file: 'f.pdf', source_question_number: 1, display: 'text', options: { A: 'a', B: 'b' }, correct_answer: 'B' })!;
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
