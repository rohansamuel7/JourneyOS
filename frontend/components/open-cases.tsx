"use client";

import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { loadOpenCounts, type OpenCount } from "@/lib/dashboard-api";
import { easternTime } from "@/lib/format";
import type { MetricsResponse } from "@/lib/records";
import { countLines, howOften } from "@/lib/trend";
import "./dashboard.css";

const reading = ({ at, open }: OpenCount) => `${open} at ${easternTime(new Date(at).toISOString())}`;

/** Points on the chart. `held` was picked with the keyboard or by pressing, and stays. `over` is under a moving mouse, and goes with it. */
type Choice = { held?: number; over?: number };

function Plot({ counts, choice, onChoose }: { counts: OpenCount[]; choice: Choice; onChoose: (choice: Choice) => void }) {
  const slider = useRef<HTMLInputElement>(null);
  const last = counts.length - 1, start = counts[0].at, length = counts[last].at - start;
  const lines = countLines(Math.max(...counts.map(({ open }) => open))), top = lines[lines.length - 1];
  const across = (at: number) => (at - start) / length * 100, up = (open: number) => open / top * 100;
  const trace = counts.map(({ at, open }) => `${across(at)},${100 - up(open)}`).join(" "), shown = choice.over ?? choice.held, mark = counts[shown ?? last];
  function follow({ clientX, currentTarget, buttons }: PointerEvent<HTMLDivElement>) {
    const box = currentTarget.getBoundingClientRect(), gaps = counts.map(({ at }) => Math.abs(across(at) - (clientX - box.left) / box.width * 100));
    const over = gaps.indexOf(Math.min(...gaps));
    onChoose({ over, held: buttons ? over : choice.held });
  }
  // A press normally takes the focus away. Here it goes to the slider, so the arrow keys go on from the pressed point.
  function press(event: MouseEvent) {
    event.preventDefault();
    slider.current?.focus({ preventScroll: true });
  }
  return <div className="plot" onPointerDown={follow} onPointerMove={follow} onPointerLeave={() => onChoose({ held: choice.held })}
    onPointerCancel={() => onChoose({})} onMouseDown={press}>
    {lines.map((count) => <div key={count} className="plot-line" style={{ bottom: `${up(count)}%` }}><span>{count}</span></div>)}
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points={trace} />
      {/* A dot for each reading. A line of no length with round ends stays round, although the picture is stretched. */}
      <path d={counts.map(({ at, open }) => `M${across(at)},${100 - up(open)}h0`).join("")} /></svg>
    {shown !== undefined && <span className="plot-cursor" style={{ left: `${across(mark.at)}%` }} />}
    <span className="plot-dot" style={{ left: `${across(mark.at)}%`, bottom: `${up(mark.open)}%` }} />
    {/* "Now" stands at the right end, so a name too close to it is left out. */}
    {counts.map(({ at, name }) => name && across(at) > 4 && across(at) < 82
      && <span key={at} className="plot-time" data-late={across(at) > 70 || undefined} style={{ left: `${across(at)}%` }}>{name}</span>)}
    <span className="plot-time plot-now">Now</span>
    {/* For the arrow keys and screen readers. Its steps are even and the times are not, so a pointer never reaches it. */}
    <input ref={slider} type="range" aria-label="Point on the open cases chart" aria-valuetext={reading(counts[choice.held ?? last])} min={0} max={last}
      value={choice.held ?? last} onChange={(event) => onChoose({ held: Number(event.target.value) })}
      onFocus={() => onChoose({ held: choice.held ?? last })} onBlur={() => onChoose({})} />
  </div>;
}

type OpenCounts = { counts?: OpenCount[]; error?: string };

/** Read once for the page, because the first card draws the same line. The last counts stay until the next ones are ready, so a refresh does not make them blink. */
export function useOpenCounts(period?: MetricsResponse): OpenCounts {
  const [state, setState] = useState<OpenCounts>({});
  useEffect(() => {
    if (!period) return;
    const controller = new AbortController();
    loadOpenCounts(period, controller.signal).then((counts) => {
      if (!controller.signal.aborted) setState({ counts });
    }).catch(() => {
      if (!controller.signal.aborted) setState({ error: "Earlier counts could not be loaded. Choose Refresh to try again." });
    });
    return () => controller.abort();
  }, [period]);
  return state;
}

export function OpenCases({ counts, error }: OpenCounts) {
  // A point belongs to the counts it was picked from, so newer ones start without one.
  const [picked, setPicked] = useState<{ counts?: OpenCount[]; choice: Choice }>({ choice: {} });
  const choice = picked.counts === counts ? picked.choice : {}, shown = choice.over ?? choice.held;
  return <section className="trend" aria-label="Open cases over time">
    <div className="trend-head"><h2>Open cases</h2>{counts && <p>{shown === undefined ? howOften(counts[0].at, counts[counts.length - 1].at) : reading(counts[shown])}</p>}</div>
    {error ? <p className="trend-empty" role="alert">{error}</p>
      : !counts ? <p className="trend-empty" aria-live="polite">Loading earlier counts…</p>
        : <Plot counts={counts} choice={choice} onChoose={(chosen) => setPicked({ counts, choice: chosen })} />}
  </section>;
}
