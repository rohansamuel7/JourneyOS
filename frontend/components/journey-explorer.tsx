"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { loadJourneyExplorer, type JourneyFilters } from "@/lib/journey-api";
import { label, utcTime } from "@/lib/format";
import type { PropertyRecord } from "@/lib/records";

const states = { LEASING: ["NEW", "ACTIVE", "AT_RISK", "ALTERNATIVE_OFFERED", "RECOVERED", "LOST"],
  MAINTENANCE: ["REPORTED", "TRIAGED", "WORK_ORDER_CREATED", "ESCALATED", "IN_PROGRESS", "RESOLVED", "CLOSED"] };
type ExplorerData = Awaited<ReturnType<typeof loadJourneyExplorer>>;

export function JourneyExplorer() {
  const [filters, setFilters] = useState<JourneyFilters>({ property: "", workflow: "", state: "", offset: 0 });
  const [state, setState] = useState<{ data?: ExplorerData; error?: string }>({});
  const [properties, setProperties] = useState<PropertyRecord[]>([]);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    loadJourneyExplorer(filters, controller.signal).then((data) => {
      if (!controller.signal.aborted) { setState({ data }); setProperties(data.properties.items); }
    }).catch((error) => {
      if (!controller.signal.aborted) setState({ error: error instanceof Error ? error.message : "Journeys could not be loaded." });
    });
    return () => controller.abort();
  }, [filters, refresh]);
  function change(values: Partial<JourneyFilters>) { setState({}); setFilters({ ...filters, ...values }); }
  const availableStates = filters.workflow ? states[filters.workflow as keyof typeof states] : Object.values(states).flat();
  return <>
    <header className="page-header"><div><p className="eyebrow">Operations</p><h1>Customer journeys</h1>
      <p>Follow leasing and maintenance cases from the first message to the recorded outcome.</p></div>
      <Button variant="outline" onClick={() => { setState({}); setRefresh((value) => value + 1); }}>Refresh journeys</Button></header>
    <section className="panel" aria-label="Journey explorer">
      <div className="field-grid">
        <label>Journey property<select value={filters.property} onChange={(event) => change({ property: event.target.value, offset: 0 })}>
          <option value="">All properties</option>{properties.map((property) => <option key={property.id} value={property.id}>{property.name}</option>)}</select></label>
        <label>Journey workflow<select value={filters.workflow} onChange={(event) => change({ workflow: event.target.value, state: "", offset: 0 })}>
          <option value="">All workflows</option><option value="LEASING">Leasing</option><option value="MAINTENANCE">Maintenance</option></select></label>
        <label>Journey state<select value={filters.state} onChange={(event) => change({ state: event.target.value, offset: 0 })}>
          <option value="">All states</option>{availableStates.map((item) => <option key={item} value={item}>{label(item)}</option>)}</select></label>
      </div>
      {state.error ? <p className="data-error" role="alert">{state.error}</p> : !state.data
        ? <p className="data-loading" role="status">Loading customer journeys...</p> : <>
          <div className="table-scroll"><table className="data-table"><thead><tr><th>Customer</th><th>Workflow</th><th>State</th><th>Latest recorded event</th><th>Journey</th></tr></thead>
            <tbody>{state.data.rows.map(({ detail, latest }) => <tr key={detail.journey.id}>
              <td><strong>{detail.subject.display_name}</strong><small>{label(detail.subject.kind)}</small></td>
              <td>{label(detail.journey.workflow)}</td><td><span className="status-pill">{label(detail.journey.state)}</span></td>
              <td>{latest ? <><span>{label(latest.title)}</span><small>{utcTime(latest.at)}</small></> : "No events recorded"}</td>
              <td><Link href={`/journeys/${detail.journey.id}`} aria-label={`View journey for ${detail.subject.display_name}`}>View journey</Link></td>
            </tr>)}</tbody></table></div>
          {!state.data.rows.length && <p>No journeys match these filters.</p>}
          <div className="page-actions"><p>{state.data.journeys.total} matching journeys · 25 per page</p>
            <Button variant="outline" disabled={!filters.offset} onClick={() => change({ offset: Math.max(0, filters.offset - 25) })}>Previous journeys</Button>
            <Button variant="outline" disabled={!state.data.journeys.has_more} onClick={() => change({ offset: filters.offset + 25 })}>Next journeys</Button></div>
        </>}
    </section>
  </>;
}
