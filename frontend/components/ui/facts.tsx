import type { ReactNode } from "react";
import { longestWord } from "@/lib/utils";

type Fact = [name: string, value: ReactNode];

/** Names in one column, values in the next. A row without a value is left out. */
export function Facts({ rows }: { rows: Fact[] }) {
  return <dl className="facts">{rows.map(([name, value]) => value
    ? <div key={name}><dt>{name}</dt><dd>{value}</dd></div> : null)}</dl>;
}

/** A few short facts side by side, each under its name. `data-long` says that a word in them needs more than half of a phone. */
export function FactGrid({ facts }: { facts: Fact[] }) {
  const long = facts.some(([, value]) => typeof value === "string" && longestWord(value) > 12.5);
  return <dl className="fact-grid" data-columns={facts.length % 3 ? undefined : 3} data-long={long || undefined}>{facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>;
}

/** One share out of a whole, from 0 to 1. The words beside it always say the same thing. */
export function Meter({ share }: { share: number }) {
  return <span className="meter" aria-hidden="true"><span style={{ width: `${share * 100}%` }} /></span>;
}
