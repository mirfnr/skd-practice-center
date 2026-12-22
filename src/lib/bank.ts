/**
 * Question bank loading. The bank is produced by the extraction process:
 *   public/data/index.json      – lightweight index (filters, counts, selection, lists)
 *   public/data/pdf/<n>.json    – full question objects for PDF n (loaded lazily)
 * The app never writes or invents questions; it only normalizes field names.
 */
import type { BankIndex, Category, Difficulty, Display, OptKey, PdfCrop, PdfSource, Question, QuestionRef, RawIndex, RawQuestion } from '../types';
import { CATEGORIES, OPT_KEYS } from '../types';

export type BankStatus = 'loading' | 'ready' | 'empty' | 'missing' | 'error';

export interface BankState {
  status: BankStatus;
  index: BankIndex;
  invalidCount: number;
  error?: string;
}

export const EMPTY_INDEX: BankIndex = { questions: [], pdfs: [] };

export function assetUrl(path: string): string {
  if (/^(https?:|data:|blob:)/.test(path)) return path;
  const base = import.meta.env?.BASE_URL || '/';
  return base.replace(/\/?$/, '/') + path.replace(/^\/+/, '');
}

const DIFFS: Difficulty[] = ['mudah', 'sedang', 'sulit'];
const DISPLAYS: Display[] = ['text', 'pdf', 'pdf-expl'];

function normDifficulty(d: unknown): Difficulty | undefined {
  const v = typeof d === 'string' ? d.trim().toLowerCase() : '';
  return (DIFFS as string[]).includes(v) ? (v as Difficulty) : undefined;
}
function normDisplay(d: unknown): Display {
  return typeof d === 'string' && (DISPLAYS as string[]).includes(d) ? (d as Display) : 'text';
}
function normReview(r: unknown): boolean {
  if (Array.isArray(r)) return r.length > 0;
  if (typeof r === 'string') return r.trim().length > 0;
  return r === true;
}
function isCategory(c: unknown): c is Category {
  return typeof c === 'string' && (CATEGORIES as string[]).includes(c);
}

export function normalizeIndex(raw: unknown): { index: BankIndex; invalid: number } {
  const r = (raw ?? {}) as Partial<RawIndex>;
  const list = Array.isArray(r.questions) ? r.questions : [];
  const seen = new Set<string>();
  const questions: QuestionRef[] = [];
  let invalid = 0;
  for (const q of list) {
    if (!q || typeof q.id !== 'string' || seen.has(q.id) || !isCategory(q.category) || !Number.isFinite(Number(q.source_pdf))) {
      invalid++;
      continue;
    }
    seen.add(q.id);
    questions.push({
      id: q.id,
      category: q.category,
      subtopic: (q.subtopic || '').trim() || 'Lainnya',
      pdf: Number(q.source_pdf),
      number: Number(q.source_question_number) || 0,
      difficulty: normDifficulty(q.difficulty),
      display: normDisplay(q.display),
      snippet: typeof q.snippet === 'string' ? q.snippet : '',
      needsReview: normReview(q.review),
    });
  }
  const pdfs: PdfSource[] = (Array.isArray(r.pdfs) ? r.pdfs : [])
    .filter((p) => p && Number.isFinite(Number(p.pdf)))
    .map((p) => ({
      pdf: Number(p.pdf),
      file: String(p.file ?? ''),
      title: String(p.title ?? `PDF ${p.pdf}`),
      count: Number(p.count) || 0,
      categories: Array.isArray(p.categories) ? p.categories.map(String) : [],
      subtopics: Array.isArray(p.subtopics) ? p.subtopics.map(String) : [],
    }))
    .sort((a, b) => a.pdf - b.pdf);
  return { index: { questions, pdfs }, invalid };
}

/** Normalize one raw per-PDF question into the app model. Returns null when unusable. */
export function normalizeQuestion(q: RawQuestion, source?: PdfSource): Question | null {
  if (!q || typeof q.id !== 'string' || !isCategory(q.category)) return null;
  const display = normDisplay(q.display);
  const file = q.source_file || source?.file || '';
  const pageWidth = Number(q.page_width) || undefined;
  const questionRegions: PdfCrop[] = (Array.isArray(q.question_regions) ? q.question_regions : [])
    .filter((r) => r && Number.isFinite(Number(r.page)) && Number.isFinite(Number(r.y0)) && Number.isFinite(Number(r.y1)))
    .map((r) => ({ file, page: Number(r.page) + 1, y0: Number(r.y0), y1: Number(r.y1), pageWidth }));
  const explanationRegions: PdfCrop[] = (Array.isArray(q.explanation_pages) ? q.explanation_pages : [])
    .filter((p) => Number.isFinite(Number(p)))
    .map((p) => ({ file, page: Number(p) + 1 }));

  let options: Question['options'] = [];
  if (q.options && typeof q.options === 'object') {
    options = OPT_KEYS.filter((k) => typeof q.options![k] === 'string').map((k) => ({ key: k, text: q.options![k] as string }));
  }
  if (!options.length) {
    // Options live inside the PDF strip: answer buttons only need the keys.
    const tkpKeys = q.tkp_scores ? OPT_KEYS.filter((k) => q.tkp_scores![k] !== undefined) : [];
    options = (tkpKeys.length ? tkpKeys : OPT_KEYS).map((key) => ({ key, text: '' }));
  }
  const answer = q.correct_answer && (OPT_KEYS as string[]).includes(q.correct_answer) ? (q.correct_answer as OptKey) : undefined;
  const tkpScores = q.tkp_scores && typeof q.tkp_scores === 'object' ? q.tkp_scores : undefined;
  const reviewNotes = Array.isArray(q.needs_review) ? q.needs_review.map(String).filter(Boolean) : [];
  const text = typeof q.question_text === 'string' ? q.question_text : '';

  return {
    id: q.id,
    category: q.category,
    subtopic: (q.subtopic || '').trim() || 'Lainnya',
    pdf: Number(q.source_pdf),
    number: Number(q.source_question_number) || 0,
    difficulty: normDifficulty(q.difficulty),
    display: display === 'pdf' && !questionRegions.length ? 'text' : display,
    snippet: text.slice(0, 200),
    needsReview: reviewNotes.length > 0,
    label: q.label || undefined,
    pdfTitle: q.source_title || source?.title || `PDF ${q.source_pdf}`,
    file,
    text,
    options,
    answer,
    tkpScores,
    explanation: typeof q.explanation === 'string' ? q.explanation : '',
    questionRegions,
    explanationRegions,
    reviewNotes,
  };
}

async function fetchJson(url: string, fetchImpl: typeof fetch): Promise<unknown | undefined> {
  const res = await fetchImpl(url, { cache: 'no-cache' });
  if (!res.ok) return undefined;
  const text = await res.text();
  // Vite's dev server answers unknown paths with index.html.
  if (!text.trim() || text.trimStart().startsWith('<')) return undefined;
  return JSON.parse(text);
}

export async function loadIndex(fetchImpl: typeof fetch = fetch): Promise<BankState> {
  try {
    const raw = await fetchJson(assetUrl('data/index.json'), fetchImpl);
    if (raw === undefined) return { status: 'missing', index: EMPTY_INDEX, invalidCount: 0 };
    const { index, invalid } = normalizeIndex(raw);
    return { status: index.questions.length ? 'ready' : 'empty', index, invalidCount: invalid };
  } catch (e) {
    return { status: 'error', index: EMPTY_INDEX, invalidCount: 0, error: e instanceof Error ? e.message : String(e) };
  }
}

const pdfCache = new Map<number, Promise<Question[]>>();

/** Load (and cache) all full questions of one PDF. */
export function loadPdfQuestions(pdf: number, source?: PdfSource, fetchImpl: typeof fetch = fetch): Promise<Question[]> {
  let p = pdfCache.get(pdf);
  if (!p) {
    p = (async () => {
      const raw = await fetchJson(assetUrl(`data/pdf/${pdf}.json`), fetchImpl);
      if (raw === undefined) throw new Error(`Data soal PDF ${pdf} tidak ditemukan`);
      const list: RawQuestion[] = Array.isArray(raw) ? raw : Array.isArray((raw as { questions?: unknown }).questions) ? (raw as { questions: RawQuestion[] }).questions : [];
      return list.map((q) => normalizeQuestion(q, source)).filter((q): q is Question => !!q);
    })();
    p.catch(() => pdfCache.delete(pdf));
    pdfCache.set(pdf, p);
  }
  return p;
}

export function clearPdfCache() {
  pdfCache.clear();
}
