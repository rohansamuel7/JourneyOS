import { Button } from "@/components/ui/button";
import { label, rent, utcTime } from "@/lib/format";
import type { LeasingCommand, LeasingOffer } from "@/lib/leasing-types";

export function LeasingOffers({ offers, busy, terminal, onCommand }: { offers: LeasingOffer[]; busy: boolean;
  terminal: boolean; onCommand: (offer: LeasingOffer, command: LeasingCommand) => void }) {
  return <section className="leasing-block" aria-label="Leasing offers"><h3>Saved offers</h3>
    {!offers.length && <p className="leasing-muted">No offers have been recorded for this journey.</p>}
    <div className="leasing-offers">{offers.map((offer) => <article className="leasing-offer" key={offer.id}>
      <div className="leasing-offer-heading"><strong>{rent(offer.quoted_rent_cents)} / month</strong>
        <span className={`state-label ${offer.effective_status.toLowerCase()}`}>{label(offer.effective_status)}</span></div>
      <p>{offer.message || "No generated message was stored for this historical offer."}</p>
      <p className="leasing-muted">Created {utcTime(offer.created_at)}. Expires {utcTime(offer.expires_at)}.</p>
      <ul>{offer.matching_rationale.map((reason, index) => <li key={index}>{reason}</li>)}</ul>
      {!terminal && offer.effective_status === "OFFERED" && <div className="leasing-actions">
        <Button disabled={busy} onClick={() => onCommand(offer, "ACCEPT_OFFER")}>Accept offer</Button>
        <Button variant="outline" disabled={busy} onClick={() => onCommand(offer, "REJECT_OFFER")}>Reject offer</Button>
      </div>}
      {!terminal && offer.effective_status === "EXPIRED" && offer.status === "OFFERED" &&
        <Button variant="outline" disabled={busy} onClick={() => onCommand(offer, "EXPIRE_OFFER")}>Record expired offer</Button>}
      {offer.effective_status === "ACCEPTED" && <p className="leasing-muted">Explicit acceptance recorded{offer.accepted_at ? ` at ${utcTime(offer.accepted_at)}` : ""}. This is not a lease or reservation.</p>}
    </article>)}</div>
  </section>;
}
