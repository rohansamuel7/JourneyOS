import { useRef } from "react";
import { TriangleAlert } from "lucide-react";
import { useUnsaved } from "@/components/repair-notes";
import { AreaIcon } from "@/components/ui/area-icon";
import { useShowAll } from "@/components/ui/use-show-all";
import { partOfReports } from "@/lib/emergency";
import { mostRecords } from "@/lib/maintenance-api";
import { emergencies, type Kind, type Task } from "@/lib/today";
import "./today.css";

const kinds: [Kind | undefined, string][] = [[undefined, "All"], ["MAINTENANCE", "Maintenance"], ["LEASING", "Leasing"]];
const short = 8;

/** What needs someone, one row for each case. `hidden` is how many emergencies the filter leaves out. `incomplete` means that a detail could not be read, `cut` that not every report was, and `more` that older cases were not checked. */
export function TodayTasks({ tasks, kind, hidden, selected, incomplete, cut, more, onKind, onChoose }: { tasks: Task[]; kind?: Kind; hidden: number; selected?: string;
  incomplete: boolean; cut: boolean; more: boolean; onKind: (kind?: Kind) => void; onChoose: (task: Task) => void }) {
  const { ref, all, showAll } = useShowAll<HTMLDivElement>(".task"), everything = useRef<HTMLButtonElement>(null), unsaved = useUnsaved();
  // An emergency is never one of the rows behind "Show all".
  const least = Math.max(short, emergencies(tasks));
  // A window can choose a case further down than the first few, which has to be in the list as well.
  const whole = all || tasks.findIndex((task) => task.id === selected) >= least;
  return <div className="task-list" ref={ref}>
    <div className="task-head"><h2>Needs you</h2>
      <div className="segments" role="group" aria-label="Filter">{kinds.map(([value, name]) =>
        <button key={name} ref={value ? undefined : everything} type="button" aria-pressed={kind === value} onClick={() => onKind(value)}>{name}</button>)}</div></div>
    {incomplete && <p className="task-note" role="alert"><TriangleAlert size={18} aria-hidden="true" />Some details could not be loaded, so emergency labels may be missing. Choose Refresh to try again.</p>}
    {cut && <p className="task-note" role="alert"><TriangleAlert size={18} aria-hidden="true" />{partOfReports}</p>}
    {hidden > 0 && <p className="task-note" data-tone="danger" role="status"><TriangleAlert size={18} aria-hidden="true" /><span>{hidden === 1 ? "An open emergency is" : `${hidden} open emergencies are`} not in this list.{" "}
      {/* It goes away with the note, and the keyboard goes to the filter it has changed. */}
      <button type="button" className="text-link" onClick={() => { onKind(); everything.current?.focus(); }}>Show everything</button></span></p>}
    {tasks.length > 0 ? <ul>{(whole ? tasks : tasks.slice(0, least)).map((task) => <li key={task.id}>
      <button type="button" className="task" aria-pressed={task.id === selected} onClick={() => onChoose(task)}>
        <span className="task-icon" data-kind={task.kind}><AreaIcon name={task.kind === "LEASING" ? "leasing" : "repair"} /></span>
        <span className="task-words"><strong>{task.title} </strong><span>{task.meta}{task.id !== selected && unsaved.has(task.id) && ", note not saved"} </span></span>
        {task.urgency && <span className="task-chip" data-urgency={task.urgency}>{task.urgency === "EMERGENCY" ? "Emergency" : "Urgent"}</span>}</button></li>)}</ul>
      : <div className="task-empty rise"><strong>All clear here</strong><p>Nothing in this list needs a decision.</p></div>}
    {!whole && tasks.length > least && <button type="button" className="task-more" onClick={showAll}>Show all {tasks.length}</button>}
    {more && <p className="task-note">Only the latest {mostRecords.toLocaleString("en-US")} cases are checked here.</p>}
  </div>;
}
