import { rent } from "./format";
import type { LeasingOffer, PendingMutation } from "./leasing-types";
import type { MaintenanceOrder, MaintenanceRequest } from "./maintenance-types";
import { customerWords } from "./presentation";
import type { ApartmentRecord } from "./records";
import { counted } from "./today";

/** What the panel shows about one case. `version` goes with every save, so newer work is never overwritten. `total` is how many reports it has, also when only the first of them were read. */
type Shared = { state: string; version: number; message?: string };
export type RepairDetails = Shared & { kind: "MAINTENANCE"; order?: MaintenanceOrder; reports: MaintenanceRequest[]; total: number };
export type LeadDetails = Shared & { kind: "LEASING"; offers: LeasingOffer[]; matches: ApartmentRecord[] };
export type TaskDetails = RepairDetails | LeadDetails;

/** What can be done next. NONE has no button, and the full case is the way on. */
export type Step = "START" | "REVIEW" | "RESOLVE" | "ORDER" | "DECIDE" | "RENEW" | "OFFER" | "NONE";
export type Progress = { done: string[]; next: string; step: Step };

function repairProgress({ state, order, reports }: RepairDetails, finishing?: boolean): Progress {
  const messages = reports.filter((report) => customerWords(report.message)).length;
  const done = [messages > 1 ? `${counted(messages)} messages received` : messages ? "Message received" : "Report saved", order ? "Work order opened" : "Urgency checked"];
  if (!order) return state === "TRIAGED" && reports.length ? { done, next: "Create the work order", step: "ORDER" } : { done, next: "Look at the full case", step: "NONE" };
  if (order.priority === "URGENT") done.push("Marked urgent");
  if (order.status === "OPEN") return { done, next: "Start the repair", step: "START" };
  done.push("Work started");
  if (order.status === "IN_PROGRESS") return finishing ? { done, next: "Describe the finished repair", step: "RESOLVE" } : { done, next: "Your review", step: "REVIEW" };
  return { done: [...done, "Repair resolved"], next: "Nothing is waiting", step: "NONE" };
}

function leadProgress({ state, offers: [offer], matches }: LeadDetails, unit: (apartmentId: string) => string): Progress {
  const done = ["Needs saved"];
  if (offer) done.push(`${unit(offer.apartment_id)} offered at ${rent(offer.quoted_rent_cents)}`);
  if (state === "ALTERNATIVE_OFFERED" && offer) return offer.effective_status === "OFFERED" ? { done, next: "Record their decision", step: "DECIDE" }
    : matches.length ? { done, next: "Offer expired, send a new one", step: "RENEW" } : { done, next: "Offer expired, and no other apartment fits", step: "NONE" };
  if (state !== "AT_RISK") return { done, next: "Nothing is waiting", step: "NONE" };
  if (offer) done.push(offer.status === "REJECTED" ? "Offer declined" : "Old offer marked expired");
  return matches.length ? { done, next: "Choose an apartment to offer", step: "OFFER" } : { done, next: "No other apartment fits", step: "NONE" };
}

/** `unit` names an apartment. `finishing` means that someone chose to finish a started repair, instead of only reviewing it. */
export const progress = (details: TaskDetails, unit: (apartmentId: string) => string, finishing?: boolean): Progress =>
  details.kind === "LEASING" ? leadProgress(details, unit) : repairProgress(details, finishing);

/**
 * What the API is asked to save for a step. `answer` is what was written or chosen for it. The versions are the ones on
 * screen, so the API refuses a decision about a case that has changed since.
 */
export function stepRequest(id: string, details: TaskDetails, step: Step, answer: string): PendingMutation {
  const versions = { expected_journey_version: details.version };
  if (details.kind === "LEASING") {
    if (step === "OFFER") return { path: `/api/v1/journeys/${id}/offers`, body: { ...versions, apartment_id: answer } };
    return { path: `/api/v1/journeys/${id}/commands`, body: { ...versions, command: { type: step === "RENEW" ? "EXPIRE_OFFER" : answer, offer_id: details.offers[0].id } } };
  }
  const { order, reports } = details;
  if (order) return { path: `/api/v1/work-orders/${order.id}/commands`, body: { ...versions, expected_work_order_version: order.version,
    command: step === "RESOLVE" ? { type: "RESOLVE_WORK", details: answer } : { type: step === "START" ? "START_WORK" : "REVIEW_WORK" } } };
  // The order takes its problem and place from the first report. Later ones about the same problem are linked to it.
  const [first] = [...reports].sort((a, b) => Date.parse(a.received_at) - Date.parse(b.received_at));
  return { path: `/api/v1/maintenance-requests/${first.id}/work-order`, body: { ...versions, reason: answer } };
}
