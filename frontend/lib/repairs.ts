import { dangerIn } from "./emergency";
import { label, placeName } from "./format";
import type { MaintenanceOverview, MaintenanceRequest, MaintenanceResult, Triage } from "./maintenance-types";
import type { WorkOrderRecord } from "./records";
import { roomAt } from "./rooms";

/** One case. Reports of the same problem share it, so together they are one piece of work. Its reports are newest first. */
export type Repair = { id: string; title: string; place: string; apartmentId: string; reports: MaintenanceRequest[];
  order?: WorkOrderRecord; open: boolean; urgency?: "EMERGENCY" | "URGENT" };

export const isFinished = ({ status }: Pick<WorkOrderRecord, "status">): boolean => status === "RESOLVED" || status === "CLOSED";
const isEmergency = ({ triage }: MaintenanceRequest) => triage?.severity === "EMERGENCY";
const isUrgent = ({ triage, urgency }: MaintenanceRequest) => triage?.priority === "URGENT" || urgency === "URGENT";
/** The check could not tell the room or the kind of repair. The API still saves such a report as "normal", so only this says that a person has to look at it. */
export const isUnclear = ({ severity, confident }: Triage): boolean => !confident && !["EMERGENCY", "HIGH"].includes(severity);
const received = (report: MaintenanceRequest) => Date.parse(report.received_at);

/** What is wrong and where: "HVAC, bedroom". What nobody could tell is left out. An emergency is named after its `danger`: "Gas leak, kitchen". */
export function repairTitle(category: string, location: string, danger?: string): string {
  const what = danger ?? (category !== "OTHER" ? label(category) : "Repair needed");
  return location === "UNKNOWN" ? what : `${what}, ${placeName(location)}`;
}

/** Every case with its reports and work order, by its id. The ones with the newest reports come first. */
export function repairsIn({ requests, orders }: { requests: Pick<MaintenanceOverview["requests"], "items">; orders: Pick<MaintenanceOverview["orders"], "items"> }): Map<string, Repair> {
  const work = new Map(orders.items.map((order) => [order.journey_id, order])), cases = new Map<string, MaintenanceRequest[]>();
  for (const report of [...requests.items].sort((a, b) => received(b) - received(a))) {
    const others = cases.get(report.journey_id);
    if (others) others.push(report); else cases.set(report.journey_id, [report]);
  }
  return new Map([...cases].map(([id, reports]) => {
    const [newest] = reports, order = work.get(id), emergency = reports.some(isEmergency), { category, location } = order ?? newest;
    return [id, { id, reports, order, title: repairTitle(category, location, dangerIn(reports.map(({ triage }) => triage))), place: location, apartmentId: newest.apartment_id,
      // Someone on the team can mark a repair urgent. Only the work order says so.
      open: !order || !isFinished(order), urgency: emergency ? "EMERGENCY" : order?.priority === "URGENT" || reports.some(isUrgent) ? "URGENT" : undefined }];
  }));
}

const rank = ({ urgency }: Repair) => urgency === "EMERGENCY" ? 0 : urgency ? 1 : 2;
/** What still has to be done. Emergencies come first, then what is urgent, then the newest. */
export const openWork = (repairs: Map<string, Repair>): Repair[] => [...repairs.values()].filter(({ open }) => open).sort((a, b) => rank(a) - rank(b));

/** Stands for everywhere that is not one of the drawn rooms. */
export const ELSEWHERE = "ELSEWHERE";
export const isIn = ({ place: saved }: Repair, place: string): boolean => place === ELSEWHERE ? !roomAt(saved) : saved === place;

/** Where the work on a report stands. The order can be missing in a list that is not complete. */
export const orderState = ({ work_order_id: id }: MaintenanceRequest, order?: WorkOrderRecord): string => order?.status ?? (id ? "Not in this list" : "NEEDS_REVIEW");

/** The urgency to show for one report: its own, or that of its work order when someone raised it later. Until somebody gives it a work order, one that was not understood has none. */
export function reportUrgency({ triage, urgency }: MaintenanceRequest, order?: WorkOrderRecord): string {
  const own = triage ? isUnclear(triage) && !order ? "REVIEW" : triage.severity : urgency;
  return order?.priority === "URGENT" && !["EMERGENCY", "HIGH"].includes(own) ? "URGENT" : own;
}

/** The numbers beside the headline. `more` means that not every record was read, so all but the total are only the least they can be. */
export function headCounts({ orders, requests }: MaintenanceOverview): { open: number; urgent: number; total: number; duplicates: number; more: boolean } {
  const open = orders.items.filter((order) => !isFinished(order));
  return { open: open.length, urgent: open.filter((order) => order.priority === "URGENT").length, total: orders.total,
    duplicates: requests.items.filter((report) => report.outcome === "DUPLICATE_PREVENTED").length, more: orders.has_more || requests.has_more };
}

const urgencies = { EMERGENCY: "emergency", HIGH: "urgent", NORMAL: "normal urgency", LOW: "low urgency" };
/** "Report saved: kitchen, normal urgency". Both come from the answer of the API, not from what was picked here. */
export function savedReport({ triage, outcome }: MaintenanceResult): string {
  if (!triage) return "Report saved";
  const where = roomAt(triage.location) ? placeName(triage.location) : "no room", linked = outcome === "DUPLICATE_PREVENTED" ? ". Added to the open work order" : "";
  return `Report saved: ${where}, ${isUnclear(triage) ? "needs your review" : urgencies[triage.severity]}${linked}`;
}
