"use client";

import { displayMessage } from "@/lib/presentation";

import { useEffect, useState } from "react";
import { ChevronDown, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ContextGraph } from "@/components/context-graph";
import { MaintenanceMutationNotice, useMaintenanceMutation } from "@/components/maintenance-mutation";
import { MaintenanceTimeline } from "@/components/maintenance-timeline";
import { MaintenanceTriage } from "@/components/maintenance-triage";
import { loadMaintenanceBundle } from "@/lib/maintenance-api";
import { label, utcTime } from "@/lib/format";
import type { MaintenanceBundle, MaintenanceCommand, MaintenanceRequest } from "@/lib/maintenance-types";

export function MaintenanceDetail({ selected, onChange }: { selected: MaintenanceRequest; onChange: () => void }) {
  const [revision, setRevision] = useState(0);
  const [offset, setOffset] = useState(0);
  const [state, setState] = useState<{ key: string; data?: MaintenanceBundle; error?: string }>();
  const [resolution, setResolution] = useState("");
  const [reason, setReason] = useState("");
  const [feedback, setFeedback] = useState("");
  const [rating, setRating] = useState("5");
  const action = useMaintenanceMutation(() => { setRevision((value) => value + 1); onChange(); });
  const key = `${revision}:${offset}:${selected.work_order_id}`;
  useEffect(() => {
    const controller = new AbortController();
    loadMaintenanceBundle(selected, controller.signal, offset).then((data) => {
      if (!controller.signal.aborted) setState({ key, data });
    }).catch(() => {
      if (!controller.signal.aborted) setState({ key, error: "Maintenance details could not be loaded. Refresh to try again." });
    });
    return () => controller.abort();
  }, [selected, key, offset]);
  const current = state?.key === key ? state : undefined;
  const data = current?.data;
  const order = data?.detail?.work_order;
  function command(type: MaintenanceCommand, details?: string) {
    if (!data || !order) return;
    void action.execute({ path: `/api/v1/work-orders/${order.id}/commands`, body: { event_id: crypto.randomUUID(),
      expected_journey_version: data.journey.version, expected_work_order_version: order.version,
      command: { type, ...(details ? { details } : {}) } } });
  }
  function associate() {
    if (!data) return;
    void action.execute({ path: `/api/v1/maintenance-requests/${selected.id}/work-order`, body: {
      event_id: crypto.randomUUID(), expected_journey_version: data.journey.version,
      reason: order ? "Operator confirmed the existing work-order association." : reason } });
  }
  return <section className="maintenance-detail records-panel" aria-label="Maintenance request detail">
    <div className="records-heading"><h3>Maintenance details</h3><Button variant="outline" disabled={action.busy}
      onClick={() => setRevision((value) => value + 1)}>Refresh maintenance detail</Button></div>
    <div className="maintenance-body"><MaintenanceMutationNotice action={action} />
      {!current ? <p className="data-loading" aria-live="polite">Loading work order...</p>
        : current.error ? <p className="data-error" role="alert">{current.error}</p> : data && <>
          <div className="maintenance-detail-heading"><div>
            <h4>{label(selected.category)} / {label(selected.location)}</h4></div>
            <span className={`state-label ${data.journey.state.toLowerCase()}`} data-testid="maintenance-current-state">{label(data.journey.state)}</span></div>
          <p className="maintenance-original">{displayMessage(selected.message, selected.outcome)}</p>
          <p className="maintenance-muted">Received {utcTime(selected.received_at)} · {label(selected.outcome)}</p>
          <MaintenanceTriage triage={selected.triage} />
          {data.detail ? <>
            <dl className="service-details"><div><dt>Resident</dt><dd>{data.detail.resident.display_name}</dd></div>
              <div><dt>Work-order status</dt><dd data-testid="maintenance-order-status">{label(data.detail.work_order.status)}</dd></div>
              <div><dt>Priority</dt><dd>{label(data.detail.work_order.priority)}</dd></div>
              <div><dt>Reports about this issue</dt><dd>{data.detail.requests.total}</dd></div></dl>
            {data.detail.escalation_reason && <div className="maintenance-escalation"><ShieldAlert size={18} aria-hidden="true" /><strong>Flagged for urgent review</strong><p>{displayMessage(data.detail.escalation_reason)}</p>
              </div>}
            {data.detail.resolution_details && <section className="maintenance-block"><h4>Recorded resolution</h4><p>{displayMessage(data.detail.resolution_details)}</p></section>}
            <p className="maintenance-muted">{order?.status === "OPEN" ? "Next: Start work when the repair begins." : order?.status === "IN_PROGRESS" ? "Next: Describe the completed repair below, then mark it resolved." : order?.status === "RESOLVED" ? "The repair is resolved. You can save resident feedback or close the case." : "This case is closed. Its repair and feedback are saved below."}</p>
            <div className="maintenance-actions">
              <Button disabled={action.blocked || order?.status !== "OPEN"} onClick={() => command("START_WORK")}>Start work</Button>
              <Button variant="outline" disabled={action.blocked || order?.status !== "RESOLVED"} onClick={() => command("CLOSE_WORK")}>Close case</Button></div>
            {order?.status === "IN_PROGRESS" && <form className="maintenance-form" onSubmit={(event) => { event.preventDefault(); command("RESOLVE_WORK", resolution); }}>
              <label htmlFor={`resolution-${selected.id}`}>What was repaired?</label><textarea id={`resolution-${selected.id}`} rows={3} maxLength={2000}
                value={resolution} onChange={(event) => setResolution(event.target.value)} required disabled={action.blocked} />
              <p className="maintenance-muted">Marking resolved saves these details and records the repair as finished. The case stays open until you close it.</p>
              <Button disabled={action.blocked || !resolution.trim()}>Mark resolved</Button></form>}
            {order && ["OPEN", "IN_PROGRESS"].includes(order.status) && !order.escalated_at && <form className="maintenance-form" onSubmit={(event) => {
              event.preventDefault(); command("ESCALATE_WORK", reason);
            }}><label htmlFor={`escalation-${selected.id}`}>Why does this need urgent review?</label><textarea id={`escalation-${selected.id}`} rows={2} maxLength={2000}
              value={reason} onChange={(event) => setReason(event.target.value)} required disabled={action.blocked} />
              <p className="maintenance-muted">This flags the issue for attention here. It does not contact anyone.</p>
              <Button variant="outline" disabled={action.blocked || !reason.trim()}>Flag for urgent review</Button></form>}
            {order && ["RESOLVED", "CLOSED"].includes(order.status) && <form className="maintenance-form" onSubmit={(event) => {
              event.preventDefault(); void action.execute({ path: `/api/v1/work-orders/${order.id}/feedback`, body: {
                event_id: crypto.randomUUID(), resident_id: selected.resident_id, expected_journey_version: data.journey.version,
                expected_work_order_version: order.version, comment: feedback, rating: rating ? Number(rating) : null } });
            }}><label htmlFor={`feedback-${selected.id}`}>Resident feedback</label><textarea id={`feedback-${selected.id}`} rows={3} maxLength={2000}
              value={feedback} onChange={(event) => setFeedback(event.target.value)} required disabled={action.blocked} />
              <label>Resident rating<div className="select-wrap"><select value={rating} onChange={(event) => setRating(event.target.value)} disabled={action.blocked}>
                <option value="">Not provided</option>{[1, 2, 3, 4, 5].map((value) => <option key={value} value={value}>{value} / 5</option>)}</select>
                <ChevronDown aria-hidden="true" size={16} /></div></label>
              <Button disabled={action.blocked || !feedback.trim()}>Save resident feedback</Button></form>}
            {!!data.detail.feedback.length && <section className="maintenance-block" aria-label="Recorded resident feedback"><h4>Resident feedback history</h4>
              <ul>{data.detail.feedback.map((item, index) => <li key={index}><time>{utcTime(item.occurred_at)}</time><p>{displayMessage(item.comment)}</p>
                {item.rating !== null && <p>{item.rating} / 5</p>}</li>)}</ul></section>}
          </> : <form className="maintenance-form" onSubmit={(event) => { event.preventDefault(); associate(); }}>
            <p>Review this report before creating a work order. It will stay separate from other issues.</p>
            <label htmlFor={`review-${selected.id}`}>Why is a new work order needed?</label><textarea id={`review-${selected.id}`} value={reason}
              onChange={(event) => setReason(event.target.value)} rows={3} maxLength={2000} required disabled={action.blocked} />
            <Button disabled={action.blocked || !reason.trim()}>Create work order</Button></form>}
          <MaintenanceTimeline history={data.history} offset={offset} onPage={setOffset} />
          <details className="maintenance-block"><summary>Technical details</summary>
            {order && <Button variant="outline" disabled={action.blocked} onClick={associate}>Confirm work-order link</Button>}
            <ContextGraph context={data.context} subject="maintenance" />
          </details>
        </>}
    </div>
  </section>;
}
