"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { MaintenanceDetail } from "@/components/maintenance-detail";
import { MaintenanceIntake } from "@/components/maintenance-intake";
import { loadMaintenanceOverview } from "@/lib/maintenance-api";
import type { MaintenanceOverview, MaintenanceResult } from "@/lib/maintenance-types";
import { label, utcTime } from "@/lib/format";

export function MaintenanceWorkspace({ onChange }: { onChange: () => void }) {
  const [revision, setRevision] = useState(0);
  const [selectedId, setSelectedId] = useState<string>();
  const [state, setState] = useState<{ revision: number; data?: MaintenanceOverview; error?: string }>();
  useEffect(() => {
    const controller = new AbortController();
    loadMaintenanceOverview(controller.signal).then((data) => {
      if (!controller.signal.aborted) setState({ revision, data });
    }).catch(() => {
      if (!controller.signal.aborted) setState((previous) => ({ revision, data: previous?.data, error: "Maintenance records could not be loaded." }));
    });
    return () => controller.abort();
  }, [revision]);
  const current = state?.revision === revision ? state : undefined;
  const data = state?.data;
  const selected = data?.requests.items.find((item) => item.id === selectedId);
  const residents = new Map(data?.residents.items.map((item) => [item.id, item.display_name]));
  const apartments = new Map(data?.apartments.items.map((item) => [item.id, item.unit_label]));
  const orders = new Map(data?.orders.items.map((item) => [item.id, item]));
  function changed(result?: MaintenanceResult) {
    if (result?.request_id) setSelectedId(result.request_id);
    setRevision((value) => value + 1); onChange();
  }
  return <section className="maintenance-workspace" aria-label="Maintenance workspace">
    <div className="maintenance-heading"><div><p className="eyebrow">MAINTENANCE RESOLUTION</p><h2>Keep every issue accountable</h2></div>
      <Button variant="outline" onClick={() => setRevision((value) => value + 1)}>Refresh maintenance records</Button></div>
    <p className="maintenance-intro">Report a synthetic resident issue, inspect classification and duplicate checks, then record progress, resolution, and feedback.</p>
    <p className="maintenance-notice">These controls update the normal synthetic demo and its KPIs. Escalation is an internal flag; no real responder or emergency service is contacted.</p>
    {!current ? <p className="data-loading" aria-live="polite">Loading persisted maintenance data...</p>
      : current.error ? <p role="alert" className="data-error">{current.error}</p> : null}
    {data && <>
      <MaintenanceIntake data={data} onSaved={changed} />
      <section className="records-panel maintenance-request-list" aria-label="Maintenance reports">
        <div className="records-heading"><h3>Resident reports</h3><p className="maintenance-muted">{data.requests.total} persisted reports</p></div>
        <div className="table-scroll"><table aria-label="Maintenance reports"><thead><tr>
          {["Resident / apartment", "Issue", "Priority", "Outcome", "Work-order status", "Received"].map((title) => <th key={title}>{title}</th>)}
        </tr></thead><tbody>{data.requests.items.map((item) => <tr key={item.id}>
          <td><button className="table-link" aria-pressed={selectedId === item.id} onClick={() => setSelectedId(item.id)}>
            {residents.get(item.resident_id) || "Synthetic resident"} / {apartments.get(item.apartment_id) || item.apartment_id.slice(0, 8)}</button></td>
          <td>{label(item.category)} / {label(item.location)}</td><td>{item.triage?.severity || label(item.urgency)}</td>
          <td><span className={item.outcome === "DUPLICATE_PREVENTED" ? "state-label duplicate" : "state-label"}>{label(item.outcome)}</span></td>
          <td>{item.work_order_id ? label(orders.get(item.work_order_id)?.status || "Not in current page") : "Review required"}</td>
          <td>{utcTime(item.received_at)}</td></tr>)}
          {!data.requests.items.length && <tr><td colSpan={6} className="empty-row">No maintenance reports recorded.</td></tr>}
        </tbody></table></div>
        {(data.requests.has_more || data.orders.has_more || data.residents.has_more) &&
          <p className="records-caption">Showing the first 100 records. Older pages remain available through the API.</p>}
      </section>
    </>}
    {selected && <MaintenanceDetail key={selected.id} selected={selected} onChange={() => changed()} />}
  </section>;
}
