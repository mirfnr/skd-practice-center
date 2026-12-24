import { describe, expect, it } from 'vitest';
import { normalizeFacts } from '../facts';
import { parseRichText, plainText } from '../richtext';

const TAIL = '\nPernyataan (1): p = 1\n**Pernyataan (2) :** q lebih\ndari 2.\nApakah pernyataan (1) dan (2) cukup untuk menjawab pertanyaan itu?';
const TAIL_OUT = '\nPernyataan (1) : p = 1\nPernyataan (2) : q lebih dari 2.\nApakah pernyataan (1) dan (2) cukup untuk menjawab pertanyaan itu?';

describe('normalizeFacts', () => {
  it('joins labels with their values', () => {
    expect(normalizeFacts('Diketahui\n**:** Harga tiket\nRp25.000,00 per orang.\nDitanyakan\n: Berapa tiket?' + TAIL)).toBe(
      'Diketahui : Harga tiket Rp25.000,00 per orang.\nDitanyakan : Berapa tiket?' + TAIL_OUT,
    );
  });

  it('moves labels out of the middle of a sentence', () => {
    expect(normalizeFacts('**:** Biaya les dihitung\nDiketahui\nper jam.\n: Berapa biaya\nDitanyakan\nles itu?' + TAIL)).toBe(
      'Diketahui : Biaya les dihitung per jam.\nDitanyakan : Berapa biaya les itu?' + TAIL_OUT,
    );
  });

  it('restores a sentence end glued to the label, and the table below it', () => {
    const out = normalizeFacts(
      'Diketahui sama. Lihat tabel.\n**:** Lama kerja kedua tim\n\nTim\nJumlah Petugas Waktu Selesai\nTim A\n6 orang\n25 hari\nTim B\nx orang\nt hari\nDitanyakan: Berapa t?' + TAIL,
    );
    expect(out).toBe(
      'Diketahui : Lama kerja kedua tim sama. Lihat tabel.\n\n| Tim | Jumlah Petugas | Waktu Selesai |\n| --- | --- | --- |\n| Tim A | 6 orang | 25 hari |\n| Tim B | x orang | t hari |\n\nDitanyakan : Berapa t?' + TAIL_OUT,
    );
    expect(parseRichText(out).map((b) => b.type)).toEqual(['facts', 'table', 'facts', 'text']);
  });

  it('joins words broken at a hyphen', () => {
    expect(normalizeFacts('Diketahui\n: Harga masing-\nmasing tetap.\nDitanyakan\n: Berapa?' + TAIL)).toContain('Diketahui : Harga masing-masing tetap.');
  });

  it('leaves other texts alone', () => {
    for (const t of ['Diketahui\nSoal\n\n| 7 | 13 |\n\nNilai x yang tepat adalah …', 'Diketahui a = 2.\n: b', 'Biasa saja.', '']) expect(normalizeFacts(t)).toBe(t);
  });

  it('keeps facts in plain text', () => {
    expect(plainText('Diketahui : a = 1\nDitanyakan : b?')).toBe('Diketahui : a = 1 Ditanyakan : b?');
  });
});
