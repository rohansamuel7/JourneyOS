import { TriangleAlert } from "lucide-react";
import { useUnsaved } from "@/components/repair-notes";
import { useShowAll } from "@/components/ui/use-show-all";
import { When } from "@/components/ui/when";
import { label } from "@/lib/format";
import type { MaintenanceRequest } from "@/lib/maintenance-types";
import { ELSEWHERE, isIn, orderState, type Repair } from "@/lib/repairs";
import { roomAt } from "@/lib/rooms";
import "./today.css";
import "./maintenance.css";

const short = 8, states: Record<string, string> = { OPEN: "Work order open" };
const emergencies = (work: Repair[]) => work.filter(({ urgency }) => urgency === "EMERGENCY").length;

/**
 * The open work, one row for each case, emergencies first. `shown` is ALL, HOME for the chosen apartment, or one place in
 * it. `others` means that some of the work is in other apartments, and `more` that not every record was read. Without a
 * place, `onShow` lists everything again.
 */
export function LatestReports({ work, home, shown, others, selected, busy, more, about, onShow, onChoose }: {
  work: Repair[]; home?: string; shown: string; others: boolean; selected?: string; busy: boolean; more: boolean;
  about: (report: MaintenanceRequest) => string; onShow: (shown?: string) => void; onChoose: (repair: Repair) => void;
}) {
  const { ref, all, showAll } = useShowAll(".task"), room = roomAt(shown), whole = shown === "HOME", unsaved = useUnsaved();
  const found = shown === "ALL" ? work : work.filter((repair) => repair.apartmentId === home && (whole || isIn(repair, shown)));
  // An emergency is never one of the rows behind "Show all", and when a filter leaves one out, the list says so.
  const rows = all ? found : found.slice(0, Math.max(short, emergencies(found))), hidden = emergencies(work) - emergencies(found);
  return <section ref={ref} className="repair-list" aria-label="Latest reports" aria-busy={busy} tabIndex={-1}>
    <div className="task-head"><h2>{room ? `${room.name} reports` : shown === ELSEWHERE ? "Reports without a room" : "Latest reports"}</h2>
      <div className="segments" role="group" aria-label="Show">
        {others && <button type="button" aria-pressed={shown === "ALL"} onClick={() => onShow("ALL")}>All apartments</button>}
        <button type="button" aria-pressed={whole} onClick={() => onShow("HOME")}>Whole apartment</button></div></div>
    {more && <p className="task-note" role="alert"><TriangleAlert size={18} aria-hidden="true" />Only the first 1,000 records are read here, so something may be missing.</p>}
    {hidden > 0 && <p className="task-note" data-tone="danger" role="status"><TriangleAlert size={18} aria-hidden="true" /><span>{hidden === 1 ? "An open emergency is" : `${hidden} open emergencies are`} not in this list.{" "}
      <button type="button" className="text-link" onClick={() => onShow()}>Show all open reports</button></span></p>}
    {rows.length > 0 ? <ul>{rows.map((repair) => { const { id, title, place, urgency, order, reports } = repair, state = orderState(reports[0], order); return <li key={id}>
      <button type="button" className="task" aria-pressed={id === selected} onClick={() => onChoose(repair)}>
        <span className="repair-tile" data-room={place} aria-hidden="true" />
        <span className="task-words"><strong>{title} </strong><span>{about(reports[0])}, <When at={reports[0].received_at} />{reports.length > 1 && `, ${reports.length} reports`}{id !== selected && unsaved.has(id) && ", note not saved"} </span></span>
        <span className="repair-chips">{urgency && <span className="task-chip" data-urgency={urgency}>{urgency === "EMERGENCY" ? "Emergency" : "Urgent"}</span>}{" "}
          <span className="task-chip" data-state={state}>{states[state] ?? label(state)}</span></span></button></li>; })}</ul>
      : <p className="repair-none rise">{shown === "ALL" ? "No open reports." : whole ? "No open reports in this apartment." : room ? "No open reports in this room." : "No open reports without a room."}</p>}
    {found.length > rows.length && <button type="button" className="task-more" onClick={showAll}>Show all {found.length}</button>}
  </section>;
}
