import { emergencyNotice, reportNotice, type SafetyNotice } from "./emergency";
import { label } from "./format";
import type { Lane } from "./case-history";
import type { JourneyAudit, JourneyDetailData } from "./journey-api";
import { object } from "./records";

/** `lane` is who acts next. It is missing once the case has ended. */
export type NextAction = { lane?: Lane; title: string; text: string };

const team = (text: string): NextAction => ({ lane: "team", title: "Next step", text });
const prospect = (text: string): NextAction => ({ lane: "customer", title: "Waiting for the prospect", text });
const ended = (text: string): NextAction => ({ title: "Nothing is waiting", text });

/** Read from the current status, not the history, which may be only partly loaded. */
export function nextAction({ journey, offers, offers_truncated: cut }: JourneyDetailData, now: number, time: (value: string) => string): NextAction | null {
  switch (journey.state) {
    case "REPORTED": case "TRIAGED": return team("Review the report, then create its work order.");
    case "WORK_ORDER_CREATED": case "ESCALATED": return team("Start work when the repair begins.");
    case "IN_PROGRESS": return team("Describe the completed repair, then mark it resolved.");
    case "RESOLVED": return team("Save the resident's feedback or close the case.");
    case "CLOSED": return ended("The repair is finished and this case is closed.");
    case "NEW": case "ACTIVE": return prospect("If the apartment does not suit them, save why and create an offer.");
    case "AT_RISK": return team("Offer an apartment that fits their saved needs, if there is one.");
    case "ALTERNATIVE_OFFERED": {
      const open = offers.filter((offer) => offer.status === "OFFERED" && Date.parse(offer.expires_at) > now);
      return open.length ? prospect(`Record their answer by ${time(open[open.length - 1].expires_at)}.`)
        : team(cut ? "Check in Leasing whether an offer is still open." : "The offer has expired. If an apartment still fits, prepare a new offer in Leasing.");
    }
    case "RECOVERED": return ended("The prospect accepted the offer. This does not sign a lease.");
    case "LOST": return ended("The apartment search has ended.");
    default: return null;
  }
}

export type ProgressStep = { state: string; name: string; status: "done" | "current" | "ahead" };

/** Optional statuses are listed only when this case has reached them. */
export function progressSteps({ journey }: JourneyDetailData, wasEscalated: boolean): ProgressStep[] {
  const states = journey.workflow === "LEASING"
    ? journey.state === "LOST" ? ["NEW", "LOST"] : ["NEW", "ACTIVE", "AT_RISK", "ALTERNATIVE_OFFERED", "RECOVERED"]
    : ["REPORTED", "TRIAGED", "WORK_ORDER_CREATED", ...(wasEscalated || journey.state === "ESCALATED" ? ["ESCALATED"] : []),
      "IN_PROGRESS", "RESOLVED", "CLOSED"];
  const current = states.indexOf(journey.state);
  return states.map((state, index) => ({ state, name: label(state),
    status: index === current ? "current" : index < current ? "done" : "ahead" }));
}

/** What the safety rules found in a case, from every report that was read. */
export function checksOf(events: JourneyAudit[], order?: Record<string, unknown>): Record<string, unknown>[] {
  // The order lists every report. The history also covers a report that has no work order yet.
  const reports = object(order?.requests) && Array.isArray(order.requests.items) ? order.requests.items : [];
  return [...reports.flatMap((item) => object(item) && object(item.triage) ? [item.triage] : []),
    ...events.filter((event) => ["URGENCY_CLASSIFIED", "SAFETY_SEVERITY_RAISED"].includes(event.kind)).map((event) => event.result_json)];
}

/** What stands above an open case: its most serious finding, or the reason the team marked it urgent. Without `order` that could not be read. */
export function safetyNotice({ journey, work_order: work }: JourneyDetailData, events: JourneyAudit[], order?: Record<string, unknown>): SafetyNotice | null {
  if (["RESOLVED", "CLOSED"].includes(journey.state)) return null;
  const checks = checksOf(events, order), urgent = checks.find((check) => check.severity === "HIGH"), notice = emergencyNotice(checks) ?? (urgent && reportNotice(urgent));
  if (notice) return notice;
  if (typeof order?.escalation_reason === "string") return { heading: `Urgent. ${order.escalation_reason}`, guidance: "" };
  // An urgent repair must never look like an ordinary one, also when nobody can say why it is urgent.
  return !order && work?.priority === "URGENT" ? { heading: "Urgent. The reason could not be loaded.", guidance: "" } : null;
}
