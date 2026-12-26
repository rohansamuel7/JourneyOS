import { expect, test } from "@playwright/test";
import type { MaintenanceOverview, MaintenanceRequest, MaintenanceResult, Triage } from "../lib/maintenance-types";
import type { Page, WorkOrderRecord } from "../lib/records";
import { ELSEWHERE, headCounts, isIn, openWork, repairsIn, reportUrgency, savedReport } from "../lib/repairs";
import { draftHint, draftProblem, exampleDraft, examples, inNoRoom, inRoom, isUntouched, longest } from "../lib/report-draft";
import { rooms, roomsIn } from "../lib/rooms";
import { checksInApi } from "./today-page";

const [kitchen, bathroom, bedroom, living] = rooms;
const page = <T,>(items: T[]): Page<T> => ({ items, total: items.length, limit: 100, offset: 0, has_more: false });
const check = (severity: Triage["severity"], location = "UNKNOWN"): Triage => ({ severity, priority: severity === "EMERGENCY" || severity === "HIGH" ? "URGENT" : "NORMAL", category: "OTHER", location,
  asset: "general", reason: "Reported gas leak or odor.", safety_guidance: "Leave the building.", confident: true, same_issue: false, separate_incident: false, matched_rule_ids: severity === "EMERGENCY" ? ["IMMEDIATE_GAS"] : [], policy_version: "test" });
const report = (journey: string, minute: number, saved: Partial<MaintenanceRequest> = {}): MaintenanceRequest => ({ id: `${journey}-${minute}`, resident_id: "resident", apartment_id: "home-201", journey_id: journey,
  work_order_id: null, category: "OTHER", location: "UNKNOWN", urgency: "NORMAL", outcome: "NEW_ORDER", triage: null, message: "It is broken.", received_at: `2026-12-22T18:${10 + minute}:00Z`, ...saved });
const order = (journey: string, status: string, priority = "NORMAL", category = "HVAC", location = "BEDROOM"): WorkOrderRecord => ({ id: `order-${journey}`, journey_id: journey, apartment_id: "home-201", category, location, status, priority });

/** Where the API puts these reports. */
const placesInApi = (messages: string[]) => checksInApi(messages).map(({ location }) => location);

test("the page reads the same room from a report as the API, and a tapped room is the one that is saved", () => {
  const names = ["kitchen", "bathroom", "bath room", "washroom", "bedroom", "bed room", "living room", "living area", "lounge"];
  const messages = [...names.flatMap((name) => [`The ${name} light is out.`, `${name.toUpperCase()}: no light`, `Behind the ${name.replace(" ", "  ")}'s door`, ...names.map((other) => `From the ${name} to the ${other}.`)]),
    "The hallway light is out.", "The whole apartment is cold.", "The kitchenware shelf fell.", "Both bedrooms are cold.", "",
    // Letters of another script belong to the word as well.
    "kitchenのシンクが漏れています。", "厨房kitchen水漏れ", "The kitchenʼs tap drips.", "The kitchen’s tap drips.", "Le café (kitchen)", "kitchen_2", "bath\u00a0room", "living\u0085room"];
  expect(messages.map((message) => roomsIn(message)[0]?.place ?? "UNKNOWN")).toEqual(placesInApi(messages));
  expect(placesInApi(rooms.map((room) => inRoom({ text: "The light is out." }, room).text))).toEqual(rooms.map(({ place }) => place));
});

test("a tapped room adds words that can be changed, and never takes away what someone typed", () => {
  const started = inRoom({ text: "The light flickers." }, bathroom);
  expect(started.text).toBe("In the bathroom: The light flickers.");
  // The next tap only takes the place of the words that a tap has added.
  expect(inRoom(started, living).text).toBe("In the living room: The light flickers.");
  expect(inRoom({ ...started, text: "In the bathroom: The light flickers and hums." }, bedroom).text).toBe("In the bedroom: The light flickers and hums.");
  expect(inNoRoom({ ...started, text: "In the bathroom:The light flickers." }).text).toBe("The light flickers.");
  // Someone has changed those words, so they stay too.
  expect(inRoom({ ...started, text: "In the small bathroom: The light flickers." }, bedroom).text).toBe("In the bedroom: In the small bathroom: The light flickers.");
  expect(inNoRoom({ text: "In the bathroom: The light flickers." }).text).toBe("In the bathroom: The light flickers.");
  expect(inRoom({ text: "The kitchen tap drips." }, kitchen).text).toBe("The kitchen tap drips.");
  // Nobody typed an example, so a room takes its place, and an example never takes the place of typed words.
  expect([inRoom(exampleDraft(examples[0].message), bedroom).text, inNoRoom(exampleDraft(examples[0].message)).text]).toEqual(["In the bedroom: ", ""]);
  expect([exampleDraft("The sink drips."), inRoom({ text: "" }, kitchen), { text: " " }, started].map(isUntouched)).toEqual([true, true, true, false]);
});

test("the form says what is missing, and for which room a report will be saved", () => {
  expect([{ text: " " }, inRoom({ text: "" }, kitchen), { text: "x".repeat(longest + 1) }, exampleDraft("The sink drips."), { text: "x".repeat(longest) }].map(draftProblem)).toEqual(["Describe the problem first.",
    "Describe the problem first.", "This is too long. The most is 4,000 characters.", undefined, undefined]);
  expect(draftHint({ text: "The kitchen tap drips." })).toBeUndefined();
  expect(draftHint({ text: "It drips." })).toBe("No room is named yet. Tap one, or choose Somewhere else.");
  expect(draftHint(inRoom({ text: "The kitchen wall is damp." }, bedroom))).toBe("More than one room is named. This will be saved for the kitchen.");
  expect(draftHint(inNoRoom({ text: "The kitchen tap drips." }))).toBe("The text names the kitchen, so it will be saved for that room.");
  expect(draftHint(inNoRoom({ text: "The hallway is dark." }))).toContain("Without a room it waits for your review, unless it is urgent.");
});

test("open work starts with emergencies, then what is urgent, then the newest, and leaves out finished repairs", () => {
  const data: MaintenanceOverview = { residents: page([]), apartments: page([]), orders: page([order("leak", "IN_PROGRESS", "NORMAL", "WATER_LEAK", "KITCHEN"), order("flagged", "OPEN", "URGENT"), order("done", "RESOLVED", "URGENT")]),
    requests: page([report("leak", 1), report("gas", 2, { triage: check("EMERGENCY") }), report("flagged", 3), report("cold", 4, { triage: check("HIGH", "HALLWAY"), category: "HVAC", location: "HALLWAY" }),
      report("unclear", 5), report("leak", 6, { outcome: "DUPLICATE_PREVENTED" }), report("done", 7, { triage: check("EMERGENCY") })]) };
  const repairs = repairsIn(data), work = openWork(repairs);
  expect(work.map(({ title, urgency, reports }) => [title, urgency, reports.map(({ id }) => id)])).toEqual([["Gas leak", "EMERGENCY", ["gas-2"]], ["HVAC, hallway", "URGENT", ["cold-4"]],
    ["HVAC, bedroom", "URGENT", ["flagged-3"]], ["Water leak, kitchen", undefined, ["leak-6", "leak-1"]], ["Repair needed", undefined, ["unclear-5"]]]);
  expect([...rooms.map(({ place }) => place), ELSEWHERE].map((place) => work.filter((repair) => isIn(repair, place)).length)).toEqual([1, 0, 1, 0, 3]);
  expect(headCounts(data)).toEqual({ open: 2, urgent: 1, total: 3, duplicates: 1, more: false });
  expect(headCounts({ ...data, orders: { ...data.orders, total: 1041, has_more: true } })).toMatchObject({ open: 2, total: 1041, more: true });
  // Only the work order knows that the team has raised a repair. What was reported as an emergency stays one.
  expect([reportUrgency(report("flagged", 3), repairs.get("flagged")!.order), reportUrgency(report("done", 7, { triage: check("EMERGENCY") }), repairs.get("done")!.order), reportUrgency(report("leak", 1), repairs.get("leak")!.order)])
    .toEqual(["URGENT", "EMERGENCY", "NORMAL"]);
  // The API saves a report without a clear room or kind of repair as "normal". It has no urgency until somebody gives it a work order.
  const unclear = report("unclear", 5, { triage: { ...check("NORMAL"), confident: false } });
  expect([reportUrgency(unclear), reportUrgency(unclear, order("unclear", "OPEN")), reportUrgency(report("flood", 8, { triage: { ...check("EMERGENCY"), confident: false } }))]).toEqual(["REVIEW", "NORMAL", "EMERGENCY"]);
});

test("the message after a save names the room and the urgency in the answer of the API", () => {
  const told = (triage: Triage | null, outcome = "NEW_ORDER") => savedReport({ triage, outcome } as MaintenanceResult);
  expect([told({ ...check("NORMAL", "BEDROOM"), confident: false }), told({ ...check("HIGH"), confident: false })]).toEqual(["Report saved: bedroom, needs your review", "Report saved: no room, urgent"]);
  expect([told(check("NORMAL", "KITCHEN")), told(check("EMERGENCY", "LIVING_AREA")), told(check("HIGH")), told(check("NORMAL", "BATHROOM"), "DUPLICATE_PREVENTED"), told(null)]).toEqual(["Report saved: kitchen, normal urgency",
    "Report saved: living room, emergency", "Report saved: no room, urgent", "Report saved: bathroom, normal urgency. Added to the open work order", "Report saved"]);
});
