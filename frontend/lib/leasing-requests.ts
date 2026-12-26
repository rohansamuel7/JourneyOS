import type { LeasingBundle, LeasingCommand, LeasingDetail, LeasingOffer, NewOffer, PendingMutation } from "./leasing-types";
import { runOut } from "./leads";

/** Every request has its own event id. Sending the same one again therefore never saves it twice. */
export const request = (path: string, body: Record<string, unknown>): PendingMutation => ({ path, body: { event_id: crypto.randomUUID(), ...body } });

/** What happened to an offer. The version is the one on screen, so the API refuses it when the case has changed since. */
export const offerRequest = ({ journey: { id, version } }: LeasingDetail, offer: LeasingOffer, type: LeasingCommand): PendingMutation =>
  request(`/api/v1/journeys/${id}/commands`, { expected_journey_version: version, command: { type, offer_id: offer.id } });

/** An offer for one home, and before it the end of the last offer, when that has run out and is still saved as open. */
export function newOfferRequests({ detail, offers }: Pick<LeasingBundle, "detail" | "offers">, home: string): NewOffer {
  const old = runOut(offers.items), { id, version } = detail.journey;
  // Marking the old offer expired is a change of its own, so the new offer is for the version after that.
  return { expire: old && offerRequest(detail, old, "EXPIRE_OFFER"),
    create: request(`/api/v1/journeys/${id}/offers`, { expected_journey_version: old ? version + 1 : version, apartment_id: home }) };
}

/** What the customer said. The API then offers them the best match, unless the case has changed since it was shown. */
export const messageRequest = ({ journey, subject }: LeasingDetail, message: string): PendingMutation =>
  request("/api/v1/events", { customer: { kind: "PROSPECT", id: subject.id }, workflow: "LEASING", journey_id: journey.id, expected_journey_version: journey.version, message });
