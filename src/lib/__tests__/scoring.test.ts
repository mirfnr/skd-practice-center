import { describe, expect, it } from 'vitest';
import { scoreQuestion, scoreSession, accuracy, overall } from '../scoring';
import { fakeQuestion } from './fixtures';

const tiu = fakeQuestion('t1', 'TIU', { answer: 'B' });
const twk = fakeQuestion('w1', 'TWK', { answer: 'D' });
const tkp = fakeQuestion('k1', 'TKP', { tkpScores: { A: 1, B: 2, C: 3, D: 4, E: 5 } });

describe('scoreQuestion', () => {
  it('TIU/TWK: correct = 5, wrong = 0, blank = 0', () => {
    expect(scoreQuestion(tiu, 'B')).toEqual({ score: 5, outcome: 'correct' });
    expect(scoreQuestion(tiu, 'A')).toEqual({ score: 0, outcome: 'wrong' });
    expect(scoreQuestion(tiu, null)).toEqual({ score: 0, outcome: 'blank' });
    expect(scoreQuestion(twk, 'D').score).toBe(5);
    expect(scoreQuestion(twk, 'E').score).toBe(0);
  });

  it('TIU without answer key never scores', () => {
    expect(scoreQuestion(fakeQuestion('x', 'TIU'), 'A')).toEqual({ score: 0, outcome: 'wrong' });
  });

  it('TKP: score of the selected option, blank = 0, optimal only at 5', () => {
    expect(scoreQuestion(tkp, 'A')).toEqual({ score: 1, outcome: 'wrong' });
    expect(scoreQuestion(tkp, 'D')).toEqual({ score: 4, outcome: 'wrong' });
    expect(scoreQuestion(tkp, 'E')).toEqual({ score: 5, outcome: 'correct' });
    expect(scoreQuestion(tkp, undefined)).toEqual({ score: 0, outcome: 'blank' });
  });

  it('TKP option without a score counts 0', () => {
    expect(scoreQuestion(fakeQuestion('k2', 'TKP', { tkpScores: { A: 3 } }), 'B').score).toBe(0);
  });
});

describe('scoreSession', () => {
  it('scores a mixed session per category separately', () => {
    const qs = [tiu, twk, tkp, fakeQuestion('t2', 'TIU', { answer: 'A' }), fakeQuestion('k3', 'TKP', { tkpScores: { A: 5, B: 3 } })];
    const r = scoreSession(qs, { t1: 'B', w1: 'A', k1: 'C', t2: null, k3: 'A' });
    expect(r.total).toBe(5 + 0 + 3 + 0 + 5);
    expect(r.max).toBe(25);
    expect(r.perCategory.TIU).toMatchObject({ total: 2, correct: 1, wrong: 0, blank: 1, score: 5, maxScore: 10, answered: 1 });
    expect(r.perCategory.TWK).toMatchObject({ total: 1, correct: 0, wrong: 1, blank: 0, score: 0, maxScore: 5 });
    expect(r.perCategory.TKP).toMatchObject({ total: 2, correct: 1, wrong: 1, score: 8, maxScore: 10 });
    expect(r.perCategory.TKP?.tkpDistribution).toEqual({ 1: 0, 2: 0, 3: 1, 4: 0, 5: 1 });
    expect(r.perCategory.TIU?.tkpDistribution).toBeUndefined();
    const o = overall(r.perCategory);
    expect(o).toMatchObject({ total: 5, correct: 2, wrong: 2, blank: 1, score: 13, maxScore: 25 });
  });

  it('all blank scores zero', () => {
    const r = scoreSession([tiu, tkp], {});
    expect(r.total).toBe(0);
    expect(r.perCategory.TIU?.blank).toBe(1);
    expect(r.perCategory.TKP?.blank).toBe(1);
  });

  it('accuracy handles empty totals', () => {
    expect(accuracy({ correct: 0, total: 0 })).toBe(0);
    expect(accuracy({ correct: 3, total: 4 })).toBe(75);
  });
});
