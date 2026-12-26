"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Pager } from "@/components/ui/pager";
import { EventLog, type LogEntry } from "@/components/ui/when";
import { eventName, isBookkeeping } from "@/lib/case-history";
import { label } from "@/lib/format";
import type { LeasingHistory } from "@/lib/leasing-types";
import { displayMessage, recordedBy, sourceOf } from "@/lib/presentation";

/** One case's messages and saved actions, oldest first. Its own page has the bookkeeping too. */
export function historyEntries({ interactions, events }: LeasingHistory): LogEntry[] {
  return [...interactions.items.map((item): LogEntry & { sequence: number } => {
    const source = sourceOf(item), words = displayMessage(item.message, item.event_type);
    return { id: item.id, at: item.received_at, sequence: 0, title: source, text: [source, label("MESSAGE")].includes(words) ? undefined : words };
  }),
  ...events.items.filter((item) => !isBookkeeping(item)).map((item) => ({ id: item.id, at: item.occurred_at, sequence: item.sequence, title: eventName(item),
    text: item.to_state ? `${item.from_state ? `${label(item.from_state)} to ` : ""}${label(item.to_state)}` : recordedBy(item.actor_kind) }))]
    .sort((left, right) => Date.parse(left.at) - Date.parse(right.at) || left.sequence - right.sequence);
}

export type HistoryPage = { history: LeasingHistory; offset: number; busy: boolean; onPage: (offset: number) => void };
const hasPages = ({ history: { interactions, events }, offset }: HistoryPage) => offset > 0 || interactions.has_more || events.has_more;

const few = 6;
/** The latest entries, with the button for all of them. With more than one page the latest can be on another one, so then nothing is left out. */
export function useLatest(page: HistoryPage): { entries: LogEntry[]; more: ReactNode } {
  const [all, setAll] = useState(false), entries = historyEntries(page.history);
  if (entries.length <= few || hasPages(page)) return { entries, more: null };
  return { entries: all ? entries : entries.slice(-few),
    more: <Button variant="outline" onClick={() => setAll(!all)}>{all ? `Show the latest ${few} entries` : `Show all ${entries.length} entries`}</Button> };
}

/** `entries` are the ones to show, usually all of this page. */
export function HistoryLog({ entries, page }: { entries: LogEntry[]; page: HistoryPage }) {
  const { history: { interactions, events }, offset, busy, onPage } = page;
  return <>
    {entries.length ? <EventLog entries={entries} /> : <p className="hint">No history recorded.</p>}
    {hasPages(page) && <Pager noun="history" offset={offset} size={100} more={interactions.has_more || events.has_more} busy={busy} onOffset={onPage} />}
  </>;
}

/** The history as one part of a longer record. */
export function WorkHistory({ title, ...page }: HistoryPage & { title: string }) {
  const { entries, more } = useLatest(page);
  return <section className="part" aria-label={title}><div className="card-head"><h3>{title}</h3>{more}</div><HistoryLog entries={entries} page={page} /></section>;
}
