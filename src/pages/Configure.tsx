import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useAppData } from '../state/AppData';
import { EmptyBank } from '../components/Layout';
import { ConfirmModal } from '../components/Modal';
import { Icon, PageHeader, Spinner } from '../components/ui';
import type { Category, Difficulty, Distribution, ExamCategory, ExamConfig, SourceMode } from '../types';
import { CATEGORIES } from '../types';
import { countByCategory, filterPool, plannedCounts } from '../lib/selection';
import { CATEGORY_COLOR, CATEGORY_LABEL, CATEGORY_NAME } from '../lib/stats';

const COUNT_PRESETS = [10, 15, 20, 30, 50];
const DURATION_PRESETS = [10, 15, 30, 45, 60, 90];
const DIFFS: Difficulty[] = ['mudah', 'sedang', 'sulit'];
const SOURCE_MODES: { value: SourceMode; label: string; hint: string }[] = [
  { value: 'all', label: 'Semua paket', hint: 'Acak dari seluruh soal sesuai filter' },
  { value: 'pdf', label: 'Pilih PDF tertentu', hint: 'Hanya dari paket PDF yang dipilih' },
  { value: 'random-subtopic', label: 'Acak per subtopik', hint: 'Soal dibagi merata ke setiap subtopik' },
  { value: 'unseen', label: 'Belum pernah dikerjakan', hint: 'Soal yang belum pernah Anda jawab' },
  { value: 'wrong', label: 'Pernah salah', hint: 'Soal yang pernah dijawab salah / tidak optimal' },
];

function parseCategory(v: string | null): ExamCategory {
  return v === 'TIU' || v === 'TWK' || v === 'TKP' || v === 'MIXED' ? v : 'TIU';
}

function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="card p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold text-navy-900">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

function toggle<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

/** Waits for stored settings so the form initialises from them. */
export default function Configure() {
  const { ready } = useAppData();
  const [params] = useSearchParams();
  if (!ready) return <Spinner />;
  return <ConfigureForm key={params.toString()} />;
}

function ConfigureForm() {
  const { ready, bank, questions, pdfSources, history, settings, activeSession, startSession } = useAppData();
  const [params] = useSearchParams();
  const navigate = useNavigate();

  const [category, setCategory] = useState<ExamCategory>(() => parseCategory(params.get('category')));
  const [subtopics, setSubtopics] = useState<string[]>(() => params.getAll('subtopic'));
  const [count, setCount] = useState(20);
  const [customCount, setCustomCount] = useState(false);
  const [duration, setDuration] = useState(30);
  const [customDuration, setCustomDuration] = useState(false);
  const [sourceMode, setSourceMode] = useState<SourceMode>(() => (params.getAll('pdf').length ? 'pdf' : 'all'));
  const [pdfs, setPdfs] = useState<number[]>(() => params.getAll('pdf').map(Number).filter(Number.isFinite));
  const [difficulties, setDifficulties] = useState<Difficulty[]>([]);
  const [distribution, setDistribution] = useState<Distribution>('proportional');
  const [manualCounts, setManualCounts] = useState<Record<Category, number>>({ TWK: 10, TIU: 10, TKP: 10 });
  const [shuffleOrder, setShuffleOrder] = useState(settings.shuffleQuestions);
  const [step, setStep] = useState<'config' | 'summary'>('config');
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const includeNeedsReview = settings.includeNeedsReview;

  const eligible = useMemo(() => questions.filter((q) => includeNeedsReview || !q.needsReview), [questions, includeNeedsReview]);
  const base = useMemo(() => eligible.filter((q) => category === 'MIXED' || q.category === category), [eligible, category]);

  const subtopicOptions = useMemo(() => {
    const m = new Map<string, { subtopic: string; category: Category; n: number }>();
    for (const q of base) {
      const e = m.get(q.subtopic) ?? { subtopic: q.subtopic, category: q.category, n: 0 };
      e.n++;
      m.set(q.subtopic, e);
    }
    return [...m.values()].sort((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category) || a.subtopic.localeCompare(b.subtopic, 'id'));
  }, [base]);

  const pdfOptions = useMemo(() => {
    const m = new Map<number, { pdf: number; title: string; n: number }>();
    for (const q of base) {
      const e = m.get(q.pdf) ?? { pdf: q.pdf, title: pdfSources.get(q.pdf)?.title ?? `PDF ${q.pdf}`, n: 0 };
      e.n++;
      m.set(q.pdf, e);
    }
    return [...m.values()].sort((a, b) => a.pdf - b.pdf);
  }, [base, pdfSources]);

  const hasDifficulty = useMemo(() => questions.some((q) => q.difficulty), [questions]);
  const validSubtopics = subtopics.filter((s) => subtopicOptions.some((o) => o.subtopic === s));
  const validPdfs = pdfs.filter((p) => pdfOptions.some((o) => o.pdf === p));

  const config: ExamConfig = {
    category,
    subtopics: validSubtopics,
    count,
    durationMin: duration,
    sourceMode,
    pdfs: validPdfs,
    difficulties: hasDifficulty ? difficulties : [],
    distribution,
    manualCounts,
    shuffle: shuffleOrder,
    includeNeedsReview,
  };

  const filterKey = [category, validSubtopics.join('|'), sourceMode, validPdfs.join(','), config.difficulties.join(','), includeNeedsReview].join('#');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const pool = useMemo(() => filterPool(questions, config, history), [questions, history, filterKey]);
  const available = pool.length;
  const availByCat = countByCategory(pool);
  const planned = plannedCounts(config, pool);
  const plannedTotal = planned.TIU + planned.TWK + planned.TKP;
  const requested = category === 'MIXED' && distribution === 'manual' ? CATEGORIES.reduce((s, c) => s + manualCounts[c], 0) : count;

  const validDuration = Number.isFinite(duration) && duration >= 1 && duration <= 600;
  const canStart = plannedTotal > 0 && validDuration && !(sourceMode === 'pdf' && validPdfs.length === 0);

  async function doStart() {
    setStarting(true);
    setError(null);
    try {
      const id = await startSession({ ...config, count: plannedTotal });
      if (!id) {
        setError('Tidak ada soal yang cocok dengan pengaturan ini.');
        return;
      }
      navigate(`/ujian/${id}`);
    } catch (e) {
      setError(`Gagal memuat data soal: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setStarting(false);
      setConfirmReplace(false);
    }
  }

  if (!ready) return <Spinner />;
  if (bank.status !== 'ready')
    return (
      <div className="fade-in">
        <PageHeader title="Mulai Latihan" />
        <EmptyBank />
      </div>
    );

  const sourceLabel = SOURCE_MODES.find((m) => m.value === sourceMode)?.label ?? '';

  if (step === 'summary') {
    const rows: [string, string][] = [
      ['Kategori', category === 'MIXED' ? 'Campuran (TWK + TIU + TKP)' : `${category} — ${CATEGORY_NAME[category]}`],
      ['Jumlah soal', `${plannedTotal} soal`],
    ];
    if (category === 'MIXED') rows.push(['Komposisi', CATEGORIES.filter((c) => planned[c]).map((c) => `${c}: ${planned[c]}`).join(' · ') || '–']);
    rows.push(['Durasi', `${duration} menit`]);
    rows.push(['Subtopik', validSubtopics.length ? validSubtopics.join(', ') : 'Semua subtopik']);
    rows.push(['Sumber soal', sourceMode === 'pdf' ? `${sourceLabel}: ${[...validPdfs].sort((a, b) => a - b).map((p) => `PDF ${p}`).join(', ')}` : sourceLabel]);
    if (hasDifficulty) rows.push(['Tingkat kesulitan', difficulties.length ? difficulties.join(', ') : 'Semua']);
    rows.push(['Urutan soal', shuffleOrder ? 'Diacak (opsi jawaban tetap)' : 'Sesuai urutan sumber']);
    rows.push(['Soal perlu ditinjau', includeNeedsReview ? 'Diikutkan' : 'Tidak diikutkan']);
    return (
      <div className="fade-in mx-auto max-w-2xl">
        <PageHeader title="Ringkasan Latihan" subtitle="Periksa kembali pengaturan sebelum memulai." />
        <div className="card divide-y divide-slate-100">
          {rows.map(([k, v]) => (
            <div key={k} className="flex flex-col gap-0.5 px-5 py-3 sm:flex-row sm:justify-between sm:gap-6">
              <span className="text-sm text-slate-500">{k}</span>
              <span className="text-sm font-semibold text-navy-900 sm:text-right">{v}</span>
            </div>
          ))}
        </div>
        <div className="mt-4 rounded-xl border border-navy-100 bg-navy-50 p-4 text-sm text-navy-800">
          <b>Aturan penilaian:</b> TWK & TIU benar = 5, salah/kosong = 0. TKP bernilai 1–5 sesuai opsi yang dipilih, kosong = 0. Waktu tetap berjalan walau halaman ditutup; ujian otomatis dikumpulkan saat waktu habis.
        </div>
        {error && <p className="mt-3 text-sm font-medium text-red-600">{error}</p>}
        <div className="mt-6 flex flex-wrap justify-between gap-3">
          <button className="btn-outline" onClick={() => setStep('config')}>
            <Icon name="left" className="h-4 w-4" /> Ubah pengaturan
          </button>
          <button className="btn-accent px-6 py-3 text-base" disabled={!canStart || starting} onClick={() => (activeSession ? setConfirmReplace(true) : void doStart())}>
            <Icon name="play" /> {starting ? 'Menyiapkan soal…' : 'Mulai Ujian'}
          </button>
        </div>
        <ConfirmModal
          open={confirmReplace}
          title="Ada ujian yang sedang berjalan"
          message="Memulai latihan baru akan mengumpulkan dan menilai ujian yang sedang berjalan saat ini. Lanjutkan?"
          confirmLabel="Kumpulkan & mulai baru"
          busy={starting}
          onConfirm={() => void doStart()}
          onCancel={() => setConfirmReplace(false)}
        />
      </div>
    );
  }

  return (
    <div className="fade-in">
      <PageHeader title="Mulai Latihan" subtitle="Atur paket latihan sesuai kebutuhan Anda." />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Section title="Kategori">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(['TWK', 'TIU', 'TKP', 'MIXED'] as ExamCategory[]).map((c) => {
                const on = category === c;
                const n = c === 'MIXED' ? eligible.length : eligible.filter((q) => q.category === c).length;
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      setCategory(c);
                      setSubtopics([]);
                      setPdfs([]);
                    }}
                    className={`rounded-xl border-2 p-3 text-left transition-colors ${on ? 'border-navy-800 bg-navy-800 text-white' : 'border-slate-200 bg-white hover:border-navy-300'}`}
                  >
                    <div className="flex items-center gap-2 font-bold">
                      {c !== 'MIXED' && <span className="h-2.5 w-2.5 rounded-full" style={{ background: CATEGORY_COLOR[c as Category] }} />}
                      {CATEGORY_LABEL[c]}
                    </div>
                    <div className={`text-xs ${on ? 'text-navy-100' : 'text-slate-500'}`}>{n} soal</div>
                  </button>
                );
              })}
            </div>
          </Section>

          <Section
            title="Subtopik"
            aside={
              <div className="flex gap-2 text-xs">
                <button className="font-semibold text-navy-600 hover:underline" onClick={() => setSubtopics(subtopicOptions.map((o) => o.subtopic))}>
                  Pilih semua
                </button>
                <span className="text-slate-300">|</span>
                <button className="font-semibold text-navy-600 hover:underline" onClick={() => setSubtopics([])}>
                  Kosongkan
                </button>
              </div>
            }
          >
            <p className="mb-3 text-xs text-slate-500">Tidak memilih apa pun = semua subtopik.</p>
            {subtopicOptions.length === 0 ? (
              <p className="text-sm text-slate-500">Tidak ada subtopik untuk kategori ini.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {subtopicOptions.map((o) => (
                  <button key={o.subtopic} type="button" className={validSubtopics.includes(o.subtopic) ? 'chip-on' : 'chip-off'} onClick={() => setSubtopics((s) => toggle(s, o.subtopic))}>
                    {category === 'MIXED' && <span className="h-2 w-2 rounded-full" style={{ background: CATEGORY_COLOR[o.category] }} />}
                    {o.subtopic}
                    <span className="opacity-60">{o.n}</span>
                  </button>
                ))}
              </div>
            )}
          </Section>

          <Section title="Sumber Soal">
            <div className="grid gap-2 sm:grid-cols-2">
              {SOURCE_MODES.map((m) => (
                <label key={m.value} className={`flex cursor-pointer gap-3 rounded-xl border-2 p-3 transition-colors ${sourceMode === m.value ? 'border-navy-800 bg-navy-50' : 'border-slate-200 hover:border-navy-300'}`}>
                  <input type="radio" name="source" className="mt-1 accent-navy-800" checked={sourceMode === m.value} onChange={() => setSourceMode(m.value)} />
                  <span>
                    <span className="block text-sm font-semibold text-navy-900">{m.label}</span>
                    <span className="block text-xs text-slate-500">{m.hint}</span>
                  </span>
                </label>
              ))}
            </div>
            {sourceMode === 'pdf' && (
              <div className="mt-4">
                <div className="mb-2 flex items-center justify-between text-sm">
                  <span className="font-semibold text-navy-800">Pilih paket PDF ({validPdfs.length} dipilih)</span>
                  <span className="flex gap-2 text-xs">
                    <button className="font-semibold text-navy-600 hover:underline" onClick={() => setPdfs(pdfOptions.map((p) => p.pdf))}>
                      Semua
                    </button>
                    <button className="font-semibold text-navy-600 hover:underline" onClick={() => setPdfs([])}>
                      Kosongkan
                    </button>
                  </span>
                </div>
                <div className="max-h-72 space-y-1 overflow-y-auto rounded-xl border border-slate-200 p-2">
                  {pdfOptions.map((p) => (
                    <label key={p.pdf} className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50">
                      <input type="checkbox" className="accent-navy-800" checked={validPdfs.includes(p.pdf)} onChange={() => setPdfs((s) => toggle(s, p.pdf))} />
                      <span className="w-16 shrink-0 font-semibold text-navy-800">PDF {p.pdf}</span>
                      <span className="min-w-0 flex-1 truncate text-slate-600" title={p.title}>
                        {p.title}
                      </span>
                      <span className="text-xs text-slate-400">{p.n}</span>
                    </label>
                  ))}
                </div>
                {validPdfs.length === 0 && <p className="mt-2 text-xs font-medium text-red-600">Pilih minimal satu PDF.</p>}
              </div>
            )}
          </Section>

          {hasDifficulty && (
            <Section title="Tingkat Kesulitan">
              <p className="mb-3 text-xs text-slate-500">Tidak memilih = semua soal (termasuk yang tanpa label kesulitan).</p>
              <div className="flex flex-wrap gap-2">
                {DIFFS.map((d) => (
                  <button key={d} type="button" className={`${difficulties.includes(d) ? 'chip-on' : 'chip-off'} capitalize`} onClick={() => setDifficulties((s) => toggle(s, d))}>
                    {d}
                  </button>
                ))}
              </div>
            </Section>
          )}
        </div>

        <div className="space-y-4">
          <Section title="Jumlah Soal" aside={<span className="badge bg-accent-100 text-navy-900">tersedia {available} soal</span>}>
            {category === 'MIXED' && (
              <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 text-sm font-semibold">
                {(['proportional', 'manual'] as Distribution[]).map((d) => (
                  <button key={d} className={`rounded-lg py-1.5 ${distribution === d ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-500'}`} onClick={() => setDistribution(d)}>
                    {d === 'proportional' ? 'Proporsional' : 'Atur sendiri'}
                  </button>
                ))}
              </div>
            )}
            {category === 'MIXED' && distribution === 'manual' ? (
              <div className="space-y-2">
                {CATEGORIES.map((c) => (
                  <label key={c} className="flex items-center gap-3 text-sm">
                    <span className="flex w-12 items-center gap-1.5 font-semibold">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: CATEGORY_COLOR[c] }} />
                      {c}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={availByCat[c]}
                      className="input"
                      value={manualCounts[c]}
                      onChange={(e) => setManualCounts((m) => ({ ...m, [c]: Math.max(0, Math.floor(Number(e.target.value) || 0)) }))}
                      aria-label={`Jumlah soal ${c}`}
                    />
                    <span className="w-20 text-right text-xs text-slate-500">maks {availByCat[c]}</span>
                  </label>
                ))}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-2">
                  {COUNT_PRESETS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`${!customCount && count === n ? 'chip-on' : 'chip-off'} justify-center`}
                      onClick={() => {
                        setCustomCount(false);
                        setCount(n);
                      }}
                    >
                      {n}
                    </button>
                  ))}
                  <button type="button" className={`${customCount ? 'chip-on' : 'chip-off'} justify-center`} onClick={() => setCustomCount(true)}>
                    Lainnya
                  </button>
                </div>
                {customCount && (
                  <input
                    type="number"
                    min={1}
                    max={available || undefined}
                    className="input mt-3"
                    value={count}
                    onChange={(e) => setCount(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
                    aria-label="Jumlah soal kustom"
                  />
                )}
              </>
            )}
            {category === 'MIXED' && (
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                {CATEGORIES.map((c) => (
                  <span key={c} className="badge bg-slate-100 text-slate-700">
                    {c}: {planned[c]}
                  </span>
                ))}
              </div>
            )}
            <p className={`mt-3 text-sm ${plannedTotal === 0 ? 'font-semibold text-red-600' : 'text-slate-600'}`}>
              {plannedTotal === 0
                ? 'Tidak ada soal yang cocok dengan filter ini.'
                : requested > plannedTotal
                  ? `Dibatasi menjadi ${plannedTotal} soal (sesuai ketersediaan).`
                  : `Akan diujikan ${plannedTotal} soal.`}
            </p>
          </Section>

          <Section title="Durasi">
            <div className="grid grid-cols-3 gap-2">
              {DURATION_PRESETS.map((n) => (
                <button
                  key={n}
                  type="button"
                  className={`${!customDuration && duration === n ? 'chip-on' : 'chip-off'} justify-center`}
                  onClick={() => {
                    setCustomDuration(false);
                    setDuration(n);
                  }}
                >
                  {n} mnt
                </button>
              ))}
            </div>
            <button type="button" className={`${customDuration ? 'chip-on' : 'chip-off'} mt-2 w-full justify-center`} onClick={() => setCustomDuration(true)}>
              Durasi lain
            </button>
            {customDuration && (
              <div className="mt-3 flex items-center gap-2">
                <input type="number" min={1} max={600} className="input" value={duration} onChange={(e) => setDuration(Math.floor(Number(e.target.value) || 0))} aria-label="Durasi kustom (menit)" />
                <span className="text-sm text-slate-500">menit</span>
              </div>
            )}
            {!validDuration && <p className="mt-2 text-xs font-medium text-red-600">Durasi harus 1–600 menit.</p>}
          </Section>

          <Section title="Opsi">
            <label className="flex cursor-pointer items-start gap-3 text-sm">
              <input type="checkbox" className="mt-0.5 accent-navy-800" checked={shuffleOrder} onChange={(e) => setShuffleOrder(e.target.checked)} />
              <span>
                <span className="font-semibold text-navy-900">Acak urutan soal</span>
                <span className="block text-xs text-slate-500">Urutan opsi A–E tidak pernah diacak.</span>
              </span>
            </label>
            {!includeNeedsReview && <p className="mt-3 text-xs text-slate-500">Soal bertanda “perlu ditinjau” tidak diikutkan (ubah di Pengaturan).</p>}
          </Section>

          <button className="btn-accent w-full py-3 text-base" disabled={!canStart} onClick={() => setStep('summary')}>
            Lanjut ke Ringkasan <Icon name="right" className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
