# SKD Practice Center

Latihan SKD CPNS (TWK/TIU/TKP) dengan simulasi CAT. Vite + React + TypeScript + Tailwind + react-router + recharts.

## Menjalankan

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # vitest (unit test logika)
npm run build    # build produksi ke dist/
```

## Sumber soal & atribusi

Seluruh soal, kunci jawaban, skor TKP, dan pembahasan berasal dari **Koleksi PDF Gratis JadiASN (@dibimbingadit)**.
Hak cipta konten soal tetap milik JadiASN. Repo ini hanya berisi hasil ekstraksi untuk latihan pribadi;
tidak ada soal yang dibuat atau diubah oleh aplikasi.

Semua soal disimpan sebagai **teks hasil ekstraksi** (bukan potongan PDF). Struktur soal dipertahankan dengan markup
ringan yang dirender aplikasi (`src/lib/richtext.ts`):

- tabel → tabel pipa (`| 9 | 8 | 51 |`), sel `x`/`?` disorot
- pecahan → `{{frac:715 × 24|31}}`, pangkat → `x^{2}`, penekanan → `**kata**`
- Figural (270 soal) → teks + gambar PNG kecil hasil potongan figur saja (`public/data/img/`, ±15 MB),
  karena soal gambar memang tidak bisa diubah menjadi teks.

## Deploy

Situs: https://mirfnr.github.io/skd-practice-center/ — dibangun dan dideploy otomatis oleh
`.github/workflows/deploy.yml` (GitHub Pages) setiap push ke `main`.

Ekstraksi ulang (butuh Python + `pip install pymupdf`): sesuaikan `SRC`/`OUT` di `tools/extract.py`, lalu `python tools/extract.py` (memakai `tools/richify.py` untuk tabel/pecahan/gambar).

## Data bank soal

Soal dibaca saat runtime dari:

- `public/data/index.json` – indeks ringan (filter, hitungan, pemilihan soal)
- `public/data/pdf/<n>.json` – soal lengkap per PDF (dimuat saat dibutuhkan)
- `public/data/img/` – gambar figur untuk soal Figural

Jika file belum ada, semua halaman menampilkan "Bank soal belum diimpor".

Sebelum data disalin ke `public/`, dev server dapat membaca dari folder lain (hanya-baca, khusus `npm run dev`):

```bash
SKD_DATA_DIR=E:/cpns/sources/bank npm run dev
```

## Struktur

- `src/types.ts` – tipe data (bank soal mentah + model aplikasi + entitas tersimpan)
- `src/lib/` – logika murni: `selection.ts`, `scoring.ts`, `timer.ts`, `history.ts`, `stats.ts`, `session.ts`, `richtext.ts`, `bank.ts` (loader), `storage.ts` (repository; localStorage sekarang, dapat diganti Supabase)
- `src/state/AppData.tsx` – state global + aksi (mulai/kumpulkan ujian, autosave, impor/ekspor)
- `src/pages/` – Dashboard, Configure (Mulai Latihan), Exam, Result, Review (Pembahasan), BankSoal, Riwayat, Statistik, Pengaturan
- `src/components/` – Layout, Modal, QuestionView, charts, ui
- `supabase/schema.sql` – skema Postgres: questions, exam_sessions, user_answers, user_statistics
