import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { ExamConfig, ExamSession, ExportData, PdfSource, Question, QuestionRef, Settings, UserAnswer, UserStatistics } from '../types';
import { DEFAULT_SETTINGS } from '../types';
import type { BankState } from '../lib/bank';
import { EMPTY_INDEX, clearPdfCache, loadIndex, loadPdfQuestions } from '../lib/bank';
import { buildHistory } from '../lib/history';
import type { QuestionHistory } from '../lib/history';
import { selectQuestions } from '../lib/selection';
import { createSession, emptyAnswers, finalizeSession } from '../lib/session';
import { computeUserStatistics } from '../lib/stats';
import { newId, repository, validateExport } from '../lib/storage';

interface AppData {
  ready: boolean;
  bank: BankState;
  /** Lightweight index entries (all questions). */
  questions: QuestionRef[];
  questionsById: Map<string, QuestionRef>;
  pdfSources: Map<number, PdfSource>;
  /** Full questions loaded so far (lazily, per PDF). */
  fullQuestions: Map<string, Question>;
  /** Load full question data for the given ids (fetches the needed per-PDF files). */
  ensureQuestions(ids: string[]): Promise<Map<string, Question>>;
  sessions: ExamSession[];
  answers: UserAnswer[];
  settings: Settings;
  history: QuestionHistory;
  stats: UserStatistics;
  activeSession: ExamSession | undefined;
  reloadBank(): Promise<void>;
  startSession(config: ExamConfig): Promise<string | null>;
  updateSession(id: string, patch: Partial<Pick<ExamSession, 'current_index'>>): void;
  saveAnswer(answer: UserAnswer): void;
  submitSession(id: string, auto: boolean): Promise<void>;
  deleteSession(id: string): Promise<void>;
  updateSettings(patch: Partial<Settings>): Promise<void>;
  exportData(): Promise<ExportData>;
  importData(data: unknown): Promise<void>;
  resetAll(): Promise<void>;
}

const Ctx = createContext<AppData | null>(null);

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [bank, setBank] = useState<BankState>({ status: 'loading', index: EMPTY_INDEX, invalidCount: 0 });
  const [fullQuestions, setFullQuestions] = useState<Map<string, Question>>(() => new Map());
  const fullRef = useRef(fullQuestions);
  const [sessions, setSessions] = useState<ExamSession[]>([]);
  const [answers, setAnswers] = useState<UserAnswer[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [storeLoaded, setStoreLoaded] = useState(false);

  // Refs mirror state so async actions always see the latest values.
  const sessionsRef = useRef(sessions);
  const answersRef = useRef(answers);

  const loadStore = useCallback(async () => {
    const [s, a, st] = await Promise.all([repository.listSessions(), repository.listAnswers(), repository.getSettings()]);
    sessionsRef.current = s;
    answersRef.current = a;
    setSessions(s);
    setAnswers(a);
    setSettings(st);
    setStoreLoaded(true);
  }, []);

  const reloadBank = useCallback(async () => {
    setBank((b) => ({ ...b, status: 'loading' }));
    clearPdfCache();
    fullRef.current = new Map();
    setFullQuestions(fullRef.current);
    setBank(await loadIndex());
  }, []);

  useEffect(() => {
    void loadStore();
    void reloadBank();
  }, [loadStore, reloadBank]);

  const questions = bank.index.questions;
  const questionsById = useMemo(() => new Map(questions.map((q) => [q.id, q])), [questions]);
  const pdfSources = useMemo(() => new Map(bank.index.pdfs.map((p) => [p.pdf, p])), [bank.index.pdfs]);

  const ensureQuestions = useCallback(
    async (ids: string[]) => {
      const pdfs = new Set<number>();
      for (const id of ids) {
        if (fullRef.current.has(id)) continue;
        const ref = questionsById.get(id);
        if (ref) pdfs.add(ref.pdf);
      }
      if (pdfs.size) {
        const loaded = await Promise.all([...pdfs].map((n) => loadPdfQuestions(n, pdfSources.get(n))));
        const next = new Map(fullRef.current);
        for (const list of loaded) for (const q of list) next.set(q.id, q);
        fullRef.current = next;
        setFullQuestions(next);
      }
      const out = new Map<string, Question>();
      for (const id of ids) {
        const q = fullRef.current.get(id);
        if (q) out.set(id, q);
      }
      return out;
    },
    [questionsById, pdfSources],
  );
  const history = useMemo(() => buildHistory(sessions, answers), [sessions, answers]);
  const stats = useMemo(() => computeUserStatistics(sessions), [sessions]);
  const activeSession = useMemo(() => sessions.find((s) => s.status === 'in_progress'), [sessions]);

  const putSession = useCallback((s: ExamSession) => {
    const prev = sessionsRef.current;
    const i = prev.findIndex((x) => x.id === s.id);
    const next = i < 0 ? [...prev, s] : prev.map((x, j) => (j === i ? s : x));
    sessionsRef.current = next;
    setSessions(next);
    void repository.saveSession(s);
  }, []);

  const putAnswers = useCallback((list: UserAnswer[]) => {
    const prev = answersRef.current;
    const map = new Map(prev.map((a, i) => [a.id, i]));
    const next = prev.slice();
    for (const a of list) {
      const i = map.get(a.id);
      if (i === undefined) {
        map.set(a.id, next.length);
        next.push(a);
      } else next[i] = a;
    }
    answersRef.current = next;
    setAnswers(next);
    void repository.saveAnswers(list);
  }, []);

  const submitSession = useCallback(
    async (id: string, auto: boolean) => {
      const s = sessionsRef.current.find((x) => x.id === id);
      if (!s || s.status !== 'in_progress') return;
      const now = Date.now();
      const full = await ensureQuestions(s.question_ids); // throws if question data cannot be loaded
      const own = answersRef.current.filter((a) => a.session_id === id);
      const res = finalizeSession(s, own, full, now, auto);
      putAnswers(res.answers);
      putSession(res.session);
    },
    [ensureQuestions, putAnswers, putSession],
  );

  // Auto-submit sessions whose deadline passed while the app was closed.
  useEffect(() => {
    if (!storeLoaded || bank.status !== 'ready') return;
    const now = Date.now();
    for (const s of sessionsRef.current) {
      if (s.status === 'in_progress' && now >= s.end_time) submitSession(s.id, true).catch((e) => console.warn('Auto-submit gagal', e));
    }
  }, [storeLoaded, bank.status, submitSession]);

  const startSession = useCallback(
    async (config: ExamConfig) => {
      for (const s of sessionsRef.current) if (s.status === 'in_progress') await submitSession(s.id, false);
      const hist = buildHistory(sessionsRef.current, answersRef.current);
      const picked = selectQuestions(questions, config, hist);
      // Load full data before the clock starts; drop ids missing from the per-PDF files.
      const full = await ensureQuestions(picked);
      const ids = picked.filter((id) => full.has(id));
      if (!ids.length) return null;
      const session = createSession(newId(), config, ids, Date.now());
      putSession(session);
      putAnswers(emptyAnswers(session));
      return session.id;
    },
    [questions, submitSession, ensureQuestions, putSession, putAnswers],
  );

  const updateSession = useCallback(
    (id: string, patch: Partial<Pick<ExamSession, 'current_index'>>) => {
      const s = sessionsRef.current.find((x) => x.id === id);
      if (s) putSession({ ...s, ...patch });
    },
    [putSession],
  );

  const saveAnswer = useCallback(
    (a: UserAnswer) => {
      const s = sessionsRef.current.find((x) => x.id === a.session_id);
      if (!s || s.status !== 'in_progress') return; // answers are frozen after submit
      putAnswers([a]);
    },
    [putAnswers],
  );

  const deleteSession = useCallback(async (id: string) => {
    await repository.deleteSession(id);
    sessionsRef.current = sessionsRef.current.filter((s) => s.id !== id);
    answersRef.current = answersRef.current.filter((a) => a.session_id !== id);
    setSessions(sessionsRef.current);
    setAnswers(answersRef.current);
  }, []);

  const updateSettings = useCallback(
    async (patch: Partial<Settings>) => {
      const next = { ...settings, ...patch };
      setSettings(next);
      await repository.saveSettings(next);
    },
    [settings],
  );

  const exportData = useCallback(() => repository.exportAll(), []);

  const importData = useCallback(
    async (data: unknown) => {
      validateExport(data);
      await repository.importAll(data);
      await loadStore();
    },
    [loadStore],
  );

  const resetAll = useCallback(async () => {
    await repository.resetAll();
    await loadStore();
  }, [loadStore]);

  const value: AppData = {
    ready: storeLoaded && bank.status !== 'loading',
    bank,
    questions,
    questionsById,
    pdfSources,
    fullQuestions,
    ensureQuestions,
    sessions,
    answers,
    settings,
    history,
    stats,
    activeSession,
    reloadBank,
    startSession,
    updateSession,
    saveAnswer,
    submitSession,
    deleteSession,
    updateSettings,
    exportData,
    importData,
    resetAll,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAppData(): AppData {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAppData must be used inside AppDataProvider');
  return v;
}
