import type { OptKey } from '../types';
import { CHOICE_LINE, normalizeChoices } from './choices';
import { normalizeFacts } from './facts';

/**
 * Gives every explanation the same shape, whatever PDF it came from:
 *
 *   key idea / numbered steps  →  "ALASAN SETIAP PILIHAN"  →  A–E in order  →  answer
 *
 * The question and its options are shown right above the explanation, so the copies that the
 * PDFs repeat (up to twice) are left out; each verdict gets its option text back instead.
 */
type Options = Partial<Record<OptKey, string>>;

const SCORE_HEADING = '**SKOR DAN ALASAN SETIAP PILIHAN**';
const REASON_HEADING = '**ALASAN SETIAP PILIHAN**';
const PAGE_MARK = /^\*\*LANJUTAN SOAL \d+\*\*$/;
const HEADING = /^\*\*(?:(?:SKOR|ALASAN|SKOR DAN ALASAN) (?:SETIAP|TIAP) PILIHAN|PALING MEMPER\w+)\*\*$/;
/** Steps that only announce the list of options below them; the heading already does that. */
const ANNOUNCEMENT = /^[1-9] (?:Nilai setiap pilihan, dari yang tertinggi|Uji setiap pilihan|Kenapa tiap pilihan benar atau salah)$/;
const STEP = /^([1-9])\s+(?=[A-Z])(.*)$/;
const MIN_ECHO = 20;

const TITLES = [
  'Ambil 2 baris yang paling dekat dengan yang ditanya',
  'Ambil baris lengkap, coba pola dari yang sederhana',
  'Baca bentuknya',
  'Baca hubungan X dan Y',
  'Bagi dulu, cari pasangan yang pas',
  'Bongkar pilihan yang menjebak',
  'Buat kalimat jembatan',
  'Bulatkan ke kelipatan itu',
  'Buang nol yang sama di kedua ruas',
  'Cara cepat',
  'Cara mencari simpulan',
  'Cari beda (naik/turun berapa tiap 1 suku)',
  'Cari celahnya',
  'Cari kelipatan pembagi yang paling dekat, hitung sisanya',
  'Cari kesimpulan / saran tokoh',
  'Cari pasangan yang mudah',
  'Cari pintu, hitung sisanya',
  'Cari selisihnya',
  'Cek angka ujung, coret yang beda',
  'Cek dengan tabel',
  'Cek urutan, lalu pilih jawaban',
  'Coba dulu pola per baris',
  'Coba pola baris dan kolom dulu',
  'Cocokkan dengan pilihan',
  'Coret pilihan yang ujungnya beda',
  'Detail cerita yang menentukan',
  'Hati-hati jebakan',
  'Hitung berurutan: kurung, kali, tambah',
  'Hitung jaraknya',
  'Hitung nilainya',
  'Hitung penuh pilihan yang lolos',
  'Isi celahnya',
  'Jangan kalikan dulu',
  'Kali silang: ubah bagi jadi kali',
  'Kalikan angka ujungnya saja',
  'Kalikan bagian bulat lalu bagian koma',
  'Kalikan bagian bulat',
  'Kalikan dengan angka kedua',
  'Kalikan dengan teliti',
  'Kalikan sisanya',
  'Keluarkan semua angka, lalu urutkan',
  'Kenali jebakannya',
  'Kesimpulan tokoh',
  'Koreksi arah & cocokkan',
  'Lihat jarak pilihan',
  'Masukkan ke rumus',
  'Mulai dari baris yang lengkap',
  'Pahami apa yang dicari',
  'Pahami arti setiap kata di soal',
  'Pahami cara membacanya',
  'Pahami tabelnya',
  'Pahami yang dicari',
  'Pahami yang ditanyakan',
  'Pelajari kotak Diketahui',
  'Peta & cari bukti',
  'Petakan hubungannya',
  'Pilih baris terdekat, hitung jaraknya',
  'Pilih baris yang nilainya paling dekat',
  'Pilih yang paling dekat',
  'Ringkasan soal ini',
  'Temukan polanya',
  'Tentukan arah baca',
  'Terapkan ke X yang ditanya',
  'Terapkan ke bagian yang ada x',
  'Terapkan ke baris yang ada x',
  'Tidak perlu hitung persis',
  'Tulis yang diketahui',
  'Uji kalimat ke setiap pilihan',
  'Uji pasangannya',
  'Uji pernyataan (1) saja',
  'Uji pernyataan (2) saja',
  'Uji pola di semua bagian yang lengkap',
  'Uji pola di semua baris yang lengkap',
  'Uji pola itu ke baris lengkap yang lain',
  'Uji rumus di semua pasangan',
  'Uji setiap pilihan',
  'Urutkan angkanya',
  'Waspadai jebakan ujung',
  'Buang angka nol di kedua ruas',
  'Cari aturannya dari baris 2',
  'Cari kelipatan pembagi yang paling dekat',
  'Ganti arah: baca per KOLOM',
  'Hitung berapa langkah',
  'Hitung nilai yang ditanya',
  'Kurangkan, a hilang, dapat b',
  'Pahami arti setiap kata',
  'Substitusi b, dapat a',
  'Tambahkan bagian koma, kenali jebakan',
  'Temukan jumlah tetapnya',
  'Terapkan ke baris pertama',
  'Terapkan ke kolom yang ada x',
  'Terapkan ke kotak Soal',
  'Uji kalimat jembatan ke setiap pilihan',
  'Uji ke baris 3 dan 4',
  'Uji ke baris lengkap yang lain',
  'Uji ke kolom lengkap yang lain',
  'Uji pola di baris yang lengkap',
  'Uji pola di kolom yang lengkap',
].sort((a, b) => b.length - a.length); // the longest match wins
const QUESTION_TITLE = /^([^.?!:*]{5,90}\?)\s+(\S.*)$/;

const bare = (s: string) => s.replace(/\*\*/g, '').replace(/\s+/g, '');

/** Drop runs of two or more plain options that merely repeat the question's own options. */
function dropOptionEcho(lines: string[], options: Options): string[] {
  const isEcho = (l: string) => {
    const m = CHOICE_LINE.exec(l);
    return !!m && !m[2] && options[m[1] as OptKey] !== undefined && bare(m[3].replace(/ \|\| /g, '')) === bare(options[m[1] as OptKey]!);
  };
  return lines.filter((l, i) => !(isEcho(l) && ((i > 0 && isEcho(lines[i - 1])) || (i + 1 < lines.length && isEcho(lines[i + 1])))));
}

/** Drop runs of lines that repeat a stretch of the question text. */
function dropQuestionEcho(lines: string[], question: string): string[] {
  const whole = bare(question);
  const out: string[] = [];
  for (let i = 0; i < lines.length; ) {
    let seen = '';
    let end = i;
    if (lines[i].trim())
      for (let j = i; j < lines.length; j++) {
        const next = seen + bare(lines[j]);
        if (!whole.includes(next)) break;
        if (lines[j].trim()) end = j + 1;
        seen = next;
      }
    if (end > i && (seen.length >= MIN_ECHO || seen === whole)) i = end;
    else out.push(lines[i++]);
  }
  return out;
}

/** Order a list of verdicts A–E and show which option each one is about. */
function tidyVerdicts(lines: string[], options: Options): string[] {
  const out: string[] = [];
  for (let i = 0; i < lines.length; ) {
    const run: { key: OptKey; tag: string; text: string }[] = [];
    let end = i;
    for (let j = i; j < lines.length; j++) {
      if (!lines[j].trim() && run.length) continue;
      const m = CHOICE_LINE.exec(lines[j]);
      if (!m?.[2]) break;
      run.push({ key: m[1] as OptKey, tag: m[2], text: m[3] });
      end = j + 1;
    }
    if (!run.length) {
      out.push(lines[i++]);
      continue;
    }
    if (new Set(run.map((r) => r.key)).size === run.length) run.sort((a, b) => a.key.localeCompare(b.key));
    for (const r of run) {
      const option = options[r.key]?.replace(/\*\*/g, '').trim();
      const known = !option || r.text.includes(' || ') || bare(r.text).startsWith(bare(option));
      out.push(`[[${r.key}|${r.tag}]] ${known ? r.text : `**${option}** || ${r.text}`}`.trim());
    }
    i = end;
  }
  return out;
}

function splitTitle(text: string): [string, string] {
  const title = TITLES.find((t) => text.startsWith(t) && !/^\w/.test(text.slice(t.length)));
  if (title) return [title, text.slice(title.length).replace(/^:/, '').trim()];
  const m = QUESTION_TITLE.exec(text);
  return m ? [m[1], m[2]] : [text.endsWith('?') ? text : '', text.endsWith('?') ? '' : text];
}

/** Numbered steps: title on its own line, with the text that belongs to it below. */
function tidySteps(lines: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = STEP.exec(lines[i].trim());
    if (!m) {
      out.push(lines[i]);
      continue;
    }
    const [title, rest] = splitTitle(m[2]);
    const body = rest ? [rest] : [];
    while (i + 1 < lines.length) {
      const next = lines[i + 1].trim();
      if (!next || /^(?:\||!\[|\[\[|\*\*[A-Z ]+(?::|\*\*))/.test(next) || STEP.test(next) || /^(?:Diketahui|Ditanyakan|Pernyataan \(\d\)) : /.test(next)) break;
      const last = body[body.length - 1];
      if (last === undefined) body.push(next);
      else if (/^(?:[a-z(]|[A-E]\.$)/.test(next) && !/[.!?:]$/.test(last)) body[body.length - 1] = `${last} ${next}`;
      else break;
      i++;
    }
    out.push(`[[${m[1]}]] ${[title && `**${title}**`, ...body].filter(Boolean).join(' || ')}`);
  }
  return out;
}

export function normalizeExplanation(input: string, question: string, options: Options): string {
  if (!input.trim()) return '';
  let lines = normalizeChoices(normalizeFacts(input), options).split('\n');
  lines = dropQuestionEcho(dropOptionEcho(lines, options), question).filter((l) => !PAGE_MARK.test(l)).map((l) => l.replace(/ \|\| →$/, ''));
  // Announcements right below a heading, and headings of the same kind under different names.
  const kept: string[] = [];
  for (const l of lines) {
    if (HEADING.test(l)) kept.push(l.startsWith('**SKOR') ? SCORE_HEADING : REASON_HEADING);
    else if (!(ANNOUNCEMENT.test(l.trim()) && HEADING.test(kept.filter((k) => k.trim()).pop() ?? ''))) kept.push(l);
  }
  return tidySteps(tidyVerdicts(kept, options)).join('\n').replace(/\n{3,}/g, '\n\n').trim() || input;
}
