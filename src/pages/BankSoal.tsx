import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useAppData } from '../state/AppData';
import { EmptyBank } from '../components/Layout';
import { Modal } from '../components/Modal';
import { AnswerKey, Explanation, OptionList, QuestionBody, QuestionMeta } from '../components/QuestionView';
import { CategoryBadge, Icon, PageHeader, Spinner } from '../components/ui';
import type { Category, Question, QuestionRef } from '../types';
import { CATEGORIES } from '../types';
import { isSeen, wasCorrect, wasWrong } from '../lib/history';
import type { QuestionHistory } from '../lib/history';
import { CATEGORY_COLOR, fmtNum } from '../lib/stats';

type Status = 'all' | 'unseen' | 'correct' | 'wrong';
const PAGE_SIZE = 20;

function statusOf(h: QuestionHistory, id: string) {
  if (!isSeen(h, id)) return { label: 'Belum dikerjakan', cls: 'bg-slate-100 text-slate-600' };
  if (h[id].lastOutcome === 'correct') return { label: 'Terakhir benar', cls: 'bg-emerald-100 text-emerald-800' };
  return { label: 'Terakhir salah', cls: 'bg-red-100 text-red-700' };
}

function QuestionDetail({ refQ, onClose, onPractice }: { refQ: QuestionRef; onClose: () => void; onPractice: () => void }) {
  const { ensureQuestions, history, pdfSources } = useAppData();
  const [q, setQ] = useState<Question | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [showAnswer, setShowAnswer] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setQ(undefined);
    setShowAnswer(false);
    ensureQuestions([refQ.id])
      .then((m) => !cancelled && setQ(m.get(refQ.id) ?? null))
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
    };
  }, [refQ.id, ensureQuestions]);

  const h = history[refQ.id];
  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={
        <span className="flex flex-wrap items-center gap-2">
          <CategoryBadge category={refQ.category} /> {q?.label ?? `PDF ${refQ.pdf} · No. ${refQ.number}`}
        </span>
      }
      footer={
        <>
          <button className="btn-outline" onClick={onClose}>
            Tutup
          </button>
          <button className="btn-accent" onClick={onPractice}>
            <Icon name="play" className="h-4 w-4" /> Latihan subtopik ini
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <QuestionMeta question={refQ} notes={q?.reviewNotes} />
        <p className="text-xs text-slate-500">
          Paket: {pdfSources.get(refQ.pdf)?.title ?? q?.pdfTitle ?? `PDF ${refQ.pdf}`}
          {h && ` · Riwayat: ${h.attempts}× dijawab, ${h.correct} benar, ${h.wrong} salah`}
        </p>
        {error ? (
          <p className="text-sm text-red-600">Gagal memuat soal: {error}</p>
        ) : q === undefined ? (
          <Spinner label="Memuat soal…" />
        ) : q === null ? (
          <p className="text-sm text-slate-500">Data lengkap soal ini tidak ditemukan pada file PDF {refQ.pdf}.</p>
        ) : (
          <>
            <QuestionBody question={q} />
            <OptionList question={q} reveal={showAnswer} />
            <button className="btn-outline w-full" onClick={() => setShowAnswer((s) => !s)} aria-expanded={showAnswer}>
              <Icon name="eye" className="h-4 w-4" /> {showAnswer ? 'Sembunyikan jawaban & pembahasan' : 'Tampilkan jawaban & pembahasan'}
            </button>
            {showAnswer && (
              <div className="fade-in space-y-3">
                <AnswerKey question={q} />
                <Explanation question={q} />
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

export default function BankSoal() {
  const { ready, bank, questions, pdfSources, history } = useAppData();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') ?? '');
  const category = (params.get('category') as Category | null) ?? '';
  const subtopic = params.get('subtopic') ?? '';
  const pdf = params.get('pdf') ?? '';
  const status = (params.get('status') as Status | null) ?? 'all';
  const reviewOnly = params.get('review') === '1';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [detail, setDetail] = useState<QuestionRef | null>(null);
  const [showSources, setShowSources] = useState(false);

  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    if (k !== 'page') next.delete('page');
    if (k === 'category') next.delete('subtopic');
    setParams(next, { replace: true });
  };

  // Debounce search into the URL.
  useEffect(() => {
    const t = window.setTimeout(() => {
      if ((params.get('q') ?? '') !== search) setParam('q', search);
    }, 250);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const byCategory = useMemo(() => questions.filter((q) => !category || q.category === category), [questions, category]);

  const filtered = useMemo(() => {
    const needle = (params.get('q') ?? '').trim().toLowerCase();
    return byCategory.filter((q) => {
      if (subtopic && q.subtopic !== subtopic) return false;
      if (pdf && String(q.pdf) !== pdf) return false;
      if (reviewOnly && !q.needsReview) return false;
      if (status === 'unseen' && isSeen(history, q.id)) return false;
      if (status === 'correct' && !wasCorrect(history, q.id)) return false;
      if (status === 'wrong' && !wasWrong(history, q.id)) return false;
      if (needle && !`${q.snippet} ${q.subtopic} ${q.id} pdf ${q.pdf}`.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [byCategory, subtopic, pdf, reviewOnly, status, history, params]);

  const subtopicCounts = useMemo(() => {
    const m = new Map<string, { subtopic: string; category: Category; total: number; review: number; seen: number }>();
    for (const q of byCategory) {
      if (pdf && String(q.pdf) !== pdf) continue;
      const e = m.get(q.subtopic) ?? { subtopic: q.subtopic, category: q.category, total: 0, review: 0, seen: 0 };
      e.total++;
      if (q.needsReview) e.review++;
      if (isSeen(history, q.id)) e.seen++;
      m.set(q.subtopic, e);
    }
    return [...m.values()].sort((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category) || a.subtopic.localeCompare(b.subtopic, 'id'));
  }, [byCategory, pdf, history]);

  const pdfList = useMemo(() => {
    const m = new Map<number, number>();
    for (const q of byCategory) m.set(q.pdf, (m.get(q.pdf) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  }, [byCategory]);

  if (!ready) return <Spinner />;
  if (bank.status !== 'ready')
    return (
      <div className="fade-in">
        <PageHeader title="Bank Soal" />
        <EmptyBank />
      </div>
    );

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const cur = Math.min(page, pages);
  const shown = filtered.slice((cur - 1) * PAGE_SIZE, cur * PAGE_SIZE);
  const practice = (cat: Category, sub: string) => navigate(`/latihan?category=${cat}&subtopic=${encodeURIComponent(sub)}`);

  return (
    <div className="fade-in">
      <PageHeader
        title="Bank Soal"
        subtitle={`${fmtNum(questions.length)} soal dari ${pdfSources.size || new Set(questions.map((q) => q.pdf)).size} paket PDF`}
        actions={
          <button className="btn-outline" onClick={() => setShowSources(true)}>
            <Icon name="book" className="h-4 w-4" /> Info paket sumber
          </button>
        }
      />

      <div className="card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative sm:col-span-2">
          <Icon name="search" className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input className="input pl-9" placeholder="Cari teks soal, subtopik, atau ID…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Cari soal" />
        </div>
        <select className="input" value={category} onChange={(e) => setParam('category', e.target.value)} aria-label="Kategori">
          <option value="">Semua kategori</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select className="input" value={subtopic} onChange={(e) => setParam('subtopic', e.target.value)} aria-label="Subtopik">
          <option value="">Semua subtopik</option>
          {subtopicCounts.map((s) => (
            <option key={s.subtopic} value={s.subtopic}>
              {s.subtopic} ({s.total})
            </option>
          ))}
        </select>
        <select className="input" value={pdf} onChange={(e) => setParam('pdf', e.target.value)} aria-label="Nomor PDF">
          <option value="">Semua PDF</option>
          {pdfList.map(([n, c]) => (
            <option key={n} value={String(n)}>
              PDF {n} ({c})
            </option>
          ))}
        </select>
        <select className="input" value={status} onChange={(e) => setParam('status', e.target.value === 'all' ? '' : e.target.value)} aria-label="Status">
          <option value="all">Semua status</option>
          <option value="unseen">Belum dikerjakan</option>
          <option value="correct">Pernah benar</option>
          <option value="wrong">Pernah salah</option>
        </select>
        <label className="flex items-center gap-2 text-sm text-slate-700 sm:col-span-2 lg:col-span-6">
          <input type="checkbox" className="accent-navy-800" checked={reviewOnly} onChange={(e) => setParam('review', e.target.checked ? '1' : '')} />
          Hanya soal yang perlu ditinjau
          {(category || subtopic || pdf || status !== 'all' || reviewOnly || search) && (
            <button
              className="ml-auto text-xs font-semibold text-navy-600 hover:underline"
              onClick={() => {
                setSearch('');
                setParams(new URLSearchParams(), { replace: true });
              }}
            >
              Reset filter
            </button>
          )}
        </label>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <div className="min-w-0">
          <div className="mb-2 text-sm text-slate-500">{fmtNum(filtered.length)} soal ditemukan</div>
          {shown.length === 0 ? (
            <div className="card p-8 text-center text-sm text-slate-500">Tidak ada soal yang cocok dengan filter.</div>
          ) : (
            <ul className="space-y-2">
              {shown.map((q) => {
                const st = statusOf(history, q.id);
                return (
                  <li key={q.id}>
                    <button className="card flex w-full items-start gap-3 p-4 text-left transition-colors hover:border-navy-300" onClick={() => setDetail(q)}>
                      <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: CATEGORY_COLOR[q.category] }} />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                          <b className="text-navy-800">{q.category}</b> · {q.subtopic} · PDF {q.pdf} No. {q.number}
                          {q.needsReview && <span className="badge bg-amber-100 text-amber-800">Perlu ditinjau</span>}
                          {q.difficulty && <span className="badge bg-navy-50 capitalize text-navy-700">{q.difficulty}</span>}
                        </span>
                        <span className="mt-1 line-clamp-2 block text-sm text-slate-700">{q.snippet || <i className="text-slate-400">(soal dalam bentuk gambar PDF)</i>}</span>
                      </span>
                      <span className={`badge shrink-0 ${st.cls}`}>{st.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {pages > 1 && (
            <div className="mt-4 flex items-center justify-center gap-2">
              <button className="btn-outline px-3 py-1.5" disabled={cur <= 1} onClick={() => setParam('page', String(cur - 1))}>
                <Icon name="left" className="h-4 w-4" />
              </button>
              <span className="text-sm text-slate-600">
                Halaman {cur} / {pages}
              </span>
              <button className="btn-outline px-3 py-1.5" disabled={cur >= pages} onClick={() => setParam('page', String(cur + 1))}>
                <Icon name="right" className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        <aside className="card h-fit p-4">
          <h2 className="mb-3 font-bold text-navy-900">Jumlah per Subtopik</h2>
          <ul className="space-y-1">
            {subtopicCounts.map((s) => (
              <li key={s.subtopic} className={`rounded-lg p-2 ${subtopic === s.subtopic ? 'bg-navy-50' : ''}`}>
                <div className="flex items-center justify-between gap-2 text-sm">
                  <button className="flex min-w-0 items-center gap-2 text-left font-medium text-slate-700 hover:text-navy-800" onClick={() => setParam('subtopic', subtopic === s.subtopic ? '' : s.subtopic)}>
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: CATEGORY_COLOR[s.category] }} />
                    <span className="truncate">{s.subtopic}</span>
                  </button>
                  <span className="shrink-0 font-bold text-navy-900">{s.total}</span>
                </div>
                <div className="mt-0.5 flex items-center justify-between pl-4 text-[11px] text-slate-500">
                  <span>
                    {s.seen} dikerjakan{s.review ? ` · ${s.review} perlu ditinjau` : ''}
                  </span>
                  <button className="font-semibold text-navy-600 hover:underline" onClick={() => practice(s.category, s.subtopic)}>
                    Latihan subtopik ini
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </aside>
      </div>

      {detail && (
        <QuestionDetail
          refQ={detail}
          onClose={() => setDetail(null)}
          onPractice={() => {
            const d = detail;
            setDetail(null);
            practice(d.category, d.subtopic);
          }}
        />
      )}

      <Modal open={showSources} onClose={() => setShowSources(false)} title="Paket Sumber (PDF)" size="lg">
        {pdfSources.size === 0 ? (
          <p className="text-sm text-slate-500">Informasi paket tidak tersedia.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-slate-500">
              <tr>
                <th className="py-2 pr-2">PDF</th>
                <th className="py-2 pr-2">Judul</th>
                <th className="py-2 pr-2">Kategori</th>
                <th className="py-2 text-right">Soal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {[...pdfSources.values()].map((p) => (
                <tr key={p.pdf}>
                  <td className="py-2 pr-2 font-semibold text-navy-800">{p.pdf}</td>
                  <td className="py-2 pr-2">
                    <div>{p.title}</div>
                    {p.subtopics.length > 0 && <div className="text-xs text-slate-500">{p.subtopics.join(', ')}</div>}
                  </td>
                  <td className="py-2 pr-2 text-xs">{p.categories.join(', ')}</td>
                  <td className="py-2 text-right">
                    <button
                      className="font-semibold text-navy-600 hover:underline"
                      onClick={() => {
                        setShowSources(false);
                        setParam('pdf', String(p.pdf));
                      }}
                    >
                      {p.count}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Modal>
    </div>
  );
}
