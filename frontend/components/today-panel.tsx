"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRepairNotes, type Notes } from "@/components/repair-notes";
import { SafetyGuidance } from "@/components/safety-guidance";
import { orderReused, savedText, TodayAction } from "@/components/today-actions";
import type { Message } from "@/components/today-message";
import { ActionOutcome, NotSaved, unclear } from "@/components/ui/action-outcome";
import { Button } from "@/components/ui/button";
import { StatusDot } from "@/components/ui/status-label";
import { caseLink } from "@/components/ui/use-message";
import type { Saved } from "@/components/ui/use-mutation";
import { useStep } from "@/components/ui/use-step";
import { dangerIn } from "@/lib/emergency";
import { label } from "@/lib/format";
import { mutateLeasing } from "@/lib/leasing-api";
import type { PendingMutation } from "@/lib/leasing-types";
import { saveStep } from "@/lib/maintenance-api";
import { isFinished } from "@/lib/repairs";
import { progress, stepRequest, type Step, type TaskDetails } from "@/lib/task-details";
import { asEmergency, type Task, type TodayData } from "@/lib/today";
import { loadTaskDetails } from "@/lib/today-api";
import "./today.css";

/** `told` is what the message says once the request has been kept. `words` are what someone wrote for it, and `reviewed` is the work order, when it was a review. */
type Operation = PendingMutation & { told: string; words?: string; reviewed?: string };
/** The steps that need words, each with the note that it saves. Maintenance has the same notes. */
const noteOf: Partial<Record<Step, keyof Notes>> = { RESOLVE: "repair", ORDER: "order" };
/** For the other steps something is only chosen. `offer` is the newest offer at that moment, because a decision is about one of them. */
type Choice = { step: Step; answer: string; offer?: string };
const nothing: Choice = { step: "NONE", answer: "" };

const Check = () => <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10" fill="var(--check)" />
  <path d="m5.8 10.2 2.8 2.8 5.6-5.8" fill="none" stroke="var(--block-surface)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>;

/**
 * The chosen case: what the customer said, what has been done, and the next step with its button. `old` means that the
 * newest records could not be read. `onChange` asks for newer ones, and `onTell` without a message takes the last one
 * away. `onHold` gets the case for as long as something in it is not saved or was not a plain yes, so that it stays open
 * when it leaves the list. `onStep` runs when the next step is another one, because the button for the last one may be gone.
 */
export function TodayPanel({ task: listed, data, old, onChange, onTell, onHold, onStep }: { task: Task; data: TodayData; old: boolean; onChange: () => void;
  onTell: (message?: Message) => void; onHold: (task?: Task) => void; onStep: () => void }) {
  // `outdated` is set by a save from here, because the step on screen has then been done, and `failed` when newer details could not be read. Either way nothing can be saved until they are.
  const [state, setState] = useState<{ details?: TaskDetails; outdated?: boolean; failed?: boolean }>();
  const [attempt, setAttempt] = useState(0);
  const { notes, write, forget, check } = useRepairNotes(listed.id);
  // A started repair can be reviewed or finished. A review comes first, and finishing is chosen, or was when its note was begun.
  const [finishing, setFinishing] = useState(!!notes.repair?.trim());
  // A choice belongs to the step and the offer it was made for, and stays until it is saved.
  const [choice, setChoice] = useState(nothing);
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([loadTaskDetails(listed, data.reports, controller.signal), check(controller.signal)]).then(([details]) => { if (!controller.signal.aborted) setState({ details }); })
      .catch(() => { if (!controller.signal.aborted) setState((before) => ({ ...before, failed: true })); });
    return () => controller.abort();
  }, [listed, data, attempt, check]);
  const details = state?.details, repair = details?.kind === "MAINTENANCE" ? details : undefined, order = repair?.order, reports = repair?.reports ?? [];
  const offer = details?.kind === "LEASING" ? details.offers[0]?.id : undefined;
  // The list can have missed a report that makes the case an emergency. The case's own reports are all here. Once the repair is finished it is none any more.
  const task = { ...listed, ...asEmergency(reports), ...(order && isFinished(order) && { urgency: undefined, safety: undefined }) };

  const action = useStep<Operation, Saved>({ look: "Open the case", onChange, onClosed: (text) => onTell({ text: `${task.about}: ${text}`, go: caseLink(task.id) }),
    send: ({ path, body }, again) => task.kind === "LEASING" ? mutateLeasing({ path, body }) : saveStep({ path, body }, again, { order: order?.id, seen: repair?.total }),
    onSaved: (result, { told, reviewed, words }) => {
      setState((shown) => shown && { ...shown, outdated: true });
      if (result.run_status !== "RUNNING") { setChoice(nothing); forget(words); }
      if (!unclear(result)) onTell({ text: result.outcome === "WORK_ORDER_REUSED" ? `${task.about}: ${orderReused}` : told, review: reviewed ? { task: task.id, order: reviewed } : undefined });
    } });

  const unit = (id: string) => {
    const home = data.apartments.items.find((item) => item.id === id);
    return home ? `Apartment ${home.unit_label}` : "An apartment";
  };
  const next = details && progress(details, unit, finishing), step: Step | undefined = next?.step;
  useEffect(() => { if (step) onStep(); }, [step, onStep]);
  // An apartment that was chosen can be gone from the newest list.
  const chosen = choice.step === step && choice.offer === offer && (step !== "OFFER" || (details?.kind === "LEASING" && details.matches.some(({ id }) => id === choice.answer)));
  const field = step && noteOf[step], given = field ? notes[field] ?? "" : chosen ? choice.answer : "";
  // Somebody else can have moved the case on, so that these words have no place in it any more.
  const possible = details && noteOf[progress(details, unit, true).step];
  const lost = details && !action.blocked ? Object.values(noteOf).flatMap((name) => name !== possible && notes[name]?.trim() || []) : [];
  const reply = action.result && unclear(action.result) ? action.result : undefined, open = action.blocked || !!action.error || !!reply || (!!field && !!given.trim()) || lost.length > 0;
  useEffect(() => { onHold(open ? listed : undefined); return () => onHold(); }, [open, listed, onHold]);
  const send = (answer: string) => {
    if (!details || !step) return;
    // The message about the step before says nothing about this one.
    onTell();
    const { path, body } = stepRequest(task.id, details, step, answer);
    void action.execute({ path, body: { event_id: crypto.randomUUID(), ...body }, words: field && answer, reviewed: step === "REVIEW" ? order?.id : undefined,
      told: savedText(step, answer, task.about, order?.category, dangerIn(reports.map(({ triage }) => triage))) });
  };
  function readAgain(button: HTMLElement) {
    // The button goes away, and the keyboard stays in the panel.
    button.closest<HTMLElement>(".task-panel")?.focus({ preventScroll: true });
    if (!details) setState(undefined);
    setAttempt((value) => value + 1);
  }
  return <>
    <SafetyGuidance notice={task.safety} />
    <div className="task-top" data-kind={task.kind}>
      <div><span>{[label(task.kind), task.urgency?.toLowerCase()].filter(Boolean).join(", ")}</span><Link href={`/journeys/${task.id}`}>View full case</Link></div>
      <h2>{task.title}</h2><p>{task.meta}</p></div>
    {!state ? <p className="task-body task-loading" aria-live="polite">Loading the case…</p>
      : !details || !next ? <div className="task-body"><p role="alert">We could not open this case. Check that the application is running, then try again.</p>
        <Button className="task-go" onClick={(event) => readAgain(event.currentTarget)}>Try again</Button></div>
        : <div className="task-body rise">
          {state.failed && <div className="data-error" role="alert"><p>The newest details could not be loaded, so nothing can be saved here for now. Check that the application is running, then try again.</p>
            <Button variant="outline" onClick={(event) => readAgain(event.currentTarget)}>Try again</Button></div>}
          {details.message && <blockquote><p>{details.message}</p></blockquote>}
          <ol className="task-steps">{next.done.map((text) => <li key={text}><Check /><span><span className="sr-only">Done: </span>{text}</span></li>)}
            <li className="task-next"><StatusDot size={20} /><span><span className="sr-only">Next: </span>{next.next}</span></li></ol>
          <ActionOutcome result={reply} error={action.error} retryName="Retry last action" onRetry={action.retry} />
          {lost.map((words) => <NotSaved key={words} words={words} onDiscard={() => forget(words)} />)}
          <TodayAction id={task.id} step={next.step} details={details} unit={unit} saving={action.busy || (!!state.outdated && !state.failed && !old)}
            blocked={action.blocked || !!state.outdated || !!state.failed} answer={given} onAnswer={(answer) => { if (field) write(field, answer); else setChoice({ step: next.step, answer, offer }); }}
            onSubmit={send} onOther={() => setFinishing((value) => !value)} />
        </div>}
  </>;
}
