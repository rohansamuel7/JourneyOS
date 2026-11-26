"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { MessageSquare } from "lucide-react";
import { loadJourneyHistory } from "@/lib/journey-api";
import type { DashboardData, InteractionRecord } from "@/lib/records";
import { displayMessage, shortTime } from "@/lib/presentation";

type Item = InteractionRecord & { journeyId: string; customer: string };
export function CustomerActivity({ data }: { data: DashboardData }) {
  const [state, setState] = useState<{ source: DashboardData; items?: Item[]; error?: string }>();
  useEffect(() => {
    const controller = new AbortController();
    const people = new Map([...data.prospects.items, ...data.residents.items].map((person) => [person.id, person.display_name]));
    Promise.all(data.journeys.items.map(async (journey) => {
      const first = await loadJourneyHistory(journey.id, controller.signal);
      const timeline = first.interactions.has_more
        ? await loadJourneyHistory(journey.id, controller.signal, Math.max(0, first.interactions.total - first.interactions.limit))
        : first;
      return timeline.interactions.items.map((interaction) => ({ ...interaction, journeyId: journey.id,
        customer: people.get(journey.prospect_id || journey.resident_id || "") || "Customer" }));
    })).then((items) => {
      if (!controller.signal.aborted) setState({ source: data, items: items.flat().sort((a,b) => Date.parse(b.received_at)-Date.parse(a.received_at)).slice(0,4) });
    }).catch(() => { if (!controller.signal.aborted) setState({ source: data, error: "Customer activity could not be loaded." }); });
    return () => controller.abort();
  }, [data]);
  const current = state?.source === data ? state : undefined;
  return <section className="pulse-panel customer-activity" aria-label="Recent customer activity"><header><h2>Recent customer activity</h2><MessageSquare size={18} aria-hidden="true" /></header>
    {!current ? <p className="pulse-empty" aria-live="polite">Loading activity…</p> : current.error ? <p role="alert" className="pulse-empty">{current.error}</p> : !current.items?.length ? <p className="pulse-empty">No recent activity.</p> : <div className="customer-feed">{current.items.map((item) => <Link key={item.id} href={`/journeys/${item.journeyId}`}><strong>{item.customer}</strong><time dateTime={item.received_at}>{shortTime(item.received_at)}</time><p>{displayMessage(item.message, item.event_type)}</p></Link>)}</div>}
  </section>;
}
