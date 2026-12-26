"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldAlert, X } from "lucide-react";
import { ContextGraph } from "@/components/context-graph";
import { Feedback, FeedbackHistory, lostWords, NextStep, UrgentFlag, type RepairStep } from "@/components/maintenance-steps";
import { useRepairNotes } from "@/components/repair-notes";
import { SafetyGuidance } from "@/components/safety-guidance";
import type { Message } from "@/components/today-message";
import { ActionButton } from "@/components/ui/action-button";
import { ActionOutcome, NotSaved, unclear } from "@/components/ui/action-outcome";
import { FactGrid } from "@/components/ui/facts";
import { RefreshButton } from "@/components/ui/refresh-button";
import { StatusLabel, Urgency } from "@/components/ui/status-label";
import { caseLink } from "@/components/ui/use-message";
import { useStep } from "@/components/ui/use-step";
import { When } from "@/components/ui/when";
import { WorkHistory } from "@/components/work-history";
import { dangerIn, emergencyNotice } from "@/lib/emergency";
import { label, placeName } from "@/lib/format";
import { loadMaintenanceBundle, saveStep } from "@/lib/maintenance-api";
import { orderRequest } from "@/lib/maintenance-requests";
import type { MaintenanceBundle, MaintenanceRequest, MaintenanceResult, Triage } from "@/lib/maintenance-types";
import { displayMessage } from "@/lib/presentation";
import { isFinished, isUnclear, repairTitle, type Repair } from "@/lib/repairs";
import { roomAt } from "@/lib/rooms";
import "./today.css";
import "./maintenance.css";

/** How the message was judged. `guidance` is for a finished emergency, because an open one has it at the top. */
function UrgencyCheck({ triage, guidance }: { triage: Triage | null; guidance: boolean }) {
  const unclear = !!triage && isUnclear(triage);
  return <section className="part" aria-label="Urgency check"><h3>Urgency check</h3>
    {!triage ? <p className="task-hint">Detailed urgency information is unavailable for this older report.</p> : <>
      <p><strong data-testid="maintenance-severity">{unclear ? "Needs your review" : label(triage.severity)}</strong>{unclear ? "" : triage.severity === triage.priority ? " urgency" : `, ${label(triage.priority).toLowerCase()} priority`}. {triage.reason}</p>
      {guidance && triage.safety_guidance && <p className="maintenance-guidance">{triage.safety_guidance}</p>}
      <p className="task-hint">Checked as: {label(triage.category)}, {placeName(triage.location)}, {label(triage.asset).toLowerCase()}. {triage.priority !== "URGENT" && "The check can miss a danger, so read the message yourself. "}This demo has not contacted a responder or emergency services.</p></>}
  </section>;
}

/**
 * One report with everything that can be done about it. `repair` is its case as the list knows it, so its safety notice
 * is there before the details are. A new `revision` reads the details again, and `onChange` asks for one. While `busy`,
 * the list itself is being read. `onHold` says whether someone is in the middle of something here: a step that is still
 * on its way or not confirmed, or words that are not saved. `onShown` runs after every change on screen.
 */
export function MaintenancePanel({ report, repair, who, revision, busy, onChange, onTell, onHold, onShown, onClose }: {
  report: MaintenanceRequest; repair: Repair; who: string; revision: number; busy: boolean;
  onChange: () => void; onTell: (message?: Message) => void; onHold: (held: boolean) => void; onShown: () => void; onClose: () => void;
}) {
  const { id, journey_id, resident_id, work_order_id } = report, [offset, setOffset] = useState(0), key = `${revision}:${offset}:${work_order_id}`;
  const [state, setState] = useState<{ key: string; data?: MaintenanceBundle; failed?: boolean }>(), [saved, setSaved] = useState(0);
  // Not kept in the fields, because a field goes away with its report, and when somebody else moves the repair on.
  const { notes, write, forget, check } = useRepairNotes(journey_id, resident_id);
  useEffect(onShown);
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([loadMaintenanceBundle({ journey_id, resident_id, work_order_id }, controller.signal, offset), check(controller.signal)]).then(([data]) => { if (!controller.signal.aborted) setState({ key, data }); })
      .catch(() => { if (!controller.signal.aborted) setState((before) => ({ key, data: before?.data, failed: true })); });
    return () => controller.abort();
  }, [key, journey_id, resident_id, work_order_id, offset, check]);
  // The list can have missed a report that makes the case an emergency. The case's own reports are all in its details.
  const data = state?.data, detail = data?.detail, checks = [...repair.reports, ...(detail?.requests.items ?? [])].map(({ triage }) => triage);
  const title = repairTitle(report.category, repair.place, dangerIn(checks)), notice = emergencyNotice(checks);

  const action = useStep<RepairStep, MaintenanceResult>({ look: "Open the report", onChange, onClosed: (text) => onTell({ text: `${title}: ${text}`, report: id, go: caseLink(journey_id) }),
    send: ({ path, body }, again) => saveStep({ path, body }, again, { order: detail?.work_order.id, seen: detail?.requests.total }),
    onSaved: (result, { told, reused, reviewed, words }) => {
      if (result.outcome === "FEEDBACK_RECORDED") setSaved((count) => count + 1);
      if (result.run_status !== "RUNNING") forget(words);
      if (!unclear(result)) onTell({ text: result.outcome === "WORK_ORDER_REUSED" && reused || told, review: reviewed ? { task: journey_id, order: reviewed } : undefined });
      setOffset(0);
    } });
  const holding = action.blocked || Object.values(notes).some((words) => words.trim());
  useEffect(() => { onHold(holding); return () => onHold(false); }, [holding, onHold]);
  function run(step: RepairStep) {
    // The message about the step before says nothing about this one.
    onTell();
    void action.execute(step);
  }

  // The details stay until newer ones arrive, so the page does not jump, and what was typed in them is not lost. Until then nothing can be saved from them.
  const loading = state?.key !== key, failed = !loading && !!state?.failed, blocked = action.blocked || loading || failed || busy;
  const order = detail?.work_order, finished = order ? isFinished(order) : !repair.open;
  const steps = { title, blocked, notes, onNote: write, onRun: run };
  const safety = finished ? undefined : notice, words = displayMessage(report.message, report.outcome);
  return <section className="repair-details" aria-label="Maintenance request detail" aria-busy={!!data && (loading || action.busy)}>
    <SafetyGuidance notice={safety} />
    <div className="task-top" data-kind="MAINTENANCE">
      <div><span>{["Maintenance", !finished && (safety ? "emergency" : repair.urgency?.toLowerCase())].filter(Boolean).join(", ")}</span><Link href={`/journeys/${journey_id}`}>View full case</Link></div>
      <button type="button" className="repair-close" aria-label="Close report" onClick={onClose}><X size={20} aria-hidden="true" /></button>
      <h2>{title}</h2><p>{who}</p></div>
    {failed && <div className="data-error" role="alert"><p>{data ? "The newest details could not be loaded, so nothing can be saved here for now." : "Maintenance details could not be loaded."}{" "}
      Check that the application is running, then try again.</p><ActionButton variant="outline" onPress={onChange}>Try again</ActionButton></div>}
    {!data ? loading && <p className="task-body task-loading" aria-live="polite">Loading the report…</p> : <div className="task-body rise">
      <div className="repair-status"><StatusLabel value={data.journey.state} data-testid="maintenance-current-state" />
        <RefreshButton records="maintenance details" compact disabled={action.busy} onClick={onChange} /></div>
      <div className="repair-words">{words === report.message ? <blockquote><p className="repair-message">{words}</p></blockquote> : <p>{words}</p>}
        <p className="maintenance-muted task-hint">Received <When at={report.received_at} />. {label(report.outcome)}.</p></div>
      {detail?.escalation_reason && <div className="notice maintenance-escalation" data-tone="danger"><ShieldAlert size={20} aria-hidden="true" />
        <div><strong>Flagged for urgent review</strong><p>{displayMessage(detail.escalation_reason)}</p></div></div>}
      <ActionOutcome result={action.result && unclear(action.result) ? action.result : undefined} error={action.error} retryName="Retry last action" onRetry={action.retry} />
      {!action.blocked && lostWords(notes, data.detail).map((words) => <NotSaved key={words} words={words} onDiscard={() => forget(words)} />)}
      <NextStep report={report} data={data} {...steps} />
      <UrgencyCheck triage={report.triage} guidance={!safety} />
      <div className="part"><FactGrid facts={[["Room", roomAt(report.location)?.name ?? "Not named"],
        ["Work order", <span key="status" data-testid="maintenance-order-status">{order ? label(order.status) : "Not created yet"}</span>],
        ["Priority", order ? <Urgency key="priority" value={order.priority} /> : "Not set yet"], ["Reports about this issue", detail?.requests.total ?? repair.reports.length]]} /></div>
      {detail?.resolution_details && <section className="part"><h3>Recorded resolution</h3><p>{displayMessage(detail.resolution_details)}</p></section>}
      {detail && <><UrgentFlag detail={detail} {...steps} /><Feedback key={saved} detail={detail} resident={resident_id} {...steps} /><FeedbackHistory feedback={detail.feedback} /></>}
      <WorkHistory title="Repair history" history={data.history} offset={offset} busy={loading} onPage={setOffset} />
      {/* Closed again once the case has changed, but not when the same case is only read again. */}
      <details key={data.journey.version} className="part"><summary>Technical details</summary>
        {detail && <div className="actions"><ActionButton variant="outline" blocked={blocked}
          onPress={() => run({ ...orderRequest(id, data.journey, "Operator confirmed the existing work-order association."), told: `Work-order link confirmed: ${title}` })}>Confirm work-order link</ActionButton></div>}
        <ContextGraph context={data.context} subject="maintenance" /></details>
    </div>}
  </section>;
}
