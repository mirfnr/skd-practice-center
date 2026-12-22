# SKD Practice Center

Latihan SKD CPNS (TWK/TIU/TKP) dengan simulasi CAT. Vite + React + TypeScript + Tailwind + react-router + recharts + pdfjs-dist.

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

`public/pdf/` berisi PDF versi ramping (315 MB; aslinya 1,25 GB): gambar latar dekoratif dihapus dengan
`tools/slim_pdfs.py`, isi soal (teks, tabel, gambar figural vektor) tetap utuh. Soal bertabel/pecahan/figural
(±4.200 soal) dirender langsung dari PDF ini dengan pdf.js.

## Deploy

Situs: https://mirfnr.github.io/skd-practice-center/ — dibangun dan dideploy otomatis oleh
`.github/workflows/deploy.yml` (GitHub Pages) setiap push ke `main`.

Ekstraksi ulang (butuh Python + `pip install pymupdf`): sesuaikan `SRC`/`OUT` di `tools/extract.py`, lalu `python tools/extract.py`.

## Data bank soal

Soal dibaca saat runtime dari:

- `public/data/index.json` – indeks ringan (filter, hitungan, pemilihan soal)
- `public/data/pdf/<n>.json` – soal lengkap per PDF (dimuat saat dibutuhkan)
- `public/pdf/<file>` – PDF asli untuk merender potongan soal/pembahasan (pdf.js)

Jika file belum ada, semua halaman menampilkan "Bank soal belum diimpor".

Sebelum data disalin ke `public/`, dev server dapat membaca dari folder lain (hanya-baca, khusus `npm run dev`):

```bash
SKD_DATA_DIR=E:/cpns/sources/bank SKD_PDF_DIR=E:/cpns/sources/pdf npm run dev
```

## Struktur

- `src/types.ts` – tipe data (bank soal mentah + model aplikasi + entitas tersimpan)
- `src/lib/` – logika murni: `selection.ts`, `scoring.ts`, `timer.ts`, `history.ts`, `stats.ts`, `session.ts`, `richtext.ts`, `bank.ts` (loader), `storage.ts` (repository; localStorage sekarang, dapat diganti Supabase)
- `src/state/AppData.tsx` – state global + aksi (mulai/kumpulkan ujian, autosave, impor/ekspor)
- `src/pages/` – Dashboard, Configure (Mulai Latihan), Exam, Result, Review (Pembahasan), BankSoal, Riwayat, Statistik, Pengaturan
- `src/components/` – Layout, Modal, QuestionView, PdfRegion, charts, ui
- `supabase/schema.sql` – skema Postgres: questions, exam_sessions, user_answers, user_statistics
