/**
 * Data-sufficiency questions ("Diketahui / Ditanyakan / Pernyataan (1) / (2)") are laid out in
 * two columns in the source PDFs. Extraction split them up: labels sit on their own line, and
 * when the value wraps they can even land in the middle of its sentence, e.g.
 *
 *   **:** Biaya les matematika dihitung per jam
 *   Diketahui
 *   dengan tarif yang sama setiap jam.
 *
 * `normalizeFacts` puts every fact back on one line, `Label : value`, which the rich text
 * parser renders as aligned columns. No words are added or removed.
 */
const STATEMENT = /^(?:\*\*)?(Pernyataan \(\d\))\s*:(?:\*\*)?\s*(.*)$/;
const LABEL = /^(?:\*\*)?(Diketahui|Ditanyakan)(?:\*\*)?\s*(.*)$/;
const COLON = /^(?:\*\*:\*\*|:)\s*(.*)$/;

export const FACT_LINE = /^(Diketahui|Ditanyakan|Pernyataan \(\d\)) : (.*)$/;

/** Joins wrapped lines; a reduplicated word broken at its hyphen ("masing-\nmasing") gets no space. */
export const joinWrapped = (parts: string[]) =>
  parts
    .map((p) => p.trim())
    .filter(Boolean)
    .reduce((a, b) => (a && !(/[a-z]-$/.test(a) && /^[a-z]/.test(b)) ? `${a} ${b}` : a + b), '');

const TABLE_HEAD =
  /^(Tim|Regu|Kelompok|Pelari|Macam Buket|Jenis Jus|Jenis) (Jumlah \w+|Petugas|Kecepatan|Harga per Buket|Harga\/Gelas|Tarif)(?: (Waktu \w+|Lama Kerja|Laku|Banyak))? /;
const VALUE = String.raw`(Rp[\d.,]+|(?:\d+|[a-z]) [a-z/]+)`;

/** Rebuild a small table whose cells were extracted one per line. Null when it is not one. */
function rebuildTable(lines: string[]): string[] | null {
  const flat = joinWrapped(lines);
  const head = TABLE_HEAD.exec(flat);
  if (!head) return null;
  const cols = head.slice(1).filter(Boolean);
  const row = new RegExp(String.raw`^(\S.*?)` + ` ${VALUE}`.repeat(cols.length - 1) + String.raw`(?:\s+|$)`);
  const rows: string[][] = [];
  let rest = flat.slice(head[0].length);
  while (rest) {
    const m = row.exec(rest);
    if (!m) return null;
    rows.push(m.slice(1));
    rest = rest.slice(m[0].length);
  }
  return [cols, cols.map(() => '---'), ...rows].map((r) => `| ${r.join(' | ')} |`);
}

export function normalizeFacts(input: string): string {
  const lines = input.replace(/\r\n?/g, '\n').split('\n');
  const start = lines.findIndex((l) => LABEL.test(l) || COLON.test(l));
  const firstStatement = lines.findIndex((l) => STATEMENT.test(l));
  if (start < 0 || firstStatement < start) return input;

  const known: string[] = [];
  const asked: string[] = [];
  const statements: { label: string; parts: string[] }[] = [];
  let glued = ''; // rest of the first value's sentence, extracted next to its label
  let current: string[] | null = null;
  let labels = 0;
  let i = start;
  for (; i < lines.length; i++) {
    // Superscript markup around a whole sentence is an extraction artefact of the same layout.
    const line = lines[i].replace(/:\^\{([^}]*)\}/, ': $1').trim();
    const st = STATEMENT.exec(line);
    if (st) {
      current = [st[2]];
      statements.push({ label: st[1], parts: current });
      continue;
    }
    if (statements.length) {
      if (!line || line.startsWith('Apakah pernyataan (1)')) break;
      current!.push(line);
      continue;
    }
    const label = LABEL.exec(line);
    if (label) {
      labels++;
      const rest = label[2];
      if (label[1] === 'Ditanyakan') {
        if (rest.startsWith(':')) {
          asked.push(rest.slice(1));
          current = asked;
        } else if (rest) return input;
      } else if (rest.startsWith(':')) {
        known.push(rest.slice(1));
        current = known;
      } else if (known.length) known.push(rest);
      else glued = rest;
      continue;
    }
    const colon = COLON.exec(line);
    if (colon) {
      if (asked.length) return input;
      current = known.length ? asked : known;
      current.push(colon[1]);
      if (current === known && glued) known.push(glued);
      continue;
    }
    if (!line) continue;
    if (!current) return input;
    current.push(line);
  }
  if (labels !== 2 || !known.length || !asked.length) return input;

  let table: string[] | null = null;
  for (let k = 1; k < known.length && !table; k++) {
    table = rebuildTable(known.slice(k));
    if (table) known.length = k;
  }
  return [
    ...lines.slice(0, start),
    `Diketahui : ${joinWrapped(known)}`,
    ...(table ? ['', ...table, ''] : []),
    `Ditanyakan : ${joinWrapped(asked)}`,
    ...statements.map((s) => `${s.label} : ${joinWrapped(s.parts)}`),
    ...lines.slice(i),
  ].join('\n');
}
