"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { EventLog } from "@/components/ui/when";
import { loadTimeline } from "@/lib/dashboard-api";
import { label } from "@/lib/format";
import { actionName, activityLine, recordedBy } from "@/lib/presentation";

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
  const { data, error } = state;
  return <section className="history" aria-label="Case history">
    <div className="recent-head"><h3>Case history</h3><div className="actions">
      <Button asChild variant="outline" className="grow max-sm:px-3"><Link href={`/journeys/${id}`}>View full case</Link></Button>
      <Button variant="outline" className="grow max-sm:px-3" onClick={onClose}>Close history</Button></div></div>
    {error ? <p className="data-error" role="alert">{error}</p> : !data ? <p className="data-loading" role="status">Loading history...</p>
      : <div className="columns">
        <div><h4>Messages received</h4>
          {data.interactions.items.length ? <EventLog entries={data.interactions.items.map((item) => ({ id: item.id, at: item.received_at,
            title: activityLine(item) }))} /> : <p className="hint">No messages recorded.</p>}
          {data.interactions.has_more && <p className="hint">Earlier messages only. Open the full case to see the rest.</p>}</div>
        <div><h4>Actions and updates</h4>
          <EventLog entries={data.events.items.map((item) => ({ id: item.id, at: item.occurred_at,
            title: item.to_state ? label(item.to_state) : actionName(item.kind), text: recordedBy(item.actor_kind) }))} />
          {data.events.has_more && <p className="hint">Earlier updates only. Open the full case to see the rest.</p>}</div>
      </div>}
  </section>;
}
