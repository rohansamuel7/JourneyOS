import { issueName } from "./format";
import type { DashboardData, JourneyRecord, Page, WorkOrderRecord } from "./records";

/** What to do next, for each status that needs someone to act. */
const reasons: Record<string, string> = {
  ESCALATED: "Start the urgent repair",
  AT_RISK: "Create an offer that meets their needs",
  TRIAGED: "Review the report and create a work order",
  ALTERNATIVE_OFFERED: "Check the offer and record the outcome",
};
/** Most pressing first. URGENT is mostly a repair that has started, so one still waiting for someone comes before it. */
const order = ["ESCALATED", "URGENT", "AT_RISK", "TRIAGED", "ALTERNATIVE_OFFERED"];
const finished = new Set(["RECOVERED", "LOST", "RESOLVED", "CLOSED"]);

export type AttentionItem = { journeyId: string; workflow: string; name: string; reason: string; status: string };

/** A review takes a repair off the list only once the work has started. One that still has to start always stays. */
const reviewed = (item: WorkOrderRecord) => item.status === "IN_PROGRESS" && !!item.reviewed_at;
const isUrgent = (item: WorkOrderRecord) => item.priority === "URGENT" && !["RESOLVED", "CLOSED"].includes(item.status) && !reviewed(item);
const urgentOrders = (data: Pick<DashboardData, "workOrders">) => data.workOrders.items.filter(isUrgent);
/** Whether one case needs someone now, by the same rule as every list and count. */
export const needsSomeone = (journey: JourneyRecord, order: WorkOrderRecord | null): boolean => journey.state in reasons || (!!order && isUrgent(order));

/** One entry for each case, even when both the case and its work order ask for attention. `workflow` is the one type listed, if any. */
export function attentionItems(data: DashboardData, workflow = ""): AttentionItem[] {
  const people = new Map([...data.prospects.items, ...data.residents.items].map((person) => [person.id, person.display_name]));
  const homes = new Map(data.apartments.items.map((home) => [home.id, `Apartment ${home.unit_label}`]));
  const urgent = new Map(urgentOrders(data).map((item) => [item.journey_id, item]));
  const items = data.journeys.items.filter((journey) => journey.state in reasons || urgent.has(journey.id)).map((journey): AttentionItem => {
    const work = urgent.get(journey.id);
    urgent.delete(journey.id);
    return { journeyId: journey.id, workflow: journey.workflow, status: journey.state in reasons ? journey.state : "URGENT",
      name: people.get(journey.prospect_id || journey.resident_id || "") || "Customer case",
      reason: work ? issueName(work.category, work.location) : reasons[journey.state] };
  });
  // An urgent order still counts when its case is on another page of the list.
  if (workflow !== "LEASING") for (const work of urgent.values()) items.push({ journeyId: work.journey_id, workflow: "MAINTENANCE", status: "URGENT",
    name: homes.get(work.apartment_id) ?? "Work order", reason: issueName(work.category, work.location) });
  return items.sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
}

/** The three groups of cases: someone has to act, the work goes on by itself, or it has ended. */
export type Stage = "NEEDS" | "UNDER_WAY" | "DONE";
/** `rank` says how pressing a case is among those that need someone. The most pressing is 0. */
export type Standing = { stage: Stage; rank: number };

/** Where every case stands, by its id. Every list and count follows this one rule. */
export function standings(data: Pick<DashboardData, "journeys" | "workOrders">): Map<string, Standing> {
  const urgent = new Set(urgentOrders(data).map((item) => item.journey_id));
  return new Map(data.journeys.items.map(({ id, state }): [string, Standing] => {
    if (state in reasons || urgent.has(id)) return [id, { stage: "NEEDS", rank: order.indexOf(state in reasons ? state : "URGENT") }];
    return [id, { stage: finished.has(state) ? "DONE" : "UNDER_WAY", rank: 0 }];
  }));
}

export type CaseMix = { workflow: string; total: number; attention: number; underWay: number; finished: number };

export function caseMix(data: Pick<DashboardData, "journeys" | "workOrders">): CaseMix[] {
  const found = standings(data);
  return ["LEASING", "MAINTENANCE"].map((workflow) => {
    const stages = data.journeys.items.filter((journey) => journey.workflow === workflow).map(({ id }) => found.get(id)!.stage);
    const count = (wanted: Stage) => stages.filter((stage) => stage === wanted).length;
    return { workflow, total: stages.length, attention: count("NEEDS"), underWay: count("UNDER_WAY"), finished: count("DONE") };
  });
}

/** `more` means that not every case was read, so the count is only the least it can be. */
export type MenuCount = { count: number; more: boolean };
export type MenuCounts = Partial<Record<string, MenuCount>>;

/** How many cases need someone, by the same rule as the lists. A number that cannot be known is left out, never guessed. */
export function menuCounts(journeys?: Page<JourneyRecord>, urgent?: Page<WorkOrderRecord>): MenuCounts {
  if (!journeys) return {};
  const [leasing, maintenance] = caseMix({ journeys, workOrders: urgent ?? { ...journeys, items: [] } }).map((group) => group.attention);
  const known = (count: number, more: boolean) => count || !more ? { count, more } : undefined;
  // Without the urgent orders, a repair that has started and is still urgent would be missed. Leasing does not need them.
  if (!urgent) return { leasing: known(leasing, journeys.has_more) };
  // An urgent order still counts when its case is on another page of the list, as it does in attentionItems.
  const listed = new Set(journeys.items.map(({ id }) => id)), more = journeys.has_more || urgent.has_more;
  const repairs = maintenance + urgentOrders({ workOrders: urgent }).filter(({ journey_id }) => !listed.has(journey_id)).length;
  return { today: known(leasing + repairs, more), leasing: known(leasing, journeys.has_more), maintenance: known(repairs, more) };
}
