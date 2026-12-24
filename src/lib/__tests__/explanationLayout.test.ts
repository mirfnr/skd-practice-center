import { describe, expect, it } from 'vitest';
import { layoutExplanation } from '../explanationLayout';

const text = [
  'Pasangan yang sama:',
  '[[1]] **Pahami apa yang dicari** || Cari yang sama.',
  '[[2]] **Cek angka ujung**',
  '[[A|CORET]] **1 ÷ 1 = 2 ÷ 2** || 1×2: 1×2 = 2',
  '[[C]] 1×4 = **4** 2×2 = **4**',
  'Pasangan yang sama:',
  '**Awas jebakan:** D beda.',
  'JAWABAN: C',
].join('\n');

describe('layoutExplanation', () => {
  const sections = layoutExplanation(text);

  it('groups steps and drops the introductions of the left-out option copies', () => {
    expect(sections.map((s) => s.type)).toEqual(['step', 'step', 'trap', 'answer']);
    expect(sections[0]).toMatchObject({ no: '1', title: 'Pahami apa yang dicari' });
    expect(JSON.stringify(sections)).not.toContain('Pasangan');
  });

  it('keeps the option rows inside their step, without option copies or joined sums', () => {
    expect(sections[1]).toMatchObject({
      content: [{ type: 'rows', rows: [{ key: 'A', tag: 'CORET', lines: ['1×2: 1×2 = 2'] }, { key: 'C', lines: ['1×4 = **4**', '2×2 = **4**'] }] }],
    });
  });
});
