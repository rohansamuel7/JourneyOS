import type { ReactNode } from "react";
import type { Place, Task } from "@/lib/today";
import "./today.css";

/** Twelve windows. One with work is lit, and choosing it opens the first of its cases. */
function Building({ places, onChoose }: { places: Place[]; onChoose: (task: Task) => void }) {
  return <div className="sky-scene">
    <span className="sky-orb" /><span className="sky-ground" />
    <svg className="sky-tree" viewBox="0 0 70 104" aria-hidden="true"><rect x="31" y="50" width="8" height="54" rx="3" fill="var(--block-text)" />
      <circle cx="35" cy="36" r="32" fill="var(--tree)" /><circle cx="24" cy="28" r="9" fill="var(--tree-light)" /></svg>
    <div className="building" role="group" aria-label="Apartments">{places.map(({ number, label, tasks }, index) => tasks.length
      ? <button key={index} type="button" className="window" aria-label={label} onClick={() => onChoose(tasks[0])}><span>{number}</span></button>
      : <span key={index} className="window" aria-hidden="true"><span>{number}</span></span>)}<span className="building-door" /></div>
  </div>;
}

/** The top of Today. `children` are the controls beside the date, and `day` is only missing until the page has started. */
export function TodaySky({ day, title, line, places, busy, onChoose, children }: { day?: string; title: string; line?: string; places: Place[];
  busy: boolean; onChoose: (task: Task) => void; children: ReactNode }) {
  return <section className="sky" aria-label="Summary" aria-busy={busy}>
    <div className="sky-words">
      <div className="sky-top">{day && <p>{day}</p>}{children}</div>
      <h1>{title}</h1>
      {/* Two empty lines, as long as the usual words, so the headline does not move when they arrive. */}
      <p className="sky-line">{line ?? <>&nbsp;<br />&nbsp;</>}</p>
    </div>
    <Building places={places} onChoose={onChoose} />
  </section>;
}
