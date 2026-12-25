import type { RefObject } from "react";
import { ShieldAlert } from "lucide-react";
import type { NewReport } from "@/components/new-report";
import { ActionButton } from "@/components/ui/action-button";
import { ActionOutcome, unclear } from "@/components/ui/action-outcome";
import { reportNotice } from "@/lib/emergency";
import type { CustomerRecord } from "@/lib/records";
import { draftHint, longest } from "@/lib/report-draft";
import { roomsIn } from "@/lib/rooms";
import "./maintenance.css";

/** The form for a new report. The room in its heading is the one its words name, so it is the one the report will be saved for. `onOther` leads to the other residents, if there are any. */
export function ReportForm({ report, resident, field, onOther }: {
  report: NewReport; resident?: CustomerRecord; field: RefObject<HTMLTextAreaElement | null>; onOther?: () => void;
}) {
  const { draft, problem, busy, blocked, result, error, retry } = report, [room] = roomsIn(draft.text);
  const urgent = result?.triage?.priority === "URGENT" ? reportNotice(result.triage) : undefined, ready = !!resident?.apartment_id;
  const hint = !resident ? "There is no resident yet, so nothing can be reported." : !ready ? "This resident has no apartment, so nothing can be reported for them." : blocked ? undefined : draftHint(draft);
  return <section className="report-form" aria-label="Maintenance intake" tabIndex={-1}><form noValidate onSubmit={(event) => { event.preventDefault(); report.save(); }}>
    <h2>{room ? `New ${room.name.toLowerCase()} report` : "New report"}</h2>
    <label htmlFor="report-words">Describe it in {resident ? `${resident.display_name}'s` : "the resident's"} words</label>
    <textarea ref={field} id="report-words" maxLength={longest} value={draft.text} readOnly={blocked} aria-invalid={!!problem}
      aria-describedby={problem ? "report-problem report-hint" : "report-hint"} onChange={(event) => report.write({ ...draft, text: event.target.value, example: false })} />
    {problem && <p id="report-problem" className="task-missing" role="alert">{problem}</p>}
    {/* Always here, because a screen reader may skip words that arrive together with their place. */}
    <p id="report-hint" className="report-hint" aria-live="polite">{hint}</p>
    {/* A screen reader has to hear this at once. The short message at the bottom does not have the guidance. */}
    {urgent && <div className="notice" data-tone="danger" role="alert"><ShieldAlert size={20} aria-hidden="true" /><div><strong>Report saved. {urgent.heading}</strong>{urgent.guidance && <p>{urgent.guidance}</p>}</div></div>}
    <ActionOutcome result={result && unclear(result) ? result : undefined} error={error} retryName="Retry last action" onRetry={retry} />
    <ActionButton type="submit" className="task-go" blocked={blocked || !ready}>{busy ? "Saving report..." : "Save report and check urgency"}</ActionButton>
    <p>Urgent flags are saved here only. No responder or emergency service is contacted.</p>
    {onOther && <button type="button" className="text-link" onClick={onOther}>Choose another resident</button>}
  </form></section>;
}
