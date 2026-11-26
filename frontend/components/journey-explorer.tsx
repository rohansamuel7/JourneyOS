"use client";

import { displayMessage, humanLabel, shortTime } from "@/lib/presentation";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { loadJourneyExplorer, type JourneyFilters } from "@/lib/journey-api";
import { label } from "@/lib/format";
import type { PropertyRecord } from "@/lib/records";
import { Search, Route, Wrench } from "lucide-react";
import "./graph-journeys.css";

const states = { LEASING: ["NEW", "ACTIVE", "AT_RISK", "ALTERNATIVE_OFFERED", "RECOVERED", "LOST"],
  MAINTENANCE: ["REPORTED", "TRIAGED", "WORK_ORDER_CREATED", "ESCALATED", "IN_PROGRESS", "RESOLVED", "CLOSED"] };
type ExplorerData = Awaited<ReturnType<typeof loadJourneyExplorer>>;

export function JourneyExplorer() {
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<JourneyFilters>({ property: "", workflow: "", state: "", offset: 0 });
  const [state, setState] = useState<{ data?: ExplorerData; error?: string }>({});
  const [properties, setProperties] = useState<PropertyRecord[]>([]);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    loadJourneyExplorer(filters, controller.signal).then((data) => {
      if (!controller.signal.aborted) { setState({ data }); setProperties(data.properties.items); }
    }).catch((error) => {
      if (!controller.signal.aborted) setState({ error: error instanceof Error ? error.message : "Customer cases could not be loaded." });
    });
    return () => controller.abort();
  }, [filters, refresh]);
  function change(values: Partial<JourneyFilters>) { setState({}); setFilters({ ...filters, ...values }); }
  const availableStates = filters.workflow ? states[filters.workflow as keyof typeof states] : Object.values(states).flat();
  const rows = state.data?.rows.filter(({ detail, latest }) => [detail.subject.display_name, detail.journey.id,
    detail.journey.workflow, detail.journey.state, label(detail.journey.state), latest?.title ?? ""].join(" ").toLowerCase().includes(search.toLowerCase()));
  return <>
    <header className="page-header"><div><h1>Customer cases</h1><p>Find a customer, check their case, and choose View case for details.</p></div>
      <Button variant="outline" onClick={() => { setState({}); setRefresh((value) => value + 1); }}>Refresh cases</Button></header>
    <section className="panel" aria-label="Journey explorer">
      <div className="journey-search"><Search size={16} aria-hidden="true" /><input aria-label="Search cases on this page" placeholder="Search this page by customer or status" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
      <div className="field-grid">
        <label>Property<select value={filters.property} onChange={(event) => change({ property: event.target.value, offset: 0 })}>
          <option value="">All properties</option>{properties.map((property) => <option key={property.id} value={property.id}>{property.name}</option>)}</select></label>
        <label>Case type<select value={filters.workflow} onChange={(event) => change({ workflow: event.target.value, state: "", offset: 0 })}>
          <option value="">All case types</option><option value="LEASING">Leasing</option><option value="MAINTENANCE">Maintenance</option></select></label>
        <label>Status<select value={filters.state} onChange={(event) => change({ state: event.target.value, offset: 0 })}>
          <option value="">All statuses</option>{availableStates.map((item) => <option key={item} value={item}>{label(item)}</option>)}</select></label>
      </div>
      {state.error ? <p className="data-error" role="alert">{state.error}</p> : !state.data
        ? <p className="data-loading" role="status">Loading customer cases...</p> : <>
          <div className="table-scroll"><table className="data-table"><thead><tr><th>Customer</th><th>Case type</th><th>Status</th><th>Latest update</th><th>Details</th></tr></thead>
            <tbody>{rows?.map(({ detail, latest }) => <tr key={detail.journey.id}>
              <td><strong className="customer-name">{detail.subject.display_name}</strong><small className="customer-kind">{humanLabel(detail.subject.kind)}</small></td>
              <td><span className="journey-workflow">{detail.journey.workflow === "LEASING" ? <Route size={15} aria-hidden="true" /> : <Wrench size={15} aria-hidden="true" />}{humanLabel(detail.journey.workflow)}</span></td>
              <td><span className={`status-pill ${detail.journey.state.toLowerCase()}`}>{label(detail.journey.state)}</span><JourneyProgress workflow={detail.journey.workflow} state={detail.journey.state} /></td>
              <td>{latest ? <><span className="event-title">{/^[A-Z_ ]+$/.test(latest.title) ? label(latest.title) : displayMessage(latest.title)}</span><small className="event-time">{shortTime(latest.at)}</small></> : "No updates recorded"}</td>
              <td><Link href={`/journeys/${detail.journey.id}`} aria-label={`View case for ${detail.subject.display_name}`}>View case</Link></td>
            </tr>)}</tbody></table></div>
          {!rows?.length && <p className="journey-empty">No cases match these filters.</p>}
          <div className="page-actions"><p>{state.data.journeys.total} matching cases · 25 per page</p>
            <Button variant="outline" disabled={!filters.offset} onClick={() => change({ offset: Math.max(0, filters.offset - 25) })}>Previous cases</Button>
            <Button variant="outline" disabled={!state.data.journeys.has_more} onClick={() => change({ offset: filters.offset + 25 })}>Next cases</Button></div>
        </>}
    </section>
  </>;
}

export function JourneyProgress({ workflow, state }: { workflow: string; state: string }) {
  const stages = workflow === "LEASING" ? ["Customer needs", "Needs follow-up", "Offer ready", "Offer accepted"] : ["Reported", "Reviewed", "Work started", "Resolved"];
  const index = workflow === "LEASING" ? ({ NEW: 0, ACTIVE: 0, AT_RISK: 1, ALTERNATIVE_OFFERED: 2, RECOVERED: 3, LOST: 1 } as Record<string, number>)[state]
    : ({ REPORTED: 0, TRIAGED: 1, WORK_ORDER_CREATED: 1, ESCALATED: 1, IN_PROGRESS: 2, RESOLVED: 3, CLOSED: 3 } as Record<string, number>)[state];
  return <div className="journey-progress" role="img" aria-label={`${label(state)} case progress`} title={stages.join(" · ")}>
    {stages.map((stage, position) => <span key={stage} className={position <= (index ?? 0) ? "reached" : ""} />)}
  </div>;
}
