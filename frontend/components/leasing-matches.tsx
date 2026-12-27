import type { ReactNode } from "react";
import { ActionButton } from "@/components/ui/action-button";
import { FactGrid } from "@/components/ui/facts";
import { label, rent } from "@/lib/format";
import { canOffer, ended, openOffer, propertyIn } from "@/lib/leads";
import type { LeasingBundle } from "@/lib/leasing-types";
import { readableRationale } from "@/lib/presentation";
import "./leasing.css";

/** What the customer needs, and the homes that fit it. An offer can be created here once no other one is open. */
export function LeasingMatches({ data, blocked, outcome, onOffer }: { data: LeasingBundle; blocked: boolean; outcome: ReactNode; onOffer: (home: string) => void }) {
  const { context: { alternatives: { items, has_more: more, exclusions } }, detail: { journey: { state }, subject }, offers } = data;
  const ready = canOffer(state, offers.items), reasons = Object.entries(exclusions);
  const wait = ready || ended(state) ? undefined : openOffer(offers.items) ? "Save their answer to the open offer before creating another one." : "Save their concern to offer the first one.";
  return <section className="color-block lead-slim" data-color="mint" aria-label="Matching apartments" tabIndex={-1}>
    <h2>Matching apartments <span className="count">{items.length}</span></h2>
    <FactGrid facts={[["Monthly budget", `Up to ${rent(subject.budget_cents)}`], ["Bedrooms needed", subject.required_bedrooms],
      ["Pet-friendly home", subject.pets_required ? "Needed" : "Not needed"], ["Property", propertyIn(data.context)]]} />
    {outcome}
    {items.length ? <ul className="block-cards">{items.map(({ apartment, rationale }) => <li key={apartment.id} className="block-card">
      <div className="card-head"><h3>Apartment {apartment.unit_label}</h3><strong>{rent(apartment.monthly_rent_cents)} a month</strong></div>
      <p className="hint">{rationale.map(readableRationale).join(" ")}</p>
      {ready && <ActionButton variant="outline" blocked={blocked} aria-label={`Create offer for apartment ${apartment.unit_label}`} onPress={() => onOffer(apartment.id)}>Create offer</ActionButton>}</li>)}</ul>
      : <p className="block-card">No other available apartment meets this customer&apos;s saved needs.</p>}
    {wait && items.length > 0 && <p>{wait}</p>}
    {more && <p>Showing the first 20 matching apartments.</p>}
    {reasons.length > 0 && <details><summary>Why other apartments did not match</summary><FactGrid facts={reasons.map(([reason, count]) => [label(reason), count])} /></details>}
  </section>;
}
