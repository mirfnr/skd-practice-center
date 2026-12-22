import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useAppData } from '../state/AppData';
import { PercentBars, ScoreLine } from '../components/charts';
import { PageHeader, ProgressBar, Spinner, StatCard } from '../components/ui';
import { CATEGORIES } from '../types';
import { CATEGORY_COLOR, CATEGORY_LABEL, CATEGORY_NAME, completedSessions, fmtNum, pct, subtopicStats } from '../lib/stats';

export default function Statistik() {
  const { ready, sessions, answers, questionsById, stats } = useAppData();
  const [showTable, setShowTable] = useState(false);
  const done = useMemo(() => completedSessions(sessions).slice().reverse(), [sessions]);
  const subs = useMemo(() => subtopicStats(sessions, answers, questionsById), [sessions, answers, questionsById]);

  if (!ready) return <Spinner />;
  if (!done.length)
    return (
      <div className="fade-in">
        <PageHeader title="Statistik" />
        <div className="card p-10 text-center">
          <p className="text-sm text-slate-500">Statistik akan muncul setelah Anda menyelesaikan latihan pertama.</p>
          <Link to="/latihan" className="btn-accent mt-4">
            Mulai Latihan
          </Link>
        </div>
      </div>
    );

  const timeline = done.map((s, i) => ({
    label: `#${i + 1}`,
    value: pct(s.total_score, s.max_score),
    detail: `${CATEGORY_LABEL[s.category]} · ${s.total_score}/${s.max_score} · ${new Date(s.submitted_at ?? s.end_time).toLocaleDateString('id-ID')}`,
  }));
  const weakest = subs.slice(0, 12);

  return (
    <div className="fade-in space-y-6">
      <PageHeader title="Statistik" subtitle="Perkembangan dan performa Anda di semua sesi yang telah selesai." />

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Sesi selesai" value={stats.total_sessions} />
        <StatCard label="Rata-rata skor" value={`${fmtNum(stats.average_score, 1)}%`} hint="% dari skor maksimal" />
        <StatCard label="Skor terbaik" value={`${fmtNum(stats.best_score, 1)}%`} />
        <StatCard label="Soal dikerjakan" value={fmtNum(answers.filter((a) => a.selected_answer && done.some((s) => s.id === a.session_id)).length)} hint="jawaban terisi" />
      </section>

      <section className="card p-5">
        <h2 className="mb-2 font-bold text-navy-900">Skor dari Waktu ke Waktu (% dari maksimal)</h2>
        <ScoreLine data={timeline} />
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {CATEGORIES.map((c) => {
          const p = stats.category_performance[c];
          return (
            <div key={c} className="card p-5">
              <div className="flex items-center gap-2 font-bold text-navy-900">
                <span className="h-3 w-3 rounded-full" style={{ background: CATEGORY_COLOR[c] }} /> {c}
              </div>
              <div className="text-xs text-slate-500">{CATEGORY_NAME[c]}</div>
              {p ? (
                <>
                  <div className="mt-3 text-3xl font-extrabold text-navy-900">{fmtNum(pct(p.score, p.maxScore), 1)}%</div>
                  <div className="mt-2">
                    <ProgressBar value={pct(p.score, p.maxScore)} color={CATEGORY_COLOR[c]} />
                  </div>
                  <dl className="mt-3 space-y-1 text-xs text-slate-600">
                    <div className="flex justify-between">
                      <dt>Sesi</dt>
                      <dd className="font-semibold">{p.sessions}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Soal</dt>
                      <dd className="font-semibold">{p.questions}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>{c === 'TKP' ? 'Jawaban optimal' : 'Akurasi'}</dt>
                      <dd className="font-semibold">{c === 'TKP' ? `${p.correct}` : `${fmtNum(p.questions ? (p.correct / p.questions) * 100 : 0, 1)}%`}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Total skor</dt>
                      <dd className="font-semibold">
                        {p.score}/{p.maxScore}
                      </dd>
                    </div>
                  </dl>
                </>
              ) : (
                <p className="mt-3 text-sm text-slate-400">Belum ada data.</p>
              )}
            </div>
          );
        })}
      </section>

      <section className="card p-5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-navy-900">Performa per Subtopik (terlemah dahulu)</h2>
          <button className="btn-outline px-3 py-1.5 text-xs" onClick={() => setShowTable((s) => !s)}>
            {showTable ? 'Tampilkan grafik' : 'Tampilkan tabel'}
          </button>
        </div>
        <p className="mb-3 text-xs text-slate-500">TIU/TWK: persentase benar. TKP: skor rata-rata terhadap skor maksimal (5).</p>
        {subs.length === 0 ? (
          <p className="text-sm text-slate-500">Belum ada data subtopik.</p>
        ) : showTable ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-2 pr-2">Subtopik</th>
                  <th className="py-2 pr-2">Kategori</th>
                  <th className="py-2 pr-2 text-right">Dijawab</th>
                  <th className="py-2 pr-2 text-right">Benar/optimal</th>
                  <th className="py-2 pr-2 text-right">Skor</th>
                  <th className="py-2 pr-2 text-right">%</th>
                  <th className="py-2 text-right" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subs.map((s) => (
                  <tr key={s.key}>
                    <td className="py-2 pr-2 font-medium">{s.subtopic}</td>
                    <td className="py-2 pr-2">{s.category}</td>
                    <td className="py-2 pr-2 text-right">{s.attempts}</td>
                    <td className="py-2 pr-2 text-right">{s.correct}</td>
                    <td className="py-2 pr-2 text-right">
                      {s.score}/{s.max}
                    </td>
                    <td className="py-2 pr-2 text-right font-semibold">{fmtNum(s.pct, 1)}%</td>
                    <td className="py-2 text-right">
                      <Link to={`/latihan?category=${s.category}&subtopic=${encodeURIComponent(s.subtopic)}`} className="text-xs font-semibold text-navy-600 hover:underline">
                        Latihan
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <PercentBars
            layout="vertical"
            height={Math.max(160, weakest.length * 34 + 30)}
            data={weakest.map((s) => ({ name: s.subtopic, value: s.pct, color: CATEGORY_COLOR[s.category], detail: `${s.category} · ${s.correct}/${s.attempts} benar/optimal · skor ${s.score}/${s.max}` }))}
          />
        )}
        {!showTable && subs.length > weakest.length && <p className="mt-2 text-xs text-slate-500">Menampilkan {weakest.length} subtopik terlemah. Buka tabel untuk melihat semua.</p>}
        {!showTable && subs.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-600">
            {CATEGORIES.map((c) => (
              <span key={c} className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: CATEGORY_COLOR[c] }} /> {c}
              </span>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
