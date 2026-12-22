import { useEffect, useRef, useState } from 'react';
import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PdfCrop } from '../types';
import { assetUrl } from '../lib/bank';

GlobalWorkerOptions.workerSrc = workerUrl;

// One loading task per file, shared by every crop on the page.
const docCache = new Map<string, Promise<PDFDocumentProxy>>();

export function pdfUrl(file: string): string {
  return assetUrl('pdf/' + file.split('/').map(encodeURIComponent).join('/'));
}

export function pdfPageUrl(file: string, page: number): string {
  return `${pdfUrl(file)}#page=${page}`;
}

function loadDoc(file: string): Promise<PDFDocumentProxy> {
  let p = docCache.get(file);
  if (!p) {
    p = getDocument({ url: pdfUrl(file) }).promise;
    p.catch(() => docCache.delete(file)); // allow retry after failure
    docCache.set(file, p);
  }
  return p;
}

const MAX_CANVAS_PX = 4096 * 4096;
// Fallback aspect ratio (A4 portrait) for the skeleton of a whole page.
const A4 = 842 / 595;

/**
 * Renders a full-width horizontal strip [y0, y1] of a PDF page (or the whole page when
 * y0/y1 are absent) to a canvas sized to the container width, devicePixelRatio aware.
 * Rendering starts only when the element approaches the viewport.
 */
export function PdfRegion({ crop, label }: { crop: PdfCrop; label?: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  const [width, setWidth] = useState(0);
  const [state, setState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [attempt, setAttempt] = useState(0);

  const isStrip = crop.y0 !== undefined && crop.y1 !== undefined && crop.y1 > crop.y0;
  const skeletonRatio = isStrip && crop.pageWidth ? (crop.y1! - crop.y0!) / crop.pageWidth : isStrip ? 0.25 : A4;

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: '600px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const update = () => {
      const w = Math.round(el.clientWidth);
      setWidth((prev) => (prev === 0 || Math.abs(prev - w) > 24 ? w : prev));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || !width) return;
    let cancelled = false;
    let task: { cancel(): void; promise: Promise<void> } | null = null;
    setState('loading');
    (async () => {
      try {
        const doc = await loadDoc(crop.file);
        const page = await doc.getPage(crop.page);
        if (cancelled) return;
        const base = page.getViewport({ scale: 1 });
        // Coordinates refer to pageWidth points; adapt if the rendered page size differs.
        const f = crop.pageWidth ? base.width / crop.pageWidth : 1;
        const top = isStrip ? Math.max(0, crop.y0! * f) : 0;
        const bottom = isStrip ? Math.min(base.height, crop.y1! * f) : base.height;
        const regionH = Math.max(1, bottom - top);
        const dpr = Math.min(window.devicePixelRatio || 1, 3);
        let scale = (width * dpr) / base.width;
        let cw = Math.ceil(base.width * scale);
        let ch = Math.ceil(regionH * scale);
        if (cw * ch > MAX_CANVAS_PX) {
          const k = Math.sqrt(MAX_CANVAS_PX / (cw * ch));
          scale *= k;
          cw = Math.ceil(cw * k);
          ch = Math.ceil(ch * k);
        }
        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        canvas.width = cw;
        canvas.height = ch;
        canvas.style.aspectRatio = `${cw} / ${ch}`;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas tidak tersedia');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, cw, ch);
        task = page.render({ canvas, canvasContext: ctx, viewport, transform: [1, 0, 0, 1, 0, -top * scale] });
        await task.promise;
        if (!cancelled) setState('done');
      } catch (e) {
        if (cancelled || (e instanceof Error && e.name === 'RenderingCancelledException')) return;
        console.warn('Gagal merender PDF', crop, e);
        setState('error');
      }
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [visible, width, crop.file, crop.page, crop.y0, crop.y1, crop.pageWidth, isStrip, attempt]);

  const href = pdfPageUrl(crop.file, crop.page);
  return (
    <div ref={wrap} className="w-full">
      {state === 'error' ? (
        <div className="rounded-xl border border-dashed border-red-300 bg-red-50 p-4 text-sm text-red-700">
          Gagal memuat halaman PDF ({crop.file}, hlm. {crop.page}).{' '}
          <button type="button" className="font-semibold underline" onClick={() => setAttempt((a) => a + 1)}>
            Coba lagi
          </button>{' '}
          ·{' '}
          <a className="font-semibold underline" href={href} target="_blank" rel="noreferrer">
            Buka halaman PDF
          </a>
        </div>
      ) : (
        <div className="relative">
          {state !== 'done' && <div className="w-full animate-pulse rounded-lg bg-slate-100" style={{ aspectRatio: `1 / ${skeletonRatio}` }} aria-label="Memuat" />}
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={label ?? `Halaman PDF ${crop.page}`}
            className={`block w-full rounded-lg bg-white ${state === 'done' ? '' : 'absolute left-0 top-0 opacity-0'}`}
          />
        </div>
      )}
    </div>
  );
}

export function PdfRegions({ crops, label }: { crops: PdfCrop[]; label?: string }) {
  return (
    <div className="space-y-2">
      {crops.map((c, i) => (
        <PdfRegion key={`${c.file}-${c.page}-${c.y0 ?? 'p'}-${i}`} crop={c} label={label ? `${label}${crops.length > 1 ? ` (${i + 1}/${crops.length})` : ''}` : undefined} />
      ))}
    </div>
  );
}

export function PdfSourceLinks({ crops }: { crops: PdfCrop[] }) {
  const seen = new Set<string>();
  const uniq = crops.filter((r) => {
    const k = `${r.file}#${r.page}`;
    if (!r.file || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  if (!uniq.length) return null;
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
      {uniq.map((r) => (
        <a key={`${r.file}#${r.page}`} href={pdfPageUrl(r.file, r.page)} target="_blank" rel="noreferrer" className="font-semibold text-navy-600 underline hover:text-navy-800">
          Buka halaman PDF asli (hlm. {r.page})
        </a>
      ))}
    </div>
  );
}
