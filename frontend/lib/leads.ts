import { bedrooms, label, propertyName, rent } from "./format";
import type { Lead, LeasingBundle, LeasingContext, LeasingOffer, LeasingOverview, Prospect } from "./leasing-types";
import { activityLine } from "./presentation";
import { apartmentRecord, type ApartmentRecord } from "./records";

/** A search that has ended takes no more offers. */
export const ended = (state: string): boolean => state === "RECOVERED" || state === "LOST";

/** Someone waiting for an offer comes first, then someone who has one, then everyone else who is still looking. */
const urgency = (state: string) => state === "AT_RISK" ? 0 : state === "ALTERNATIVE_OFFERED" ? 1 : ended(state) ? 3 : 2;

/** The versions of the top of the page. */
export type LeadView = "BUDGET" | "OFFER" | "ACCEPTED" | "ENDED";

/**
 * Which version a customer gets. Someone who has said nothing since their first offer is asked about that offer. Without
 * an offer, after a declined one, or with a newer message, it is about what they can afford. `lead` is missing when it
 * could not be read, and then only an ended search is certain.
 */
export function leadView(state: string, lead?: Lead): LeadView | undefined {
  if (ended(state)) return state === "RECOVERED" ? "ACCEPTED" : "ENDED";
  if (!lead) return undefined;
  const { offers, words } = lead, first = offers[offers.length - 1];
  const answered = offers.some((offer) => offer.status === "REJECTED") || (!!first && !!words && Date.parse(words.at) > Date.parse(first.created_at));
  return first && !answered ? "OFFER" : "BUDGET";
}

/** `value` picks the color and the icon, and `text` is what it says. */
export type LeadStatus = { value: string; text: string };
const offerTexts = { OFFERED: "Offer ready", EXPIRED: "Offer expired", REJECTED: "Offer declined", ACCEPTED: "Offer accepted" };

/** Where a search stands. An offer that has run out is called expired, although its case still says that there is one. */
export function leadStatus(state: string, lead?: Lead): LeadStatus {
  if (ended(state)) return { value: state, text: label(state) };
  if (!lead) return { value: state, text: state === "ALTERNATIVE_OFFERED" ? "Offer to check" : label(state) };
  const newest = lead.offers[0]?.effective_status;
  return newest ? { value: newest, text: offerTexts[newest] } : { value: state, text: state === "AT_RISK" ? "Needs an offer" : "No offer yet" };
}

/** One customer, as the cards and the list show them. */
export type Person = { id: string; name: string; state: string; status: LeadStatus; view?: LeadView; latest: string };

/** Everyone in the list, the most pressing first. */
export function people({ journeys, prospects, interactions, leads }: LeasingOverview): Person[] {
  const names = new Map(prospects.items.map((person) => [person.id, person.display_name])), latest = new Map<string, string>();
  // The newest activity comes first, so the first one found for a case is its latest.
  for (const item of interactions.items) if (item.journey_id && !latest.has(item.journey_id)) latest.set(item.journey_id, activityLine(item));
  return [...journeys.items].sort((a, b) => urgency(a.state) - urgency(b.state)).map(({ id, state, prospect_id: prospect }) => ({ id, state,
    name: names.get(prospect ?? "") ?? "Customer", status: leadStatus(state, leads.get(id)), view: leadView(state, leads.get(id)),
    latest: latest.get(id) ?? "No recent activity" }));
}

/** Two characters for a customer: "47" for "Demo prospect 47NY", and "AB" for "Ana Brown". */
export function shortName(name: string): string {
  const words = name.trim().split(/\s+/), last = words[words.length - 1];
  return (words.length === 1 || /\d/.test(last) ? last : `${words[0][0]}${last[0]}`).slice(0, 2).toUpperCase();
}

/** The offer that has run out but is still saved as open. The API creates no other one until it is marked expired. */
export const runOut = (offers: LeasingOffer[]) => offers.find((offer) => offer.status === "OFFERED" && offer.effective_status === "EXPIRED");
/** How long an offer could be answered, in words that suit what became of it. */
export const offerEnd: Record<string, string> = { OFFERED: "Expires", EXPIRED: "Expired", REJECTED: "Open until", ACCEPTED: "Open until" };
export const openOffer = (offers: LeasingOffer[]) => offers.find((offer) => offer.effective_status === "OFFERED");
/** Whether an offer for one home can be created now. A customer who is only looking gets their first one by a saved message. */
export const canOffer = (state: string, offers: LeasingOffer[]): boolean => state === "AT_RISK" || (state === "ALTERNATIVE_OFFERED" && !!runOut(offers));

/** Every home that came with a customer's details, by its id. */
export const homesIn = ({ nodes }: LeasingContext): Map<string, ApartmentRecord> =>
  new Map(nodes.flatMap(({ id, fields }) => apartmentRecord(fields) ? [[id, fields] as const] : []));

/** The property a case belongs to. */
export const propertyIn = ({ nodes }: Pick<LeasingContext, "nodes">): string => propertyName(nodes.find(({ kind }) => kind === "Property")?.label ?? "");

/** The home the page is about. `offer` is the last offer, when that was for this home, or an older one that was declined. Without `fits` it cannot be offered: they declined it, or it only comes closest. */
export type ShownHome = { home: ApartmentRecord; offer?: LeasingOffer; fits: boolean };

/** Who had an open offer in the older records that has run out in the newer ones. An offer that a step has ended is not among them, because that step says so itself. */
export const justRanOut = (older: LeasingOverview | undefined, newer: LeasingOverview): string[] =>
  people(newer).filter(({ id }) => runOut(newer.leads.get(id)?.offers ?? []) && openOffer(older?.leads.get(id)?.offers ?? [])).map(({ name }) => name);

/** The home of the open offer. Otherwise the last one offered while it still fits, then the best other one, and when nothing fits the one they declined or the closest. */
export function homeToShow({ context, offers: { items: offers }, detail: { subject } }: Pick<LeasingBundle, "context" | "offers" | "detail">): ShownHome | undefined {
  const homes = homesIn(context), open = openOffer(offers), offered = open && homes.get(open.apartment_id);
  // Their answer is about the rent in the offer, also when the listed one has changed since.
  if (offered) return { home: { ...offered, monthly_rent_cents: open.quoted_rent_cents }, offer: open, fits: true };
  const newest = offers[0], last = ({ id }: ApartmentRecord) => offers.find((offer) => offer.apartment_id === id);
  const matches = context.alternatives.items.map((item) => item.apartment), left = matches.filter((home) => last(home)?.effective_status !== "REJECTED");
  const choice = left.length ? left : matches, best = choice.find((home) => home.id === newest?.apartment_id) ?? choice[0], before = best && last(best);
  // An older offer for this home is only worth a word when it was declined.
  if (best) return { home: best, offer: before === newest || before?.effective_status === "REJECTED" ? before : undefined, fits: true };
  const asked = context.nodes.find((node) => node.kind === "Prospect")?.fields.interested_apartment_id;
  const near = [...homes.values()].filter((home) => home.id !== asked && home.availability === "AVAILABLE" && home.bedrooms === subject.required_bedrooms
    && (home.pets_allowed || !subject.pets_required)).sort((a, b) => a.monthly_rent_cents - b.monthly_rent_cents);
  // One of these within the budget is no match only because they declined it, or because someone else has accepted it.
  const dear = (home: ApartmentRecord) => home.monthly_rent_cents > subject.budget_cents;
  const declined = offers.find((offer) => offer.effective_status === "REJECTED" && near.some((home) => home.id === offer.apartment_id && !dear(home)));
  const closest = near.find((home) => declined ? home.id === declined.apartment_id : dear(home));
  return closest && { home: closest, offer: declined, fits: false };
}

/** "$1,700 a month, 1 bedroom, pets welcome". */
export const homeLine = (home: ApartmentRecord): string =>
  `${rent(home.monthly_rent_cents)} a month, ${bedrooms(home.bedrooms)}, ${home.pets_allowed ? "pets welcome" : "no pets"}`;

/** What a budget means for one home. */
export function budgetFit(budget: number, home: ApartmentRecord): string {
  const spare = budget - home.monthly_rent_cents;
  return spare > 0 ? `Fits, with ${rent(spare)} to spare` : spare ? `${rent(-spare)} short for apartment ${home.unit_label}` : "Fits exactly";
}

/** What a customer needs besides the rent, in a few words each. No home in another property is ever offered. */
export const needs = ({ required_bedrooms: rooms, pets_required: pets }: Prospect, property: string): string[] =>
  [rooms ? bedrooms(rooms) : "Studio", ...(pets ? ["Pet friendly"] : []), `${property} only`];

/**
 * Both ends of the budget slider, in dollars. The rent of the shown home stands in the middle, under its label, and every
 * other rent and the saved budget are at least $100 away from an end.
 */
export function budgetRange(home: ApartmentRecord, saved: number, homes: ApartmentRecord[]): { min: number; max: number } {
  const middle = home.monthly_rent_cents / 100, others = [saved, ...homes.map((other) => other.monthly_rent_cents)];
  const reach = Math.ceil(Math.max(...others.map((cents) => Math.abs(cents / 100 - middle))) / 100 + 1) * 100;
  return { min: Math.max(0, middle - reach), max: middle + reach };
}
