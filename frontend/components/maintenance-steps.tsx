"use client";

import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { Notes } from "@/components/repair-notes";
import { orderReused, savedText } from "@/components/today-actions";
import { ActionButton } from "@/components/ui/action-button";
import { Select } from "@/components/ui/fields";
import { EventLog, When } from "@/components/ui/when";
import { dangerIn } from "@/lib/emergency";
import type { PendingMutation } from "@/lib/leasing-types";
import { feedbackRequest, orderRequest, workRequest } from "@/lib/maintenance-requests";
import type { MaintenanceBundle, MaintenanceOrderDetail, MaintenanceRequest } from "@/lib/maintenance-types";
import { displayMessage } from "@/lib/presentation";
import "./today.css";

/** `told` is the short message once a step is saved, and `reused` the one when the work order was there already. `words` are what someone wrote for it, and `reviewed` is the work order, when the step was a review. */
export type RepairStep = PendingMutation & { told: string; reused?: string; words?: string; reviewed?: string };
type Field = keyof Notes;
const fields: Record<Field, string> = { order: "Why is a new work order needed?", repair: "What was repaired?", urgent: "Why does this need urgent review?", feedback: "Resident feedback" };
type Writing = { blocked: boolean; notes: Notes; onNote: (field: Field, words: string) => void };
type Steps = Writing & { title: string; onRun: (step: RepairStep) => void };

const nextStep: Record<string, string> = {
  OPEN: "Next: Start work when the repair begins.",
  IN_PROGRESS: "Next: Describe the completed repair below, then mark it resolved.",
  RESOLVED: "The repair is resolved. You can save resident feedback or close the case.",
};

/** The fields that a repair has now. */
function fieldsOf(detail: MaintenanceOrderDetail | null): Field[] {
  if (!detail) return ["order"];
  const { status, escalated_at: raised } = detail.work_order;
  if (status === "RESOLVED" || status === "CLOSED") return ["feedback"];
  const urgent: Field[] = raised ? [] : ["urgent"];
  return status === "IN_PROGRESS" ? ["repair", ...urgent] : urgent;
}
/** Words whose field has gone, because somebody else moved the repair on. */
export const lostWords = (notes: Notes, detail: MaintenanceOrderDetail | null): string[] =>
  Object.entries(notes).flatMap(([field, words]) => words.trim() && !fieldsOf(detail).includes(field as Field) ? [words.trim()] : []);

/** One note and the button that saves it. Without words it says what is missing. */
function NoteForm({ field, missing, hint, button, quiet, blocked, notes, children, onNote, onSave }: Writing & { field: Field; missing: string; hint?: string; button: string;
  quiet?: boolean; children?: ReactNode; onSave: (words: string) => void }) {
  const words = notes[field] ?? "", [empty, setEmpty] = useState(false), id = useId();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (blocked) return;
    if (words.trim()) return onSave(words.trim());
    setEmpty(true);
    event.currentTarget.querySelector("textarea")?.focus();
  }
  return <form className="task-form" onSubmit={submit}>
    <div className="field"><label htmlFor={id}>{fields[field]}</label>
      <textarea id={id} rows={2} maxLength={2000} value={words} aria-invalid={empty} aria-describedby={[empty && `${id}-missing`, hint && `${id}-hint`].filter(Boolean).join(" ") || undefined}
        onChange={(event) => { onNote(field, event.target.value); setEmpty(false); }} /></div>
    {empty && <p id={`${id}-missing`} className="task-missing" role="alert">{missing}</p>}
    {children}
    {hint && <p id={`${id}-hint`} className="task-hint">{hint}</p>}
    <ActionButton type="submit" variant={quiet ? "outline" : "default"} className="task-go" blocked={blocked}>{button}</ActionButton>
  </form>;
}

/** What can be done next with a report: create its work order, or move the repair on. A started repair can also be reviewed, once until there is news about it. */
export function NextStep({ report, data: { detail, journey }, title, onRun, ...writing }: Steps & { report: MaintenanceRequest; data: MaintenanceBundle }) {
  const { blocked } = writing;
  if (!detail) return <NoteForm field="order" missing="Write the reason first." button="Create work order" {...writing}
    hint="Review this report before creating a work order. It will stay separate from other issues."
    onSave={(words) => onRun({ ...orderRequest(report.id, journey, words), words, told: `Work order created: ${title}`, reused: `${title}: ${orderReused}` })} />;
  const { id, status, priority, category, reviewed_at: reviewed } = detail.work_order;
  return <>
    <p className="task-next">{nextStep[status] ?? "This case is closed. Its repair and feedback are saved below."}</p>
    {status === "OPEN" && <ActionButton className="task-go" blocked={blocked} onPress={() => onRun({ ...workRequest(detail, "START_WORK"), told: `Work started: ${title}` })}>Start work</ActionButton>}
    {status === "IN_PROGRESS" && <>
      <NoteForm field="repair" missing="Describe the repair first." button="Mark resolved" {...writing}
        hint="Marking resolved saves these details, and the repair then counts as finished. You can close the case afterwards."
        onSave={(words) => onRun({ ...workRequest(detail, "RESOLVE_WORK", words), words, told: `Repair resolved: ${title}` })} />
      {reviewed ? <div className="task-form">
        <p className="task-hint">Reviewed <When at={reviewed} />. A new report about this repair asks for another look.</p>
        <ActionButton variant="outline" className="task-go" blocked={blocked}
          onPress={() => onRun({ ...workRequest(detail, "UNREVIEW_WORK"), told: `Review undone: ${title}` })}>Undo review</ActionButton></div> : <div className="task-form">
        <p className="task-hint">{priority === "URGENT" ? "Reviewed, the case leaves the list on Today but stays open here. A new report about it brings it back."
          : "This saves that someone looked at the repair. It stays open here."}</p>
        <ActionButton variant="outline" className="task-go" blocked={blocked}
          onPress={() => onRun({ ...workRequest(detail, "REVIEW_WORK"), told: savedText("REVIEW", "", title, category, dangerIn(detail.requests.items.map(({ triage }) => triage))), reviewed: id })}>Mark as reviewed</ActionButton></div>}
    </>}
    {status === "RESOLVED" && <ActionButton className="task-go" blocked={blocked} onPress={() => onRun({ ...workRequest(detail, "CLOSE_WORK"), told: `Case closed: ${title}` })}>Close case</ActionButton>}
  </>;
}

/** An open repair can be raised to urgent once. */
export function UrgentFlag({ detail, title, onRun, ...writing }: Steps & { detail: MaintenanceOrderDetail }) {
  if (!fieldsOf(detail).includes("urgent")) return null;
  return <div className="part"><NoteForm field="urgent" missing="Write the reason first." button="Flag for urgent review" quiet {...writing}
    hint="This flags the issue for attention here. It does not contact anyone."
    onSave={(words) => onRun({ ...workRequest(detail, "ESCALATE_WORK", words), words, told: `Flagged for urgent review: ${title}` })} /></div>;
}

/** What the resident thinks of a finished repair. No rating is chosen at first, so one that nobody gave is never saved. */
export function Feedback({ detail, resident, title, onRun, ...writing }: Steps & { detail: MaintenanceOrderDetail; resident: string }) {
  const [rating, setRating] = useState(""), [unrated, setUnrated] = useState(false), field = useRef<HTMLSelectElement>(null), id = useId();
  if (!fieldsOf(detail).includes("feedback")) return null;
  function save(words: string) {
    if (rating) return onRun({ ...feedbackRequest(detail, resident, words, rating === "NONE" ? null : Number(rating)), words, told: `Feedback saved: ${title}` });
    setUnrated(true);
    field.current?.focus();
  }
  return <div className="part"><NoteForm field="feedback" missing="Write what they said first." button="Save resident feedback" quiet={detail.work_order.status === "RESOLVED"} {...writing}
    hint="Feedback is not checked for danger. Save a new problem as a new report." onSave={save}>
    <div className="field"><label htmlFor={id}>Resident rating</label><Select ref={field} id={id} value={rating} aria-invalid={unrated} aria-describedby={unrated ? `${id}-missing` : undefined}
      onChange={(event) => { setRating(event.target.value); setUnrated(false); }}>
      <option value="" disabled>Choose a rating</option>{[1, 2, 3, 4, 5].map((value) => <option key={value} value={value}>{value} out of 5</option>)}
      <option value="NONE">Not provided</option></Select></div>
    {unrated && <p id={`${id}-missing`} className="task-missing" role="alert">Choose a rating first, or “Not provided” if they gave none.</p>}</NoteForm></div>;
}

export function FeedbackHistory({ feedback }: Pick<MaintenanceOrderDetail, "feedback">) {
  if (!feedback.length) return null;
  return <section className="part" aria-label="Recorded resident feedback"><h3>Resident feedback history</h3>
    <EventLog entries={feedback.map((item, index) => ({ id: String(index), at: item.occurred_at, title: displayMessage(item.comment),
      text: item.rating === null ? undefined : `${item.rating} out of 5` }))} /></section>;
}
