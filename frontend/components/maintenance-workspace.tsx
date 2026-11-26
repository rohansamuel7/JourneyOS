"use client";

import { useEffect, useRef, useState } from "react";
import { Search, Wrench, ShieldAlert, CopyCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MaintenanceDetail } from "@/components/maintenance-detail";
import { MaintenanceIntake } from "@/components/maintenance-intake";
import { loadMaintenanceOverview } from "@/lib/maintenance-api";
import type { MaintenanceOverview, MaintenanceResult } from "@/lib/maintenance-types";
import { label, utcTime } from "@/lib/format";

export function MaintenanceWorkspace({ onChange }: { onChange: () => void }) {
  const [revision, setRevision] = useState(0);
  const [selectedId, setSelectedId] = useState<string>();
  const [search, setSearch] = useState("");
  const [severity, setSeverity] = useState("ALL");
  const detailRef = useRef<HTMLDivElement>(null);
  function focusDetails() {
    detailRef.current?.focus({ preventScroll: true });
    detailRef.current?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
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
  const selectedDetailId = selected?.id;
  useEffect(() => {
    if (selectedDetailId) focusDetails();
  }, [selectedDetailId]);
  const residents = new Map(data?.residents.items.map((item) => [item.id, item.display_name]));
  const apartments = new Map(data?.apartments.items.map((item) => [item.id, item.unit_label]));
  const orders = new Map(data?.orders.items.map((item) => [item.id, item]));
  const filteredRequests = data?.requests.items.filter((item) => {
    const matchesSearch = `${residents.get(item.resident_id)} ${label(item.category)} ${label(item.location)} ${item.message || ""}`.toLowerCase().includes(search.toLowerCase());
    const urgent = item.triage?.priority === "URGENT" || item.urgency === "URGENT";
    return matchesSearch && (severity === "ALL" || (severity === "URGENT" ? urgent : !urgent));
  }) || [];
  function changed(result?: MaintenanceResult) {
    if (result?.request_id) setSelectedId(result.request_id);
    setRevision((value) => value + 1); onChange();
  }
  return <section className="maintenance-workspace" aria-label="Maintenance workspace">
    <div className="maintenance-heading"><div />
      <Button variant="outline" onClick={() => setRevision((value) => value + 1)}>Refresh maintenance records</Button></div>
    <p className="maintenance-intro">Add a resident&apos;s issue below, or select an existing report to view its work order and update the repair.</p>
    <p className="maintenance-notice">Urgent flags are saved here only. No responder or emergency service is contacted.</p>
    {!current ? <p className="data-loading" aria-live="polite">Loading maintenance...</p>
      : current.error ? <p role="alert" className="data-error">{current.error}</p> : null}
    {data && <>
      <div className="workflow-summary" aria-label="Maintenance summary"><div><Wrench size={18} aria-hidden="true" /><span>Work orders in this page<strong>{data.orders.items.length}</strong></span></div>
        <div><ShieldAlert size={18} aria-hidden="true" /><span>Urgent orders in this page<strong>{data.orders.items.filter((order) => order.priority === "URGENT").length}</strong></span></div>
        <div><CopyCheck size={18} aria-hidden="true" /><span>Duplicate reports in this page<strong>{data.requests.items.filter((request) => request.outcome === "DUPLICATE_PREVENTED").length}</strong></span></div></div>
      <MaintenanceIntake data={data} onSaved={changed} />
      <section className="records-panel maintenance-request-list" aria-label="Maintenance reports">
        <div className="records-heading"><h3>Resident reports</h3><p className="maintenance-muted">{data.requests.total} reports</p></div>
        <div className="workflow-toolbar"><label className="workflow-search"><Search size={15} aria-hidden="true" /><input aria-label="Search maintenance reports" placeholder="Search resident, issue, or message…" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
          <label className="workflow-severity">Urgency<select value={severity} onChange={(event) => setSeverity(event.target.value)}><option value="ALL">All reports</option><option value="URGENT">Urgent only</option><option value="NORMAL">Other reports</option></select></label></div>
        <div className="table-scroll"><table aria-label="Maintenance reports"><thead><tr>
          {["Resident / apartment", "Issue", "Priority", "Outcome", "Work-order status", "Received"].map((title) => <th key={title}>{title}</th>)}
        </tr></thead><tbody>{filteredRequests.map((item) => <tr key={item.id} className={selectedId === item.id ? "workflow-selected-row" : undefined}>
          <td><button className="table-link" aria-pressed={selectedId === item.id} onClick={() => {
            if (selectedId === item.id) focusDetails();
            else setSelectedId(item.id);
          }}>
            {residents.get(item.resident_id) || "Resident"} / {apartments.get(item.apartment_id) || "Apartment unavailable"}<span className="leasing-muted"> · View details</span></button></td>
          <td>{label(item.category)} / {label(item.location)}</td><td><span className={`state-label ${(item.triage?.severity || item.urgency).toLowerCase()}`}>{label(item.triage?.severity || item.urgency)}</span></td>
          <td><span className={item.outcome === "DUPLICATE_PREVENTED" ? "state-label duplicate" : "state-label"}>{label(item.outcome)}</span></td>
          <td>{item.work_order_id ? label(orders.get(item.work_order_id)?.status || "Not in current page") : "Review required"}</td>
          <td>{utcTime(item.received_at)}</td></tr>)}
          {!data.requests.items.length && <tr><td colSpan={6} className="empty-row">No maintenance reports recorded.</td></tr>}
          {!!data.requests.items.length && !filteredRequests.length && <tr><td colSpan={6} className="empty-row">No reports match these filters.</td></tr>}
        </tbody></table></div>
        {(data.requests.has_more || data.orders.has_more || data.residents.has_more) &&
          <p className="records-caption">Showing the first 100 reports.</p>}
      </section>
    </>}
    {selected && <div ref={detailRef} tabIndex={-1} role="group" aria-label="Selected maintenance details"><MaintenanceDetail key={selected.id} selected={selected} onChange={() => changed()} /></div>}
  </section>;
}
