// SYNTHETIC TEST FIXTURES ONLY — not real exam questions, never shipped (imported by *.test.ts only).
import type { Category, Question, QuestionRef } from '../../types';

export function fakeRef(id: string, category: Category, extra: Partial<QuestionRef> = {}): QuestionRef {
  return { id, category, subtopic: 'S1', pdf: 1, number: 1, display: 'text', snippet: 'synthetic', needsReview: false, ...extra };
}

export function fakeQuestion(id: string, category: Category, extra: Partial<Question> = {}): Question {
  return {
    ...fakeRef(id, category),
    pdfTitle: 'Synthetic',
    file: 'synthetic.pdf',
    text: 'synthetic placeholder',
    options: (['A', 'B', 'C', 'D', 'E'] as const).map((key) => ({ key, text: `opt ${key}` })),
    explanation: '',
    questionRegions: [],
    explanationRegions: [],
    reviewNotes: [],
    ...extra,
  };
}
