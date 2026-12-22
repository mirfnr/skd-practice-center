import { useMemo, useState } from 'react';
import { parseRichText } from '../lib/richtext';
import { assetUrl } from '../lib/bank';

export function RichText({ text, className = '' }: { text: string | undefined | null; className?: string }) {
  const blocks = useMemo(() => parseRichText(text), [text]);
  if (!blocks.length) return null;
  return (
    <div className={`space-y-2 leading-relaxed ${className}`}>
      {blocks.map((b, i) =>
        b.type === 'text' ? (
          <p key={i} className="whitespace-pre-wrap break-words">
            {b.text}
          </p>
        ) : (
          <div key={i} className="max-w-full overflow-x-auto">
            <table className="rich-table">
              {b.header && (
                <thead>
                  <tr>
                    {b.header.map((h, j) => (
                      <th key={j} style={{ textAlign: b.align[j] ?? 'left' }}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
              )}
              <tbody>
                {b.rows.map((r, ri) => (
                  <tr key={ri}>
                    {r.map((c, j) => (
                      <td key={j} style={{ textAlign: b.align[j] ?? 'left' }}>
                        {c}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ),
      )}
    </div>
  );
}

export function QuestionImage({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (failed)
    return <div className="rounded-lg border border-dashed border-slate-300 px-3 py-2 text-xs text-slate-500">Gambar tidak dapat dimuat ({src})</div>;
  return <img src={assetUrl(src)} alt={alt} loading="lazy" onError={() => setFailed(true)} className="max-h-96 max-w-full rounded-lg border border-slate-200 bg-white object-contain" />;
}
