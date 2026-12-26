import { dangerIn } from "./emergency";
import { label, rent } from "./format";
import { actionName, displayMessage, isDemoRecord, sourceOf, teamActions } from "./presentation";
import type { JourneyAudit, JourneyDetailData, JourneyHistoryData } from "./journey-api";
import type { AuditRecord, InteractionRecord } from "./records";
import { repairTitle } from "./repairs";

export type Lane = "customer" | "rules" | "ai" | "team";
export type CaseEntry = {
  id: string; at: string; lane: Lane; title: string; detail: string; quoted: boolean;
  /** Left by the demo's own records, so nobody wrote it. */
  demo?: boolean;
  /** An error, timeout, rejection or request for review. Never folded away. */
  problem: boolean;
  /** Bookkeeping, or a repeat of the entry beside it. Listed in the full record only. */
  routine: boolean;
  recordedBy: string; change: string; result: Record<string, unknown> | null; runId: string | null;
};
type Names = (recordId: string) => string | undefined;
type Saved = { at: string; sequence: number } & ({ message: InteractionRecord; event?: undefined } | { event: JourneyAudit; message?: undefined });

// Runs are saved by the rules engine, but the work they describe is the AI's.
const aiKinds = new Set(["MAINTENANCE_RUN_FINISHED", "LEASING_RUN_FINISHED", "LEASING_RUN_STARTED",
  "MAINTENANCE_RUN_TIMED_OUT", "LEASING_RUN_TIMED_OUT", "INTENT_EXTRACTED"]);
// Only kinds listed here may be folded. A kind this page does not know always stays visible.
const routineKinds = new Set(["CONTEXT_RETRIEVED", "TOOL_EXECUTED", "LEASING_RUN_STARTED", "ALTERNATIVE_SELECTED"]);
/** A status change is saved beside the entry that caused it. Showing both would say it twice. */
const causes: Record<string, string[]> = {
  TRIAGED: ["URGENCY_CLASSIFIED"], WORK_ORDER_CREATED: ["REVIEWED_ORDER_CREATED"], ESCALATED: ["WORK_ORDER_ESCALATED"],
  AT_RISK: ["REJECTION_RECEIVED", "REJECT_OFFER", "EXPIRE_OFFER"], ALTERNATIVE_OFFERED: ["OFFER_DELIVERED"],
  RECOVERED: ["ACCEPT_OFFER"], IN_PROGRESS: ["START_WORK"], RESOLVED: ["RESOLVE_WORK"], CLOSED: ["CLOSE_WORK"],
};
// Codes a property team would not recognise. The saved code stays in the full record.
const reasons: Record<string, string> = { STALE_VERSION: "The case had already changed", INVALID_TRANSITION: "Not possible at this stage",
  RUN_TIMEOUT: "It took too long", MODEL_TIMEOUT: "The AI took too long", MODEL_UNAVAILABLE: "The AI was unavailable", MODEL_INVALID: "The AI answer failed its checks" };
const said = (value: unknown) => typeof value === "string" ? value : "";
const sentence = (value: unknown) => said(value).replace(/\.$/, "");

/** Why an entry needs attention, or null when it went as expected. */
function problemReason(kind: string, result: Record<string, unknown>): string | null {
  for (const key of ["error", "error_code", "code"]) if (result[key]) {
    const code = said(result[key]);
    return reasons[code] ?? (code ? label(code) : "Error recorded");
  }
  if (result.source === "FALLBACK" || result.reply_source === "FALLBACK") return "Standard wording was used";
  // A replaced offer also carries a "rejected" status, but there it means the customer declined.
  if (kind !== "OFFER_SUPERSEDED") for (const key of ["status", "outcome"]) {
    if (/^(FAILED|PARTIAL|TIMED_OUT|REJECTED|ATTEMPTED|NEEDS_REVIEW)$/.test(said(result[key]))) return label(said(result[key]));
  }
  return /(REJECTED|TIMED_OUT|FAILED|ERROR)$/.test(kind) ? "No reason was saved" : null;
}

/** Bookkeeping that went as expected. A short history leaves it out, and the full record of the case has it. */
export const isBookkeeping = ({ kind, result_json: result = {} }: AuditRecord): boolean => routineKinds.has(kind) && problemReason(kind, result) === null;
/** What a saved entry says it did. A step that failed, or that was left for a person, was not carried out. */
export function eventName({ kind, result_json: result = {} }: AuditRecord): string {
  if (!routineKinds.has(kind) || problemReason(kind, result) === null) return actionName(kind);
  return result.outcome === "NEEDS_REVIEW" ? label("NEEDS_REVIEW") : "Step not completed";
}

/** `check` is what the safety rules had found by then. */
function wording(event: JourneyAudit, detail: JourneyDetailData, names: Names, check?: Record<string, unknown>): [title: string, detail?: string] {
  const result = event.result_json, order = detail.work_order;
  switch (event.kind) {
    case "STATE_TRANSITION": return [event.to_state ? label(event.to_state) : label(event.kind),
      event.to_state === "WORK_ORDER_CREATED" && order ? repairTitle(order.category, order.location, dangerIn([check])) : ""];
    case "URGENCY_CLASSIFIED": {
      const severity = label(said(result.severity)), priority = label(said(result.priority));
      if (!severity) return ["Urgency checked", sentence(result.reason)];
      return [result.urgency === "REVIEW" ? label("NEEDS_REVIEW") : severity === priority ? `${severity} urgency`
        : `${severity}, ${priority.toLowerCase()}`, sentence(result.reason)];
    }
    case "SAFETY_SEVERITY_RAISED": return [`Raised to ${label(said(result.severity)).toLowerCase()}`, sentence(result.reason)];
    case "WORK_ORDER_ESCALATED": return ["Urgent review", result.delivery === "INTERNAL_ONLY" ? "Flagged here only" : ""];
    case "DUPLICATE_PREVENTED": return ["Duplicate avoided", "Linked to the existing work order"];
    case "REVIEWED_ORDER_CREATED": return [actionName(event.kind), sentence(result.reason)];
    case "RESOLVE_WORK": case "ESCALATE_WORK": return [actionName(event.kind), sentence(result.details)];
    case "RESIDENT_FEEDBACK": return [actionName(event.kind), typeof result.rating === "number" ? `Rated ${result.rating} of 5` : ""];
    case "REJECTION_RECEIVED": return ["Needs attention", actionName(event.kind)];
    case "OFFER_SUPERSEDED": return [actionName(event.kind), label(said(result.status))];
    case "MATCHING_EXECUTED": return [actionName(event.kind), typeof result.total !== "number" ? ""
      : result.total ? `${result.total} ${result.total === 1 ? "match" : "matches"}` : "No match"];
    case "OFFER_GENERATED": return [event.actor_kind === "AGENT" ? actionName(event.kind) : "Offer written without AI"];
    case "OFFER_DELIVERED": {
      const offer = detail.offers.find((item) => item.id === result.offer_id);
      return [actionName(event.kind), offer ? [names(offer.apartment_id), `${rent(offer.quoted_rent_cents)} a month`].filter(Boolean).join(", ") : ""];
    }
    case "INTENT_EXTRACTED": return [actionName(event.kind), label(said(result.intent))];
    case "MAINTENANCE_RUN_FINISHED": case "LEASING_RUN_FINISHED": {
      if (problemReason(event.kind, result)) return [`AI action ${label(said(result.status) || "not finished").toLowerCase()}`];
      return ["Reply saved", said(result.outcome) ? label(said(result.outcome)) : ""];
    }
    case "TOOL_EXECUTED": return [eventName(event), result.outcome === "NEEDS_REVIEW" && !result.work_order_id ? "No work order was created" : ""];
    default: return [eventName(event), event.to_state ? label(event.to_state) : ""];
  }
}

const unchanged = (now: Record<string, unknown>, before?: Record<string, unknown>) => !!before && now.urgency !== "REVIEW"
  && ["severity", "priority", "urgency", "category", "location", "reason"].every((key) => now[key] === before[key]);

/** The last urgency check before this entry. */
const checkBefore = (saved: Saved[], index: number) => saved.slice(0, index).findLast((item) => item.event?.kind === "URGENCY_CLASSIFIED")?.event?.result_json;

function isRoutine(saved: Saved[], index: number): boolean {
  const { event, message } = saved[index], previous = saved[index - 1], next = saved[index + 1];
  if (message) {
    if (message.message) return false;
    // The action a button sent is followed by the entry that records its effect, or its rejection.
    const recorded = message.event_type === "CREATE_WORK_ORDER" ? "WORK_ORDER_ASSOCIATED" : message.event_type;
    for (const later of saved.slice(index + 1)) {
      if (!later.event) return false;
      if (later.event.kind === recorded || later.event.kind === "COMMAND_REJECTED") return true;
    }
    return false;
  }
  if (problemReason(event.kind, event.result_json) !== null) return false;
  if (routineKinds.has(event.kind)) return true;
  if (event.kind === "LEASING_RUN_FINISHED") return event.result_json.outcome === "OFFER_CREATED";
  if (event.kind === "WORK_ORDER_ESCALATED") return next?.event?.kind === "ESCALATE_WORK";
  if (event.kind === "URGENCY_CLASSIFIED") {
    return unchanged(event.result_json, checkBefore(saved, index));
  }
  if (event.kind !== "STATE_TRANSITION" || !event.to_state) return false;
  if (causes[event.to_state]?.some((kind) => previous?.event?.kind === kind || next?.event?.kind === kind)) return true;
  if (!previous?.message) return false;
  // The first message opens the case. Seeded messages can also name the status they led to.
  return event.from_state === null || (previous.at === event.occurred_at && !!previous.message.message?.endsWith(`:${event.to_state}`)
    && displayMessage(previous.message.message, "") !== "");
}

/** Every loaded record in time order, with its lane, plain wording, and whether the chart folds it. */
export function caseEntries(history: JourneyHistoryData, detail: JourneyDetailData, names: Names): CaseEntry[] {
  const saved: Saved[] = [...history.interactions.items.map((message) => ({ at: message.received_at, sequence: 0, message })),
    ...history.events.items.map((event) => ({ at: event.occurred_at, sequence: event.sequence, event }))]
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.sequence - b.sequence);
  const entries = saved.map((item, index): CaseEntry => {
    const routine = isRoutine(saved, index);
    if (item.message) {
      const { message, event_type } = item.message, words = displayMessage(message, event_type), next = saved[index + 1]?.event, demo = isDemoRecord(item.message);
      const title = demo && words === label(event_type) ? sourceOf(item.message) : words;
      return { id: item.message.id, at: item.at, title, detail: words !== message && next?.to_state && next.from_state === null ? "Case opened" : "",
        lane: teamActions.has(event_type) ? "team" : "customer", quoted: !!message && words === message, demo, problem: false, routine,
        recordedBy: demo ? sourceOf(item.message) : label(teamActions.has(event_type) ? "OPERATOR" : detail.subject.kind), change: "", result: null, runId: null };
    }
    const { event } = item, reason = problemReason(event.kind, event.result_json), [title, note = ""] = wording(event, detail, names, checkBefore(saved, index));
    // Say why, unless the title already does.
    const attempt = event.kind === "COMMAND_REJECTED" && saved[index - 1]?.message;
    const why = reason && !title.toLowerCase().includes(reason.toLowerCase()) ? reason : "";
    return { id: event.id, at: item.at, title, detail: [attempt && !attempt.message ? label(attempt.event_type) : note, why].filter(Boolean).join(". "), quoted: false, problem: reason !== null, routine,
      lane: event.actor_kind === "OPERATOR" ? "team" : event.actor_kind === "AGENT" || aiKinds.has(event.kind) ? "ai" : "rules",
      recordedBy: label(event.actor_kind), result: Object.keys(event.result_json).length ? event.result_json : null,
      change: event.to_state ? `${event.from_state ? `${label(event.from_state)} to ` : ""}${label(event.to_state)}` : "", runId: event.run_id ?? null };
  });
  // A run needs one visible step to carry its button, even when all its work was routine.
  for (const run of new Set(entries.map((entry) => entry.runId))) {
    const own = entries.filter((entry) => run && entry.runId === run);
    if (own.length && own.every((entry) => entry.routine)) own[own.length - 1].routine = false;
  }
  return entries;
}

/** Messages and actions load in separate pages. After this time, one of the two still has records to load. */
export function completeUntil({ interactions, events }: JourneyHistoryData): number {
  const ends = [interactions.has_more && interactions.items.map((item) => Date.parse(item.received_at)),
    events.has_more && events.items.map((item) => Date.parse(item.occurred_at))];
  return Math.min(...ends.map((times) => times ? Math.max(...times) : Infinity));
}

/** The step that carries each run's button: its last visible AI step, or its last visible step. */
export function runButtons(entries: CaseEntry[]): Map<string, { run: string; number: number }> {
  const runs = [...new Set(entries.flatMap((entry) => entry.runId ? [entry.runId] : []))];
  return new Map(runs.map((run, index) => {
    const own = entries.filter((entry) => entry.runId === run && !entry.routine);
    return [(own.findLast((entry) => entry.lane === "ai") ?? own[own.length - 1]).id, { run, number: index + 1 }];
  }));
}

/** Name the AI lane from saved evidence, so a demo run is never presented as a live one. */
export function aiLaneName(entries: CaseEntry[]): string {
  const modes = new Set(entries.flatMap(({ result }) => [result?.mode, result?.source, result?.reply_source]));
  return modes.has("LIVE") ? modes.has("MOCK") ? "AI, demo and live" : "AI, live" : modes.has("MOCK") ? "AI, demo mode" : "AI";
}
