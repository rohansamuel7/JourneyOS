"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { TypeIcon } from "@/components/ui/status-label";
import { When } from "@/components/ui/when";
import { label } from "@/lib/format";
import { loadJourneyHistory } from "@/lib/journey-api";
import type { InteractionRecord } from "@/lib/records";
import { activityLine } from "@/lib/presentation";
import type { Loaded } from "@/lib/today-api";

type Item = InteractionRecord & { journeyId: string; workflow: string; customer: string };

/** What customers did last, in the cases that are being listed. The name says when that is only one kind, because the filter itself can be seen in one tab only. */
export function CustomerActivity({ loaded }: { loaded: Loaded }) {
  const [state, setState] = useState<{ source: Loaded; items?: Item[]; error?: string }>();
  useEffect(() => {
    const controller = new AbortController(), { data } = loaded;
    const people = new Map([...data.prospects.items, ...data.residents.items].map((person) => [person.id, person.display_name]));
    Promise.all(data.journeys.items.map(async (journey) => {
      const first = await loadJourneyHistory(journey.id, controller.signal);
      const timeline = first.interactions.has_more
        ? await loadJourneyHistory(journey.id, controller.signal, Math.max(0, first.interactions.total - first.interactions.limit))
        : first;
      return timeline.interactions.items.map((interaction) => ({ ...interaction, journeyId: journey.id, workflow: journey.workflow,
        customer: people.get(journey.prospect_id || journey.resident_id || "") || "Customer" }));
    })).then((items) => {
      if (!controller.signal.aborted) setState({ source: loaded,
        items: items.flat().sort((a, b) => Date.parse(b.received_at) - Date.parse(a.received_at)).slice(0, 4) });
    }).catch(() => {
      if (!controller.signal.aborted) setState({ source: loaded, error: "Customer activity could not be loaded." });
    });
    return () => controller.abort();
  }, [loaded]);
  // The last rows stay until newer ones arrive, so the page does not collapse and jump. The name says what these rows are.
  const { workflow } = (state?.source ?? loaded).filters, name = `Recent ${workflow ? label(workflow).toLowerCase() : "customer"} activity`;
  return <section aria-label={name} aria-busy={!!state && state.source !== loaded}>
    <div className="recent-head"><h3>{name}</h3><Link className="text-link" href="/journeys">View cases</Link></div>
    {!state ? <p className="recent-empty" aria-live="polite">Loading activity…</p>
      : state.error ? <p role="alert" className="recent-empty">{state.error}</p>
        : !state.items?.length ? <p className="recent-empty">No recent activity.</p>
          : <ul className="rows">{state.items.map((item) => <li key={item.id}>
            <Link className="row" href={`/journeys/${item.journeyId}`}><TypeIcon workflow={item.workflow} />
              <div><strong>{item.customer}</strong><p>{activityLine(item)}</p></div>
              <When at={item.received_at} /></Link></li>)}</ul>}
  </section>;
}
