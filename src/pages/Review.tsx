import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from '../components/Modal';
import { Link, useParams } from 'react-router';
import { useAppData } from '../state/AppData';
import { AnswerKey, Explanation, OptionList, QuestionBody, QuestionMeta } from '../components/QuestionView';
import { CategoryBadge, Icon, PageHeader, Spinner } from '../components/ui';
import type { Question, UserAnswer } from '../types';
import { answerOutcome } from '../lib/history';
import { STATUS_COLOR } from '../components/charts';

type Filter = 'all' | 'correct' | 'wrong' | 'blank' | 'marked';
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'Semua' },
  { value: 'correct', label: 'Benar' },
  { value: 'wrong', label: 'Salah' },
  { value: 'blank', label: 'Tidak dijawab' },
  { value: 'marked', label: 'Ditandai' },
];

const STATUS_LABEL = { correct: 'Benar', wrong: 'Salah', blank: 'Tidak dijawab' };

export default function Review() {
  const { id = '' } = useParams();
  const { ready, sessions, answers, ensureQuestions } = useAppData();
  const session = sessions.find((s) => s.id === id);
  const [filter, setFilter] = useState<Filter>('all');
  const [full, setFull] = useState<Map<string, Question> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [currentNo, setCurrentNo] = useState(1);
  const [gridOpen, setGridOpen] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);
  // Previous / next within the active filter; refreshed on every render, used by the arrow keys.
  const stepRef = useRef<(delta: number) => void>(() => {});

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'ArrowRight') stepRef.current(1);
      else if (e.key === 'ArrowLeft') stepRef.current(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const ids = session?.question_ids;
  useEffect(() => {
    if (!ids) return;
    let cancelled = false;
    setError(null);
    ensureQuestions(ids)
      .then((m) => !cancelled && setFull(m))
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids?.join(','), attempt]);

  const answerMap = useMemo(() => {
    const m = new Map<string, UserAnswer>();
    for (const a of answers) if (a.session_id === id) m.set(a.question_id, a);
    return m;
  }, [answers, id]);

  if (!ready) return <Spinner />;
  if (!session)
    return (
      <div className="card p-8 text-center">
        <h1 className="text-lg font-bold text-navy-900">Sesi tidak ditemukan</h1>
        <Link to="/riwayat" className="btn-primary mt-4">
          Ke Riwayat
        </Link>
      </div>
    );
  if (session.status !== 'completed')
    return (
      <div className="card p-8 text-center">
        <h1 className="text-lg font-bold text-navy-900">Pembahasan belum tersedia</h1>
        <p className="mt-1 text-sm text-slate-500">Pembahasan hanya dapat dilihat setelah ujian selesai.</p>
        <Link to={`/ujian/${session.id}`} className="btn-primary mt-4">
          Lanjutkan Ujian
        </Link>
      </div>
    );

  const items = session.question_ids.map((qid, i) => {
    const a = answerMap.get(qid);
    const outcome = a ? answerOutcome(a) : 'blank';
    return { qid, no: i + 1, a, outcome };
  });
  const counts = {
    all: items.length,
    correct: items.filter((x) => x.outcome === 'correct').length,
    wrong: items.filter((x) => x.outcome === 'wrong').length,
    blank: items.filter((x) => x.outcome === 'blank').length,
    marked: items.filter((x) => x.a?.is_marked).length,
  };
  const visible = items.filter((x) => filter === 'all' || (filter === 'marked' ? x.a?.is_marked : x.outcome === filter));

  // The current question, or the first one in the filter when it is filtered out.
  const index = Math.max(0, visible.findIndex((x) => x.no === currentNo));
  const current = visible[index];

  const show = (no: number) => {
    setCurrentNo(no);
    setGridOpen(false);
    topRef.current?.scrollIntoView({ block: 'start' });
  };
  const step = (delta: number) => {
    const target = visible[index + delta];
    if (target && !gridOpen) show(target.no);
  };
  stepRef.current = step;

  const jump = (no: number) => {
    if (!visible.some((x) => x.no === no)) setFilter('all');
    show(no);
  };

  const numberGrid = (
    <>
      <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-6 lg:grid-cols-5">
        {items.map((x) => (
          <button
            key={x.qid}
            onClick={() => jump(x.no)}
            className={`relative h-10 rounded-lg text-sm font-bold text-white transition-opacity hover:opacity-80 ${x.no === current?.no ? 'ring-2 ring-navy-900 ring-offset-2' : ''}`}
            style={{ background: STATUS_COLOR[x.outcome] }}
            aria-label={`Soal ${x.no}: ${STATUS_LABEL[x.outcome]}`}
            aria-current={x.no === current?.no ? 'true' : undefined}
          >
            {x.no}
            {x.a?.is_marked && <span className="absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-accent-400 ring-1 ring-white" />}
          </button>
        ))}
      </div>
      <div className="mt-4 space-y-1 text-xs text-slate-600">
        <div className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded" style={{ background: STATUS_COLOR.correct }} /> Benar / TKP optimal
        </div>
        <div className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded" style={{ background: STATUS_COLOR.wrong }} /> Salah / TKP &lt; 5
        </div>
        <div className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded" style={{ background: STATUS_COLOR.blank }} /> Tidak dijawab
        </div>
        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-accent-400" /> Ditandai ragu-ragu
        </div>
      </div>
    </>
  );

  const renderQuestion = ({ qid, no, a, outcome }: (typeof items)[number]) => {
    const q = full?.get(qid);
    const isTkp = q?.category === 'TKP';
    return (
      <div key={qid} className="fade-in space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-navy-900">Soal Nomor {no}</h2>
            {q && <QuestionMeta question={q} />}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {a?.is_marked && <span className="badge bg-accent-100 text-navy-900">Ragu-ragu</span>}
            {isTkp ? (
              <span className="badge text-white" style={{ background: a?.selected_answer ? '#0F2A4A' : STATUS_COLOR.blank }}>
                {a?.selected_answer ? `Skor TKP ${a.score ?? 0}` : 'Tidak dijawab · 0'}
              </span>
            ) : (
              <span className="badge text-white" style={{ background: STATUS_COLOR[outcome] }}>
                {STATUS_LABEL[outcome]} · {a?.score ?? 0} poin
              </span>
            )}
          </div>
        </div>
        {!q ? (
          <p className="text-sm text-slate-500">Soal ini tidak lagi tersedia di bank soal (ID {qid}).</p>
        ) : (
          <>
            <QuestionBody question={q} />
            <OptionList question={q} selected={a?.selected_answer ?? null} reveal />
            <div className={`flex gap-x-6 gap-y-3 rounded-xl bg-slate-50 px-4 py-3 text-sm ${q.category === 'TKP' ? 'flex-col' : 'flex-wrap items-center'}`}>
              <span>
                <span className="text-slate-500">Jawaban Anda: </span>
                <b className="text-navy-900">{a?.selected_answer ?? '—'}</b>
              </span>
              <AnswerKey question={q} />
            </div>
            <Explanation question={q} />
          </>
        )}
      </div>
    );
  };

  return (
    <div className="fade-in">
      <PageHeader
        title="Pembahasan"
        subtitle={
          <span className="flex items-center gap-2">
            <CategoryBadge category={session.category} /> {session.total_questions} soal · Skor {session.total_score}/{session.max_score}
          </span>
        }
        actions={
          <>
            <Link to={`/hasil/${session.id}`} className="btn-outline">
              <Icon name="left" className="h-4 w-4" /> Hasil
            </Link>
            <Link to="/" className="btn-ghost">
              Dashboard
            </Link>
          </>
        }
      />

      <div ref={topRef} className="grid scroll-mt-20 gap-4 lg:grid-cols-[1fr_280px]">
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap gap-2">
            {FILTERS.map((f) => (
              <button key={f.value} className={filter === f.value ? 'chip-on' : 'chip-off'} onClick={() => setFilter(f.value)}>
                {f.label} <span className="opacity-60">{counts[f.value]}</span>
              </button>
            ))}
          </div>

          {error ? (
            <div className="card p-6 text-center text-sm text-red-600">
              Gagal memuat soal: {error}
              <div>
                <button className="btn-outline mt-3" onClick={() => setAttempt((a) => a + 1)}>
                  Coba lagi
                </button>
              </div>
            </div>
          ) : !full ? (
            <Spinner label="Memuat pembahasan…" />
          ) : visible.length === 0 ? (
            <div className="card p-8 text-center text-sm text-slate-500">Tidak ada soal pada filter ini.</div>
          ) : (
            <article className="card p-4 sm:p-9">
              {renderQuestion(current)}
              <div className="mt-6 flex items-center justify-between gap-2 border-t border-slate-100 pt-4">
                <button className="btn-outline" onClick={() => step(-1)} disabled={index === 0}>
                  <Icon name="left" className="h-4 w-4" /> <span className="hidden sm:inline">Sebelumnya</span>
                </button>
                <button className="btn-ghost lg:hidden" onClick={() => setGridOpen(true)}>
                  <Icon name="grid" className="h-4 w-4" /> Daftar Soal
                </button>
                <span className="hidden text-sm text-slate-500 lg:inline">
                  {index + 1} / {visible.length}
                </span>
                <button className="btn-primary" onClick={() => step(1)} disabled={index >= visible.length - 1}>
                  <span className="hidden sm:inline">Berikutnya</span> <Icon name="right" className="h-4 w-4" />
                </button>
              </div>
            </article>
          )}
        </div>

        <aside className="hidden lg:block">
          <div className="card sticky top-6 max-h-[calc(100vh-3rem)] overflow-y-auto p-4">
            <div className="mb-3 text-sm font-bold text-navy-900">Daftar Soal</div>
            {numberGrid}
          </div>
        </aside>
      </div>

      <Modal open={gridOpen} onClose={() => setGridOpen(false)} title="Daftar Soal">
        {numberGrid}
      </Modal>
    </div>
  );
}
