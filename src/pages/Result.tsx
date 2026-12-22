import { useMemo } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { useAppData } from '../state/AppData';
import { CategoryBadge, Icon, PageHeader, ProgressBar, Spinner, StatCard } from '../components/ui';
import { OutcomeBars, PercentBars, TkpDistribution } from '../components/charts';
import { CATEGORIES } from '../types';
import { accuracy, completion, overall } from '../lib/scoring';
import { CATEGORY_COLOR, CATEGORY_NAME, fmtNum, formatDate, pct, subtopicStats } from '../lib/stats';
import { formatDuration, timeUsedMs } from '../lib/timer';

export default function Result() {
  const { id = '' } = useParams();
  const { ready, sessions, answers, questionsById } = useAppData();
  const session = sessions.find((s) => s.id === id);
  const own = useMemo(() => answers.filter((a) => a.session_id === id), [answers, id]);
  const subs = useMemo(() => (session ? subtopicStats([session], own, questionsById) : []), [session, own, questionsById]);

  if (!ready) return <Spinner />;
  if (!session)
    return (
      <div className="card p-8 text-center">
        <h1 className="text-lg font-bold text-navy-900">Hasil tidak ditemukan</h1>
        <Link to="/riwayat" className="btn-primary mt-4">
          Ke Riwayat
        </Link>
      </div>
    );
  if (session.status !== 'completed') return <Navigate to={`/ujian/${session.id}`} replace />;

  const cs = session.category_scores ?? {};
  const o = overall(cs);
  const cats = CATEGORIES.filter((c) => cs[c]);
  const scored = cats.filter((c) => c !== 'TKP');
  const tiuTwk = scored.reduce((acc, c) => ({ correct: acc.correct + cs[c]!.correct, total: acc.total + cs[c]!.total }), { correct: 0, total: 0 });
  const used = timeUsedMs(session.start_time, session.end_time, session.submitted_at, Date.now());
  const totalPct = pct(session.total_score, session.max_score);
  const best = subs.length ? [...subs].sort((a, b) => b.pct - a.pct).slice(0, 3) : [];
  const weakest = subs.length ? subs.slice(0, 3) : [];

  return (
    <div className="fade-in space-y-6">
      <PageHeader
        title="Hasil Latihan"
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <CategoryBadge category={session.category} /> {formatDate(session.submitted_at ?? session.end_time)}
            {session.auto_submitted && <span className="badge bg-red-100 text-red-700">Dikumpulkan otomatis (waktu habis)</span>}
          </span>
        }
        actions={
          <>
            <Link to={`/pembahasan/${session.id}`} className="btn-primary">
              <Icon name="eye" className="h-4 w-4" /> Lihat Pembahasan
            </Link>
            <Link to="/" className="btn-outline">
              Kembali ke Dashboard
            </Link>
          </>
        }
      />

      <section className="grid gap-4 lg:grid-cols-3">
        <div className="relative overflow-hidden rounded-2xl bg-navy-800 p-6 text-white">
          <div className="absolute -right-8 -top-8 h-32 w-32 rounded-full bg-accent-400/20" />
          <div className="text-sm font-semibold text-navy-200">Skor Total</div>
          <div className="mt-2 text-5xl font-extrabold tracking-tight">
            {session.total_score}
            <span className="text-2xl font-bold text-navy-300">/{session.max_score}</span>
          </div>
          <div className="mt-3 flex items-center gap-3">
            <div className="flex-1">
              <div className="h-2 overflow-hidden rounded-full bg-white/15">
                <div className="h-full rounded-full bg-accent-400" style={{ width: `${totalPct}%` }} />
              </div>
            </div>
            <span className="text-sm font-bold text-accent-300">{fmtNum(totalPct, 1)}%</span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:col-span-2 lg:grid-cols-4">
          <StatCard label="Benar / optimal" value={o.correct} accent="#15803d" hint={`dari ${o.total} soal`} />
          <StatCard label={cats.length === 1 && cats[0] === 'TKP' ? 'Tidak optimal' : 'Salah'} value={o.wrong} accent="#dc2626" hint={cs.TKP && cats.length > 1 ? 'termasuk TKP skor < 5' : cs.TKP ? 'skor TKP < 5' : undefined} />
          <StatCard label="Tidak dijawab" value={o.blank} accent="#94a3b8" />
          <StatCard label="Waktu" value={<span className="text-lg sm:text-xl">{formatDuration(used)}</span>} hint={`dari ${session.duration} menit`} />
          <StatCard label="Penyelesaian" value={`${fmtNum(completion(o), 0)}%`} hint={`${o.answered}/${o.total} dijawab`} />
          {scored.length > 0 && <StatCard label="Akurasi TIU/TWK" value={`${fmtNum(accuracy(tiuTwk), 1)}%`} hint={`${tiuTwk.correct}/${tiuTwk.total} benar`} />}
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {cats.map((c) => {
          const s = cs[c]!;
          return (
            <div key={c} className="card p-5">
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2 font-bold text-navy-900">
                    <span className="h-3 w-3 rounded-full" style={{ background: CATEGORY_COLOR[c] }} />
                    {c}
                  </div>
                  <div className="text-xs text-slate-500">{CATEGORY_NAME[c]}</div>
                </div>
                <div className="text-right">
                  <div className="text-2xl font-extrabold text-navy-900">
                    {s.score}
                    <span className="text-sm font-semibold text-slate-400">/{s.maxScore}</span>
                  </div>
                  <div className="text-xs text-slate-500">{fmtNum(pct(s.score, s.maxScore), 1)}%</div>
                </div>
              </div>
              <div className="mt-3">
                <ProgressBar value={pct(s.score, s.maxScore)} color={CATEGORY_COLOR[c]} />
              </div>
              <dl className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-lg bg-emerald-50 p-2">
                  <dt className="text-emerald-700">{c === 'TKP' ? 'Optimal (5)' : 'Benar'}</dt>
                  <dd className="text-lg font-bold text-emerald-800">{s.correct}</dd>
                </div>
                <div className="rounded-lg bg-red-50 p-2">
                  <dt className="text-red-700">{c === 'TKP' ? 'Skor < 5' : 'Salah'}</dt>
                  <dd className="text-lg font-bold text-red-800">{s.wrong}</dd>
                </div>
                <div className="rounded-lg bg-slate-100 p-2">
                  <dt className="text-slate-600">Kosong</dt>
                  <dd className="text-lg font-bold text-slate-800">{s.blank}</dd>
                </div>
              </dl>
              <p className="mt-3 text-xs text-slate-500">
                {c === 'TKP'
                  ? `Rata-rata skor per soal dijawab: ${s.answered ? fmtNum(s.score / s.answered, 2) : '–'}`
                  : `Akurasi: ${fmtNum(accuracy(s), 1)}% · Penyelesaian ${fmtNum(completion(s), 0)}%`}
              </p>
            </div>
          );
        })}
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="mb-2 font-bold text-navy-900">Skor per Kategori (% dari maksimal)</h2>
          <PercentBars data={cats.map((c) => ({ name: c, value: pct(cs[c]!.score, cs[c]!.maxScore), color: CATEGORY_COLOR[c], detail: `${cs[c]!.score}/${cs[c]!.maxScore}` }))} />
        </div>
        <div className="card p-5">
          <h2 className="mb-2 font-bold text-navy-900">Komposisi Jawaban</h2>
          <OutcomeBars data={cats.map((c) => ({ name: c, correct: cs[c]!.correct, wrong: cs[c]!.wrong, blank: cs[c]!.blank }))} />
        </div>
        {cs.TKP?.tkpDistribution && (
          <div className="card p-5">
            <h2 className="mb-2 font-bold text-navy-900">Distribusi Skor TKP</h2>
            <TkpDistribution dist={cs.TKP.tkpDistribution} />
          </div>
        )}
        <div className="card p-5">
          <h2 className="mb-3 font-bold text-navy-900">Subtopik</h2>
          {subs.length === 0 ? (
            <p className="text-sm text-slate-500">Data subtopik tidak tersedia.</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <div className="mb-2 text-xs font-bold uppercase tracking-wide text-emerald-700">Terbaik</div>
                <ul className="space-y-2">
                  {best.map((s) => (
                    <li key={s.key} className="text-sm">
                      <div className="flex justify-between gap-2">
                        <span className="truncate font-medium">{s.subtopic}</span>
                        <b>{fmtNum(s.pct, 0)}%</b>
                      </div>
                      <ProgressBar value={s.pct} color="#15803d" />
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <div className="mb-2 text-xs font-bold uppercase tracking-wide text-red-700">Perlu ditingkatkan</div>
                <ul className="space-y-2">
                  {weakest.map((s) => (
                    <li key={s.key} className="text-sm">
                      <div className="flex justify-between gap-2">
                        <span className="truncate font-medium">{s.subtopic}</span>
                        <b>{fmtNum(s.pct, 0)}%</b>
                      </div>
                      <ProgressBar value={s.pct} color="#dc2626" />
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
          {subs.length > 0 && (
            <table className="mt-5 w-full text-left text-xs">
              <thead className="text-slate-500">
                <tr>
                  <th className="py-1 font-semibold">Subtopik</th>
                  <th className="py-1 text-right font-semibold">Soal</th>
                  <th className="py-1 text-right font-semibold">Skor</th>
                  <th className="py-1 text-right font-semibold">%</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subs.map((s) => (
                  <tr key={s.key}>
                    <td className="py-1.5">
                      <span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: CATEGORY_COLOR[s.category] }} />
                      {s.subtopic}
                    </td>
                    <td className="py-1.5 text-right">{s.attempts}</td>
                    <td className="py-1.5 text-right">
                      {s.score}/{s.max}
                    </td>
                    <td className="py-1.5 text-right font-semibold">{fmtNum(s.pct, 0)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <div className="flex flex-wrap justify-center gap-3">
        <Link to={`/pembahasan/${session.id}`} className="btn-primary px-6 py-3">
          Lihat Pembahasan
        </Link>
        <Link to="/latihan" className="btn-accent px-6 py-3">
          Latihan Lagi
        </Link>
        <Link to="/" className="btn-outline px-6 py-3">
          Kembali ke Dashboard
        </Link>
      </div>
    </div>
  );
}
