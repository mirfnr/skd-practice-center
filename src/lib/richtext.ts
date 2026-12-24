import { CHOICE_LINE } from './choices';
import { FACT_LINE } from './facts';

/**
 * Markup used by the extracted question bank (produced from the PDF text layer):
 *   - paragraphs separated by blank lines; single newlines are kept as line breaks
 *   - GitHub-style pipe tables (header row optional)
 *   - `![alt](img/x.png)` on its own line: a figure (Figural questions only)
 *   - `Diketahui : …` / `Ditanyakan : …` / `Pernyataan (1) : …` lines: aligned facts (see facts.ts)
 *   - `[[A|BUKAN]] option || reason` lines: options discussed in an explanation (see choices.ts)
 *   - inline: `**bold**`, `^{sup}`, `{{frac:numerator|denominator}}`
 */
export type Align = 'left' | 'center' | 'right' | null;

export type Block =
  | { type: 'text'; text: string }
  | { type: 'facts'; rows: { label: string; text: string }[] }
  | { type: 'choices'; items: { key: string; tag?: string; lines: string[] }[] }
  | { type: 'table'; header: string[] | null; align: Align[]; rows: string[][] }
  | { type: 'image'; src: string; alt: string };

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'bold'; children: Inline[] }
  | { type: 'sup'; text: string }
  | { type: 'frac'; num: string; den: string }
  | { type: 'br' };

const SEP_CELL = /^\s*:?-{1,}:?\s*$/;
const IMAGE_LINE = /^\s*!\[([^\]]*)\]\(([^)\s]+)\)\s*$/;

function splitRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells: string[] = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\\' && s[i + 1] === '|') {
      cur += '|';
      i++;
    } else if (ch === '|' && !insideFrac(s, i)) {
      cells.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

/** True when position i lies inside a `{{frac:…}}` token (whose `|` is not a cell separator). */
function insideFrac(s: string, i: number): boolean {
  const open = s.lastIndexOf('{{frac:', i);
  if (open < 0) return false;
  const close = s.indexOf('}}', open);
  return close > i;
}

function isTableLine(line: string): boolean {
  const t = line.trim();
  return t.startsWith('|') && t.length > 1 && t.slice(1).includes('|');
}

function isSeparator(cells: string[]): boolean {
  return cells.length > 0 && cells.every((c) => SEP_CELL.test(c));
}

function alignOf(cell: string): Align {
  const c = cell.trim();
  const l = c.startsWith(':');
  const r = c.endsWith(':');
  if (l && r) return 'center';
  if (r) return 'right';
  if (l) return 'left';
  return null;
}

/** Split text into paragraphs, pipe tables and figures. */
export function parseRichText(input: string | undefined | null): Block[] {
  if (!input) return [];
  const lines = input.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let buf: string[] = [];
  const flush = () => {
    const text = buf.join('\n').replace(/^\n+|\n+$/g, '');
    if (text.trim()) blocks.push({ type: 'text', text });
    buf = [];
  };
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const img = IMAGE_LINE.exec(line);
    if (img) {
      flush();
      blocks.push({ type: 'image', alt: img[1] || 'gambar', src: img[2] });
      i++;
      continue;
    }
    if (!line.trim()) {
      flush();
      i++;
      continue;
    }
    const choice = CHOICE_LINE.exec(line);
    if (choice) {
      flush();
      const item = { key: choice[1], tag: choice[2], lines: choice[3].split(' || ') };
      const prev = blocks[blocks.length - 1];
      if (prev?.type === 'choices') prev.items.push(item);
      else blocks.push({ type: 'choices', items: [item] });
      i++;
      continue;
    }
    const fact = FACT_LINE.exec(line);
    if (fact) {
      flush();
      const row = { label: fact[1], text: fact[2] };
      const prev = blocks[blocks.length - 1];
      if (prev?.type === 'facts') prev.rows.push(row);
      else blocks.push({ type: 'facts', rows: [row] });
      i++;
      continue;
    }
    if (!isTableLine(line)) {
      buf.push(line);
      i++;
      continue;
    }
    const tl: string[] = [];
    while (i < lines.length && isTableLine(lines[i])) tl.push(lines[i++]);
    flush();
    const rows = tl.map(splitRow);
    let header: string[] | null = null;
    let align: Align[] = [];
    let body = rows;
    if (rows.length >= 2 && isSeparator(rows[1])) {
      header = rows[0];
      align = rows[1].map(alignOf);
      body = rows.slice(2);
    } else {
      body = rows.filter((r) => !isSeparator(r));
    }
    blocks.push({ type: 'table', header, align, rows: body });
  }
  flush();
  return blocks;
}

const INLINE_RE = /\*\*([\s\S]+?)\*\*|\^\{([^}]*)\}|\{\{frac:([^|}]*)\|([^}]*)\}\}|\n/g;

/** Parse inline markup (bold, superscript, fractions, line breaks). */
export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  const re = new RegExp(INLINE_RE.source, 'g');
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push({ type: 'text', text: text.slice(last, m.index) });
    if (m[1] !== undefined) out.push({ type: 'bold', children: parseInline(m[1]) });
    else if (m[2] !== undefined) out.push({ type: 'sup', text: m[2] });
    else if (m[3] !== undefined) out.push({ type: 'frac', num: m[3].trim(), den: (m[4] ?? '').trim() });
    else out.push({ type: 'br' });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ type: 'text', text: text.slice(last) });
  return out;
}

/** Inline markup flattened to readable plain text. */
export function inlinePlain(text: string): string {
  return text
    .replace(/\{\{frac:([^|}]*)\|([^}]*)\}\}/g, (_, a: string, b: string) => `(${a.trim()})/(${b.trim()})`)
    .replace(/\^\{([^}]*)\}/g, '^$1')
    .replace(/\*\*/g, '');
}

/** Plain text preview (tables flattened, figures as "[gambar]"), for lists and search. */
export function plainText(input: string | undefined | null): string {
  return parseRichText(input)
    .map((b) => {
      if (b.type === 'text') return inlinePlain(b.text);
      if (b.type === 'image') return '[gambar]';
      if (b.type === 'choices') return b.items.map((c) => [c.key, c.tag, ...c.lines.map(inlinePlain)].filter(Boolean).join(' ')).join(' ');
      if (b.type === 'facts') return b.rows.map((r) => `${r.label} : ${inlinePlain(r.text)}`).join(' ');
      return [b.header ?? [], ...b.rows].map((r) => r.map(inlinePlain).join(' ')).join(' ');
    })
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}
