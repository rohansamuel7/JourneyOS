import type { ReactNode } from "react";
import { easternTime } from "@/lib/format";

export function When({ at }: { at: string }) {
  return <time dateTime={at}>{easternTime(at)}</time>;
}

export type LogEntry = { id: string; at: string; title: string; text?: ReactNode };

/** A dated history, with every time in one column and what happened in the next. */
export function EventLog({ entries }: { entries: LogEntry[] }) {
  return <ol className="log">{entries.map((entry) => <li key={entry.id}>
    <When at={entry.at} /><div><strong>{entry.title}</strong>{entry.text && <div className="log-text">{entry.text}</div>}</div>
  </li>)}</ol>;
}
