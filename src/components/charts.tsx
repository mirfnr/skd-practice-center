import { Bar, BarChart, CartesianGrid, Cell, LabelList, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { ReactNode } from 'react';

const AXIS = { fontSize: 12, fill: '#64748b' };
const GRID = '#e2e8f0';

export const STATUS_COLOR = { correct: '#15803d', wrong: '#dc2626', blank: '#94a3b8' };

function TooltipBox({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 shadow-lg">{children}</div>;
}

export interface PercentBarDatum {
  name: string;
  value: number; // 0–100
  color: string;
  detail?: string;
}

/** Single-series percentage bars (one colour per entity, labelled values). */
export function PercentBars({ data, height = 220, layout = 'horizontal' }: { data: PercentBarDatum[]; height?: number; layout?: 'horizontal' | 'vertical' }) {
  const vertical = layout === 'vertical';
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout={vertical ? 'vertical' : 'horizontal'} margin={{ top: 18, right: vertical ? 40 : 8, left: vertical ? 8 : -16, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={vertical} horizontal={!vertical} />
        {vertical ? (
          <>
            <XAxis type="number" domain={[0, 100]} tick={AXIS} tickFormatter={(v) => `${v}%`} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="name" tick={AXIS} width={150} axisLine={false} tickLine={false} />
          </>
        ) : (
          <>
            <XAxis dataKey="name" tick={AXIS} axisLine={false} tickLine={false} />
            <YAxis domain={[0, 100]} tick={AXIS} tickFormatter={(v) => `${v}%`} axisLine={false} tickLine={false} />
          </>
        )}
        <Tooltip
          cursor={{ fill: '#f1f5f9' }}
          content={({ active, payload }) =>
            active && payload?.length ? (
              <TooltipBox>
                <div className="font-semibold text-navy-900">{(payload[0].payload as PercentBarDatum).name}</div>
                <div>{(payload[0].payload as PercentBarDatum).value.toFixed(1)}%</div>
                {(payload[0].payload as PercentBarDatum).detail && <div className="text-slate-500">{(payload[0].payload as PercentBarDatum).detail}</div>}
              </TooltipBox>
            ) : null
          }
        />
        <Bar dataKey="value" radius={vertical ? [0, 4, 4, 0] : [4, 4, 0, 0]} maxBarSize={48}>
          {data.map((d) => (
            <Cell key={d.name} fill={d.color} />
          ))}
          <LabelList dataKey="value" position={vertical ? 'right' : 'top'} formatter={(v: unknown) => `${Number(v).toFixed(0)}%`} style={{ fontSize: 12, fill: '#334155', fontWeight: 600 }} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export interface OutcomeDatum {
  name: string;
  correct: number;
  wrong: number;
  blank: number;
}

/** Stacked counts of benar/salah/kosong per category. */
export function OutcomeBars({ data, height = 220, correctLabel = 'Benar / optimal' }: { data: OutcomeDatum[]; height?: number; correctLabel?: string }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="name" tick={AXIS} axisLine={false} tickLine={false} />
        <YAxis allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} />
        <Tooltip cursor={{ fill: '#f1f5f9' }} contentStyle={{ borderRadius: 8, fontSize: 12 }} />
        <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" />
        <Bar dataKey="correct" name={correctLabel} stackId="a" fill={STATUS_COLOR.correct} stroke="#fff" strokeWidth={2} maxBarSize={56} />
        <Bar dataKey="wrong" name="Salah / tidak optimal" stackId="a" fill={STATUS_COLOR.wrong} stroke="#fff" strokeWidth={2} maxBarSize={56} />
        <Bar dataKey="blank" name="Tidak dijawab" stackId="a" fill={STATUS_COLOR.blank} stroke="#fff" strokeWidth={2} radius={[4, 4, 0, 0]} maxBarSize={56} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** TKP: how many answers scored 5/4/3/2/1. */
export function TkpDistribution({ dist, height = 200 }: { dist: Record<1 | 2 | 3 | 4 | 5, number>; height?: number }) {
  const data = ([5, 4, 3, 2, 1] as const).map((k) => ({ name: `Skor ${k}`, value: dist[k] ?? 0 }));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 18, right: 8, left: -20, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="name" tick={AXIS} axisLine={false} tickLine={false} />
        <YAxis allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} />
        <Tooltip cursor={{ fill: '#f1f5f9' }} contentStyle={{ borderRadius: 8, fontSize: 12 }} formatter={(v) => [`${v} jawaban`, 'Jumlah']} />
        <Bar dataKey="value" fill="#0E9F8E" radius={[4, 4, 0, 0]} maxBarSize={48}>
          <LabelList dataKey="value" position="top" style={{ fontSize: 12, fill: '#334155', fontWeight: 600 }} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export interface TimelinePoint {
  label: string;
  value: number; // %
  detail: string;
}

export function ScoreLine({ data, height = 260 }: { data: TimelinePoint[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 12, right: 16, left: -16, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="label" tick={AXIS} axisLine={false} tickLine={false} minTickGap={16} />
        <YAxis domain={[0, 100]} tick={AXIS} tickFormatter={(v) => `${v}%`} axisLine={false} tickLine={false} />
        <Tooltip
          cursor={{ stroke: '#94a3b8', strokeDasharray: '4 4' }}
          content={({ active, payload }) =>
            active && payload?.length ? (
              <TooltipBox>
                <div className="font-semibold text-navy-900">{(payload[0].payload as TimelinePoint).value.toFixed(1)}%</div>
                <div className="text-slate-500">{(payload[0].payload as TimelinePoint).detail}</div>
              </TooltipBox>
            ) : null
          }
        />
        <Line type="monotone" dataKey="value" stroke="#0F2A4A" strokeWidth={2} dot={{ r: 4, fill: '#0F2A4A', stroke: '#fff', strokeWidth: 2 }} activeDot={{ r: 6, fill: '#F5B700', stroke: '#0F2A4A' }} />
      </LineChart>
    </ResponsiveContainer>
  );
}
