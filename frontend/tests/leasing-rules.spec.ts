import { expect, test } from "@playwright/test";
import { budgetFit, budgetRange, homeToShow, justRanOut, leadStatus, leadView, people, shortName } from "../lib/leads";
import { newOfferRequests } from "../lib/leasing-requests";
import type { Lead, LeasingBundle, LeasingOffer, LeasingOverview } from "../lib/leasing-types";
import type { ApartmentRecord, Page } from "../lib/records";

type Status = LeasingOffer["effective_status"];
const first = "2026-12-22T18:00:00Z", later = "2026-12-22T19:00:00Z";
const page = <T,>(items: T[]): Page<T> => ({ items, total: items.length, limit: 100, offset: 0, has_more: false });
const home = (label: string, dollars: number, saved: Partial<ApartmentRecord> = {}): ApartmentRecord => ({ id: `home-${label}`, property_id: "juniper", unit_label: label,
  monthly_rent_cents: dollars * 100, bedrooms: 1, pets_allowed: true, availability: "AVAILABLE", ...saved });
/** An offer that has run out stays saved as open until it is marked expired. */
const offer = (effective: Status, label = "102", saved: Partial<LeasingOffer> = {}): LeasingOffer => ({ id: `offer-${label}-${effective}`, journey_id: "case", prospect_id: "prospect", apartment_id: `home-${label}`,
  status: effective === "EXPIRED" ? "OFFERED" : effective, effective_status: effective, quoted_rent_cents: 170000, message: null, matching_rationale: [], created_at: first, expires_at: later, accepted_at: null, ...saved });
const lead = (offers: LeasingOffer[], said?: string): Lead => ({ offers, words: said ? { text: "It is too expensive.", at: said } : undefined });

/** A customer with $1,750 for a one-bedroom that takes pets, who first asked about apartment 101. `matches` fit all of that. */
function bundle(state: string, offers: LeasingOffer[], matches: ApartmentRecord[], others: ApartmentRecord[] = []): LeasingBundle {
  const subject = { id: "prospect", kind: "PROSPECT" as const, display_name: "Demo prospect", apartment_id: null, budget_cents: 175000, required_bedrooms: 1, pets_required: true };
  const nodes = [{ kind: "Prospect", id: "prospect", fields: { interested_apartment_id: "home-101" } }, ...[...matches, ...others].map((item) => ({ kind: "Apartment", id: item.id, fields: item }))];
  return { detail: { journey: { id: "case", property_id: "juniper", workflow: "LEASING", state, prospect_id: "prospect", resident_id: null, created_at: first, version: 5 }, subject },
    context: { journey_id: "case", prospect_id: "prospect", retrieved_at: later, roots: [], nodes: nodes.map((node) => ({ ...node, label: node.id, version: 1 })), edges: [], truncated: false, omitted_counts: {},
      alternatives: { items: matches.map((apartment) => ({ apartment, score: 1, rationale: [] })), total: matches.length, has_more: false, exclusions: {}, policy_version: "test" } },
    offers: page(offers), history: { interactions: page([]), events: page([]) } };
}

test("a customer's card says what became of their last offer, also when its case still calls it open", () => {
  const status = (state: string, found?: Lead) => leadStatus(state, found).text;
  expect((["OFFERED", "EXPIRED", "REJECTED"] as const).map((effective) => status("ALTERNATIVE_OFFERED", lead([offer(effective), offer("REJECTED")])))).toEqual(["Offer ready", "Offer expired", "Offer declined"]);
  expect([status("ACTIVE", lead([])), status("AT_RISK", lead([])), status("RECOVERED"), status("LOST")]).toEqual(["No offer yet", "Needs an offer", "Offer accepted", "Search ended"]);
  // Offers that could not be read are never called ready.
  expect(status("ALTERNATIVE_OFFERED")).toBe("Offer to check");
});

test("the top is about the offer until the customer says something newer or declines, and then about their budget", () => {
  const open = "ALTERNATIVE_OFFERED", before = "2026-12-22T17:00:00Z";
  expect([leadView(open, lead([offer("OFFERED")])), leadView(open, lead([offer("EXPIRED")], before))]).toEqual(["OFFER", "OFFER"]);
  expect([leadView(open, lead([offer("EXPIRED")], later)), leadView("AT_RISK", lead([offer("REJECTED")], before)), leadView("ACTIVE", lead([], before))]).toEqual(["BUDGET", "BUDGET", "BUDGET"]);
  expect([leadView("RECOVERED"), leadView("LOST"), leadView(open)]).toEqual(["ACCEPTED", "ENDED", undefined]);
});

test("the home beside the budget is the one that was offered while it fits, then the best other one, then the closest", () => {
  const cheap = home("102", 1700), next = home("104", 1725), dear = home("203", 1800), asked = home("101", 1790), small = home("105", 1500, { bedrooms: 0 }), taken = home("106", 1760, { availability: "OCCUPIED" });
  const shown = (offers: LeasingOffer[], matches: ApartmentRecord[], others?: ApartmentRecord[]) => {
    const found = homeToShow(bundle("AT_RISK", offers, matches, others));
    return found && [found.home.unit_label, found.home.monthly_rent_cents / 100, found.offer?.effective_status, found.fits];
  };
  // The answer to an open offer is about the rent in that offer, also when the listed one has changed since.
  expect(shown([offer("OFFERED", "102", { quoted_rent_cents: 169000 })], [next, cheap])).toEqual(["102", 1690, "OFFERED", true]);
  expect(shown([offer("EXPIRED", "104")], [cheap, next])).toEqual(["104", 1725, "EXPIRED", true]);
  expect(shown([offer("EXPIRED", "104")], [cheap])).toEqual(["102", 1700, undefined, true]);
  expect(shown([offer("REJECTED")], [cheap, next])).toEqual(["104", 1725, undefined, true]);
  // One they declined only fits again once its rent or their needs have changed. Any other one still comes first.
  expect(shown([offer("REJECTED")], [cheap])).toEqual(["102", 1700, "REJECTED", true]);
  expect(shown([offer("REJECTED", "104"), offer("REJECTED")], [cheap, next])).toEqual(["104", 1725, "REJECTED", true]);
  expect(shown([offer("REJECTED", "104"), offer("REJECTED")], [cheap])).toEqual(["102", 1700, "REJECTED", true]);
  expect(shown([offer("REJECTED", "104"), offer("EXPIRED")], [cheap, next])).toEqual(["102", 1700, undefined, true]);
  // Without a match it is about the last one they declined. One that someone else has accepted is never called the closest.
  expect(shown([offer("REJECTED", "104"), offer("REJECTED")], [], [cheap, next, dear])).toEqual(["104", 1725, "REJECTED", false]);
  expect(shown([offer("EXPIRED")], [], [cheap, dear])).toEqual(["203", 1800, undefined, false]);
  expect(shown([offer("EXPIRED")], [], [cheap])).toBeUndefined();
  expect(shown([], [], [asked, small, taken, dear])).toEqual(["203", 1800, undefined, false]);
  expect(shown([], [], [asked])).toBeUndefined();
});

test("the slider has the home's rent in the middle and every other rent inside, and says what a budget means", () => {
  const cheap = home("102", 1700);
  expect(budgetRange(cheap, 175000, [cheap, home("101", 1900)])).toEqual({ min: 1400, max: 2000 });
  expect(budgetRange(cheap, 260000, [cheap])).toEqual({ min: 700, max: 2700 });
  expect(budgetRange(home("9", 300), 175000, []).min).toBe(0);
  expect([175000, 170000, 167500].map((budget) => budgetFit(budget, cheap))).toEqual(["Fits, with $50 to spare", "Fits exactly", "$25 short for apartment 102"]);
});

test("an offer that has run out is marked expired first, and the new one is for the version after that", () => {
  const requests = (state: string, offers: LeasingOffer[]) => newOfferRequests(bundle(state, offers, []), "home-102");
  const { expire, create } = requests("ALTERNATIVE_OFFERED", [offer("EXPIRED"), offer("REJECTED")]);
  expect(expire).toMatchObject({ path: "/api/v1/journeys/case/commands", body: { expected_journey_version: 5, command: { type: "EXPIRE_OFFER", offer_id: "offer-102-EXPIRED" } } });
  expect(create).toMatchObject({ path: "/api/v1/journeys/case/offers", body: { expected_journey_version: 6, apartment_id: "home-102" } });
  expect(create.body.event_id).not.toBe(expire!.body.event_id);
  // One that is already marked expired is left alone.
  const again = requests("AT_RISK", [offer("EXPIRED", "102", { status: "EXPIRED" })]);
  expect(again.expire).toBeUndefined();
  expect(again.create.body.expected_journey_version).toBe(5);
});

test("whoever waits for an offer comes first, an offer that has just run out is named, and a name is cut to two characters", () => {
  const states = { won: "RECOVERED", looking: "ACTIVE", offered: "ALTERNATIVE_OFFERED", waiting: "AT_RISK" };
  const journeys = Object.entries(states).map(([id, state]) => ({ ...bundle(state, [], []).detail.journey, id }));
  const overview: LeasingOverview = { journeys: page(journeys), prospects: page([]), interactions: page([]), leads: new Map() };
  expect(people(overview).map(({ id }) => id)).toEqual(["waiting", "offered", "looking", "won"]);
  // Only an offer that was open before is news, and only when its time was over. A refused yes ends one too, and says so itself.
  const later = (effective: Status, saved?: Partial<LeasingOffer>) => ({ ...overview, leads: new Map([["offered", lead([offer(effective, "102", saved)])]]) });
  expect([justRanOut(later("OFFERED"), later("EXPIRED")), justRanOut(later("EXPIRED"), later("EXPIRED")), justRanOut(undefined, later("EXPIRED")), justRanOut(later("OFFERED"), later("REJECTED")),
    justRanOut(later("OFFERED"), later("EXPIRED", { status: "EXPIRED" }))]).toEqual([["Customer"], [], [], [], []]);
  expect(["Demo prospect 47NY", "Ana Brown", "Li", "Jo Ann Smith"].map(shortName)).toEqual(["47", "AB", "LI", "JS"]);
});
