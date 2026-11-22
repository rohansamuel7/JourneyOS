"use client";

import { useEffect, useState } from "react";
import { ChevronDown, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { JourneyHistory } from "@/components/journey-history";
import { LeasingWorkspace } from "@/components/leasing-workspace";
import { MaintenanceWorkspace } from "@/components/maintenance-workspace";
import { MetricCards } from "@/components/metric-cards";
import { RecordTables, type RecordTab } from "@/components/record-tables";
import { loadDashboard, type Filters } from "@/lib/dashboard-api";
import { HealthError } from "@/lib/api";
import { utcTime } from "@/lib/format";
import type { DashboardData } from "@/lib/records";

type State = { kind: "loading" } | { kind: "ready"; data: DashboardData } | { kind: "error"; message: string };

export function Dashboard() {
  const [filters, setFilters] = useState<Filters>({ property: "", workflow: "", hours: 24, offset: 0, revision: 0 });
  const [state, setState] = useState<State>({ kind: "loading" });
  const [properties, setProperties] = useState<DashboardData["properties"]["items"]>([]);
  const [tab, setTab] = useState<RecordTab>("Journeys");
  const [selectedJourney, setSelectedJourney] = useState<string | null>(null);
  const [leasingOpen, setLeasingOpen] = useState(false);
  const [maintenanceOpen, setMaintenanceOpen] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    loadDashboard(filters, controller.signal).then((data) => {
      if (!controller.signal.aborted) { setState({ kind: "ready", data }); setProperties(data.properties.items); }
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setState({ kind: "error", message: error instanceof HealthError
        ? error.message : "Workspace records could not be loaded." });
    });
    return () => controller.abort();
  }, [filters]);

  function reload(changes: Partial<Filters> = {}) {
    setState({ kind: "loading" });
    setSelectedJourney(null);
    setFilters((previous) => ({ ...previous, ...changes, revision: previous.revision + 1 }));
  }

  return <div className="dashboard" aria-label="Operational overview">
    <div className="dashboard-filters">
      <label>Property<div className="select-wrap"><select value={filters.property}
        onChange={(event) => reload({ property: event.target.value, offset: 0 })}>
        <option value="">All allowed properties</option>
        {properties.map((property) => <option key={property.id} value={property.id}>{property.name}</option>)}
      </select><ChevronDown aria-hidden="true" size={16} /></div></label>
      <label>Reporting window<div className="select-wrap"><select value={filters.hours}
        onChange={(event) => reload({ hours: Number(event.target.value), offset: 0 })}>
        <option value={24}>Last 24 hours</option><option value={168}>Last 7 days</option>
      </select><ChevronDown aria-hidden="true" size={16} /></div></label>
      <Button variant="outline" onClick={() => reload()} disabled={state.kind === "loading"}>
        <RefreshCw aria-hidden="true" /> Refresh data
      </Button>
    </div>
    {state.kind === "loading" ? <p className="data-loading" aria-live="polite">Loading persisted workspace data...</p>
      : state.kind === "error" ? <div className="data-error" role="alert"><h2>Workspace data unavailable</h2><p>{state.message}</p></div>
        : <>
          <MetricCards response={state.data.metrics} />
          <p className="reporting-note">{utcTime(state.data.metrics.start)} to {utcTime(state.data.metrics.end)}.
            Start included; end excluded. Synthetic demo data only.</p>
          <section className="records-panel" aria-label="Persisted records">
            <div className="records-heading"><div className="record-tabs" aria-label="Record type">
              {(["Journeys", "Apartments", "People", "Work orders"] as const).map((value) =>
                <button key={value} aria-pressed={tab === value} onClick={() => setTab(value)}>{value}</button>)}
            </div>{tab === "Journeys" && <label className="workflow-filter">Workflow<div className="select-wrap">
              <select aria-label="Workflow" value={filters.workflow}
                onChange={(event) => reload({ workflow: event.target.value, offset: 0 })}>
                <option value="">All workflows</option><option value="LEASING">Leasing</option><option value="MAINTENANCE">Maintenance</option>
              </select><ChevronDown aria-hidden="true" size={16} /></div></label>}</div>
            <RecordTables data={state.data} tab={tab} onJourney={setSelectedJourney}
              onPage={(offset) => reload({ offset })} />
          </section>
          {selectedJourney && <JourneyHistory key={selectedJourney} id={selectedJourney} onClose={() => setSelectedJourney(null)} />}
        </>}
    <section className="overview-actions" aria-label="Quick workflow controls">
    <div className="leasing-launcher"><div><h2>Leasing recovery</h2><p>Inspect context and offer a better fit to a synthetic prospect.</p></div>
      <Button variant="outline" aria-expanded={leasingOpen} onClick={() => setLeasingOpen((value) => !value)}>
        {leasingOpen ? "Close leasing recovery" : "Open leasing recovery"}</Button></div>
    <div className="maintenance-launcher"><div><h2>Maintenance resolution</h2><p>Track resident issues, internal escalation, and recorded repair outcomes.</p></div>
      <Button variant="outline" aria-expanded={maintenanceOpen} onClick={() => setMaintenanceOpen((value) => !value)}>
        {maintenanceOpen ? "Close maintenance workspace" : "Open maintenance workspace"}</Button></div>
    </section>
    {leasingOpen && <LeasingWorkspace onChange={() => reload()} />}
    {maintenanceOpen && <MaintenanceWorkspace onChange={() => reload()} />}
  </div>;
}
