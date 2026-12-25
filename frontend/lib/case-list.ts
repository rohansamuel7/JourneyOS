import { standings, type Stage } from "./attention";
import { checksOf } from "./case-status";
import { dangerIn, emergencyNotice, type SafetyNotice } from "./emergency";
import { easternTime, easternTimeWithSeconds, inSentence, label } from "./format";
import { loadJourneyDetail, type JourneyAudit, type JourneyDetailData, type JourneyOffer } from "./journey-api";
import type { LeadStatus } from "./leads";
import { everyRecord, loadMaintenanceOverview } from "./maintenance-api";
import type { MaintenanceOverview } from "./maintenance-types";
import { customerRecord, journeyRecord, type CustomerRecord, type JourneyRecord, type Page } from "./records";
import { repairsIn, repairTitle } from "./repairs";
import type { Kind } from "./today";

/** One case, as the columns and the case picker show it. */
export type CaseItem = { id: string; kind: Kind; who: string;
  /** What has to be repaired, such as "HVAC, bedroom". A search for a home has none. `repair` is the same without the danger of an emergency, so that a search for a water leak also finds a flooding. */
  issue?: string; repair?: string; status: LeadStatus; stage: Stage;
  /** Only while the case is open. */
  urgency?: "EMERGENCY" | "URGENT"; safety?: SafetyNotice; openedAt: string };
/** `more` means that there are cases beyond the ones that were read, and `cut` the same about their repairs. */
export type CaseList = { cases: CaseItem[]; more: boolean; cut: boolean };

/** What the status of a case says. Its saved status stays "offer ready" after the offer has run out. Without `offers` they could not be read. */
export function caseStatus(state: string, offers: Pick<JourneyOffer, "status" | "expires_at">[] | undefined, now: number): LeadStatus {
  if (state !== "ALTERNATIVE_OFFERED") return { value: state, text: label(state) };
  if (!offers) return { value: state, text: "Offer to check" };
  return offers.some((offer) => offer.status === "OFFERED" && Date.parse(offer.expires_at) > now) ? { value: state, text: label(state) } : { value: "EXPIRED", text: "Offer expired" };
}

/** What has to be repaired in one case. Before there is a work order, the check of its first report says it. `order` is that work order with all of its reports. */
export function caseIssue({ work_order: work }: JourneyDetailData, events: JourneyAudit[], order?: Record<string, unknown>): string | undefined {
  const found = work ?? events.find(({ kind }) => kind === "URGENCY_CLASSIFIED")?.result_json;
  return typeof found?.category === "string" && typeof found.location === "string" ? repairTitle(found.category, found.location, dangerIn(checksOf(events, order))) : undefined;
}

type CaseRecords = { journeys: Page<JourneyRecord>; prospects: Page<CustomerRecord>; repairs: MaintenanceOverview; offers: Map<string, JourneyOffer[]> };
const stages: Stage[] = ["NEEDS", "UNDER_WAY", "DONE"];

/** Every case, those that need someone first. In each group emergencies lead, then the most pressing, then the newest. */
export function casesIn({ journeys, prospects, repairs, offers }: CaseRecords, now: number): CaseItem[] {
  const names = new Map([...prospects.items, ...repairs.residents.items].map((person) => [person.id, person.display_name]));
  const work = repairsIn(repairs), orders = new Map(repairs.orders.items.map((order) => [order.journey_id, order])), found = standings({ journeys, workOrders: repairs.orders });
  const cases = journeys.items.map((journey) => {
    const { id, state } = journey, repair = work.get(id), about = orders.get(id) ?? repair?.reports[0], { stage, rank } = found.get(id)!, open = stage !== "DONE", urgency = open ? repair?.urgency : undefined;
    const plain = about && repairTitle(about.category, about.location);
    const item: CaseItem = { id, kind: journey.workflow === "LEASING" ? "LEASING" : "MAINTENANCE", who: names.get(journey.prospect_id ?? journey.resident_id ?? "") ?? "Customer",
      issue: repair?.title ?? plain, repair: plain, status: caseStatus(state, offers.get(id), now), stage, urgency,
      safety: open && repair ? emergencyNotice(repair.reports.map(({ triage }) => triage)) : undefined, openedAt: journey.created_at };
    return { item, order: [stages.indexOf(stage), urgency === "EMERGENCY" ? 0 : 1, rank, -Date.parse(journey.created_at)] };
  });
  return cases.sort((a, b) => a.order.map((value, index) => value - b.order[index]).find((difference) => difference) ?? 0).map(({ item }) => item);
}

/** Every case, up to 1,000. */
export async function loadCases(signal: AbortSignal): Promise<CaseList> {
  const [journeys, prospects, repairs] = await Promise.all([everyRecord("/api/v1/journeys", journeyRecord, signal),
    everyRecord("/api/v1/customers", customerRecord, signal, { kind: "PROSPECT" }), loadMaintenanceOverview(signal)]);
  const offered = journeys.items.filter(({ state }) => state === "ALTERNATIVE_OFFERED"), offers = new Map<string, JourneyOffer[]>();
  // A few at a time, instead of one request for every offer at once.
  for (let index = 0; index < offered.length && !signal.aborted; index += 5) {
    const read = await Promise.all(offered.slice(index, index + 5).map(({ id }) => loadJourneyDetail(id, signal).catch(() => undefined)));
    // A list of offers that was cut could miss the open one.
    for (const detail of read) if (detail && !detail.offers_truncated) offers.set(detail.journey.id, detail.offers);
  }
  return { cases: casesIn({ journeys, prospects, repairs, offers }, Date.now()), more: journeys.has_more, cut: repairs.orders.has_more || repairs.requests.has_more };
}

/** What a case is about: the repair, or else its type. */
export const aboutCase = ({ issue, kind }: Pick<CaseItem, "issue" | "kind">): string => issue ?? label(kind);

/** A name for each case in a list to pick from: "Demo resident 001: HVAC, bedroom (urgent review)". Only names that would be the same also say when the case was opened. */
export function caseNames(cases: CaseItem[]): Map<string, string> {
  const name = (item: CaseItem, opened?: (time: string) => string) => {
    // The word that must not be missed comes first, because a narrow list cuts the end off.
    const notes = [item.urgency === "EMERGENCY" && "emergency", inSentence(item.status.text), opened && `opened ${opened(item.openedAt)}`];
    return `${item.who}: ${aboutCase(item)} (${notes.filter(Boolean).join(", ")})`;
  };
  // Two that were opened in the same minute also need the seconds.
  let names = cases.map((item) => name(item));
  for (const time of [easternTime, easternTimeWithSeconds]) {
    const before = names, repeated = (index: number) => before.indexOf(before[index]) !== before.lastIndexOf(before[index]);
    names = cases.map((item, index) => repeated(index) ? name(item, time) : before[index]);
  }
  return new Map(cases.map(({ id }, index) => [id, names[index]]));
}
