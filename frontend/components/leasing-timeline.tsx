import { displayMessage, humanLabel } from "@/lib/presentation";
import { Button } from "@/components/ui/button";
import { utcTime } from "@/lib/format";
import type { LeasingHistory } from "@/lib/leasing-types";

export function LeasingTimeline({ history, offset, onPage }: { history: LeasingHistory; offset: number;
  onPage: (offset: number) => void }) {
  const entries = [...history.interactions.items.map((item) => ({ id: item.id, at: item.received_at,
    title: "Customer message", text: displayMessage(item.message, item.event_type), sequence: 0 })),
  ...history.events.items.map((item) => ({ id: item.id, at: item.occurred_at,
    title: humanLabel(item.kind), text: item.to_state ? `${item.from_state ? humanLabel(item.from_state) + " to " : ""}${humanLabel(item.to_state)}`
      : `Recorded by ${humanLabel(item.actor_kind)}`, sequence: item.sequence }))]
    .sort((left, right) => Date.parse(left.at) - Date.parse(right.at) || left.sequence - right.sequence);
  return <section className="leasing-block" aria-label="Complete leasing timeline"><h3>Case history</h3>
    <ol className="leasing-timeline">{entries.map((item) => <li key={item.id}>
      <time>{utcTime(item.at)}</time><strong>{item.title}</strong><p>{item.text}</p>
    </li>)}</ol>
    {!entries.length && <p>No history recorded.</p>}
    <div className="leasing-actions"><Button variant="outline" disabled={offset === 0}
      onClick={() => onPage(Math.max(0, offset - 100))}>Previous history page</Button>
    <Button variant="outline" disabled={!history.interactions.has_more && !history.events.has_more}
      onClick={() => onPage(offset + 100)}>Next history page</Button></div>
  </section>;
}
