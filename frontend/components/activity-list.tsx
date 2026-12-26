import type { Ref } from "react";
import { When } from "@/components/ui/when";
import { actionColor, resultOf, whatDone, type LatestActions } from "@/lib/ai-actions";
import { label } from "@/lib/format";
import { statusLook } from "@/lib/status";
import "./today.css";

const filters = { ALL: "All", NEEDS: "Needs you", MAINTENANCE: "Maintenance", LEASING: "Leasing" };
export type ActivityFilter = keyof typeof filters;
const nothing: Record<ActivityFilter, string> = { ALL: "No actions yet.", NEEDS: "Nothing here needs your review now.", MAINTENANCE: "No maintenance actions here.", LEASING: "No leasing actions here." };
const few = 12;

/** The latest actions, newest first. Their numbers are those of the blocks, so they stay the same with a filter. */
export function ActivityList({ ref, data: { page, needed, emergencies }, filter, all, chosen, onFilter, onAll, onOpen }: { ref: Ref<HTMLElement>; data: LatestActions; filter: ActivityFilter; all: boolean;
  chosen?: string; onFilter: (filter: ActivityFilter) => void; onAll: () => void; onOpen: (id: string) => void }) {
  const rows = page.items.map((run, index) => ({ run, number: index + 1, result: resultOf(run, needed) }))
    .filter(({ run, result }) => filter === "ALL" || (filter === "NEEDS" ? result.needs : run.workflow === filter));
  const whole = all || rows.length <= few || rows.findIndex(({ run }) => run.id === chosen) >= few, older = page.total - page.items.length;
  return <section className="activity-list" aria-label="What happened" ref={ref}>
    <div className="task-head"><h2>What happened</h2>
      <div className="segments" role="group" aria-label="Filter">{Object.entries(filters).map(([value, name]) =>
        <button key={value} type="button" aria-pressed={filter === value} onClick={() => onFilter(value as ActivityFilter)}>{name}</button>)}</div></div>
    <p className="activity-none" aria-live="polite">{!rows.length && nothing[filter]}</p>
    {rows.length > 0 && <ul>{(whole ? rows : rows.slice(0, few)).map(({ run, number, result }) => <li key={run.id}>
      <button type="button" className="task action-row" data-run={run.id} aria-pressed={run.id === chosen} onClick={() => onOpen(run.id)}>
        <span className="action-number" data-color={actionColor(run, result.needs)}>{number}</span>
        <span className="task-words"><strong>{whatDone(run)} </strong><span>{label(run.workflow)}, <When at={run.started_at} /> </span></span>
        <span className="action-chips">{emergencies?.has(run.id) && <span className="task-chip" data-urgency="EMERGENCY">Emergency</span>}{" "}
          <span className="action-chip" data-tone={statusLook(result.value).tone}>{result.text}</span></span></button></li>)}</ul>}
    {!whole && <button type="button" className="task-more" onClick={onAll}>Show all {rows.length}</button>}
    {older > 0 && <p className="activity-older">These are the latest {page.items.length} of {page.total.toLocaleString("en-US")}. {older === 1 ? "The older one is" : "The older ones are"} under <a className="text-link" href="#all-actions">All actions</a>.</p>}
  </section>;
}
