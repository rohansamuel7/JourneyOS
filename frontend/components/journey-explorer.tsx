"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { DataTable } from "@/components/ui/data-table";
import { SearchField, ViewFilter } from "@/components/ui/fields";
import { Pager } from "@/components/ui/pager";
import { RefreshButton } from "@/components/ui/refresh-button";
import { CaseType, StatusLabel, StatusLabels } from "@/components/ui/status-label";
import { When } from "@/components/ui/when";
import { caseStatus } from "@/lib/case-list";
import { loadJourneyExplorer, type JourneyFilters } from "@/lib/journey-api";
import { label, shownOf } from "@/lib/format";
import type { PropertyRecord } from "@/lib/records";
import "./cases.css";

const states = { LEASING: ["NEW", "ACTIVE", "AT_RISK", "ALTERNATIVE_OFFERED", "RECOVERED", "LOST"],
  MAINTENANCE: ["REPORTED", "TRIAGED", "WORK_ORDER_CREATED", "ESCALATED", "IN_PROGRESS", "RESOLVED", "CLOSED"] };
/** The saved status stays the same when an offer runs out, so this one filter finds both. */
const filterName = (state: string) => state === "ALTERNATIVE_OFFERED" ? "Offer ready or expired" : label(state);
type ExplorerData = Awaited<ReturnType<typeof loadJourneyExplorer>>;

/** Every case in a table, with its last update. A new `revision` reads the cases again, and `onRefresh` asks for one. */
export function JourneyExplorer({ hidden, revision, onRefresh }: { hidden: boolean; revision: number; onRefresh: () => void }) {
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<JourneyFilters>({ property: "", workflow: "", state: "", offset: 0 });
  const [state, setState] = useState<{ filters: JourneyFilters; revision: number; loadedAt: number; data?: ExplorerData; error?: string }>();
  const [properties, setProperties] = useState<PropertyRecord[]>([]);
  useEffect(() => {
    const controller = new AbortController(), asked = { filters, revision };
    loadJourneyExplorer(filters, controller.signal).then((data) => {
      if (!controller.signal.aborted) { setState({ ...asked, loadedAt: Date.now(), data }); setProperties(data.properties.items); }
    }).catch((error) => {
      if (!controller.signal.aborted) setState({ ...asked, loadedAt: Date.now(), error: error instanceof Error ? error.message : "Customer cases could not be loaded." });
    });
    return () => controller.abort();
  }, [filters, revision]);
  // The rows stay until newer ones arrive, so the page does not collapse and jump.
  const busy = state?.filters !== filters || state.revision !== revision, data = state?.data, error = busy ? undefined : state.error;
  const change = (values: Partial<JourneyFilters>) => setFilters({ ...filters, ...values });
  const availableStates = filters.workflow ? states[filters.workflow as keyof typeof states] : Object.values(states).flat();
  const rows = data?.rows.map(({ detail: { journey, subject, offers, offers_truncated: cut }, latest, danger }) => ({ id: journey.id, name: subject.display_name, workflow: journey.workflow,
    state: journey.state, status: caseStatus(journey.state, cut ? undefined : offers, state!.loadedAt), at: latest?.at, update: latest?.title ?? "No updates recorded", danger }))
    .filter((item) => [item.name, item.id, item.workflow, item.state, item.status.text, item.update, item.danger && `Emergency ${item.danger}`].join(" ").toLowerCase().includes(search.toLowerCase())) ?? [];
  return <section hidden={hidden} className="color-block" data-color="yellow" aria-label="All cases" aria-busy={busy}>
    <h2>All cases {data && <span className="count">{data.journeys.total}</span>}</h2>
    <div className="toolbar">
      <SearchField label="Search cases on this page" placeholder="Search this page" value={search} onChange={setSearch} />
      {properties.length === 1 && <p>{properties[0].name}</p>}
      {properties.length > 1 && <ViewFilter label="Property" value={filters.property} onChange={(event) => change({ property: event.target.value, offset: 0 })}>
        <option value="">All</option>{properties.map((property) => <option key={property.id} value={property.id}>{property.name}</option>)}</ViewFilter>}
      <ViewFilter label="Case type" value={filters.workflow} onChange={(event) => change({ workflow: event.target.value, state: "", offset: 0 })}>
        <option value="">All</option><option value="LEASING">Leasing</option><option value="MAINTENANCE">Maintenance</option></ViewFilter>
      <ViewFilter label="Status" value={filters.state} onChange={(event) => change({ state: event.target.value, offset: 0 })}>
        <option value="">All</option>{availableStates.map((item) => <option key={item} value={item}>{filterName(item)}</option>)}</ViewFilter>
      <RefreshButton records="cases" onClick={onRefresh} />
    </div>
    {error ? <p className="data-error" role="alert">{error}</p>
      : !data ? <p className="data-loading" role="status">Loading customer cases…</p> : <div className="block-card light-table case-table">
        <DataTable label="Customer cases" rows={rows} empty="No cases match these filters." columns={[
          { name: "Customer", cell: (item) => <Link className="table-link" href={`/journeys/${item.id}`} aria-label={`View case for ${item.name}`}>{item.name}</Link> },
          { name: "Case type", cell: (item) => <CaseType workflow={item.workflow} /> },
          { name: "Status", cell: (item) => <StatusLabels emergency={!!item.danger}><StatusLabel value={item.status.value}>{item.status.text}</StatusLabel></StatusLabels> },
          { name: "Updated", cell: (item) => item.at ? <span className="event-time"><When at={item.at} /></span> : "Not yet" },
          { name: "Latest update", className: "wide", cell: (item) => <span title={item.update}>{item.update}</span> }]} />
        {data.journeys.total > 0 && <Pager noun="cases" offset={data.journeys.offset} size={25} more={data.journeys.has_more} busy={busy} onOffset={(offset) => change({ offset })}>
          {search ? `${rows.length} of ${data.rows.length} on this page match` : `${shownOf("cases", data.journeys)}${data.journeys.total > 1 ? ", most recently opened first" : ""}`}</Pager>}
      </div>}
  </section>;
}
