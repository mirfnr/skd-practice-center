/**
 * Persistence layer. The app only talks to the `Repository` interface, so the
 * localStorage implementation below can later be swapped for a Supabase/Postgres
 * one (see supabase/schema.sql) without touching UI code. All methods are async
 * for that reason, even though localStorage is synchronous.
 */
import type { ExamSession, ExportData, Settings, UserAnswer } from '../types';
import { DEFAULT_SETTINGS } from '../types';

export interface Repository {
  listSessions(): Promise<ExamSession[]>;
  getSession(id: string): Promise<ExamSession | undefined>;
  saveSession(session: ExamSession): Promise<void>;
  deleteSession(id: string): Promise<void>;

  listAnswers(): Promise<UserAnswer[]>;
  getAnswers(sessionId: string): Promise<UserAnswer[]>;
  saveAnswers(answers: UserAnswer[]): Promise<void>;

  getSettings(): Promise<Settings>;
  saveSettings(settings: Settings): Promise<void>;

  exportAll(): Promise<ExportData>;
  importAll(data: ExportData): Promise<void>;
  resetAll(): Promise<void>;
}

const KEYS = {
  sessions: 'skd.exam_sessions.v1',
  answers: 'skd.user_answers.v1',
  settings: 'skd.settings.v1',
} as const;

/** Minimal Storage-like interface (window.localStorage or an in-memory stub in tests). */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class MemoryStore implements KeyValueStore {
  private m = new Map<string, string>();
  getItem(k: string) {
    return this.m.has(k) ? (this.m.get(k) as string) : null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}

function readJson<T>(store: KeyValueStore, key: string, fallback: T): T {
  try {
    const raw = store.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export class LocalStorageRepository implements Repository {
  private store: KeyValueStore;
  constructor(store: KeyValueStore) {
    this.store = store;
  }

  private sessions(): ExamSession[] {
    return readJson<ExamSession[]>(this.store, KEYS.sessions, []);
  }
  private answers(): UserAnswer[] {
    return readJson<UserAnswer[]>(this.store, KEYS.answers, []);
  }
  private write(key: string, value: unknown) {
    this.store.setItem(key, JSON.stringify(value));
  }

  async listSessions() {
    return this.sessions();
  }
  async getSession(id: string) {
    return this.sessions().find((s) => s.id === id);
  }
  async saveSession(session: ExamSession) {
    const all = this.sessions();
    const i = all.findIndex((s) => s.id === session.id);
    if (i >= 0) all[i] = session;
    else all.push(session);
    this.write(KEYS.sessions, all);
  }
  async deleteSession(id: string) {
    this.write(KEYS.sessions, this.sessions().filter((s) => s.id !== id));
    this.write(KEYS.answers, this.answers().filter((a) => a.session_id !== id));
  }

  async listAnswers() {
    return this.answers();
  }
  async getAnswers(sessionId: string) {
    return this.answers().filter((a) => a.session_id === sessionId);
  }
  async saveAnswers(list: UserAnswer[]) {
    if (!list.length) return;
    const all = this.answers();
    const index = new Map(all.map((a, i) => [a.id, i]));
    for (const a of list) {
      const i = index.get(a.id);
      if (i === undefined) {
        index.set(a.id, all.length);
        all.push(a);
      } else all[i] = a;
    }
    this.write(KEYS.answers, all);
  }

  async getSettings() {
    return { ...DEFAULT_SETTINGS, ...readJson<Partial<Settings>>(this.store, KEYS.settings, {}) };
  }
  async saveSettings(settings: Settings) {
    this.write(KEYS.settings, settings);
  }

  async exportAll(): Promise<ExportData> {
    return {
      app: 'skd-practice-center',
      version: 1,
      exportedAt: new Date().toISOString(),
      exam_sessions: this.sessions(),
      user_answers: this.answers(),
      settings: await this.getSettings(),
    };
  }
  async importAll(data: ExportData) {
    validateExport(data);
    this.write(KEYS.sessions, data.exam_sessions);
    this.write(KEYS.answers, data.user_answers);
    this.write(KEYS.settings, { ...DEFAULT_SETTINGS, ...(data.settings ?? {}) });
  }
  async resetAll() {
    for (const k of Object.values(KEYS)) this.store.removeItem(k);
  }
}

/** Throws a user-facing (Indonesian) error if the object is not a valid export file. */
export function validateExport(data: unknown): asserts data is ExportData {
  const d = data as Partial<ExportData> | null;
  if (!d || typeof d !== 'object' || d.app !== 'skd-practice-center') throw new Error('File bukan ekspor SKD Practice Center.');
  if (!Array.isArray(d.exam_sessions) || !Array.isArray(d.user_answers)) throw new Error('Format file tidak valid (data sesi/jawaban tidak ditemukan).');
  for (const s of d.exam_sessions) {
    if (!s || typeof s.id !== 'string' || !Array.isArray(s.question_ids)) throw new Error('Format sesi ujian tidak valid.');
  }
  for (const a of d.user_answers) {
    if (!a || typeof a.session_id !== 'string' || typeof a.question_id !== 'string') throw new Error('Format jawaban tidak valid.');
  }
}

function browserStore(): KeyValueStore {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    /* storage disabled */
  }
  return new MemoryStore();
}

export const repository: Repository = new LocalStorageRepository(browserStore());

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
