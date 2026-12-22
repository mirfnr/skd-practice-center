import { useRef, useState } from 'react';
import { useAppData } from '../state/AppData';
import { ConfirmModal } from '../components/Modal';
import { Icon, PageHeader, Spinner } from '../components/ui';

function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4">
      <span>
        <span className="block text-sm font-semibold text-navy-900">{label}</span>
        {hint && <span className="block text-xs text-slate-500">{hint}</span>}
      </span>
      <span className="relative mt-0.5 inline-flex shrink-0">
        <input type="checkbox" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="h-6 w-11 rounded-full bg-slate-300 transition-colors peer-checked:bg-navy-800 peer-focus-visible:outline-2 peer-focus-visible:outline-accent-400" />
        <span className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
      </span>
    </label>
  );
}

export default function Pengaturan() {
  const { ready, settings, updateSettings, exportData, importData, resetAll, questions, sessions } = useAppData();
  const [confirmReset, setConfirmReset] = useState(false);
  const [pendingImport, setPendingImport] = useState<unknown>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [warn, setWarn] = useState(String(settings.warnMinutes));
  const [crit, setCrit] = useState(String(settings.criticalMinutes));

  if (!ready) return <Spinner />;
  const reviewCount = questions.filter((q) => q.needsReview).length;

  function saveThresholds() {
    const w = Number(warn);
    const c = Number(crit);
    if (!Number.isFinite(w) || !Number.isFinite(c) || w <= 0 || c <= 0) {
      setMessage({ kind: 'error', text: 'Ambang peringatan harus berupa angka lebih dari 0.' });
      return;
    }
    if (c >= w) {
      setMessage({ kind: 'error', text: 'Peringatan kritis harus lebih kecil dari peringatan pertama.' });
      return;
    }
    void updateSettings({ warnMinutes: w, criticalMinutes: c });
    setMessage({ kind: 'ok', text: 'Ambang peringatan disimpan.' });
  }

  async function doExport() {
    const data = await exportData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `skd-progress-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setMessage({ kind: 'ok', text: `Progres diekspor (${data.exam_sessions.length} sesi).` });
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      setPendingImport(JSON.parse(await f.text()));
    } catch {
      setMessage({ kind: 'error', text: 'File tidak dapat dibaca sebagai JSON.' });
    }
  }

  async function confirmImport() {
    const data = pendingImport;
    setPendingImport(null);
    try {
      await importData(data);
      setMessage({ kind: 'ok', text: 'Progres berhasil diimpor.' });
    } catch (err) {
      setMessage({ kind: 'error', text: err instanceof Error ? err.message : 'Impor gagal.' });
    }
  }

  return (
    <div className="fade-in mx-auto max-w-3xl space-y-4">
      <PageHeader title="Pengaturan" />

      {message && (
        <div className={`flex items-center justify-between rounded-xl px-4 py-3 text-sm font-medium ${message.kind === 'ok' ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`} role="status">
          {message.text}
          <button onClick={() => setMessage(null)} aria-label="Tutup pesan">
            <Icon name="close" className="h-4 w-4" />
          </button>
        </div>
      )}

      <section className="card space-y-5 p-5">
        <h2 className="font-bold text-navy-900">Ujian</h2>
        <Toggle
          checked={settings.includeNeedsReview}
          onChange={(v) => void updateSettings({ includeNeedsReview: v })}
          label="Ikutkan soal yang perlu ditinjau"
          hint={`${reviewCount} soal ditandai “perlu ditinjau” karena hasil ekstraksi belum pasti. Secara bawaan tidak diujikan.`}
        />
        <Toggle checked={settings.shuffleQuestions} onChange={(v) => void updateSettings({ shuffleQuestions: v })} label="Acak urutan soal (bawaan)" hint="Urutan opsi A–E tidak pernah diacak." />
        <div>
          <div className="text-sm font-semibold text-navy-900">Ambang peringatan waktu</div>
          <div className="mt-2 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <label className="text-xs text-slate-600">
              Peringatan pertama (menit tersisa)
              <input type="number" min={1} step={1} className="input mt-1" value={warn} onChange={(e) => setWarn(e.target.value)} />
            </label>
            <label className="text-xs text-slate-600">
              Peringatan kritis (menit tersisa)
              <input type="number" min={0.5} step={0.5} className="input mt-1" value={crit} onChange={(e) => setCrit(e.target.value)} />
            </label>
            <button className="btn-primary" onClick={saveThresholds}>
              Simpan
            </button>
          </div>
        </div>
      </section>

      <section className="card space-y-4 p-5">
        <h2 className="font-bold text-navy-900">Data Progres</h2>
        <p className="text-sm text-slate-500">Progres ({sessions.length} sesi) tersimpan di browser perangkat ini. Ekspor untuk cadangan atau memindahkan ke perangkat lain.</p>
        <div className="flex flex-wrap gap-2">
          <button className="btn-outline" onClick={() => void doExport()}>
            <Icon name="download" className="h-4 w-4" /> Ekspor progres (JSON)
          </button>
          <button className="btn-outline" onClick={() => fileRef.current?.click()}>
            <Icon name="upload" className="h-4 w-4" /> Impor progres
          </button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => void onFile(e)} />
        </div>
      </section>

      <section className="card space-y-3 border-red-200 p-5">
        <h2 className="font-bold text-red-700">Zona Berbahaya</h2>
        <p className="text-sm text-slate-500">Menghapus seluruh riwayat, jawaban, statistik, dan pengaturan. Bank soal tidak terpengaruh.</p>
        <button className="btn-danger" onClick={() => setConfirmReset(true)}>
          <Icon name="trash" className="h-4 w-4" /> Reset semua data
        </button>
      </section>

      <ConfirmModal
        open={confirmReset}
        title="Reset semua data?"
        message="Seluruh riwayat latihan, jawaban, statistik, dan pengaturan akan dihapus permanen. Tindakan ini tidak dapat dibatalkan. Ekspor progres terlebih dahulu jika ingin menyimpan cadangan."
        confirmLabel="Ya, hapus semua"
        danger
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          setConfirmReset(false);
          void resetAll().then(() => {
            setWarn('5');
            setCrit('1');
            setMessage({ kind: 'ok', text: 'Semua data telah direset.' });
          });
        }}
      />
      <ConfirmModal
        open={pendingImport !== null}
        title="Impor progres?"
        message="Data progres saat ini akan diganti dengan isi file yang diimpor."
        confirmLabel="Impor & ganti"
        onCancel={() => setPendingImport(null)}
        onConfirm={() => void confirmImport()}
      />
    </div>
  );
}
