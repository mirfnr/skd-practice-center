import type { OptKey, Question, QuestionRef } from '../types';
import { scoreTone } from '../lib/scoreTone';
import { RichText } from './RichText';

export function QuestionBody({ question }: { question: Question }) {
  return (
    <div className="question-text">
      {question.text.trim() ? <RichText text={question.text} /> : <p className="text-sm text-slate-400">Teks soal tidak tersedia.</p>}
    </div>
  );
}

interface OptionProps {
  question: Question;
  selected?: OptKey | null;
  onSelect?: (key: OptKey) => void;
  /** Show the answer key / TKP scores (never during an exam). */
  reveal?: boolean;
}

export function OptionList({ question, selected, onSelect, reveal }: OptionProps) {
  const isTkp = question.category === 'TKP';
  const noText = question.options.every((o) => !o.text.trim());

  if (noText && onSelect && !reveal) {
    // Figural: the options are drawn in the figure above, so only the A–E keys are needed.
    return (
      <div className="grid grid-cols-5 gap-2 sm:gap-3" role="radiogroup" aria-label="Pilih jawaban">
        {question.options.map((o) => {
          const chosen = selected === o.key;
          return (
            <button
              key={o.key}
              type="button"
              role="radio"
              aria-checked={chosen}
              onClick={() => onSelect(o.key)}
              className={`h-14 cursor-pointer rounded-xl border-2 text-xl font-bold transition-colors sm:h-16 ${
                chosen ? 'border-navy-800 bg-navy-800 text-white' : 'border-slate-300 bg-white text-navy-800 hover:border-navy-400 hover:bg-navy-50'
              }`}
            >
              {o.key}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-3" role={onSelect ? 'radiogroup' : undefined}>
      {question.options.map((o) => {
        const chosen = selected === o.key;
        const isAnswer = !isTkp && question.answer === o.key;
        const tkp = question.tkpScores?.[o.key];
        let tone = 'option-plain';
        if (!reveal && chosen) tone = 'option-solid bg-navy-800';
        if (reveal) {
          if (isAnswer || (isTkp && tkp === 5)) {
            tone = 'option-solid bg-green-700';
          } else if (chosen) {
            tone = 'option-solid bg-red-600';
          }
        }
        const content = (
          <>
            <span className="w-5 shrink-0 text-center text-xs">{o.key}</span>
            <span className="min-w-0 flex-1">
              {o.text.trim() ? <RichText text={o.text} /> : <span className="font-normal opacity-70">Opsi {o.key} (lihat gambar)</span>}
            </span>
            {reveal && (
              <span className="flex shrink-0 flex-col items-end gap-1">
                {isTkp && typeof tkp === 'number' && <span className={`badge ${scoreTone(tkp)}`}>Skor {tkp}</span>}
                {isAnswer && <span className="badge bg-white text-green-800">Kunci</span>}
                {chosen && <span className="badge bg-navy-100 text-navy-800">Jawaban Anda</span>}
              </span>
            )}
          </>
        );
        const cls = `option ${tone}`;
        return onSelect ? (
          <button key={o.key} type="button" role="radio" aria-checked={chosen} className={cls} onClick={() => onSelect(o.key)}>
            {content}
          </button>
        ) : (
          <div key={o.key} className={cls}>
            {content}
          </div>
        );
      })}
    </div>
  );
}

/** Answer key summary line, useful when options are only in a figure. */
export function AnswerKey({ question }: { question: Question }) {
  if (question.category === 'TKP') {
    const entries = question.options.map((o) => [o.key, question.tkpScores?.[o.key]] as const).filter(([, v]) => typeof v === 'number');
    if (!entries.length) return <p className="text-sm text-slate-500">Skor TKP tidak tersedia pada sumber.</p>;
    return (
      <div className="text-sm">
        <div className="mb-1.5 font-semibold text-navy-900">Skor per opsi</div>
        <table className="border-collapse bg-white text-center font-semibold tabular-nums" aria-label="Skor per opsi, dari yang tertinggi">
          <tbody>
            {[...entries]
              .sort(([, a], [, b]) => (b ?? 0) - (a ?? 0))
              .map(([k, v]) => (
                <tr key={k}>
                  <th scope="row" className={`w-14 border border-slate-300 py-1 ${scoreTone(v)}`}>
                    {v}
                  </th>
                  <td className="w-14 border border-slate-300 py-1 text-navy-900">{k}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    );
  }
  return (
    <p className="text-sm">
      <span className="font-semibold text-navy-900">Kunci jawaban: </span>
      {question.answer ? <span className="badge bg-emerald-600 text-white">{question.answer}</span> : <span className="text-slate-500">tidak tersedia pada sumber</span>}
    </p>
  );
}

export function Explanation({ question }: { question: Question }) {
  const hasText = !!question.explanation.trim();
  return (
    <div className="space-y-3 border-t border-slate-200 pt-4">
      <div className="text-sm font-bold text-navy-900">Pembahasan</div>
      {hasText ? <RichText text={question.explanation} className="explanation-text" /> : <p className="text-sm text-slate-500">Pembahasan tidak tersedia pada sumber.</p>}
      <p className="text-xs text-slate-500">
        Sumber: {question.pdfTitle} (JadiASN) · soal nomor {question.number}
      </p>
    </div>
  );
}

export function QuestionMeta({ question, notes }: { question: QuestionRef; notes?: string[] }) {
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
        <span className="badge bg-slate-100 text-slate-700">{question.subtopic}</span>
        <span>
          PDF {question.pdf} · No. {question.number}
        </span>
        {question.difficulty && <span className="badge bg-navy-50 capitalize text-navy-700">{question.difficulty}</span>}
        {question.needsReview && <span className="badge bg-amber-100 text-amber-800">Perlu ditinjau</span>}
      </div>
      {notes && notes.length > 0 && <p className="text-xs text-amber-700">Catatan ekstraksi: {notes.join('; ')}</p>}
    </div>
  );
}
