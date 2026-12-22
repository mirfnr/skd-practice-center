import { useState } from 'react';
import { Link } from 'react-router';
import { useAppData } from '../state/AppData';
import { ConfirmModal } from '../components/Modal';
import { CategoryBadge, Icon, PageHeader, Spinner } from '../components/ui';
import { CATEGORIES } from '../types';
import type { ExamSession } from '../types';
import { accuracy, overall } from '../lib/scoring';
import { completedSessions, fmtNum, formatDate, pct } from '../lib/stats';
import { formatDuration, timeUsedMs } from '../lib/timer';

function tiuTwkAccuracy(s: ExamSession): number | null {
  const cs = s.category_scores ?? {};
  let correct = 0;
  let total = 0;
  for (const c of CATEGORIES) {
    if (c === 'TKP' || !cs[c]) continue;
    correct += cs[c]!.correct;
    total += cs[c]!.total;
  }
  return total ? accuracy({ correct, total }) : null;
}

export default function Riwayat() {
  const { ready, sessions, activeSession, deleteSession } = useAppData();
  const [toDelete, setToDelete] = useState<ExamSession | null>(null);
  if (!ready) return <Spinner />;
  const done = completedSessions(sessions);

  return (
    <div className="fade-in">
      <PageHeader title="Riwayat" subtitle={`${done.length} sesi selesai`} />

      {activeSession && (
        <div className="card mb-4 flex flex-wrap items-center justify-between gap-3 border-accent-300 bg-accent-50 p-4">
          <div className="text-sm">
            <b className="text-navy-900">Sedang berjalan:</b> <CategoryBadge category={activeSession.category} /> {activeSession.total_questions} soal · dimulai {formatDate(activeSession.start_time)}
          </div>
          <Link to={`/ujian/${activeSession.id}`} className="btn-primary">
            Lanjutkan
          </Link>
        </div>
      )}

      {done.length === 0 ? (
        <div className="card p-10 text-center">
          <p className="text-sm text-slate-500">Belum ada riwayat latihan.</p>
          <Link to="/latihan" className="btn-accent mt-4">
            <Icon name="play" className="h-4 w-4" /> Mulai Latihan
          </Link>
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-slate-100 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Tanggal</th>
                <th className="px-4 py-3 font-semibold">Kategori</th>
                <th className="px-4 py-3 text-right font-semibold">Soal</th>
                <th className="px-4 py-3 text-right font-semibold">Durasi</th>
                <th className="px-4 py-3 text-right font-semibold">Skor</th>
                <th className="px-4 py-3 text-right font-semibold">Akurasi</th>
                <th className="px-4 py-3 text-right font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {done.map((s) => {
                const acc = tiuTwkAccuracy(s);
                const o = overall(s.category_scores ?? {});
                return (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 whitespace-nowrap">{formatDate(s.submitted_at ?? s.end_time)}</td>
                    <td className="px-4 py-3">
                      <CategoryBadge category={s.category} />
                      {s.auto_submitted && <span className="ml-1.5 text-xs text-red-600">waktu habis</span>}
                    </td>
                    <td className="px-4 py-3 text-right">{s.total_questions}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {formatDuration(timeUsedMs(s.start_time, s.end_time, s.submitted_at, s.end_time))}
                      <span className="text-xs text-slate-400"> / {s.duration} mnt</span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <b className="text-navy-900">
                        {s.total_score}/{s.max_score}
                      </b>
                      <span className="block text-xs text-slate-500">{fmtNum(pct(s.total_score, s.max_score), 1)}%</span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {acc !== null ? `${fmtNum(acc, 1)}%` : <span title="TKP tidak memiliki benar/salah">{o.correct} optimal</span>}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <Link to={`/hasil/${s.id}`} className="font-semibold text-navy-600 hover:underline">
                        Hasil
                      </Link>
                      <span className="mx-1.5 text-slate-300">|</span>
                      <Link to={`/pembahasan/${s.id}`} className="font-semibold text-navy-600 hover:underline">
                        Pembahasan
                      </Link>
                      <button className="ml-3 rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" onClick={() => setToDelete(s)} aria-label="Hapus sesi">
                        <Icon name="trash" className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmModal
        open={!!toDelete}
        title="Hapus sesi ini?"
        message={toDelete ? `Sesi ${formatDate(toDelete.submitted_at ?? toDelete.end_time)} beserta jawabannya akan dihapus permanen dan tidak lagi dihitung di statistik.` : ''}
        confirmLabel="Hapus"
        danger
        onCancel={() => setToDelete(null)}
        onConfirm={() => {
          if (toDelete) void deleteSession(toDelete.id);
          setToDelete(null);
        }}
      />
    </div>
  );
}
