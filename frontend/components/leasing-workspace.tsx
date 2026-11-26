"use client";

import { displayMessage } from "@/lib/presentation";

import { useEffect, useRef, useState } from "react";
import { Search, Users, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LeasingJourneyDetail } from "@/components/leasing-journey-detail";
import { loadLeasingOverview } from "@/lib/leasing-api";
import { label } from "@/lib/format";
import type { LeasingOverview } from "@/lib/leasing-types";

export function LeasingWorkspace({ onChange }: { onChange: () => void }) {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{ revision: number; data?: LeasingOverview; error?: string }>();
  const [selected, setSelected] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const detailRef = useRef<HTMLDivElement>(null);
  function focusDetails() {
    detailRef.current?.focus({ preventScroll: true });
    detailRef.current?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
  useEffect(() => {
    if (selected) focusDetails();
  }, [selected]);
  useEffect(() => {
    const controller = new AbortController();
    loadLeasingOverview(controller.signal).then((data) => {
      if (!controller.signal.aborted) setState({ revision, data });
    }).catch(() => {
      if (!controller.signal.aborted) setState({ revision, error: "Customer cases could not be loaded. Choose Refresh customers to try again." });
    });
    return () => controller.abort();
  }, [revision]);

  const current = state?.revision === revision ? state : undefined;
  const names = new Map(current?.data?.prospects.items.map((person) => [person.id, person.display_name]));
  const latest = new Map<string, string>();
  for (const item of current?.data?.interactions.items || []) {
    if (item.journey_id && !latest.has(item.journey_id)) latest.set(item.journey_id, displayMessage(item.message, item.event_type));
  }
  function changed() { setRevision((value) => value + 1); onChange(); }

  return <section className="leasing-workspace" aria-label="Leasing workspace">
    <div className="leasing-heading"><div />
      <Button variant="outline" onClick={() => setRevision((value) => value + 1)}>Refresh customers</Button></div>
    <p className="leasing-intro">Choose a customer, review their needs, then create an offer and record their decision.</p>
    <p className="leasing-notice">Offers expire in 15 minutes and do not reserve apartments.</p>
    {current?.data && <div className="workflow-toolbar"><span><Users size={16} aria-hidden="true" />{current.data.journeys.total} customer cases</span>
      <label className="workflow-search"><Search size={15} aria-hidden="true" /><input aria-label="Search leasing customers" placeholder="Search customers or status…" value={search} onChange={(event) => setSearch(event.target.value)} /></label></div>}
    {!current ? <p className="data-loading" aria-live="polite">Loading customers...</p>
      : current.error ? <p role="alert" className="data-error">{current.error}</p>
        : <div className="leasing-journeys" aria-label="Leasing journeys">
          {current.data!.journeys.items.filter((journey) => `${names.get(journey.prospect_id || "")} ${label(journey.state)}`.toLowerCase().includes(search.toLowerCase())).map((journey) => <button key={journey.id}
            data-testid={`leasing-journey-${journey.state}`} aria-pressed={selected === journey.id}
            className="leasing-journey" onClick={() => {
              if (selected === journey.id) focusDetails();
              else setSelected(journey.id);
            }}>
            <span className="leasing-person">{names.get(journey.prospect_id || "") || "Customer"}</span>
            <span className={`state-label ${journey.state.toLowerCase()}`}>{label(journey.state)}</span>
            <span className="leasing-latest">{displayMessage(latest.get(journey.id) || null)}</span>
          </button>)}
          {!current.data!.journeys.items.length && <p className="empty-row">No leasing customers are available.</p>}
          {!!current.data!.journeys.items.length && !current.data!.journeys.items.some((journey) => `${names.get(journey.prospect_id || "")} ${label(journey.state)}`.toLowerCase().includes(search.toLowerCase())) && <p className="empty-row">No customers match. Try a different name or status.</p>}
          {(current.data!.journeys.has_more || current.data!.interactions.has_more) &&
            <p className="leasing-muted">Showing the first 100 customer cases.</p>}
        </div>}
    {selected ? <div ref={detailRef} tabIndex={-1} role="group" aria-label="Selected customer details"><LeasingJourneyDetail key={selected} id={selected} onChange={changed} /></div>
      : <div className="leasing-select-prompt"><Sparkles size={24} aria-hidden="true" /><strong>Select a customer above</strong><p>Their needs and available apartments will appear here.</p></div>}
  </section>;
}
