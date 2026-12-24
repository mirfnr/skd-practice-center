import { describe, expect, it } from 'vitest';
import { normalizeChoices } from '../choices';
import { parseRichText, plainText } from '../richtext';

const opts = { A: 'Kalimat (1)', B: 'Para pedagang diharapkan agar supaya memilah sampah.', C: '87' };

describe('normalizeChoices', () => {
  it('splits verdict, option text and reason', () => {
    expect(normalizeChoices('ALASAN SETIAP PILIHAN\nA · BUKAN Kalimat (1) Kalimat latar.\n**C · SKOR 5** 87 Tepat.\nJAWABAN: C', opts)).toBe(
      '**ALASAN SETIAP PILIHAN**\n[[A|BUKAN]] **Kalimat (1)** || Kalimat latar.\n[[C|SKOR 5]] **87** || Tepat.\n**JAWABAN: C**',
    );
  });

  it('repairs a label dropped inside its own sentence', () => {
    const want = '[[B|JAWABAN]] **Para pedagang diharapkan agar supaya memilah sampah.** || Mubazir.';
    expect(normalizeChoices('Para pedagang diharapkan agar supaya\nB ·\nJAWABAN memilah sampah. Mubazir.', opts)).toBe(want);
    expect(normalizeChoices('B ·\nPara pedagang diharapkan agar supaya\nJAWABAN memilah sampah. Mubazir.', opts)).toBe(want);
  });

  it('splits options listed on one line', () => {
    expect(normalizeChoices('A 85 B 86 C 87\n\n1 Pahami dulu', { A: '85', B: '86', C: '87' })).toBe('[[A]] 85\n[[B]] 86\n[[C]] 87\n\n1 Pahami dulu');
  });

  it('splits partial runs, and keeps a spaced hyphen inside a line', () => {
    expect(normalizeChoices('A 85 B 86\nC 87', { A: '85', B: '86', C: '87' })).toBe('[[A]] 85\n[[B]] 86\n[[C]] 87');
    expect(normalizeChoices('A · SALAH Bentuk antar- yang', opts)).toBe('[[A|SALAH]] Bentuk antar- yang');
  });

  it('separates sentence-number options from the reason', () => {
    expect(normalizeChoices('A · BUKAN Kalimat (2) Kalimat penjelas.\nKalimat (1)\nB ·\n**JAWABAN** KALIMAT UTAMA.', { A: '2', B: '1' })).toBe(
      '[[A|BUKAN]] **Kalimat (2)** || Kalimat penjelas.\n[[B|JAWABAN]] **Kalimat (1)** || KALIMAT UTAMA.',
    );
  });

  it('collects verdicts before, below and across lines', () => {
    expect(normalizeChoices('**ARAH** A. Arah terbalik, dan\n**TERBALIK** ini melemahkan.\nB. Ada sebab lain karena\nJAWABAN\nsyaratnya diperketat.\n**PENGECOH** C. Alat **KEMBAR** lain.', opts)).toBe(
      '[[A|ARAH TERBALIK]] Arah terbalik, dan ini melemahkan.\n[[B|JAWABAN]] Ada sebab lain karena syaratnya diperketat.\n[[C|PENGECOH KEMBAR]] Alat lain.',
    );
  });

  it('leaves ordinary sentences alone', () => {
    for (const t of ['A dan B adalah bilangan bulat.', '1 Pahami soal\nBiasa saja.', '']) expect(normalizeChoices(t, opts)).toBe(t);
  });

  it('is parsed into one block, also across blank lines', () => {
    const t = '[[A]] satu\n\n[[B|CORET]] **dua** || alasan';
    expect(parseRichText(t)).toEqual([
      { type: 'choices', items: [{ key: 'A', tag: undefined, lines: ['satu'] }, { key: 'B', tag: 'CORET', lines: ['**dua**', 'alasan'] }] },
    ]);
    expect(plainText(t)).toBe('A satu B CORET dua alasan');
  });
});
