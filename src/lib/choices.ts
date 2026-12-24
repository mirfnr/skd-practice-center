import type { OptKey } from '../types';
import { joinWrapped } from './facts';

/**
 * Explanations discuss the options A–E in many layouts: `A · BUKAN …`, `**CORET** B. …`,
 * `A 85 B 86 C 87 …` on one line, a verdict on a line of its own, or a label that extraction
 * dropped into the middle of its sentence. `normalizeChoices` rewrites all of them to one line
 * per option, which the rich text parser renders as an aligned list:
 *
 *   [[B|BUKAN]] option text || reason        (`||` starts a new line inside the option)
 *
 * Apart from the lone "→" page-turn marks, no words are added or removed.
 */
type Options = Partial<Record<OptKey, string>>;
interface Item {
  key: OptKey;
  tag: string;
  /** Second word of a two-line verdict that is still expected, e.g. TERBALIK after ARAH. */
  half: string;
  lines: string[];
}

/** Numbered steps use the same line format, with the step number as key (see explanation.ts). */
export const CHOICE_LINE = /^\[\[([A-E1-9])(?:\|([^\]]+))?\]\] ?(.*)$/;

const TAGS =
  'JAWABAN|BENAR|KUNCI|COCOK|LOLOS|CORET|SALAH|BUKAN|JEBAKAN|SARAN|HANYA DETAIL|HANYA|TERLALU LUAS|DI LUAR TEKS|BERLAWANAN|ARAH TERBALIK|ARAH|TIDAK MENYENTUH HUBUNGAN|TIDAK MENYENTUH|TIDAK|PENGECOH KEMBAR|PENGECOH|TERBESAR|TERKECIL|SAMA|BEDA|SKOR \\d';
const HALVES: Record<string, string> = { ARAH: 'TERBALIK', TIDAK: 'MENYENTUH', PENGECOH: 'KEMBAR', HANYA: 'DETAIL', JEBAKAN: 'KELAYAKAN' };
const DOTTED = new RegExp(String.raw`^(?:\*\*)?([A-E]) ·(?: (${TAGS})(?![\w:]))?(?:\*\*)?\s*(.*)$`);
const TAG_FIRST = new RegExp(String.raw`^(?:\*\*)?(${TAGS})(?:\*\*)? ([A-E])\.\s*(.*)$`);
const PLAIN = /^([A-E])(\.?)(?:\s+(.*))?$/;
const TAG_ALONE = new RegExp(String.raw`^(?:\*\*)?(${TAGS})(?:\*\*)?$`);
const TAG_START = /^(?:\*\*)?(JAWABAN|BUKAN)(?:\*\*)?(?!:)\s+(.*)$/;
const TAG_BOLD = /\s*\*\*(JAWABAN|CORET|JEBAKAN|COCOK|ARAH TERBALIK|PENGECOH KEMBAR|TIDAK MENYENTUH)\*\*(?=\s|$)/;
const HEADING = /^(?:(?:SKOR|ALASAN|SKOR DAN ALASAN) (?:SETIAP|TIAP) PILIHAN|PALING MEMPER\w+|LANJUTAN SOAL \d+|(?:JAWABAN|SKOR 5): [A-E](?: \([^)]*\))?)$/;
const STOP = /^(?:$|\||!\[|[1-9]\s+\S|(?:\*\*)?(?:(?:JAWABAN|SKOR 5)(?:\*\*)?:|PILIHAN [A-E]\b)|Dicoret)/;

const bare = (s: string) => s.replace(/\*\*/g, '').replace(/\s+/g, '');
const balanced = (s: string) => (s.split('**').length % 2 ? s : s.replace(/\*\*/g, ''));

/** Split `text` after the option text it starts with (ignoring bold marks and spacing). */
function splitOption(text: string, option: string | undefined): [string, string] | null {
  const want = bare(option ?? '');
  const plain = text.replace(/\*\*/g, '');
  // Options that are just a sentence number are quoted as "Kalimat (3)".
  const sentence = /^\(?\d\)?$/.test(want) && /^(Kalimat \(\d\)) (\S.*)$/.exec(text);
  if (sentence) return [sentence[1], sentence[2]];
  if (!want || !bare(plain).startsWith(want)) return null;
  let n = 0;
  let i = 0;
  while (n < want.length) if (!/\s/.test(plain[i++])) n++;
  if (i < plain.length && !/[\s:]/.test(plain[i])) return null;
  // Keep bold marks in the reason.
  let seen = 0;
  let j = 0;
  while (seen < want.length) {
    if (text.startsWith('**', j)) j += 2;
    else if (!/\s/.test(text[j++])) seen++;
  }
  if (text.startsWith('**', j) && text.slice(0, j).split('**').length % 2 === 0) j += 2;
  return [plain.slice(0, i).trim(), balanced(text.slice(j).trim())];
}

/** Put labels that were extracted after (part of) their own text back in front of it. */
function relocateLabels(lines: string[], options: Options): string[] {
  const out: string[] = [];
  for (const line of lines) {
    const m = /^(?:\*\*)?([A-E])(?: ·)?(?:\*\*)?$/.exec(line.trim());
    const prev = out[out.length - 1]?.trim();
    const option = m && options[m[1] as OptKey];
    if (m && option && prev) {
      const at = prev.indexOf(`**${option}**`);
      if (at >= 0) {
        out.pop();
        if (at > 0) out.push(prev.slice(0, at).trim());
        out.push(line, prev.slice(at));
        continue;
      }
      if (line.includes('·') && (bare(option).startsWith(bare(prev)) || /^Kalimat \(\d\)$/.test(prev))) {
        out.pop();
        out.push(line, prev);
        continue;
      }
    }
    out.push(line);
  }
  return out;
}

function startItem(line: string, options: Options): Item | null {
  let m = DOTTED.exec(line);
  if (m) return { key: m[1] as OptKey, tag: m[2] ?? '', half: '', lines: m[3] ? [m[3]] : [] };
  m = TAG_FIRST.exec(line);
  if (m) {
    const rest = m[3].startsWith(`${m[2]}. `) ? m[3].slice(3) : m[3];
    return { key: m[2] as OptKey, tag: m[1], half: HALVES[m[1]] ?? '', lines: rest ? [rest] : [] };
  }
  m = PLAIN.exec(line);
  if (!m) return null;
  const rest = m[3] ?? '';
  if (m[2] && !rest) return null; // "Tersisa hanya / E."
  // "A dan B adalah …" is a sentence, not an option.
  if (!m[2] && /^[a-z,]/.test(rest) && !splitOption(rest, options[m[1] as OptKey])) return null;
  return { key: m[1] as OptKey, tag: '', half: '', lines: rest ? [rest] : [] };
}

/** Whether `line` still belongs to `item`; consumes verdicts found on the way. */
function absorb(item: Item, line: string): boolean {
  const alone = TAG_ALONE.exec(line);
  if (alone && !item.tag) {
    item.tag = alone[1];
    return true;
  }
  if (item.half) {
    const m = new RegExp(String.raw`^(?:\*\*)?${item.half}(?:\*\*)?(?: (?:\*\*)?(HUBUNGAN)(?:\*\*)?)?(?:\s+(.*))?$`).exec(line);
    if (m) {
      item.tag += ` ${item.half}${m[1] ? ' HUBUNGAN' : ''}`;
      item.half = '';
      if (m[2]) item.lines.push(m[2]);
      return true;
    }
  }
  if (STOP.test(line) || HEADING.test(line)) return false;
  const start = !item.tag && TAG_START.exec(line);
  if (start) {
    item.tag = start[1];
    item.lines.push(start[2]);
    return true;
  }
  const last = item.lines[item.lines.length - 1];
  if (last === undefined || /^[a-z(→\d:]/.test(line) || (item.tag && !/[.!?…:)”"*]$/.test(last))) {
    item.lines.push(line);
    return true;
  }
  return false;
}

function format(item: Item, options: Options): string {
  let { tag } = item;
  let text = tag ? joinWrapped(item.lines) : item.lines.join(' || ');
  if (item.half && text.includes(`**${item.half}**`)) {
    tag += ` ${item.half}`;
    text = text.replace(new RegExp(String.raw`\s*\*\*${item.half}\*\*`), '');
  } else if (!tag) {
    const m = TAG_BOLD.exec(text);
    if (m) {
      tag = m[1];
      text = text.replace(TAG_BOLD, '').replace(/ \|\| /g, ' ');
    }
  }
  text = balanced(text.trim());
  if (tag) {
    const split = splitOption(text, options[item.key]);
    if (split?.[1] && !split[1].startsWith('=')) text = `**${split[0]}** || ${split[1].replace(/^:\s*/, '')}`;
  }
  return `[[${item.key}${tag ? `|${tag}` : ''}]] ${text}`.trim();
}

export function normalizeChoices(input: string, options: Options): string {
  const keys = (Object.keys(options) as OptKey[]).filter((k) => k.length === 1).sort();
  // Every run of two or more options that may share one line: "A 85 B 86", "D 88 E 89", …
  const runs = new Map<string, OptKey[]>();
  for (let a = 0; a < keys.length; a++)
    for (let b = a + 2; b <= keys.length; b++) {
      const run = keys.slice(a, b);
      if (run.every((k) => options[k])) runs.set(bare(run.map((k) => k + options[k]).join('')), run);
    }
  const lines = relocateLabels(input.replace(/\r\n?/g, '\n').split('\n'), options);
  const out: string[] = [];
  let item: Item | null = null;
  const flush = () => {
    if (item) out.push(format(item, options));
    item = null;
  };
  for (const raw of lines) {
    const line = raw.trim();
    const run = /^[A-D]\s/.test(line) && runs.get(bare(line));
    if (run) {
      flush();
      for (const k of run) out.push(`[[${k}]] ${options[k]}`);
      continue;
    }
    const next = startItem(line, options);
    if (next) {
      flush();
      item = next;
      continue;
    }
    if (item && absorb(item, line)) continue;
    flush();
    if (line === '→') continue;
    out.push(HEADING.test(line) ? `**${line}**` : raw);
  }
  flush();
  // The second word of a verdict can end up above the list instead of next to its first word.
  for (const [first, rest] of [['TIDAK', 'MENYENTUH HUBUNGAN'], ['PENGECOH', 'KEMBAR']]) {
    const from = out.indexOf(rest);
    const to = out.findIndex((l) => l.includes(`|${first}]]`));
    if (from < 0 || to < 0) continue;
    out[to] = out[to].replace(`|${first}]]`, `|${first} ${rest}]]`);
    out.splice(from, 1);
  }
  return out.join('\n');
}
