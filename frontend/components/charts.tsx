"use client";

import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { cn } from "cn";
import { useState } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { useDrawOnce } from "@/hooks/use-motion";
import { Section } from "@/components/states";
import { formatDay, formatNumber } from "@/lib/format";
import type { DayCount } from "@/types/api";

const AXIS = { stroke: "transparent", tick: { fill: "var(--muted-foreground)", fontSize: 12 }, tickLine: false } as const;

function ChartTooltip({ active, payload, label, names }: {
  active?: boolean; payload?: { dataKey?: unknown; value?: unknown; color?: string }[]; label?: unknown; names: Record<string, string>;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-input bg-popover px-3 py-2 text-sm">
      <p className="mb-1 text-muted-foreground">{formatDay(String(label))}</p>
      {payload.map((entry) => (
        <p key={String(entry.dataKey)} className="flex items-center gap-2">
          <span className="h-0.5 w-3" style={{ background: entry.color }} />
          <span className="figures">{formatNumber(Number(entry.value))}</span>
          <span className="text-muted-foreground">{names[String(entry.dataKey)]}</span>
        </p>
      ))}
    </div>
  );
}

/** Marks the day collecting began, so quiet days before it are not mistaken for quiet days on the web. */
function startLine(days: { date: string }[], since?: string) {
  const at = days.findIndex((day) => day.date === since);
  if (at < 0) return null;
  // Written above the plot, so the line it describes never runs through it.
  const label = ({ viewBox }: { viewBox?: { x?: number; y?: number } }) => (
    <text x={(viewBox?.x ?? 0) + (at > days.length / 2 ? 2 : -2)} y={(viewBox?.y ?? 0) - 7} textAnchor={at > days.length / 2 ? "end" : "start"} fill="var(--foreground)" fontSize={12}>
      Collecting since {formatDay(since!)}
    </text>
  );
  return <ReferenceLine x={since} stroke="var(--foreground)" strokeDasharray="2 3" label={label} />;
}

/** Bars per day. Used for collection volume, where each day stands alone. */
export function DailyBars({ data, name, since, height = 200 }: { data: DayCount[]; name: string; since?: string; height?: number }) {
  const { ref, seen, draw } = useDrawOnce<HTMLDivElement>(`bars ${name}`);
  return (
    <div ref={ref} style={{ height }} role="img" aria-label={`${name} per day: ${data.map((d) => `${formatDay(d.date)} ${d.count}`).join(", ")}`}>
      {seen && (<ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height }}>
        <BarChart data={data} margin={{ top: 22, right: 0, bottom: 0, left: -22 }} barCategoryGap={2}>
          <CartesianGrid vertical={false} stroke="var(--chart-5)" />
          <XAxis dataKey="date" {...AXIS} tickFormatter={formatDay} minTickGap={28} />
          <YAxis {...AXIS} allowDecimals={false} width={52} />
          <Tooltip cursor={{ fill: "rgb(255 255 255 / 6%)" }} content={<ChartTooltip names={{ count: name }} />} />
          {startLine(data, since)}
          <Bar dataKey="count" fill="var(--chart-1)" radius={[3, 3, 0, 0]} maxBarSize={40} isAnimationActive={draw} animationDuration={500} animationEasing="cubic-bezier(0.2, 0.8, 0.2, 1)" />
        </BarChart>
      </ResponsiveContainer>)}
    </div>
  );
}

/** This period as an area. The one before it is a dashed line on the same axis, when it was collected in full. */
export function PeriodComparison({ current, previous, since, height = 260 }: {
  current: DayCount[]; previous?: DayCount[]; since?: string; height?: number;
}) {
  const { ref, seen, draw } = useDrawOnce<HTMLDivElement>("published");
  const data = current.map((day, i) => ({ date: day.date, current: day.count, previous: previous?.[i]?.count ?? 0 }));
  return (
    <>
      {previous && (
        <div className="mb-3 flex gap-5 text-sm text-muted-foreground">
          <span className="flex items-center gap-2"><span className="h-[3px] w-4 bg-chart-1" /> This period</span>
          <span className="flex items-center gap-2"><span className="w-4 border-t-2 border-dashed border-chart-3" /> Period before</span>
        </div>
      )}
      <div ref={ref} style={{ height }} role="img" aria-label={`Items published per day${previous ? ", this period compared with the one before" : ""}`}>
        {seen && (<ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 800, height }}>
          <ComposedChart data={data} margin={{ top: 22, right: 4, bottom: 0, left: -22 }}>
            <CartesianGrid vertical={false} stroke="var(--chart-5)" />
            <XAxis dataKey="date" {...AXIS} tickFormatter={formatDay} minTickGap={36} />
            <YAxis {...AXIS} allowDecimals={false} width={52} />
            <Tooltip cursor={{ stroke: "var(--chart-3)" }} content={<ChartTooltip names={{ current: "this period", previous: "same day, period before" }} />} />
            <Area dataKey="current" type="linear" stroke="var(--chart-1)" strokeWidth={2.5} fill="var(--chart-4)" fillOpacity={0.6} isAnimationActive={draw} animationDuration={500} animationEasing="cubic-bezier(0.2, 0.8, 0.2, 1)" />
            {previous && <Line dataKey="previous" type="linear" stroke="var(--chart-3)" strokeWidth={1.75} strokeDasharray="4 4" dot={false} isAnimationActive={draw} animationDuration={500} animationEasing="cubic-bezier(0.2, 0.8, 0.2, 1)" />}
            {startLine(data, since)}
          </ComposedChart>
        </ResponsiveContainer>)}
      </div>
    </>
  );
}

/** One small chart per topic. All share a scale, so heights can be compared. */
export function SmallMultiple({ dates, points, max, name }: { dates: string[]; points: number[]; max: number; name: string }) {
  const { ref, seen, draw } = useDrawOnce<HTMLDivElement>(`topic ${name}`);
  const data = dates.map((date, i) => ({ date, count: points[i] }));
  return (
    <div ref={ref} className="h-20" role="img" aria-label={`${name} per day, peak ${Math.max(...points)}`}>
      {seen && (<ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 300, height: 80 }}>
        <AreaChart data={data} margin={{ top: 4, right: 1, bottom: 1, left: 1 }}>
          <XAxis dataKey="date" hide />
          <YAxis domain={[0, max]} hide />
          <Tooltip cursor={{ stroke: "var(--chart-3)" }} content={<ChartTooltip names={{ count: "items" }} />} />
          <Area dataKey="count" type="linear" stroke="var(--chart-1)" strokeWidth={2.5} fill="var(--chart-4)" fillOpacity={0.6} isAnimationActive={draw} animationDuration={500} animationEasing="cubic-bezier(0.2, 0.8, 0.2, 1)" />
        </AreaChart>
      </ResponsiveContainer>)}
    </div>
  );
}

export interface Rank {
  key: string;
  label: string;
  count: number;
  previous: number;
}

/** Two bars per row on one scale: this period in off-white, the one before it thin and green underneath. */
export function RankBars({ id, rows, compare, children }: {
  id: string; rows: Rank[]; compare: boolean; children: (row: Rank, className: string) => React.ReactNode;
}) {
  const max = Math.max(...rows.map((row) => Math.max(row.count, compare ? row.previous : 0)), 1);
  const { ref, seen, draw } = useDrawOnce<HTMLUListElement>(`ranks ${id}`);
  const bar = (count: number, i: number) => ({ transform: `scaleX(${seen ? count / max : 0})`, ...(draw ? { transitionDelay: `${i * 30}ms` } : { transition: "none" }) });
  return (
    <ul ref={ref} className="-my-2.5">
      {rows.map((row, i) => (
        <li key={row.key} className="group relative border-t py-2.5 first:border-t-0">
          <span className="flex items-baseline gap-3">
            {children(row, "min-w-0 flex-1 truncate text-left decoration-1 underline-offset-4 group-hover:underline after:absolute after:inset-0")}
            <span className="figures">{formatNumber(row.count)}</span>
            {compare && <Change previous={row.previous} />}
          </span>
          <span aria-hidden className="mt-1.5 block">
            <span className="bar block h-2 rounded-r-sm bg-chart-1" style={bar(row.count, i)} />
            {compare && <span className="bar mt-0.5 block h-1 bg-chart-3" style={bar(row.previous, i)} />}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Change({ previous }: { previous: number }) {
  return <span className="figures min-w-[4.6rem] text-right text-sm text-muted-foreground">was {formatNumber(previous)}</span>;
}

/** A section whose chart can be swapped for the numbers behind it. */
export function ChartPanel({ title, description, head, rows, className, children }: {
  title: string; description?: React.ReactNode; head: string[]; rows: (string | number)[][]; className?: string; children: React.ReactNode;
}) {
  const [table, setTable] = useState(false);
  return (
    <Section
      title={title} description={description} className={className}
      action={
        <Button variant="ghost" size="sm" aria-pressed={table} label={table ? "Show chart" : "Show numbers"} onClick={() => setTable(!table)} />
      }
    >
      <Card padding={5}>{table ? (
        <div className="scroll-slim max-h-80 overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-card text-left text-muted-foreground">
              <tr>{head.map((h, i) => <th key={h} className={cn("py-2 pr-4 font-medium", i > 0 && "text-right")}>{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((row, r) => (
                <tr key={r}>{row.map((cell, i) => <td key={i} className={cn("py-1.5 pr-4", i > 0 && "figures text-right")}>{cell}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : children}</Card>
    </Section>
  );
}
