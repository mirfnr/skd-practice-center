import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { useAppData } from '../state/AppData';
import { ConfirmModal, Modal } from '../components/Modal';
import { OptionList, QuestionBody } from '../components/QuestionView';
import { CategoryBadge, Icon, Spinner, useNow } from '../components/ui';
import type { OptKey, Question, UserAnswer } from '../types';
import { OPT_KEYS } from '../types';
import { answerId } from '../lib/session';
import { formatClock, remainingMs, warningLevel } from '../lib/timer';
import type { WarningLevel } from '../lib/timer';

const TIMER_TONE: Record<WarningLevel, string> = {
  normal: 'bg-white/10 text-white',
  warning: 'bg-accent-400 text-navy-900',
  critical: 'bg-red-600 text-white animate-pulse',
  expired: 'bg-red-700 text-white',
};

type GridState = 'current' | 'marked' | 'answered' | 'empty';

function NumberGrid({ ids, index, answers, onJump }: { ids: string[]; index: number; answers: Map<string, UserAnswer>; onJump: (i: number) => void }) {
  return (
    <div>
      <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-6 lg:grid-cols-5">
        {ids.map((id, i) => {
          const a = answers.get(id);
          const st: GridState = i === index ? 'current' : a?.is_marked ? 'marked' : a?.selected_answer ? 'answered' : 'empty';
          const cls = {
            current: 'border-navy-800 bg-white text-navy-900 ring-2 ring-navy-800',
            marked: 'border-accent-400 bg-accent-400 text-navy-900',
            answered: 'border-navy-700 bg-navy-700 text-white',
            empty: 'border-slate-300 bg-white text-slate-600 hover:border-navy-400',
          }[st];
          return (
            <button
              key={id}
              type="button"
              onClick={() => onJump(i)}
              className={`relative h-10 rounded-lg border text-sm font-bold transition-colors ${cls}`}
              aria-label={`Soal ${i + 1}${a?.selected_answer ? ', dijawab' : ', belum dijawab'}${a?.is_marked ? ', ragu-ragu' : ''}`}
              aria-current={i === index ? 'true' : undefined}
            >
              {i + 1}
              {i === index && a?.selected_answer && <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-navy-700" />}
              {i === index && a?.is_marked && <span className="absolute left-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-accent-400" />}
            </button>
          );
        })}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 text-xs text-slate-600">
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded bg-navy-700" /> Dijawab
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded border border-slate-300 bg-white" /> Belum dijawab
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded bg-accent-400" /> Ragu-ragu
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded border-2 border-navy-800 bg-white" /> Posisi saat ini
        </span>
      </div>
    </div>
  );
}

export default function Exam() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { ready, sessions, answers, settings, ensureQuestions, saveAnswer, updateSession, submitSession } = useAppData();
  const session = sessions.find((s) => s.id === id);

  const [questions, setQuestions] = useState<Map<string, Question> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [gridOpen, setGridOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const submittedRef = useRef(false);
  const warnedRef = useRef<{ warning: boolean; critical: boolean }>({ warning: false, critical: false });
  const topRef = useRef<HTMLDivElement>(null);

  const now = useNow(500);
  const questionIds = session?.question_ids;
  const sessionLive = session?.status === 'in_progress';

  // Load full question data for this session.
  useEffect(() => {
    if (!questionIds) return;
    let cancelled = false;
    setLoadError(null);
    ensureQuestions(questionIds)
      .then((m) => !cancelled && setQuestions(m))
      .catch((e) => !cancelled && setLoadError(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [questionIds?.join(','), loadAttempt]);

  const answerMap = useMemo(() => {
    const m = new Map<string, UserAnswer>();
    for (const a of answers) if (a.session_id === id) m.set(a.question_id, a);
    return m;
  }, [answers, id]);

  const remaining = session ? remainingMs(session.end_time, now) : 0;
  const level = warningLevel(remaining, settings.warnMinutes, settings.criticalMinutes);

  const doSubmit = useCallback(
    async (auto: boolean) => {
      if (!session || submittedRef.current) return;
      submittedRef.current = true;
      setSubmitting(true);
      setSubmitError(null);
      try {
        await submitSession(session.id, auto);
        navigate(`/hasil/${session.id}`, { replace: true });
      } catch (e) {
        submittedRef.current = false;
        setSubmitError(`Gagal mengumpulkan: ${e instanceof Error ? e.message : String(e)}`);
      } finally {
        setSubmitting(false);
      }
    },
    [session, submitSession, navigate],
  );

  // Auto-submit at 0 and threshold warnings.
  useEffect(() => {
    if (!session || !sessionLive) return;
    if (level === 'expired') {
      void doSubmit(true);
      return;
    }
    if (level === 'critical' && !warnedRef.current.critical) {
      warnedRef.current = { warning: true, critical: true };
      setToast(`Waktu tersisa kurang dari ${settings.criticalMinutes} menit!`);
    } else if (level === 'warning' && !warnedRef.current.warning) {
      warnedRef.current.warning = true;
      // Pointless when the whole session is no longer than the threshold (e.g. a 5 minute session).
      if (session.duration > settings.warnMinutes) setToast(`Waktu tersisa kurang dari ${settings.warnMinutes} menit.`);
    }
  }, [level, session, sessionLive, doSubmit, settings.criticalMinutes, settings.warnMinutes]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 6000);
    return () => window.clearTimeout(t);
  }, [toast]);

  const index = session ? Math.min(Math.max(0, session.current_index), session.question_ids.length - 1) : 0;
  const currentId = session?.question_ids[index];
  const current = currentId ? questions?.get(currentId) : undefined;
  const currentAnswer = currentId ? answerMap.get(currentId) : undefined;

  const goTo = useCallback(
    (i: number) => {
      if (!session) return;
      const next = Math.min(Math.max(0, i), session.question_ids.length - 1);
      if (next !== session.current_index) updateSession(session.id, { current_index: next });
      setGridOpen(false);
      topRef.current?.scrollIntoView({ block: 'start' });
    },
    [session, updateSession],
  );

  const writeAnswer = useCallback(
    (patch: Partial<Pick<UserAnswer, 'selected_answer' | 'is_marked'>>) => {
      if (!session || !currentId || !sessionLive || Date.now() >= session.end_time) return;
      const prev = answerMap.get(currentId) ?? { id: answerId(session.id, currentId), session_id: session.id, question_id: currentId, selected_answer: null, is_marked: false, score: null };
      saveAnswer({ ...prev, ...patch });
    },
    [session, currentId, sessionLive, answerMap, saveAnswer],
  );

  const select = useCallback(
    (key: OptKey) => {
      // Clicking the selected option again clears it.
      writeAnswer({ selected_answer: currentAnswer?.selected_answer === key ? null : key });
    },
    [writeAnswer, currentAnswer?.selected_answer],
  );

  // Keyboard shortcuts: A–E answer, ←/→ navigate, R toggles ragu-ragu.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (confirmOpen || gridOpen || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      const k = e.key.toUpperCase();
      if (current && (OPT_KEYS as string[]).includes(k) && current.options.some((o) => o.key === k)) {
        e.preventDefault();
        select(k as OptKey);
      } else if (e.key === 'ArrowRight') goTo(index + 1);
      else if (e.key === 'ArrowLeft') goTo(index - 1);
      else if (k === 'R') writeAnswer({ is_marked: !currentAnswer?.is_marked });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmOpen, gridOpen, current, select, goTo, index, writeAnswer, currentAnswer?.is_marked]);

  if (!ready) return <Spinner label="Memuat ujian…" />;
  if (!session)
    return (
      <div className="mx-auto max-w-md p-8 text-center">
        <h1 className="text-xl font-bold text-navy-900">Sesi ujian tidak ditemukan</h1>
        <p className="mt-2 text-sm text-slate-500">Sesi mungkin telah dihapus atau data direset.</p>
        <Link to="/" className="btn-primary mt-6">
          Kembali ke Dashboard
        </Link>
      </div>
    );
  if (session.status === 'completed' && !submitting) return <Navigate to={`/hasil/${session.id}`} replace />;

  const total = session.question_ids.length;
  const answeredCount = session.question_ids.filter((q) => answerMap.get(q)?.selected_answer).length;
  const markedCount = session.question_ids.filter((q) => answerMap.get(q)?.is_marked).length;
  const unanswered = total - answeredCount;

  return (
    <div className="min-h-screen bg-slate-100">
      {/* Focused exam header */}
      <header className="sticky top-0 z-30 bg-navy-800 text-white shadow">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-3 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="hidden text-sm font-extrabold sm:inline">SKD Practice Center</span>
            <CategoryBadge category={session.category} />
            <span className="text-sm font-semibold">
              Soal {index + 1}
              <span className="text-navy-200">/{total}</span>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-mono text-base font-bold tabular-nums transition-colors sm:text-lg ${TIMER_TONE[level]}`} role="timer" aria-live="off" aria-label="Sisa waktu">
              <Icon name="clock" className="h-4 w-4" />
              {formatClock(remaining)}
            </div>
            <button className="btn-accent px-3 py-1.5" onClick={() => setConfirmOpen(true)} disabled={submitting}>
              Selesai
            </button>
          </div>
        </div>
        <div className="h-1 bg-navy-900">
          <div className="h-full bg-accent-400 transition-all duration-300" style={{ width: `${(answeredCount / total) * 100}%` }} />
        </div>
      </header>

      {toast && (
        <div className="fixed inset-x-0 top-16 z-40 flex justify-center px-4" role="alert">
          <div className={`fade-in flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold shadow-lg ${level === 'critical' ? 'bg-red-600 text-white' : 'bg-accent-400 text-navy-900'}`}>
            <Icon name="alert" className="h-5 w-5" />
            {toast}
            <button className="ml-2 opacity-70 hover:opacity-100" onClick={() => setToast(null)} aria-label="Tutup peringatan">
              <Icon name="close" className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      <div ref={topRef} className="mx-auto grid max-w-6xl scroll-mt-20 gap-4 px-3 py-4 sm:px-6 lg:grid-cols-[1fr_280px]">
        <main className="card min-w-0 p-4 sm:p-9">
          {loadError ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-red-600">Gagal memuat soal: {loadError}</p>
              <button className="btn-outline mt-4" onClick={() => setLoadAttempt((a) => a + 1)}>
                <Icon name="refresh" className="h-4 w-4" /> Coba lagi
              </button>
            </div>
          ) : !questions ? (
            <Spinner label="Memuat soal…" />
          ) : !current ? (
            <p className="py-10 text-center text-sm text-slate-500">Soal ini tidak lagi tersedia di bank soal (ID {currentId}).</p>
          ) : (
            <div key={current.id} className="fade-in space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h1 className="text-sm font-semibold text-[#212529]">Soal Nomor {index + 1}</h1>
                <button
                  type="button"
                  onClick={() => writeAnswer({ is_marked: !currentAnswer?.is_marked })}
                  className={`btn px-3 py-1.5 ${currentAnswer?.is_marked ? 'bg-accent-400 text-navy-900 hover:bg-accent-300' : 'border border-slate-300 bg-white text-slate-700 hover:bg-accent-50'}`}
                  aria-pressed={!!currentAnswer?.is_marked}
                >
                  <Icon name="flag" className="h-4 w-4" /> Ragu-ragu
                </button>
              </div>
              <QuestionBody question={current} />
              <OptionList question={current} selected={currentAnswer?.selected_answer ?? null} onSelect={select} />
              {currentAnswer?.selected_answer && (
                <button type="button" className="text-xs font-semibold text-slate-500 hover:text-red-600" onClick={() => writeAnswer({ selected_answer: null })}>
                  Hapus jawaban
                </button>
              )}
            </div>
          )}

          <div className="mt-6 flex items-center justify-between gap-2 border-t border-slate-100 pt-4">
            <button className="btn-outline" onClick={() => goTo(index - 1)} disabled={index === 0}>
              <Icon name="left" className="h-4 w-4" /> <span className="hidden sm:inline">Sebelumnya</span>
            </button>
            <button className="btn-ghost lg:hidden" onClick={() => setGridOpen(true)}>
              <Icon name="grid" className="h-4 w-4" /> Daftar Soal
            </button>
            {index < total - 1 ? (
              <button className="btn-primary" onClick={() => goTo(index + 1)}>
                <span className="hidden sm:inline">Berikutnya</span> <Icon name="right" className="h-4 w-4" />
              </button>
            ) : (
              <button className="btn-accent" onClick={() => setConfirmOpen(true)}>
                Selesai
              </button>
            )}
          </div>
        </main>

        <aside className="hidden lg:block">
          <div className="card sticky top-20 p-4">
            <div className="mb-3 flex items-center justify-between text-sm">
              <span className="font-bold text-navy-900">Daftar Soal</span>
              <span className="text-slate-500">
                {answeredCount}/{total} dijawab
              </span>
            </div>
            <NumberGrid ids={session.question_ids} index={index} answers={answerMap} onJump={goTo} />
            <p className="mt-4 text-[11px] leading-relaxed text-slate-400">Pintasan: A–E memilih jawaban, ←/→ berpindah soal, R menandai ragu-ragu. Jawaban tersimpan otomatis.</p>
          </div>
        </aside>
      </div>

      <Modal open={gridOpen} onClose={() => setGridOpen(false)} title={`Daftar Soal · ${answeredCount}/${total} dijawab`}>
        <NumberGrid ids={session.question_ids} index={index} answers={answerMap} onJump={goTo} />
      </Modal>

      <ConfirmModal
        open={confirmOpen}
        title="Selesaikan ujian?"
        confirmLabel={submitting ? 'Mengumpulkan…' : 'Ya, kumpulkan'}
        cancelLabel="Kembali mengerjakan"
        busy={submitting}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void doSubmit(false)}
        message={
          <div className="space-y-2">
            <p>Setelah dikumpulkan, jawaban tidak dapat diubah.</p>
            <ul className="space-y-1 rounded-xl bg-slate-50 p-3">
              <li className="flex justify-between">
                <span>Dijawab</span>
                <b className="text-navy-900">{answeredCount}</b>
              </li>
              <li className="flex justify-between">
                <span>Belum dijawab</span>
                <b className={unanswered ? 'text-red-600' : 'text-navy-900'}>{unanswered}</b>
              </li>
              <li className="flex justify-between">
                <span>Ditandai ragu-ragu</span>
                <b className="text-navy-900">{markedCount}</b>
              </li>
            </ul>
            {unanswered > 0 && <p className="font-medium text-red-600">Masih ada {unanswered} soal yang belum dijawab.</p>}
            {submitError && <p className="font-medium text-red-600">{submitError}</p>}
          </div>
        }
      />
      {submitError && !confirmOpen && (
        <div className="fixed inset-x-0 bottom-4 z-40 flex justify-center px-4">
          <div className="rounded-xl bg-red-600 px-4 py-3 text-sm font-semibold text-white shadow-lg">
            {submitError}{' '}
            <button className="underline" onClick={() => void doSubmit(level === 'expired')}>
              Coba lagi
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
