"use client";

import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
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
      {!current ? <p className="data-loading" aria-live="polite">Loading work order, context, and history...</p>
        : current.error ? <p className="data-error" role="alert">{current.error}</p> : data && <>
          <div className="maintenance-detail-heading"><div><p className="eyebrow">PERSISTED MAINTENANCE CASE</p>
            <h4>{label(selected.category)} / {label(selected.location)}</h4></div>
            <span className={`state-label ${data.journey.state.toLowerCase()}`} data-testid="maintenance-current-state">{label(data.journey.state)}</span></div>
          <p className="maintenance-original">{selected.message || "No original message was stored for this historical report."}</p>
          <p className="maintenance-muted">Received {utcTime(selected.received_at)}. Outcome: {label(selected.outcome)}.</p>
          <MaintenanceTriage triage={selected.triage} />
          {data.detail ? <>
            <dl className="service-details"><div><dt>Resident</dt><dd>{data.detail.resident.display_name}</dd></div>
              <div><dt>Work-order status</dt><dd data-testid="maintenance-order-status">{label(data.detail.work_order.status)}</dd></div>
              <div><dt>Priority</dt><dd>{data.detail.work_order.priority}</dd></div>
              <div><dt>Linked reports</dt><dd>{data.detail.requests.total}</dd></div></dl>
            {data.detail.escalation_reason && <div className="maintenance-escalation"><strong>Internal escalation recorded</strong><p>{data.detail.escalation_reason}</p>
              <p>No vendor assignment, dispatch, or external contact is implied.</p></div>}
            {data.detail.resolution_details && <section className="maintenance-block"><h4>Recorded resolution</h4><p>{data.detail.resolution_details}</p></section>}
            <div className="maintenance-actions"><Button variant="outline" disabled={action.blocked} onClick={associate}>Confirm work-order association</Button>
              <Button disabled={action.blocked || order?.status !== "OPEN"} onClick={() => command("START_WORK")}>Start work</Button>
              <Button variant="outline" disabled={action.blocked || order?.status !== "RESOLVED"} onClick={() => command("CLOSE_WORK")}>Close maintenance journey</Button></div>
            {order?.status === "IN_PROGRESS" && <form className="maintenance-form" onSubmit={(event) => { event.preventDefault(); command("RESOLVE_WORK", resolution); }}>
              <label htmlFor={`resolution-${selected.id}`}>Resolution details</label><textarea id={`resolution-${selected.id}`} rows={3} maxLength={2000}
                value={resolution} onChange={(event) => setResolution(event.target.value)} required disabled={action.blocked} />
              <Button disabled={action.blocked || !resolution.trim()}>Record resolution</Button></form>}
            {order && ["OPEN", "IN_PROGRESS"].includes(order.status) && !order.escalated_at && <form className="maintenance-form" onSubmit={(event) => {
              event.preventDefault(); command("ESCALATE_WORK", reason);
            }}><label htmlFor={`escalation-${selected.id}`}>Reason for internal escalation</label><textarea id={`escalation-${selected.id}`} rows={2} maxLength={2000}
              value={reason} onChange={(event) => setReason(event.target.value)} required disabled={action.blocked} />
              <Button variant="outline" disabled={action.blocked || !reason.trim()}>Escalate internally</Button></form>}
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
              <ul>{data.detail.feedback.map((item, index) => <li key={index}><time>{utcTime(item.occurred_at)}</time><p>{item.comment}</p>
                {item.rating !== null && <p>{item.rating} / 5</p>}</li>)}</ul></section>}
          </> : <form className="maintenance-form" onSubmit={(event) => { event.preventDefault(); associate(); }}>
            <p>This report needs operator review. Creating a reviewed case does not merge vague incidents automatically.</p>
            <label htmlFor={`review-${selected.id}`}>Operator review reason</label><textarea id={`review-${selected.id}`} value={reason}
              onChange={(event) => setReason(event.target.value)} rows={3} maxLength={2000} required disabled={action.blocked} />
            <Button disabled={action.blocked || !reason.trim()}>Create reviewed work order</Button></form>}
          <ContextGraph context={data.context} subject="maintenance" />
          <MaintenanceTimeline history={data.history} offset={offset} onPage={setOffset} />
        </>}
    </div>
  </section>;
}
