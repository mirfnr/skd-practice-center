export type Align = 'left' | 'center' | 'right' | null;

export type Block =
  | { type: 'text'; text: string }
  | { type: 'table'; header: string[] | null; align: Align[]; rows: string[][] };

const SEP_CELL = /^\s*:?-{1,}:?\s*$/;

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
    } else if (ch === '|') {
      cells.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  cells.push(cur.trim());
  return cells;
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

/** Split text into plain-text blocks and GitHub-style pipe tables. */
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
    if (!isTableLine(lines[i])) {
      buf.push(lines[i]);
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

/** Plain text preview (tables flattened), for lists and search. */
export function plainText(input: string | undefined | null): string {
  return parseRichText(input)
    .map((b) => (b.type === 'text' ? b.text : [b.header ?? [], ...b.rows].map((r) => r.join(' ')).join(' ')))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}
