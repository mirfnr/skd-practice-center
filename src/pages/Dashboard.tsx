import { Link } from 'react-router';
import { useAppData } from '../state/AppData';
import { CategoryBadge, Icon, StatCard } from '../components/ui';
import { EmptyBank } from '../components/Layout';
import { CATEGORIES } from '../types';
import { CATEGORY_COLOR, CATEGORY_NAME, completedSessions, fmtNum, formatDate, pct } from '../lib/stats';

export default function Dashboard() {
  const { bank, questions, stats, sessions, settings } = useAppData();
  const counts = { TIU: 0, TWK: 0, TKP: 0 };
  let review = 0;
  for (const q of questions) {
    counts[q.category]++;
    if (q.needsReview) review++;
  }
  const recent = completedSessions(sessions).slice(0, 5);
  const hasBank = bank.status === 'ready';

  return (
    <div className="fade-in space-y-6">
      <section className="relative overflow-hidden rounded-3xl bg-navy-800 p-6 text-white sm:p-8">
        <div className="absolute -right-10 -top-10 h-48 w-48 rounded-full bg-accent-400/15" />
        <div className="absolute -bottom-16 right-24 h-40 w-40 rounded-full bg-white/5" />
        <div className="relative">
          <p className="text-sm font-semibold uppercase tracking-wider text-accent-300">Seleksi Kompetensi Dasar · CAT</p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">SKD Practice Center</h1>
          <p className="mt-2 max-w-xl text-sm text-navy-100 sm:text-base">Latihan TWK, TIU, dan TKP dengan simulasi CAT: timer, penandaan ragu-ragu, penilaian otomatis, dan pembahasan lengkap.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link to="/latihan" className="btn-accent px-6 py-3 text-base">
              <Icon name="play" /> Mulai Latihan
            </Link>
            <Link to="/bank-soal" className="btn border border-white/25 text-white hover:bg-white/10">
              Jelajahi Bank Soal
            </Link>
          </div>
        </div>
      </section>

      {!hasBank && bank.status !== 'loading' ? (
        <EmptyBank compact />
      ) : (
        <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <StatCard label="Total Soal" value={fmtNum(questions.length)} hint={review ? `${review} perlu ditinjau${settings.includeNeedsReview ? '' : ' (tidak diujikan)'}` : 'Siap diujikan'} />
          {CATEGORIES.map((c) => (
            <StatCard key={c} label={c} value={fmtNum(counts[c])} hint={CATEGORY_NAME[c]} accent={CATEGORY_COLOR[c]} />
          ))}
        </section>
      )}

      <section className="grid gap-4 lg:grid-cols-3">
        <div className="card p-5 lg:col-span-1">
          <h2 className="font-bold text-navy-900">Statistik Anda</h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <dt className="text-slate-500">Sesi selesai</dt>
              <dd className="text-lg font-bold text-navy-900">{stats.total_sessions}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-500">Rata-rata skor</dt>
              <dd className="text-lg font-bold text-navy-900">{stats.total_sessions ? `${fmtNum(stats.average_score, 1)}%` : '–'}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-500">Skor terbaik</dt>
              <dd className="text-lg font-bold text-navy-900">{stats.total_sessions ? `${fmtNum(stats.best_score, 1)}%` : '–'}</dd>
            </div>
          </dl>
          <p className="mt-4 text-xs text-slate-400">Skor dihitung sebagai persentase dari skor maksimal sesi.</p>
          <Link to="/statistik" className="btn-outline mt-4 w-full">
            Lihat statistik lengkap
          </Link>
        </div>

        <div className="card p-5 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-navy-900">Riwayat Terbaru</h2>
            <Link to="/riwayat" className="text-sm font-semibold text-navy-600 hover:text-navy-800">
              Semua riwayat →
            </Link>
          </div>
          {recent.length === 0 ? (
            <p className="mt-6 rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">Belum ada sesi latihan. Mulai latihan pertama Anda!</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {recent.map((s) => {
                const p = pct(s.total_score, s.max_score);
                return (
                  <li key={s.id}>
                    <Link to={`/hasil/${s.id}`} className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-3 hover:bg-slate-50">
                      <div className="flex min-w-0 items-center gap-3">
                        <CategoryBadge category={s.category} />
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-slate-800">{s.total_questions} soal</div>
                          <div className="text-xs text-slate-500">{formatDate(s.submitted_at ?? s.start_time)}</div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-bold text-navy-900">
                          {s.total_score}/{s.max_score}
                        </div>
                        <div className="text-xs text-slate-500">{fmtNum(p, 1)}%</div>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
