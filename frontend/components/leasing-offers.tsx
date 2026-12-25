"use client";

import { useState, type ReactNode } from "react";
import { ActionButton } from "@/components/ui/action-button";
import { Button } from "@/components/ui/button";
import { FactGrid } from "@/components/ui/facts";
import { StatusLabel } from "@/components/ui/status-label";
import { When } from "@/components/ui/when";
import { rent } from "@/lib/format";
import { homesIn, runOut } from "@/lib/leads";
import type { LeasingBundle, LeasingOffer } from "@/lib/leasing-types";
import { displayMessage, readableRationale } from "@/lib/presentation";
import "./leasing.css";

const few = 3;
/** How long an offer could be answered, in words that suit what became of it. */
const until = { OFFERED: "Expires", EXPIRED: "Expired", REJECTED: "Open until", ACCEPTED: "Open until" };

/** Every offer of one customer, newest first: its message, why the home matched, and its dates. */
export function LeasingOffers({ data, blocked, outcome, onExpire }: { data: LeasingBundle; blocked: boolean; outcome: ReactNode; onExpire: (offer: LeasingOffer) => void }) {
  const { items, has_more: more } = data.offers, old = runOut(items), homes = homesIn(data.context);
  const [all, setAll] = useState(false);
  return <section className="color-block lead-wide" data-color="pink" aria-label="Leasing offers" tabIndex={-1}>
    <h2>Offers <span className="count">{items.length}</span></h2>
    {outcome}
    {items.length ? <ul className="block-cards">{(all ? items : items.slice(0, few)).map((offer) => <li key={offer.id} className="block-card leasing-offer">
      <div className="card-head"><h3>Apartment {homes.get(offer.apartment_id)?.unit_label ?? "not listed"}, {rent(offer.quoted_rent_cents)} a month</h3><StatusLabel value={offer.effective_status} /></div>
      {offer.message && <p>{displayMessage(offer.message, offer.status)}</p>}
      {offer.matching_rationale.length > 0 && <p className="hint">{offer.matching_rationale.map(readableRationale).join(" ")}</p>}
      <FactGrid facts={[["Created", <When key="created" at={offer.created_at} />], offer.accepted_at ? ["Accepted", <When key="accepted" at={offer.accepted_at} />]
        : [until[offer.effective_status], <When key="until" at={offer.expires_at} />]]} />
      {offer === old && <div className="actions"><ActionButton variant="outline" blocked={blocked} onPress={() => onExpire(offer)}>Mark offer expired</ActionButton>
        <p className="hint">Preparing a new offer also does this.</p></div>}
      {offer.effective_status === "ACCEPTED" && <p className="hint">No lease or reservation has been created.</p>}</li>)}</ul>
      : <p className="block-card">No offers yet. Save the customer&apos;s concern to create one.</p>}
    {items.length > few && <Button variant="outline" onClick={() => setAll(!all)}>{all ? `Show the newest ${few} offers` : `Show all ${items.length} offers`}</Button>}
    {more && <p>Showing the first 100 offers.</p>}
  </section>;
}
