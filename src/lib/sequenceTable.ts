/**
 * "Tabel Urutan" questions: the text extraction left the column titles of the sequence table as loose
 * lines above it ("Suku", "Nilai", "ke-", sometimes followed by the intro sentence). Put them back as
 * the table header. In a few questions the first rows of the table also fell out, as loose numbers
 * around the sentence; those are moved back into the table.
 */
export const SEQUENCE_HEADER = 'Suku ke-';

/** The titles, then everything up to the table (or to the solution steps when the table is gone). */
const BROKEN_HEADER = /^(?:Tabel Urutan\n+)?Suku\nNilai\nke-([\s\S]*?)(?=^\||^\[\[|(?![\s\S]))/gm;
const SPARE_SEPARATOR = /(\| Suku ke- \| Nilai \|\n\|---\|---\|\n\|.*\n)\| --- \| --- \|\n/g;
const NUMBER = /^−?\d+$/;
const FRACTION = /^\{\{frac:(−?\d+)\|(−?\d+)\}\}$/;

/**
 * Loose numbers read as "suku, nilai" pairs, except that two neighbouring values were merged into one
 * fraction: {{frac:a|b}} holds the value of the suku before it and of the suku after it.
 */
function looseRows(tokens: string[]): string[][] {
  const flat: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const f = FRACTION.exec(tokens[i]);
    if (f && i + 1 < tokens.length) flat.push(f[1], tokens[++i], f[2]);
    else flat.push(tokens[i]);
  }
  const rows: string[][] = [];
  for (let i = 0; i + 1 < flat.length; i += 2) rows.push([flat[i], flat[i + 1]]);
  return rows;
}

export function normalizeSequenceTable(text: string): string {
  const titled = text.replace(BROKEN_HEADER, (match: string, body: string, offset: number, all: string) => {
    const tokens: string[] = [];
    const sentence: string[] = [];
    for (const line of body.split('\n').map((l) => l.trim()).filter(Boolean)) {
      const lead = /^(−?\d+)\s+(?=\D)/.exec(line);
      if (NUMBER.test(line) || FRACTION.test(line)) tokens.push(line);
      else if (lead) {
        tokens.push(lead[1]);
        sentence.push(line.slice(lead[0].length));
      } else sentence.push(line);
    }
    const intro = sentence.length ? `${sentence.join(' ')}\n\n` : '';
    if (all[offset + match.length] !== '|') return intro;
    const rows = looseRows(tokens).map((r) => `| ${r[0]} | ${r[1]} |\n`);
    return `${intro}| ${SEQUENCE_HEADER} | Nilai |\n|---|---|\n${rows.join('')}`;
  });
  // Some tables mark their first data row as a header; that separator would now show up as a "---" row.
  return titled.replace(SPARE_SEPARATOR, '$1');
}
