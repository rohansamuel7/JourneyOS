"use client";

import { useEffect, useState } from "react";
import { ChevronDown, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { JourneyHistory } from "@/components/journey-history";
import { LeasingWorkspace } from "@/components/leasing-workspace";
import { MaintenanceWorkspace } from "@/components/maintenance-workspace";
import { MetricCards } from "@/components/metric-cards";
import { OperationsPulse, RecentDecisions } from "@/components/operations-pulse";
import { CustomerActivity } from "@/components/customer-activity";
import { RecordTables, type RecordTab } from "@/components/record-tables";
import { loadDashboard, type Filters } from "@/lib/dashboard-api";
import { HealthError } from "@/lib/api";
import type { DashboardData } from "@/lib/records";
import { shortTime } from "@/lib/presentation";

type State = { kind: "loading" } | { kind: "ready"; data: DashboardData } | { kind: "error"; message: string };

export function Dashboard() {
  const [filters, setFilters] = useState<Filters>({ property: "", workflow: "", hours: 24, offset: 0, revision: 0 });
  const [state, setState] = useState<State>({ kind: "loading" });
  const [properties, setProperties] = useState<DashboardData["properties"]["items"]>([]);
  const [tab, setTab] = useState<RecordTab>("Customer cases");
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

  return <div className="dashboard" aria-label="Dashboard">
    <div className="dashboard-filters">
      <label>Property<div className="select-wrap"><select value={filters.property}
        onChange={(event) => reload({ property: event.target.value, offset: 0 })}>
        <option value="">All properties</option>
        {properties.map((property) => <option key={property.id} value={property.id}>{property.name}</option>)}
      </select><ChevronDown aria-hidden="true" size={16} /></div></label>
      <label>Reporting period<div className="select-wrap"><select value={filters.hours}
        onChange={(event) => reload({ hours: Number(event.target.value), offset: 0 })}>
        <option value={24}>Last 24 hours</option><option value={168}>Last 7 days</option>
      </select><ChevronDown aria-hidden="true" size={16} /></div></label>
      <Button variant="outline" onClick={() => reload()} disabled={state.kind === "loading"}>
        <RefreshCw aria-hidden="true" /> Refresh data
      </Button>
    </div>
    {state.kind === "loading" ? <p className="data-loading" aria-live="polite">Loading workspace...</p>
      : state.kind === "error" ? <div className="data-error" role="alert"><h2>We could not load the dashboard</h2><p>{state.message}</p><Button onClick={() => reload()}>Try again</Button></div>
        : <>
          <MetricCards response={state.data.metrics} />
          <p className="metric-period">Reporting period: {shortTime(state.data.metrics.start)} to {shortTime(state.data.metrics.end)}. Open cases counted at period end. Case lists show current records.</p>
          {state.data.metrics.metrics.leasing_recovery_rate.value === null && state.data.metrics.metrics.average_maintenance_resolution_time.value === null && filters.hours === 24 && <div className="period-notice"><p>Try the last 7 days to include older activity.</p><Button variant="outline" onClick={() => reload({ hours: 168, offset: 0 })}>View last 7 days</Button></div>}
          <OperationsPulse data={state.data} onWorkflow={(workflow) => { setTab("Customer cases"); reload({ workflow, offset: 0 }); }} />
          <section className="records-panel" aria-label="Customer records">
            <div className="records-heading"><div className="record-tabs" aria-label="Record type">
              {(["Customer cases", "Apartments", "People", "Work orders"] as const).map((value) =>
                <button key={value} aria-pressed={tab === value} onClick={() => setTab(value)}>{value}</button>)}
            </div>{tab === "Customer cases" && <label className="workflow-filter">Case type<div className="select-wrap">
              <select aria-label="Case type" value={filters.workflow}
                onChange={(event) => reload({ workflow: event.target.value, offset: 0 })}>
                <option value="">All case types</option><option value="LEASING">Leasing</option><option value="MAINTENANCE">Maintenance</option>
              </select><ChevronDown aria-hidden="true" size={16} /></div></label>}</div>
            <RecordTables data={state.data} tab={tab} onJourney={setSelectedJourney}
              onPage={(offset) => reload({ offset })} />
          </section>
          {selectedJourney && <JourneyHistory key={selectedJourney} id={selectedJourney} onClose={() => setSelectedJourney(null)} />}
          <div className="overview-feeds"><RecentDecisions property={filters.property} /><CustomerActivity data={state.data} /></div>
        </>}
    <section className="overview-actions" aria-label="Quick workflow controls">
    <div className="leasing-launcher"><div><h2>Leasing</h2></div>
      <Button variant="outline" aria-expanded={leasingOpen} onClick={() => setLeasingOpen((value) => !value)}>
        {leasingOpen ? "Close leasing" : "Open leasing"}</Button></div>
    <div className="maintenance-launcher"><div><h2>Maintenance</h2></div>
      <Button variant="outline" aria-expanded={maintenanceOpen} onClick={() => setMaintenanceOpen((value) => !value)}>
        {maintenanceOpen ? "Close maintenance" : "Open maintenance"}</Button></div>
    </section>
    {leasingOpen && <LeasingWorkspace onChange={() => reload()} />}
    {maintenanceOpen && <MaintenanceWorkspace onChange={() => reload()} />}
  </div>;
}
