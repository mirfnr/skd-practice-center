import { describe, expect, it } from 'vitest';
import { normalizeExplanation } from '../explanation';

const question = 'Kantor Wisnu baru selesai menjalankan pelatihan.\nSikap yang paling tepat dilakukan Wisnu adalah …';
const options = { A: 'Meminta data.', B: 'Menjelaskan aturan.', C: 'Mengirim laporan.' };
const echo = `${question}\nA Meminta data.\nB Menjelaskan aturan.\nC Mengirim laporan.`;

describe('normalizeExplanation', () => {
  it('drops the repeated question and lists the verdicts A–E with their option text', () => {
    const input = `${echo}\n1 Apa masalahnya? Mitra belum mendapat umpan balik.\n2 Jadi, jawaban skor 5 itu yang bagaimana?\nKirim hasil, lalu ajak evaluasi\nuntuk berikutnya.\n→\n\nSKOR TIAP PILIHAN\n${echo}\n4 Nilai setiap pilihan, dari yang tertinggi\n**SKOR 5** C. Mitra dihargai.\n**SKOR 3** A. Dilempar.\n**SKOR 1** B. Tertutup.\nSKOR 5: C`;
    expect(normalizeExplanation(input, question, options)).toBe(
      [
        '[[1]] **Apa masalahnya?** || Mitra belum mendapat umpan balik.',
        '[[2]] **Jadi, jawaban skor 5 itu yang bagaimana?** || Kirim hasil, lalu ajak evaluasi untuk berikutnya.',
        '',
        '**SKOR DAN ALASAN SETIAP PILIHAN**',
        '[[A|SKOR 3]] **Meminta data.** || Dilempar.',
        '[[B|SKOR 1]] **Menjelaskan aturan.** || Tertutup.',
        '[[C|SKOR 5]] **Mengirim laporan.** || Mitra dihargai.',
        '**SKOR 5: C**',
      ].join('\n'),
    );
  });

  it('separates known step titles from their text', () => {
    expect(normalizeExplanation('1 Hitung nilainya\n64 + 25 = 89\n2 Hitung jaraknya Yang ditanya suku ke-15.', 'Soal', {})).toBe(
      '[[1]] **Hitung nilainya** || 64 + 25 = 89\n[[2]] **Hitung jaraknya** || Yang ditanya suku ke-15.',
    );
  });

  it('keeps short overlaps with the question, and never returns nothing', () => {
    expect(normalizeExplanation('Wisnu', question, options)).toBe('Wisnu');
    expect(normalizeExplanation(question, question, options)).toBe(question);
    expect(normalizeExplanation('', question, options)).toBe('');
  });
});
