import { inSentence, label, rent } from "./format";
import type { InteractionRecord } from "./records";

/** What a saved action did. The request for it has the same code but may have been refused, so `label` keeps that as "Start work". */
const done: Record<string, string> = {
  START_WORK: "Work started", RESOLVE_WORK: "Repair resolved", CLOSE_WORK: "Case closed", ESCALATE_WORK: "Marked urgent",
  REVIEW_WORK: "Marked as reviewed", UNREVIEW_WORK: "Review undone",
  ACCEPT_OFFER: "Acceptance recorded", REJECT_OFFER: "Decline recorded", EXPIRE_OFFER: "Expiry recorded",
  // What the rules and the AI save by themselves.
  URGENCY_CLASSIFIED: "Urgency checked", SAFETY_SEVERITY_RAISED: "Urgency raised", WORK_ORDER_ESCALATED: "Flagged for urgent review",
  REVIEWED_ORDER_CREATED: "Work order created", WORK_ORDER_ASSOCIATED: "Work-order link confirmed", RESIDENT_FEEDBACK: "Feedback saved",
  REJECTION_RECEIVED: "Concern recorded", MATCHING_EXECUTED: "Matching apartments checked", ALTERNATIVE_SELECTED: "Apartment chosen",
  OFFER_GENERATED: "Offer written", OFFER_DELIVERED: "Offer ready", OFFER_SUPERSEDED: "Earlier offer ended", INTENT_EXTRACTED: "Message understood",
  CONTEXT_RETRIEVED: "Saved records read", TOOL_EXECUTED: "Step taken", COMMAND_REJECTED: "Action rejected",
};
export const actionName = (kind: string): string => done[kind] ?? label(kind);
export const recordedBy = (actor: string): string => `Recorded by ${inSentence(actor)}`;

/** Requests that someone on the team sends with a button. */
export const teamActions = new Set(["START_WORK", "RESOLVE_WORK", "CLOSE_WORK", "ESCALATE_WORK", "REVIEW_WORK", "UNREVIEW_WORK", "CREATE_WORK_ORDER", "CREATE_OFFER", "EXPIRE_OFFER"]);
const customerSources: Record<string, string> = { MESSAGE: "Customer message", RESIDENT_FEEDBACK: "Resident feedback",
  ACCEPT_OFFER: "Customer decision", REJECT_OFFER: "Customer decision" };
/** Where a saved message or request came from. */
export const sourceName = (eventType: string): string => teamActions.has(eventType) ? "Team action" : customerSources[eventType] ?? label(eventType);

const marker = /^Synthetic fixture:/i;
/** What a customer really wrote. A marker left by the demo's own records is not a message. */
export const customerWords = (message: string | null): string | undefined => message && !marker.test(message) ? message : undefined;

type Saved = Pick<InteractionRecord, "message" | "event_type">;
/** A marker saved as a message. Nobody wrote it, so no page may say that a customer did. */
export const isDemoRecord = ({ message, event_type: type }: Saved): boolean => type === "MESSAGE" && !!message && !customerWords(message);
/** Where one saved message or request came from. */
export const sourceOf = (saved: Saved): string => isDemoRecord(saved) ? "Demo record" : sourceName(saved.event_type);

/** One line for a list with no room for the source: what was written, or who asked for what. */
export function activityLine(saved: InteractionRecord): string {
  const words = displayMessage(saved.message, saved.event_type);
  if (saved.message && !isDemoRecord(saved)) return words;
  return words === label("MESSAGE") ? sourceOf(saved) : `${sourceOf(saved)}: ${inSentence(words)}`;
}

/** What a customer last wrote, and when. */
export type Words = { text: string; at: string };
/** The newest of them, whichever end of the list it is at. */
export function lastWords(items: InteractionRecord[]): Words | undefined {
  const said = items.flatMap((item) => {
    const text = item.event_type === "MESSAGE" && customerWords(item.message);
    return text ? [{ text, at: item.received_at }] : [];
  });
  return said.sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).pop();
}

/** Translates internal seed markers for display. The stored evidence is not changed. */
export function displayMessage(message: string | null, eventType = "Activity recorded"): string {
  if (!message) return label(eventType);
  if (!marker.test(message)) return message;
  const state = message.slice(message.lastIndexOf(":") + 1).trim();
  const states: Record<string, string> = {
    CLOSED: "Case closed", RESOLVED: "Issue resolved", IN_PROGRESS: "Work in progress",
    RECOVERED: "Offer accepted", ACTIVE: "Search active", AT_RISK: "Needs attention",
    ALTERNATIVE_OFFERED: "Offer ready", LOST: "Search ended",
  };
  if (states[state]) return states[state];
  if (/^Synthetic fixture:\s*offer:/i.test(message)) return "Offer recorded";
  return label(eventType);
}

export function readableRationale(value: string): string {
  return value.replace(/\b(\d+) USD cents\b/g, (_, cents: string) => rent(Number(cents)))
    .replaceAll("Same saved property/location", "Same property")
    .replaceAll("saved maximum budget", "budget")
    .replaceAll("saved requirements", "customer needs");
}
