// ===== Question bank (produced by the PDF extraction process — never written by the app) =====
export type Category = 'TIU' | 'TWK' | 'TKP';
export type OptKey = 'A' | 'B' | 'C' | 'D' | 'E';
export type Difficulty = 'mudah' | 'sedang' | 'sulit';
/** 'text': text + options; 'pdf': question shown as PDF strip(s); 'pdf-expl': text question, explanation from PDF pages. */
export type Display = 'text' | 'pdf' | 'pdf-expl';

// ---- Raw files in public/data ----
/** public/data/index.json */
export interface RawIndex {
  questions: {
    id: string;
    category: Category;
    subtopic: string;
    source_pdf: number;
    source_question_number: number;
    difficulty?: Difficulty | null;
    display?: Display;
    snippet?: string;
    review?: boolean | string[] | string | null;
  }[];
  pdfs: { pdf: number; file: string; title: string; count: number; categories?: string[]; subtopics?: string[] }[];
}

/** One element of public/data/pdf/<n>.json */
export interface RawQuestion {
  id: string;
  category: Category;
  subtopic: string;
  label?: string;
  source_pdf: number;
  source_file: string;
  source_title?: string;
  source_question_number: number;
  difficulty?: Difficulty | null;
  display?: Display;
  question_text?: string | null;
  options?: Partial<Record<OptKey, string>> | null;
  correct_answer?: OptKey | null;
  tkp_scores?: Partial<Record<OptKey, number>> | null;
  explanation?: string | null;
  question_regions?: { page: number; y0: number; y1: number }[] | null; // page 0-based, PDF points, top-left origin
  explanation_pages?: number[] | null; // 0-based
  page_width?: number | null;
  needs_review?: string[] | null;
}

// ---- Normalized model used by the app ----
/** A crop of an original PDF page: full-width strip between y0 and y1 (PDF points, top-left origin). No y0/y1 = whole page. */
export interface PdfCrop {
  file: string; // served at /pdf/<file>
  page: number; // 1-based
  y0?: number;
  y1?: number;
  pageWidth?: number; // page width in points the coordinates refer to
}

/** Lightweight entry from index.json: enough for filters, counts, selection and lists. */
export interface QuestionRef {
  id: string;
  category: Category;
  subtopic: string;
  pdf: number;
  number: number;
  difficulty?: Difficulty;
  display: Display;
  snippet: string;
  needsReview: boolean;
}

/** Full question, loaded lazily per PDF. */
export interface Question extends QuestionRef {
  label?: string;
  pdfTitle: string;
  file: string;
  text: string; // may contain newlines and GitHub-style pipe tables
  options: { key: OptKey; text: string }[];
  answer?: OptKey; // TIU/TWK
  tkpScores?: Partial<Record<OptKey, number>>; // TKP 1–5
  explanation: string;
  questionRegions: PdfCrop[];
  explanationRegions: PdfCrop[];
  reviewNotes: string[];
}

export interface PdfSource {
  pdf: number;
  file: string;
  title: string;
  count: number;
  categories: string[];
  subtopics: string[];
}

export interface BankIndex {
  questions: QuestionRef[];
  pdfs: PdfSource[];
}

export const CATEGORIES: Category[] = ['TWK', 'TIU', 'TKP'];
export const OPT_KEYS: OptKey[] = ['A', 'B', 'C', 'D', 'E'];

// ===== Exam configuration =====
export type ExamCategory = Category | 'MIXED';
export type SourceMode = 'all' | 'pdf' | 'random-subtopic' | 'unseen' | 'wrong';
export type Distribution = 'proportional' | 'manual';

export interface ExamConfig {
  category: ExamCategory;
  subtopics: string[]; // empty = all subtopics
  count: number;
  durationMin: number;
  sourceMode: SourceMode;
  pdfs: number[]; // used when sourceMode === 'pdf'
  difficulties: Difficulty[]; // empty = all
  distribution: Distribution; // MIXED only
  manualCounts: Record<Category, number>; // MIXED + manual only
  shuffle: boolean; // shuffle question order (options are never shuffled)
  includeNeedsReview: boolean;
}

// ===== Persisted entities (mirror supabase/schema.sql) =====
export type SessionStatus = 'in_progress' | 'completed';

export interface CategoryScore {
  category: Category;
  total: number; // number of questions in this category
  answered: number;
  blank: number;
  correct: number; // TIU/TWK: correct; TKP: optimal (score 5)
  wrong: number; // TIU/TWK: wrong; TKP: answered non-optimal
  score: number;
  maxScore: number;
  tkpDistribution?: Record<1 | 2 | 3 | 4 | 5, number>; // TKP only
}

export interface ExamSession {
  id: string;
  category: ExamCategory;
  selected_subtopics: string[];
  config: ExamConfig;
  question_ids: string[];
  total_questions: number;
  duration: number; // minutes
  start_time: number; // epoch ms
  end_time: number; // epoch ms — absolute deadline
  submitted_at: number | null; // epoch ms — actual finish
  auto_submitted: boolean;
  current_index: number;
  total_score: number | null;
  max_score: number | null;
  category_scores: Partial<Record<Category, CategoryScore>> | null;
  status: SessionStatus;
}

export interface UserAnswer {
  id: string; // `${session_id}:${question_id}`
  session_id: string;
  question_id: string;
  selected_answer: OptKey | null;
  is_marked: boolean;
  score: number | null; // filled on submit
}

export interface CategoryPerformance {
  sessions: number;
  questions: number;
  correct: number;
  answered: number;
  score: number;
  maxScore: number;
}

export interface UserStatistics {
  total_sessions: number;
  average_score: number; // average percentage of max score
  best_score: number; // best percentage of max score
  category_performance: Partial<Record<Category, CategoryPerformance>>;
}

export interface Settings {
  includeNeedsReview: boolean;
  warnMinutes: number;
  criticalMinutes: number;
  shuffleQuestions: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  includeNeedsReview: false,
  warnMinutes: 5,
  criticalMinutes: 1,
  shuffleQuestions: true,
};

export interface ExportData {
  app: 'skd-practice-center';
  version: 1;
  exportedAt: string;
  exam_sessions: ExamSession[];
  user_answers: UserAnswer[];
  settings: Settings;
}
