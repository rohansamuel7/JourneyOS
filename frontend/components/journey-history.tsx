"use client";

import { displayMessage, humanLabel } from "@/lib/presentation";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { loadTimeline } from "@/lib/dashboard-api";
import { label, utcTime } from "@/lib/format";

type History = Awaited<ReturnType<typeof loadTimeline>>;

export function JourneyHistory({ id, onClose }: { id: string; onClose: () => void }) {
  const [state, setState] = useState<{ data?: History; error?: string }>({});
  useEffect(() => {
    const controller = new AbortController();
    loadTimeline(id, controller.signal).then((data) => {
      if (!controller.signal.aborted) setState({ data });
    }).catch(() => {
      if (!controller.signal.aborted) setState({ error: "Case history could not be loaded." });
    });
    return () => controller.abort();
  }, [id]);
  return <section className="records-panel history-panel journey-history-drawer" aria-label="Case history">
    <div className="records-heading"><h2>Case history</h2><Button variant="outline" onClick={onClose}>Close history</Button></div>
    {state.error ? <p className="data-error" role="alert">{state.error}</p> : !state.data ? <p className="data-loading" role="status">Loading history...</p>
      : <div className="history-columns"><div><h3>Messages received</h3><ol>{state.data.interactions.items.map((item) =>
        <li key={item.id}><time>{utcTime(item.received_at)}</time><p>{displayMessage(item.message, item.event_type)}</p></li>)}</ol>
        {!state.data.interactions.items.length && <p>No messages recorded.</p>}
        {state.data.interactions.has_more && <Link href={`/journeys/${id}`}>View full case history</Link>}</div>
      <div><h3>Actions and updates</h3><ol>{state.data.events.items.map((item) => <li key={item.id}>
        <time>{utcTime(item.occurred_at)}</time><p>{item.to_state ? label(item.to_state) : humanLabel(item.kind)}</p>
        <span>{humanLabel(item.actor_kind)}</span></li>)}</ol>
        {state.data.events.has_more && <Link href={`/journeys/${id}`}>View full case history</Link>}</div></div>}
  </section>;
}
