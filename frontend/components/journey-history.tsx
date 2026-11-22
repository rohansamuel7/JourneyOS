"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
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
      if (!controller.signal.aborted) setState({ error: "Journey history could not be loaded." });
    });
    return () => controller.abort();
  }, [id]);
  return <section className="records-panel history-panel" aria-label="Journey history">
    <div className="records-heading"><h2>Journey history</h2><Button variant="outline" onClick={onClose}>Close history</Button></div>
    {state.error ? <p className="data-error">{state.error}</p> : !state.data ? <p className="data-loading">Loading history...</p>
      : <div className="history-columns"><div><h3>Incoming events</h3><ol>{state.data.interactions.items.map((item) =>
        <li key={item.id}><time>{utcTime(item.received_at)}</time><p>{item.message || label(item.event_type)}</p></li>)}</ol>
        {!state.data.interactions.items.length && <p>No interactions recorded.</p>}
        {state.data.interactions.has_more && <p>Older pages are available through the API.</p>}</div>
      <div><h3>Recorded actions and states</h3><ol>{state.data.events.items.map((item) => <li key={item.id}>
        <time>{utcTime(item.occurred_at)}</time><p>{item.to_state ? label(item.to_state) : label(item.kind)}</p>
        <span>{item.actor_kind}</span></li>)}</ol>
        {state.data.events.has_more && <p>Additional events are available through the API.</p>}</div></div>}
  </section>;
}
