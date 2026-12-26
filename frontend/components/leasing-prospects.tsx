import type { CSSProperties } from "react";
import { shortName, type Person } from "@/lib/leads";
import { longestWord } from "@/lib/utils";
import "./leasing.css";

const places = 4;

/** The first customers as cards, and the chosen one if it is not among them. The list further down has everyone. */
export function LeasingProspects({ people, selected, onChoose, onFind }: {
  people: Person[]; selected?: string; onChoose: (id: string) => void; onFind: () => void;
}) {
  const first = people.slice(0, places), chosen = people.find((person) => person.id === selected);
  const cards = chosen && !first.includes(chosen) ? [...first.slice(0, places - 1), chosen] : first;
  return <div className="prospects" role="group" aria-label="Prospects" style={{ "--longest": longestWord(cards.map(({ name }) => name).join(" ")) } as CSSProperties}>
    {cards.map(({ id, name, status, view }) => <button key={id} type="button" className="prospect" aria-pressed={id === selected} onClick={() => onChoose(id)}>
      <span className="prospect-tile" data-view={view} aria-hidden="true">{shortName(name)}</span>
      <span className="prospect-words"><strong>{name}</strong>{" "}<span data-testid={id === selected ? "leasing-current-state" : undefined}>{status.text}</span></span></button>)}
    {people.length > cards.length && <p className="prospects-more">Showing {cards.length} of {people.length} customers.{" "}
      <button type="button" className="text-link" onClick={onFind}>Find another customer</button></p>}
  </div>;
}
