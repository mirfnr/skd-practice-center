import { parseRichText, type Block } from './richtext';

/**
 * Groups a normalised explanation the way the source PDFs lay it out: numbered step cards (each with
 * everything that belongs to it), a highlighted trap warning and the final answer.
 */
export interface Row {
  key: string;
  tag?: string;
  lines: string[];
}

export type Content = { type: 'rows'; rows: Row[] } | { type: 'block'; block: Exclude<Block, { type: 'choices' }> };

export type Section =
  | { type: 'plain'; content: Content[] }
  | { type: 'step'; no: string; title: string; content: Content[] }
  | { type: 'trap'; text: string }
  | { type: 'answer'; text: string };

const WHOLE_BOLD = /^\*\*([^*]+)\*\*$/;
const TRAP = /^(?:\*\*)?Awas jebakan:?(?:\*\*)?:?\s*(.+)$/i;
const ANSWER = /^(?:\*\*)?(?:JAWABAN|SKOR 5)(?:\*\*)?:\s*(?:\*\*)?([A-E](?: \([^)]*\))?)(?:\*\*)?$/;
const HEADING = /^\*\*[A-Z][A-Z ]+(?: \d+)?\*\*$/;
/** "… = **222.208** 112×1.984 = …": the second calculation belongs on its own line. */
const JOINED_SUMS = /(= \*\*[\d.,]+\*\*) (?=[\d.,]+ ?[×÷] ?[\d.,]+ =)/g;

/** The option copy in front of a calculation is already shown above the explanation. */
function tidyRow(row: Row): Row {
  let lines = row.lines.flatMap((l) => l.replace(JOINED_SUMS, '$1\n').split('\n'));
  if (row.tag && lines.length > 1 && WHOLE_BOLD.test(lines[0]) && lines.slice(1).every((l) => /\d.*=/.test(l))) lines = lines.slice(1);
  return { ...row, lines };
}

export function layoutExplanation(text: string): Section[] {
  const sections: Section[] = [];
  const introductions = new Set<string>();
  const add = (content: Content) => {
    let last = sections[sections.length - 1];
    if (last?.type !== 'plain' && last?.type !== 'step') sections.push((last = { type: 'plain', content: [] }));
    const prev = last.content[last.content.length - 1];
    if (content.type === 'rows' && prev?.type === 'rows') prev.rows.push(...content.rows);
    else last.content.push(content);
  };

  const blocks = parseRichText(text);
  blocks.forEach((block, i) => {
    if (block.type === 'choices') {
      for (const item of block.items) {
        if (/^[1-9]$/.test(item.key)) {
          const title = WHOLE_BOLD.exec(item.lines[0] ?? '')?.[1] ?? '';
          const body = item.lines.slice(title ? 1 : 0).filter(Boolean);
          sections.push({ type: 'step', no: item.key, title, content: [] });
          if (body.length) add({ type: 'block', block: { type: 'text', text: body.join('\n') } });
        } else add({ type: 'rows', rows: [tidyRow(item)] });
      }
      return;
    }
    if (block.type !== 'text') return add({ type: 'block', block });

    let buffer: string[] = [];
    const flush = () => {
      if (buffer.length) add({ type: 'block', block: { type: 'text', text: buffer.join('\n') } });
      buffer = [];
    };
    const lines = block.text.split('\n');
    lines.forEach((raw, j) => {
      const line = raw.trim();
      // "Pasangan … yang nilainya sama:" introduced a copy of the options that has been left out.
      if (line.endsWith(':') && !line.startsWith('**')) {
        const next = blocks[i + 1];
        const danglingStart = i === 0 && j === lines.length - 1 && next?.type === 'choices' && /^[1-9]$/.test(next.items[0].key);
        if (i === 0 && j === 0) introductions.add(line);
        const repeated = (i > 0 || j > 0) && introductions.has(line);
        if (danglingStart || repeated) return;
      }
      const trap = TRAP.exec(line);
      const answer = ANSWER.exec(line);
      if (trap) {
        flush();
        sections.push({ type: 'trap', text: trap[1] });
      } else if (answer) {
        flush();
        sections.push({ type: 'answer', text: answer[1] });
      } else if (HEADING.test(line)) {
        flush();
        sections.push({ type: 'plain', content: [{ type: 'block', block: { type: 'text', text: line } }] });
      } else buffer.push(raw);
    });
    flush();
  });
  return sections;
}
