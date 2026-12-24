import { describe, expect, it } from 'vitest';
import { parseRichText } from '../richtext';
import { normalizeSequenceTable } from '../sequenceTable';

describe('normalizeSequenceTable', () => {
  it('turns the loose column titles into the table header', () => {
    const blocks = parseRichText(normalizeSequenceTable('Suku\nNilai\nke-\n\n| 7 | 80 |\n| 57 | x |\n\nNilai x?'));
    expect(blocks[0]).toMatchObject({ type: 'table', header: ['Suku ke-', 'Nilai'], rows: [['7', '80'], ['57', 'x']] });
    expect(blocks).toHaveLength(2);
  });

  it('keeps the intro sentence that follows "ke-" above the table', () => {
    const blocks = parseRichText(normalizeSequenceTable('Suku\nNilai\nke- Jika pola sama, suku ke-11 adalah …\n\n| 1 | 11 |\n| 11 | ? |'));
    expect(blocks[0]).toMatchObject({ type: 'text', text: 'Jika pola sama, suku ke-11 adalah …' });
    expect(blocks[1]).toMatchObject({ type: 'table', header: ['Suku ke-', 'Nilai'] });
  });

  it('moves rows that fell out of the table back into it', () => {
    const input = 'Suku\nNilai\nke- 1\n−12 Jika pola sama, nilai pada\n2\n{{frac:−9|−3}}\nsuku ke-11 adalah …\n4\n\n| 7 | 6 |\n| 11 | ? |';
    const blocks = parseRichText(normalizeSequenceTable(input));
    expect(blocks[0]).toMatchObject({ text: 'Jika pola sama, nilai pada suku ke-11 adalah …' });
    expect(blocks[1]).toMatchObject({ rows: [['1', '−12'], ['2', '−9'], ['4', '−3'], ['7', '6'], ['11', '?']] });
  });

  it('does not leave a separator row when the first data row was marked as header', () => {
    const blocks = parseRichText(normalizeSequenceTable('Suku\nNilai\nke-\n\n| 3 | 4 |\n| --- | --- |\n| 14 | x |'));
    expect(blocks[0]).toMatchObject({ rows: [['3', '4'], ['14', 'x']] });
  });

  it('drops a repeated subtopic title and leaves other text alone', () => {
    expect(normalizeSequenceTable('Tabel Urutan\n\n\nSuku\nNilai\nke-\n\n| 1 | 2 |')).toBe('| Suku ke- | Nilai |\n|---|---|\n| 1 | 2 |');
    expect(normalizeSequenceTable('Nilai\n\n| 1 | 2 |')).toBe('Nilai\n\n| 1 | 2 |');
  });
});
