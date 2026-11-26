import { displayMessage, readableRationale } from "@/lib/presentation";
import { Button } from "@/components/ui/button";
import { BadgeCheck } from "lucide-react";
import { label, rent, utcTime } from "@/lib/format";
import type { LeasingCommand, LeasingOffer } from "@/lib/leasing-types";

export function LeasingOffers({ offers, busy, terminal, onCommand }: { offers: LeasingOffer[]; busy: boolean;
  terminal: boolean; onCommand: (offer: LeasingOffer, command: LeasingCommand) => void }) {
  return <section className="leasing-block leasing-saved-offers" aria-label="Leasing offers"><h3><BadgeCheck size={16} aria-hidden="true" /> Review offers <span className="workflow-count">{offers.length}</span></h3>
    {!offers.length && <p className="leasing-muted">No offers yet. Use the customer&apos;s concern above to create one.</p>}
    <div className="leasing-offers">{offers.map((offer) => <article className={`leasing-offer offer-${offer.effective_status.toLowerCase()}`} key={offer.id}>
      <div className="leasing-offer-heading"><strong>{rent(offer.quoted_rent_cents)} / month</strong>
        <span className={`state-label ${offer.effective_status.toLowerCase()}`}>{label(offer.effective_status)}</span></div>
      <p>{displayMessage(offer.message, offer.status)}</p>
      <p className="leasing-muted">Created {utcTime(offer.created_at)}. Expires {utcTime(offer.expires_at)}.</p>
      <ul>{offer.matching_rationale.map((reason, index) => <li key={index}>{readableRationale(reason)}</li>)}</ul>
      {!terminal && offer.effective_status === "OFFERED" && <><p className="leasing-muted">Record the customer&apos;s decision below. Accept only after the customer has agreed. This saves their decision; it does not sign a lease or reserve an apartment.</p><div className="leasing-actions">
        <Button disabled={busy} onClick={() => onCommand(offer, "ACCEPT_OFFER")}>Accept offer</Button>
        <Button variant="outline" disabled={busy} onClick={() => onCommand(offer, "REJECT_OFFER")}>Reject offer</Button>
      </div></>}
      {!terminal && offer.effective_status === "EXPIRED" && offer.status === "OFFERED" &&
        <><p className="leasing-muted">This offer has expired. Mark it expired before creating a replacement.</p><Button variant="outline" disabled={busy} onClick={() => onCommand(offer, "EXPIRE_OFFER")}>Mark offer expired</Button></>}
      {offer.effective_status === "ACCEPTED" && <p className="leasing-muted">Customer acceptance saved{offer.accepted_at ? ` at ${utcTime(offer.accepted_at)}` : ""}. No lease or reservation has been created.</p>}
    </article>)}</div>
  </section>;
}
