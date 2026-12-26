import { expect, test } from "@playwright/test";
import type { RunSummary } from "../lib/activity-api";
import { actionColor, headline, howTheyRan, resultOf, whatDone } from "../lib/ai-actions";
import { needsSomeone } from "../lib/attention";
import { caseIssue, caseNames, casesIn } from "../lib/case-list";
import type { JourneyAudit, JourneyDetailData, JourneyOffer } from "../lib/journey-api";
import type { MaintenanceRequest, Triage } from "../lib/maintenance-types";
import type { JourneyRecord, Page, WorkOrderRecord } from "../lib/records";

const now = Date.parse("2026-12-23T15:00:00Z"), day = "2026-12-23T", page = <T,>(items: T[]): Page<T> => ({ items, total: items.length, limit: 100, offset: 0, has_more: false });
const check = (severity: Triage["severity"], reason: string, ...matched_rule_ids: string[]) => ({ severity, reason, matched_rule_ids, priority: severity === "NORMAL" ? "NORMAL" : "URGENT", safety_guidance: "Leave the building." }) as Triage;

test("every case stands in one column by its status, with emergencies first, and an offer that ran out says so", () => {
  const cases = ([["closed", "MAINTENANCE", "CLOSED"], ["routine", "MAINTENANCE", "IN_PROGRESS"], ["started", "MAINTENANCE", "IN_PROGRESS"], ["heater", "MAINTENANCE", "ESCALATED"], ["gas", "MAINTENANCE", "TRIAGED"],
    ["late", "LEASING", "ALTERNATIVE_OFFERED"], ["unread", "LEASING", "ALTERNATIVE_OFFERED"], ["answer", "LEASING", "ALTERNATIVE_OFFERED"], ["new", "LEASING", "NEW"], ["won", "LEASING", "RECOVERED"]] as const)
    .map(([id, workflow, state], index): JourneyRecord => ({ id, workflow, state, property_id: "juniper", created_at: `${day}1${index}:00:00Z`, prospect_id: workflow === "LEASING" ? "prospect" : null, resident_id: workflow === "LEASING" ? null : "resident" }));
  const order = (journey: string, category: string, saved: Partial<WorkOrderRecord> = {}): WorkOrderRecord => ({ id: `order-${journey}`, journey_id: journey, apartment_id: "home", category, location: "BEDROOM", status: "OPEN", priority: "NORMAL", ...saved });
  const report = (journey: string, triage: Triage, order_id: string | null = `order-${journey}`) => ({ id: `report-${journey}`, resident_id: "resident", apartment_id: "home", journey_id: journey, work_order_id: order_id,
    category: "OTHER", location: "UNKNOWN", urgency: triage.priority, outcome: "NEW_ORDER", triage, message: "It is broken.", received_at: `${day}10:00:00Z` }) as MaintenanceRequest;
  const offer = (expires_at: string): JourneyOffer => ({ id: "offer", apartment_id: "home", quoted_rent_cents: 170000, status: "OFFERED", created_at: `${day}10:00:00Z`, expires_at, accepted_at: null });
  const person = (id: string, kind: "PROSPECT" | "RESIDENT") => ({ id, kind, display_name: `Demo ${id}`, apartment_id: null, budget_cents: null });
  const list = casesIn({ journeys: page(cases), prospects: page([person("prospect", "PROSPECT")]), offers: new Map([["late", [offer(`${day}14:59:00Z`)]], ["answer", [offer(`${day}15:01:00Z`)]]]), repairs: { residents: page([person("resident", "RESIDENT")]), apartments: page([]),
    orders: page([order("closed", "PLUMBING", { status: "CLOSED", priority: "URGENT" }), order("routine", "WATER_LEAK", { status: "IN_PROGRESS" }), order("started", "WATER_LEAK", { status: "IN_PROGRESS", priority: "URGENT" }), order("heater", "HVAC", { priority: "URGENT" })]),
    requests: page([report("closed", check("EMERGENCY", "Reported uncontrolled water or flooding.", "IMMEDIATE_FLOODING")), report("routine", check("NORMAL", "Routine.")), report("started", check("HIGH", "Water spreads.")), report("heater", check("HIGH", "No heat.")), report("gas", check("EMERGENCY", "Reported gas leak or odor.", "IMMEDIATE_GAS"), null)]) } }, now);
  // The emergency leads, although its status is less pressing than that of the heater.
  expect(list.map(({ id, stage, urgency, status }) => [id, stage, urgency, status.text])).toEqual([["gas", "NEEDS", "EMERGENCY", "Urgency checked"], ["heater", "NEEDS", "URGENT", "Urgent review"], ["started", "NEEDS", "URGENT", "In progress"],
    ["answer", "NEEDS", undefined, "Offer ready"], ["unread", "NEEDS", undefined, "Offer to check"], ["late", "NEEDS", undefined, "Offer expired"], ["new", "UNDER_WAY", undefined, "New"], ["routine", "UNDER_WAY", undefined, "In progress"], ["won", "DONE", undefined, "Offer accepted"], ["closed", "DONE", undefined, "Closed"]]);
  expect(list.filter(({ safety }) => safety).map(({ id, safety }) => [id, safety])).toEqual([["gas", { heading: "Emergency. Reported gas leak or odor.", guidance: "Leave the building." }]]);

  // The picker says what each case is about. Only names that would be the same get a time, and seconds only when they need them.
  const [gas, heater] = list, names = [...caseNames([gas, heater, { ...heater, id: "same-hour", openedAt: `${day}13:30:00Z` }, { ...heater, id: "same-minute", openedAt: `${day}13:00:07Z` }]).values()];
  expect(names).toEqual(["Demo resident: Gas leak (emergency, urgency checked)", "Demo resident: HVAC, bedroom (urgent review, opened Dec 23, 8:00:00 AM EST)",
    "Demo resident: HVAC, bedroom (urgent review, opened Dec 23, 8:30 AM EST)", "Demo resident: HVAC, bedroom (urgent review, opened Dec 23, 8:00:07 AM EST)"]);
  // On its own page a case has the same name, also before it has a work order.
  const found = { ...check("EMERGENCY", "Reported gas leak or odor.", "IMMEDIATE_GAS"), category: "OTHER", location: "KITCHEN" };
  expect(caseIssue({ work_order: null } as JourneyDetailData, [{ kind: "URGENCY_CLASSIFIED", result_json: found }] as unknown as JourneyAudit[])).toBe("Gas leak, kitchen");
});

test("an AI action needs someone only while its case does, and only a finished one is called done", () => {
  const run = (saved: Partial<RunSummary> = {}): RunSummary => ({ id: "run", journey_id: "case", workflow: "MAINTENANCE", status: "SUCCEEDED", started_at: `${day}10:00:00Z`, ended_at: null, latency_ms: 1, needs_review: false,
    partial_effects: false, outcome: "NEW_ORDER", error_code: null, usage_json: { mode: "MOCK" }, ...saved });
  const asked = run({ needs_review: true, outcome: "NEEDS_REVIEW" }), failed = run({ status: "FAILED", error_code: "MODEL_INVALID", outcome: null, usage_json: {} });
  const seen = (each: RunSummary, needed?: Set<string>) => { const { text, needs } = resultOf(each, needed); return [whatDone(each), text, actionColor(each, needs)]; };
  expect([seen(run(), new Set()), seen(run({ workflow: "LEASING", outcome: "OFFER_CREATED" }), new Set()), seen(asked, new Set(["run"])), seen(asked, new Set()), seen(asked), seen(failed, new Set()), seen(failed, new Set(["run"]))]).toEqual([
    ["Work order created", "Done", "mint"], ["Offer created", "Done", "blue"], ["Asked for your review", "Needs you", "yellow"], ["Asked for your review", "Done", "mint"],
    ["Asked for your review", "May need you", "yellow"], ["Stopped with an error", "Failed", "sky"], ["Stopped with an error", "Needs you", "yellow"]]);
  const order = (saved: Partial<WorkOrderRecord>) => ({ status: "IN_PROGRESS", priority: "URGENT", ...saved }) as WorkOrderRecord, waits = (state: string, saved: WorkOrderRecord | null) => needsSomeone({ state } as JourneyRecord, saved);
  expect([waits("TRIAGED", null), waits("IN_PROGRESS", order({})), waits("IN_PROGRESS", order({ reviewed_at: `${day}11:00:00Z` })), waits("WORK_ORDER_CREATED", order({ status: "OPEN", priority: "NORMAL" })), waits("CLOSED", order({ status: "CLOSED" }))])
    .toEqual([true, true, false, false, false]);

  expect([headline(0, 0, 0, 0), headline(1, 1, 1, 0), headline(8, 8, 8, 1), headline(12, 11, 12, 0), headline(60, 60, 24, 2), headline(60, 60, 24, 0), headline(8, 8, 8)]).toEqual(["The AI has not done anything yet.",
    "The AI did one thing. It does not need your review now.", "The AI did eight things. One needs you.", "The AI finished 11 of 12 things. None of them needs your review now.", "The AI did 60 things. Two of the latest 24 need you.",
    "The AI did 60 things. None of the latest 24 needs your review now.", "The AI did eight things."]);
  const live = run({ usage_json: { mode: "LIVE" } });
  expect([howTheyRan([]), howTheyRan([run()]), howTheyRan([run(), run()]), howTheyRan([run(), live, failed])]).toEqual([undefined, "This ran in demo mode. No real AI model was used.", "These all ran in demo mode. No real AI model was used.",
    "How they ran: one in demo mode, without a real AI model, one with live AI, one did not save how."]);
});
