import { useMemo } from 'react';
import { layoutExplanation, type Content, type Row } from '../lib/explanationLayout';
import { InlineText, RichBlocks, tagTone } from './RichText';

function Rows({ rows }: { rows: Row[] }) {
  return (
    <ul className="explain-rows">
      {rows.map((r, i) => (
        <li key={i} className="explain-row">
          <span className="explain-key">{r.key}</span>
          <div className="min-w-0 flex-1 break-words">
            {r.lines.map((line, j) => (
              <p key={j}>
                <InlineText text={line} />
              </p>
            ))}
          </div>
          {r.tag && <span className={`badge shrink-0 ${tagTone(r.tag)}`}>{r.tag}</span>}
        </li>
      ))}
    </ul>
  );
}

function Contents({ content }: { content: Content[] }) {
  return <>{content.map((c, i) => (c.type === 'rows' ? <Rows key={i} rows={c.rows} /> : <RichBlocks key={i} blocks={[c.block]} />))}</>;
}

export function ExplanationBody({ text }: { text: string }) {
  const sections = useMemo(() => layoutExplanation(text), [text]);
  return (
    <div className="explanation-text">
      {sections.map((s, i) => {
        if (s.type === 'step')
          return (
            <section key={i} className="explain-step">
              <span className="explain-number">{s.no}</span>
              <div className="min-w-0 flex-1 space-y-2">
                {s.title && <h3 className="font-bold text-navy-900">{s.title}</h3>}
                <Contents content={s.content} />
              </div>
            </section>
          );
        if (s.type === 'trap')
          return (
            <div key={i} className="explain-trap">
              <strong className="text-navy-900">Awas jebakan: </strong>
              <InlineText text={s.text} />
            </div>
          );
        if (s.type === 'answer')
          return (
            <div key={i} className="explain-answer">
              JAWABAN: {s.text}
            </div>
          );
        return (
          <div key={i} className="space-y-2 py-2">
            <Contents content={s.content} />
          </div>
        );
      })}
    </div>
  );
}
