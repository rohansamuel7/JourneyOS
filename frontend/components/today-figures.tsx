"use client";

import { useState, type ReactNode } from "react";
import { FactGrid } from "@/components/ui/facts";
import { When } from "@/components/ui/when";
import type { OpenCount } from "@/lib/dashboard-api";
import type { Figure } from "@/lib/figures";
import type { MetricName, MetricsResponse } from "@/lib/records";
import "./today.css";

type Drawing = (props: { share: number; counts?: OpenCount[] }) => ReactNode;
const ink = "var(--block-text)";
const Art = ({ width, height = 44, children }: { width: number; height?: number; children: ReactNode }) =>
  <svg className="figure-art" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">{children}</svg>;

/** The same counts as the chart further down, measured from zero. */
const Line: Drawing = ({ counts }) => {
  if (!counts) return null;
  const start = counts[0].at, length = counts[counts.length - 1].at - start, top = Math.max(1, ...counts.map(({ open }) => open));
  const points = counts.map(({ at, open }) => [4 + 84 * (at - start) / length, 39 - 32 * open / top]), [x, y] = points[points.length - 1];
  return <Art width={96}><polyline points={points.join(" ")} fill="none" stroke={ink} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx={x} cy={y} r="7" fill="var(--coral-strong)" /></Art>;
};

/** Three houses, filled from the left by the share that was won back. */
const Houses: Drawing = ({ share }) => <Art width={86}>{[0, 1, 2].map((index) => {
  const x = 4 + 29 * index, fill = Math.min(1, Math.max(0, Number((share * 3 - index).toFixed(2)))), wide = 20 * fill;
  if (fill === 1) return <path key={index} d={`M${x} 42V18l11-10 11 10v24z`} fill={ink} />;
  return <g key={index}>{fill > 0 && <path d={`M${x} 40V19${wide > 10 ? `l10-9 ${wide - 10} ${0.9 * (wide - 10)}` : `l${wide} ${-0.9 * wide}`}V40z`} fill={ink} />}
    <path d={`M${x} 40V19l10-9 10 9v21z`} fill="none" stroke={ink} strokeWidth="3.5" strokeLinejoin="round" /></g>;
})}</Art>;

/** The whole dial is one hour, or one day for a longer time. */
const Dial: Drawing = ({ share }) => <Art width={70}><g fill="none" strokeWidth="9" strokeLinecap="round"><path d="M7 39a28 28 0 0 1 56 0" stroke="var(--yellow-shade)" />
  {share > 0 && <path d="M7 39a28 28 0 0 1 56 0" stroke={ink} pathLength={1} strokeDasharray={`${share} 1`} />}</g></Art>;

/** A colored card for each report that was linked, up to three. */
const Cards: Drawing = ({ share }) => {
  const fill = (index: number, color: string) => index < Math.round(share * 3) ? color : "var(--pink)";
  return <Art width={84} height={48}><g stroke={ink} strokeWidth="3.5" strokeLinejoin="round">
    <rect x="4" y="12" width="32" height="32" rx="7" fill={fill(0, "var(--block-surface)")} transform="rotate(-9 20 28)" />
    <rect x="24" y="9" width="32" height="34" rx="7" fill={fill(1, "var(--yellow)")} />
    <rect x="46" y="11" width="32" height="32" rx="7" fill={fill(2, "var(--coral-strong)")} transform="rotate(9 62 27)" /></g></Art>;
};

const drawings: Record<MetricName, Drawing> = { active_journeys: Line, leasing_recovery_rate: Houses,
  average_maintenance_resolution_time: Dial, duplicate_maintenance_work_orders_prevented: Cards };

/** Four cards. Choosing one turns it over to say how its number is counted. */
export function TodayFigures({ items, counts }: { items: Figure[]; counts?: OpenCount[] }) {
  const [turned, setTurned] = useState<Partial<Record<MetricName, boolean>>>({});
  return <section className="figures" aria-label="Primary metrics">{items.map(({ key, name, value, none, back, share }) => {
    const Picture = drawings[key];
    return <button key={key} type="button" className="metric-card" data-testid={`metric-${key}`} aria-pressed={!!turned[key]}
      onClick={() => setTurned((before) => ({ ...before, [key]: !before[key] }))}>
      {turned[key] ? <span className="metric-back rise"><span><span className="sr-only">{name}, {value}. </span>{back}</span></span>
        : <span className="metric-face"><span className="metric-name">{name} </span>
          <span className="metric-value">{none || value.length > 6 ? <span className={none ? "metric-none" : "metric-long"}>{value}</span> : value}</span>
          {share !== undefined && <Picture share={share} counts={counts} />}</span>}</button>;
  })}</section>;
}

const Period = ({ start, end }: { start: ReactNode; end: ReactNode }) =>
  <p className="metric-period">Reporting period: {start} to {end}. The lists show what was saved by then.</p>;

/**
 * Stands in for the cards and the line below them while they load, so nothing moves when they arrive. Nobody sees or hears it.
 * It names the period that is being read, because on a phone the dates decide how many rows the line takes.
 * Until the page has started nobody knows the time, and then it only takes as much room as two dates usually do.
 */
export function FiguresLoading({ now, hours }: { now?: number; hours: number }) {
  const time = (before: number) => now ? <When at={new Date(now - before).toISOString()} /> : <time>Dec 17, 2:07 PM EST</time>;
  return <><div className="figures" aria-hidden="true">{Object.keys(drawings).map((key) => <span key={key} className="metric-blank" />)}</div>
    <div className="figure-notes invisible" aria-hidden="true"><Period start={time(hours * 3600000)} end={time(0)} />
      <details><summary>How these are counted</summary></details></div></>;
}

/** The period the figures cover, and the rule behind each of them. `onWeek` is there when a longer period would show more. */
export function FigureNotes({ items, period, onWeek }: { items: Figure[]; period: MetricsResponse; onWeek?: () => void }) {
  return <section className="figure-notes" aria-label="About these figures">
    <Period start={<When at={period.start} />} end={<When at={period.end} />} />
    <details><summary>How these are counted</summary>
      <FactGrid facts={items.map(({ name, back, more }) => [name, [back, more].filter(Boolean).join(" ")])} /></details>
    {onWeek && <p>Try the last 7 days to include older activity. <button type="button" className="text-link" onClick={onWeek}>View last 7 days</button></p>}
  </section>;
}
