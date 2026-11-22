"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { LeasingJourneyDetail } from "@/components/leasing-journey-detail";
import { loadLeasingOverview } from "@/lib/leasing-api";
import { label } from "@/lib/format";
import type { LeasingOverview } from "@/lib/leasing-types";

export function LeasingWorkspace({ onChange }: { onChange: () => void }) {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{ revision: number; data?: LeasingOverview; error?: string }>();
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    loadLeasingOverview(controller.signal).then((data) => {
      if (!controller.signal.aborted) setState({ revision, data });
    }).catch(() => {
      if (!controller.signal.aborted) setState({ revision, error: "Leasing journeys could not be loaded." });
    });
    return () => controller.abort();
  }, [revision]);

  const current = state?.revision === revision ? state : undefined;
  const names = new Map(current?.data?.prospects.items.map((person) => [person.id, person.display_name]));
  const latest = new Map<string, string>();
  for (const item of current?.data?.interactions.items || []) {
    if (item.journey_id && !latest.has(item.journey_id)) latest.set(item.journey_id, item.message || label(item.event_type));
  }
  function changed() { setRevision((value) => value + 1); onChange(); }

  return <section className="leasing-workspace" aria-label="Leasing recovery workspace">
    <div className="leasing-heading"><div><p className="eyebrow">LEASING RECOVERY</p><h2>Find a better fit</h2></div>
      <Button variant="outline" onClick={() => setRevision((value) => value + 1)}>Refresh leasing journeys</Button></div>
    <p className="leasing-intro">Run a pricing rejection with a saved synthetic prospect. Review eligible alternatives,
      generate an offer, then record an explicit acceptance or rejection.</p>
    <p className="leasing-notice">This updates the normal synthetic demo and its KPIs. Offers last 15 minutes and do not reserve an apartment.</p>
    {!current ? <p className="data-loading" aria-live="polite">Loading leasing journeys...</p>
      : current.error ? <p role="alert" className="data-error">{current.error}</p>
        : <div className="leasing-journeys" aria-label="Leasing journeys">
          {current.data!.journeys.items.map((journey) => <button key={journey.id}
            data-testid={`leasing-journey-${journey.state}`} aria-pressed={selected === journey.id}
            className="leasing-journey" onClick={() => setSelected(journey.id)}>
            <span className="leasing-person">{names.get(journey.prospect_id || "") || "Synthetic prospect"}</span>
            <span className={`state-label ${journey.state.toLowerCase()}`}>{label(journey.state)}</span>
            <span className="leasing-latest">{latest.get(journey.id) || "No recent interaction in this page."}</span>
          </button>)}
          {!current.data!.journeys.items.length && <p className="empty-row">No leasing journeys are available.</p>}
          {(current.data!.journeys.has_more || current.data!.interactions.has_more) &&
            <p className="leasing-muted">Showing the first 100 journeys and recent interactions. Older records remain available through the paginated API.</p>}
        </div>}
    {selected ? <LeasingJourneyDetail key={selected} id={selected} onChange={changed} />
      : <p className="leasing-select-prompt">Select a journey to inspect context and run the scenario.</p>}
  </section>;
}
