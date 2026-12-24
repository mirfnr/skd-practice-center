import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { parseInline, parseRichText, type Block, type Inline } from '../lib/richtext';
import { assetUrl } from '../lib/bank';
import { scoreTone } from '../lib/scoreTone';
import { SEQUENCE_HEADER } from '../lib/sequenceTable';

function renderInline(nodes: Inline[]): ReactNode[] {
  return nodes.map((n, i) => {
    switch (n.type) {
      case 'text':
        return <Fragment key={i}>{n.text}</Fragment>;
      case 'br':
        return <br key={i} />;
      case 'bold':
        return (
          <strong key={i} className="font-semibold text-navy-900">
            {renderInline(n.children)}
          </strong>
        );
      case 'sup':
        return <sup key={i}>{n.text}</sup>;
      case 'frac':
        return (
          <span key={i} className="frac" role="math" aria-label={`${n.num} per ${n.den}`}>
            <span className="frac-num">{n.num}</span>
            <span className="frac-den">{n.den}</span>
          </span>
        );
    }
  });
}

export function InlineText({ text }: { text: string }) {
  const nodes = useMemo(() => parseInline(text), [text]);
  return <>{renderInline(nodes)}</>;
}

/** Image paths in the bank are relative to the data folder (e.g. `img/p100-q4-s0-1.png`). */
export function bankImageUrl(src: string): string {
  if (/^(https?:|data:|blob:|\/)/.test(src)) return src;
  return assetUrl(`data/${src.replace(/^\.?\/+/, '')}`);
}

/** "A …" / "B. …" answer choices and "1 …" solution steps quoted inside a text. */
const MARKER_LINE = /^([A-E]\.?|[1-9])\s+(?=\S)/;
const STEP_LINE = /^[1-9]\s+(?=[A-Z])/;

/** One block per source line, so long lines can be justified and lists get a hanging indent. */
function TextBlock({ text }: { text: string }) {
  let lines = text.split('\n').filter((l) => l.trim());
  // Bold that spans several lines must be parsed as a whole.
  if (lines.some((l) => (l.split('**').length - 1) % 2 !== 0)) lines = [text];
  return (
    <div className="rich-text">
      {lines.map((line, i) => {
        const m = MARKER_LINE.exec(line);
        const step = STEP_LINE.test(line);
        if (!m || (/^\d/.test(m[1]) && !step))
          return (
            <p key={i}>
              <InlineText text={line} />
            </p>
          );
        return (
          <div key={i} className={step ? 'rich-item rich-step' : 'rich-item'}>
            <span className="rich-marker">{m[1]}</span>
            <p>
              <InlineText text={line.slice(m[0].length)} />
            </p>
          </div>
        );
      })}
    </div>
  );
}

const GOOD_TAG = /^(JAWABAN|BENAR|KUNCI|COCOK|LOLOS|SAMA|TERBESAR|TERKECIL)$/;

export function tagTone(tag: string): string {
  const score = /^SKOR (\d)$/.exec(tag);
  if (score) return scoreTone(Number(score[1]));
  return GOOD_TAG.test(tag) ? scoreTone(5) : scoreTone(null);
}

/** Options A–E (letter, verdict, option text, reason) and numbered steps of an explanation. */
function ChoiceList({ items }: { items: { key: string; tag?: string; lines: string[] }[] }) {
  const compact = items.every((c) => !c.tag && /[A-E]/.test(c.key) && c.lines.length === 1 && c.lines[0].length <= 12);
  return (
    <div className={`rich-text ${compact ? 'rich-choices-compact' : ''}`}>
      {items.map((c, i) => (
        <div key={i} className="rich-item">
          <span className="rich-marker">{c.key}.</span>
          <div className="min-w-0 flex-1">
            {c.tag && (
              <div className="mb-0.5">
                <span className={`badge ${tagTone(c.tag)}`}>{c.tag}</span>
              </div>
            )}
            {c.lines.map((line, j) => (
              <p key={j}>
                <InlineText text={line} />
              </p>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function RichText({ text, className = '' }: { text: string | undefined | null; className?: string }) {
  const blocks = useMemo(() => parseRichText(text), [text]);
  if (!blocks.length) return null;
  return (
    <div className={`space-y-3 ${className}`}>
      <RichBlocks blocks={blocks} />
    </div>
  );
}

export function RichBlocks({ blocks }: { blocks: Block[] }) {
  return (
    <>
      {blocks.map((b, i) => {
        if (b.type === 'text') return <TextBlock key={i} text={b.text} />;
        if (b.type === 'choices') return <ChoiceList key={i} items={b.items} />;
        if (b.type === 'facts')
          return (
            <div key={i} className="rich-text">
              {b.rows.map((r) =>
                r.label.startsWith('Pernyataan') ? (
                  // Statements: the label on its own line, the text below it.
                  <div key={r.label}>
                    <div className="rich-fact-label">{r.label}:</div>
                    <p>
                      <InlineText text={r.text} />
                    </p>
                  </div>
                ) : (
                  <div key={r.label} className="rich-fact">
                    <span className="rich-fact-label">{r.label}</span>
                    <span>:</span>
                    <p>
                      <InlineText text={r.text} />
                    </p>
                  </div>
                ),
              )}
            </div>
          );
        if (b.type === 'image') return <QuestionImage key={i} src={bankImageUrl(b.src)} alt={b.alt} />;
        return (
          <div key={i} className="max-w-full overflow-x-auto">
            <table className={b.header?.[0] === SEQUENCE_HEADER ? 'rich-table rich-table-equal' : 'rich-table'}>
              {b.header && (
                <thead>
                  <tr>
                    {b.header.map((h, j) => (
                      <th key={j} style={{ textAlign: b.align[j] ?? 'center' }}>
                        <InlineText text={h} />
                      </th>
                    ))}
                  </tr>
                </thead>
              )}
              <tbody>
                {b.rows.map((r, ri) => (
                  <tr key={ri}>
                    {r.map((c, j) => (
                      <td key={j} style={{ textAlign: b.align[j] ?? 'center' }} className={/^[?xX]$/.test(c.trim()) ? 'rich-blank' : undefined}>
                        <InlineText text={c} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </>
  );
}

export function QuestionImage({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (failed)
    return <div className="rounded-lg border border-dashed border-slate-300 px-3 py-2 text-xs text-slate-500">Gambar tidak dapat dimuat ({src})</div>;
  return <img src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} className="max-h-[28rem] w-auto max-w-full rounded-lg border border-slate-200 bg-white object-contain p-1" />;
}
