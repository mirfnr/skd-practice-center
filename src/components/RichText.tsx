import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { parseInline, parseRichText, type Inline } from '../lib/richtext';
import { assetUrl } from '../lib/bank';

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

export function RichText({ text, className = '' }: { text: string | undefined | null; className?: string }) {
  const blocks = useMemo(() => parseRichText(text), [text]);
  if (!blocks.length) return null;
  return (
    <div className={`space-y-3 leading-relaxed ${className}`}>
      {blocks.map((b, i) => {
        if (b.type === 'text')
          return (
            <p key={i} className="break-words">
              <InlineText text={b.text} />
            </p>
          );
        if (b.type === 'image') return <QuestionImage key={i} src={bankImageUrl(b.src)} alt={b.alt} />;
        return (
          <div key={i} className="max-w-full overflow-x-auto">
            <table className="rich-table">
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
    </div>
  );
}

export function QuestionImage({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (failed)
    return <div className="rounded-lg border border-dashed border-slate-300 px-3 py-2 text-xs text-slate-500">Gambar tidak dapat dimuat ({src})</div>;
  return <img src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} className="max-h-[28rem] w-auto max-w-full rounded-lg border border-slate-200 bg-white object-contain p-1" />;
}
