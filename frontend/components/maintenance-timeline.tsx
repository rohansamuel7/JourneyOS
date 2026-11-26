import { displayMessage, humanLabel } from "@/lib/presentation";
import { Button } from "@/components/ui/button";
import { utcTime } from "@/lib/format";
import type { LeasingHistory } from "@/lib/leasing-types";

export function MaintenanceTimeline({ history, offset, onPage }: { history: LeasingHistory; offset: number; onPage: (offset: number) => void }) {
  const entries = [...history.interactions.items.map((item) => ({ id: item.id, at: item.received_at,
    title: "Message or update", text: displayMessage(item.message, item.event_type), sequence: 0 })),
  ...history.events.items.map((item) => ({ id: item.id, at: item.occurred_at, title: humanLabel(item.kind),
    text: item.to_state ? `${item.from_state ? humanLabel(item.from_state) + " to " : ""}${humanLabel(item.to_state)}`
      : `Recorded by ${humanLabel(item.actor_kind)}`, sequence: item.sequence }))]
    .sort((left, right) => Date.parse(left.at) - Date.parse(right.at) || left.sequence - right.sequence);
  return <section className="maintenance-block" aria-label="Maintenance journey timeline"><h3>Repair history</h3>
    <ol className="leasing-timeline">{entries.map((entry) => <li key={entry.id}>
      <time>{utcTime(entry.at)}</time><strong>{entry.title}</strong><p>{entry.text}</p></li>)}</ol>
    {!entries.length && <p>No history recorded.</p>}
    <div className="maintenance-actions"><Button variant="outline" disabled={!offset} onClick={() => onPage(Math.max(0, offset - 100))}>Previous maintenance history</Button>
      <Button variant="outline" disabled={!history.interactions.has_more && !history.events.has_more}
        onClick={() => onPage(offset + 100)}>Next maintenance history</Button></div>
  </section>;
}
