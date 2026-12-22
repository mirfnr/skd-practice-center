import type { OptKey, Question, QuestionRef } from '../types';
import { PdfRegions, PdfSourceLinks } from './PdfRegion';
import { RichText } from './RichText';

export function isPdfDisplay(q: Question): boolean {
  return q.display === 'pdf' && q.questionRegions.length > 0;
}

export function QuestionBody({ question }: { question: Question }) {
  if (isPdfDisplay(question)) {
    return <PdfRegions crops={question.questionRegions} label={`Soal nomor ${question.number}`} />;
  }
  return (
    <div className="text-[15px] text-slate-800 sm:text-base">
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
  const pdf = isPdfDisplay(question);
  const noText = question.options.every((o) => !o.text.trim());

  if (noText && onSelect && !reveal) {
    // Options are inside the PDF strip: big A–E answer buttons.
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
              className={`h-14 rounded-xl border-2 text-xl font-bold transition-colors sm:h-16 ${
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
    <div className="space-y-2.5" role={onSelect ? 'radiogroup' : undefined}>
      {question.options.map((o) => {
        const chosen = selected === o.key;
        const isAnswer = !isTkp && question.answer === o.key;
        const tkp = question.tkpScores?.[o.key];
        let tone = 'border-slate-200 bg-white';
        let keyTone = 'border-slate-300 bg-white text-slate-600';
        if (!reveal && chosen) {
          tone = 'border-navy-700 bg-navy-50 ring-2 ring-navy-100';
          keyTone = 'border-navy-800 bg-navy-800 text-white';
        }
        if (reveal) {
          if (isAnswer || (isTkp && tkp === 5)) {
            tone = 'border-emerald-500 bg-emerald-50';
            keyTone = 'border-emerald-600 bg-emerald-600 text-white';
          } else if (chosen) {
            tone = 'border-red-400 bg-red-50';
            keyTone = 'border-red-500 bg-red-500 text-white';
          }
          if (chosen) tone += ' ring-2 ring-navy-200';
        }
        const content = (
          <>
            <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-sm font-bold ${keyTone}`}>{o.key}</span>
            <span className="min-w-0 flex-1 pt-1">
              {o.text.trim() ? <RichText text={o.text} /> : <span className="text-sm text-slate-400">Opsi {o.key}{pdf ? ' (lihat soal)' : ''}</span>}
            </span>
            {reveal && (
              <span className="flex shrink-0 flex-col items-end gap-1 pt-1 text-xs font-semibold">
                {isTkp && typeof tkp === 'number' && <span className="badge bg-navy-800 text-white">Skor {tkp}</span>}
                {isAnswer && <span className="badge bg-emerald-600 text-white">Kunci</span>}
                {chosen && <span className="badge bg-navy-100 text-navy-800">Jawaban Anda</span>}
              </span>
            )}
          </>
        );
        const cls = `flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors duration-150 ${tone}`;
        return onSelect ? (
          <button key={o.key} type="button" role="radio" aria-checked={chosen} className={`${cls} hover:border-navy-400`} onClick={() => onSelect(o.key)}>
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

/** Answer key summary line, useful when options are only in the PDF. */
export function AnswerKey({ question }: { question: Question }) {
  if (question.category === 'TKP') {
    const entries = question.options.map((o) => [o.key, question.tkpScores?.[o.key]] as const).filter(([, v]) => typeof v === 'number');
    if (!entries.length) return <p className="text-sm text-slate-500">Skor TKP tidak tersedia pada sumber.</p>;
    return (
      <div className="flex flex-wrap gap-2 text-sm">
        <span className="font-semibold text-navy-900">Skor per opsi:</span>
        {entries.map(([k, v]) => (
          <span key={k} className={`badge ${v === 5 ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-700'}`}>
            {k} = {v}
          </span>
        ))}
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
  const showPages = question.explanationRegions.length > 0 && (question.display !== 'text' || !hasText);
  const links = [...question.questionRegions, ...question.explanationRegions];
  return (
    <div className="space-y-3 rounded-xl border border-accent-300 bg-accent-50 p-4">
      <div className="text-sm font-bold text-navy-900">Pembahasan</div>
      {hasText && <RichText text={question.explanation} className="text-sm text-slate-700" />}
      {showPages && <PdfRegions crops={question.explanationRegions} label={`Pembahasan soal ${question.number}`} />}
      {!hasText && !showPages && <p className="text-sm text-slate-500">Pembahasan tidak tersedia pada sumber.</p>}
      <PdfSourceLinks crops={links} />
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
