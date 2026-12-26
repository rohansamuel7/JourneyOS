"use client";

import { useId, useState, type FormEvent } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { easternTime, label, rent } from "@/lib/format";
import type { Step, TaskDetails } from "@/lib/task-details";
import "./today.css";

type Field = { name: string; missing: string; options?: [value: string, text: string][] };
/** `other` is a quieter button, for the other step that is possible now. */
type Form = { button: string; other?: string; field?: Field; hint?: string };

/** What each step asks for. Nothing is chosen beforehand, so a decision is never saved by accident. */
function formFor(step: Exclude<Step, "NONE">, details: TaskDetails, unit: (apartmentId: string) => string): Form {
  const lead = details.kind === "LEASING" ? details : undefined;
  switch (step) {
    case "START": return { button: "Start work" };
    case "REVIEW": return { button: "Mark as reviewed", other: "Finish the repair",
      hint: "The case leaves this list but stays open in Maintenance. A new report about it brings it back." };
    case "RESOLVE": return { button: "Mark resolved", other: "Back", field: { name: "What was repaired?", missing: "Describe the repair first." },
      hint: "The repair then counts as finished. You can close the case in Maintenance." };
    case "ORDER": return { button: "Create work order", field: { name: "Why is a new work order needed?", missing: "Write the reason first." },
      hint: "This report stays separate from other issues." };
    case "RENEW": return { button: "Prepare a new offer", hint: "First, this marks the old offer expired." };
    case "DECIDE": return { button: "Record decision", field: { name: "What did they decide?", missing: "Choose their decision first.",
      options: [["ACCEPT_OFFER", "Accepted"], ["REJECT_OFFER", "Declined"]] },
      hint: `${lead?.offers[0] ? `The offer is open until ${easternTime(lead.offers[0].expires_at)}. ` : ""}Saving does not sign a lease or reserve an apartment.` };
    case "OFFER": return { button: "Create offer", field: { name: "Which apartment do you want to offer?", missing: "Choose an apartment first.",
      options: lead?.matches.map((home) => [home.id, `${unit(home.id)}, ${rent(home.monthly_rent_cents)} a month`]) },
      hint: "The offer expires in 15 minutes and does not reserve the apartment." };
  }
}

/** For a report that somebody else has created the work order for in the meantime. */
export const orderReused = "This report already had a work order, so your reason was not saved.";

/** What was just saved, for the message at the bottom of the window. `category` is what kind of repair it is about, and `danger` what makes it an emergency. */
export function savedText(step: Step, answer: string, about: string, category = "OTHER", danger?: string): string {
  if (step === "REVIEW") return `${danger ?? (category === "OTHER" ? "Repair" : label(category))} case reviewed`;
  const done: Record<Exclude<Step, "REVIEW">, string> = { START: "Work started", RESOLVE: "Repair resolved", ORDER: "Work order created", RENEW: "Old offer marked expired",
    OFFER: "Offer created", DECIDE: answer === "ACCEPT_OFFER" ? "Acceptance recorded" : "Decline recorded", NONE: "Saved" };
  return `${done[step]}: ${about}`;
}

/** The next step for one case. `answer` is any note or choice that the API needs for it. `onOther` changes to the other possible step, or back. */
export function TodayAction({ id, step, details, unit, saving, blocked, answer, onAnswer, onSubmit, onOther }: { id: string; step: Step; details: TaskDetails;
  unit: (apartmentId: string) => string; saving: boolean; blocked: boolean; answer: string; onAnswer: (answer: string) => void; onSubmit: (answer: string) => void; onOther: () => void }) {
  // The step that someone tried to save without its answer.
  const [tried, setTried] = useState<Step>(), name = useId();
  if (step === "NONE") return <Button asChild className="task-go"><Link href={`/journeys/${id}`}>Open the full case</Link></Button>;
  const { button, other, field, hint } = formFor(step, details, unit), missing = !!field && tried === step && !answer.trim();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (blocked) return;
    const ready = !field || !!answer.trim();
    // Once it is saved the field is empty again, and nothing is missing then.
    setTried(ready ? undefined : step);
    if (ready) return onSubmit(answer.trim());
    event.currentTarget.querySelector<HTMLElement>("textarea, input")?.focus();
  }
  const told = { "aria-describedby": [missing && `${name}-missing`, hint && `${name}-hint`].filter(Boolean).join(" ") || undefined };
  return <form className="task-form" onSubmit={submit}>
    {field && (field.options
      ? <fieldset {...told}><legend>{field.name}</legend>{field.options.map(([value, text]) => <label key={value} className="check">
        <input type="radio" name={name} value={value} checked={answer === value} onChange={() => onAnswer(value)} />{text}</label>)}</fieldset>
      : <div className="field"><label htmlFor={name}>{field.name}</label>
        {/* Without words, someone just chose to finish the repair, so they can start writing at once. */}
        <textarea key={step} id={name} rows={2} maxLength={2000} value={answer} autoFocus={step === "RESOLVE" && !answer} onChange={(event) => onAnswer(event.target.value)} aria-invalid={missing} {...told} /></div>)}
    {missing && <p id={`${name}-missing`} className="task-missing" role="alert">{field?.missing}</p>}
    {hint && <p id={`${name}-hint`} className="task-hint">{hint}</p>}
    {other && <Button type="button" variant="outline" className="task-go" aria-disabled={blocked || undefined} onClick={() => { if (!blocked) onOther(); }}>{other}</Button>}
    {/* The next step appears in the same place. It gets a button of its own, so a key that is pressed again or held down does not save it as well, and it ignores the second click of a double click. */}
    <Button key={step} className="task-go" aria-disabled={blocked || undefined} onClick={(event) => { if (event.detail > 1) event.preventDefault(); }} {...(!field && told)}>{saving ? "Saving…" : button}</Button>
  </form>;
}
