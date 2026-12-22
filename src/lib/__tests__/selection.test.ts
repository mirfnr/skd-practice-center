import { describe, expect, it } from 'vitest';
import { filterPool, plannedCounts, plannedTotal, proportionalSplit, seededRng, selectQuestions } from '../selection';
import type { ExamConfig } from '../../types';
import type { QuestionHistory } from '../history';
import { fakeRef } from './fixtures';

// Synthetic pool: 10 TIU (2 subtopics, 2 PDFs), 6 TWK, 4 TKP, plus 2 needsReview TIU.
const pool = [
  ...Array.from({ length: 10 }, (_, i) => fakeRef(`tiu${i}`, 'TIU', { subtopic: i < 5 ? 'SubA' : 'SubB', pdf: i < 5 ? 1 : 2, number: i + 1, difficulty: i % 2 ? 'sulit' : undefined })),
  ...Array.from({ length: 6 }, (_, i) => fakeRef(`twk${i}`, 'TWK', { subtopic: 'SubC', pdf: 3, number: i + 1 })),
  ...Array.from({ length: 4 }, (_, i) => fakeRef(`tkp${i}`, 'TKP', { subtopic: 'SubD', pdf: 4, number: i + 1 })),
  fakeRef('rev1', 'TIU', { subtopic: 'SubA', pdf: 1, needsReview: true }),
  fakeRef('rev2', 'TIU', { subtopic: 'SubA', pdf: 1, needsReview: true }),
];

function cfg(over: Partial<ExamConfig> = {}): ExamConfig {
  return {
    category: 'TIU',
    subtopics: [],
    count: 5,
    durationMin: 30,
    sourceMode: 'all',
    pdfs: [],
    difficulties: [],
    distribution: 'proportional',
    manualCounts: { TIU: 0, TWK: 0, TKP: 0 },
    shuffle: true,
    includeNeedsReview: false,
    ...over,
  };
}

describe('filterPool', () => {
  it('filters by category and excludes needsReview by default', () => {
    expect(filterPool(pool, cfg())).toHaveLength(10);
    expect(filterPool(pool, cfg({ includeNeedsReview: true }))).toHaveLength(12);
  });
  it('filters by subtopic, pdf and difficulty', () => {
    expect(filterPool(pool, cfg({ subtopics: ['SubB'] })).map((q) => q.id)).toEqual(['tiu5', 'tiu6', 'tiu7', 'tiu8', 'tiu9']);
    expect(filterPool(pool, cfg({ sourceMode: 'pdf', pdfs: [1] }))).toHaveLength(5);
    expect(filterPool(pool, cfg({ sourceMode: 'pdf', pdfs: [] }))).toHaveLength(0);
    expect(filterPool(pool, cfg({ difficulties: ['sulit'] }))).toHaveLength(5);
  });
  it('unseen / wrong modes use history', () => {
    const h: QuestionHistory = {
      tiu0: { attempts: 1, correct: 1, wrong: 0, blank: 0, lastOutcome: 'correct', lastAt: 1 },
      tiu1: { attempts: 2, correct: 1, wrong: 1, blank: 0, lastOutcome: 'correct', lastAt: 2 },
      tiu2: { attempts: 0, correct: 0, wrong: 0, blank: 1, lastOutcome: 'blank', lastAt: 3 },
    };
    expect(filterPool(pool, cfg({ sourceMode: 'unseen' }), h)).toHaveLength(8); // blank-only counts as unseen
    expect(filterPool(pool, cfg({ sourceMode: 'wrong' }), h).map((q) => q.id)).toEqual(['tiu1']);
  });
  it('MIXED includes all categories', () => {
    expect(filterPool(pool, cfg({ category: 'MIXED' }))).toHaveLength(20);
  });
});

describe('counts and caps', () => {
  it('caps the count to what is available', () => {
    const p = filterPool(pool, cfg({ count: 50 }));
    expect(plannedTotal(cfg({ count: 50 }), p)).toBe(10);
    expect(selectQuestions(pool, cfg({ count: 50 }), {}, seededRng(1))).toHaveLength(10);
  });
  it('proportional split uses largest remainder and respects availability', () => {
    expect(proportionalSplit(10, { TIU: 10, TWK: 6, TKP: 4 })).toEqual({ TIU: 5, TWK: 3, TKP: 2 });
    expect(proportionalSplit(7, { TIU: 10, TWK: 6, TKP: 4 })).toEqual({ TIU: 4, TWK: 2, TKP: 1 });
    expect(proportionalSplit(100, { TIU: 10, TWK: 6, TKP: 4 })).toEqual({ TIU: 10, TWK: 6, TKP: 4 });
    expect(proportionalSplit(5, { TIU: 0, TWK: 0, TKP: 0 })).toEqual({ TIU: 0, TWK: 0, TKP: 0 });
  });
  it('manual MIXED counts are capped per category', () => {
    const c = cfg({ category: 'MIXED', distribution: 'manual', manualCounts: { TIU: 3, TWK: 99, TKP: 2 } });
    expect(plannedCounts(c, filterPool(pool, c))).toEqual({ TIU: 3, TWK: 6, TKP: 2 });
  });
});

describe('selectQuestions', () => {
  it('returns unique ids within the filters', () => {
    const ids = selectQuestions(pool, cfg({ count: 8, subtopics: ['SubA', 'SubB'] }), {}, seededRng(42));
    expect(new Set(ids).size).toBe(8);
    expect(ids.every((id) => id.startsWith('tiu'))).toBe(true);
  });
  it('orders MIXED sessions TWK → TIU → TKP', () => {
    const ids = selectQuestions(pool, cfg({ category: 'MIXED', count: 10 }), {}, seededRng(3));
    const cats = ids.map((id) => id.slice(0, 3));
    expect(cats).toEqual([...cats].sort((a, b) => ['twk', 'tiu', 'tkp'].indexOf(a) - ['twk', 'tiu', 'tkp'].indexOf(b)));
    expect(ids).toHaveLength(10);
  });
  it('keeps source order when shuffle is off', () => {
    const ids = selectQuestions(pool, cfg({ count: 10, shuffle: false }), {}, seededRng(9));
    expect(ids).toEqual(['tiu0', 'tiu1', 'tiu2', 'tiu3', 'tiu4', 'tiu5', 'tiu6', 'tiu7', 'tiu8', 'tiu9']);
  });
  it('random-subtopic spreads questions across subtopics', () => {
    const ids = selectQuestions(pool, cfg({ count: 4, sourceMode: 'random-subtopic' }), {}, seededRng(5));
    const a = ids.filter((id) => Number(id.slice(3)) < 5).length;
    expect(a).toBe(2);
  });
  it('never selects needsReview unless enabled', () => {
    expect(selectQuestions(pool, cfg({ count: 50 }), {}, seededRng(1))).not.toContain('rev1');
    expect(selectQuestions(pool, cfg({ count: 50, includeNeedsReview: true }), {}, seededRng(1))).toContain('rev1');
  });
});
