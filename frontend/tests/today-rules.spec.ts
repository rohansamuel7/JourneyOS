import { expect, test } from "@playwright/test";
import { duration, figures } from "../lib/figures";
import type { JourneyDetailData } from "../lib/journey-api";
import type { MaintenanceOrder, MaintenanceRequest, Triage } from "../lib/maintenance-types";
import { workOrderRecord, type ApartmentRecord, type JourneyRecord, type Metric, type MetricsResponse, type Page, type WorkOrderRecord } from "../lib/records";
import { progress, stepRequest, type LeadDetails, type RepairDetails } from "../lib/task-details";
import { buildingsIn, headline, homeName, issueTitle, savedNeeds, sharedNames, shortNeeds, subline, tasks, windows, type Task, type TodayData } from "../lib/today";

const now = Date.parse("2026-12-23T15:00:00Z"), before = "2026-12-23T14:00:00Z", after = "2026-12-23T15:10:00Z";
const page = <T,>(items: T[]): Page<T> => ({ items, total: items.length, limit: 100, offset: 0, has_more: false });
const home = (label: string, property = "juniper"): ApartmentRecord => ({ id: `${property === "juniper" ? "home" : property}-${label}`, property_id: property, unit_label: label, monthly_rent_cents: 170000,
  bedrooms: 1, pets_allowed: true, availability: "AVAILABLE" });
const triage = (severity: Triage["severity"], reason: string, ...matched_rule_ids: string[]): Triage => ({ severity, reason, matched_rule_ids, priority: "URGENT", category: "OTHER", location: "UNKNOWN", asset: "general",
  safety_guidance: "Leave the building.", confident: true, same_issue: false, separate_incident: false, policy_version: "test" });
const report = (journey: string, saved: Partial<MaintenanceRequest> = {}): MaintenanceRequest => ({ id: `report-${journey}`, resident_id: "resident", apartment_id: "home-201",
  journey_id: journey, work_order_id: null, category: "OTHER", location: "UNKNOWN", urgency: "NORMAL", outcome: "NEW_ORDER", triage: null, message: "It is broken.", received_at: before, ...saved });
const order = (journey: string, category: string, location: string, saved: Partial<WorkOrderRecord> = {}): WorkOrderRecord => ({ id: `order-${journey}`, journey_id: journey,
  apartment_id: "home-201", category, location, status: "OPEN", priority: "URGENT", ...saved });
const lead = (id: string, state: string, offer?: { status: string; expires_at: string }): JourneyDetailData => ({ journey: { id, workflow: "LEASING", state } as JourneyRecord,
  subject: { id: "prospect", kind: "PROSPECT", display_name: "Demo prospect", apartment_id: null, budget_cents: 175000, required_bedrooms: 1, pets_required: true },
  offers: offer ? [{ id: `offer-${id}`, apartment_id: "home-102", quoted_rent_cents: 170000, created_at: before, accepted_at: null, ...offer }] : [], offers_truncated: false, work_order: null });

function records(cases: [id: string, workflow: string, state: string][], more: Partial<TodayData> = {}): TodayData {
  const journeys = page(cases.map(([id, workflow, state]): JourneyRecord => ({ id, workflow, state, property_id: "juniper", created_at: before,
    prospect_id: workflow === "LEASING" ? "prospect" : null, resident_id: workflow === "LEASING" ? null : "resident" })));
  const person = (id: string, kind: "PROSPECT" | "RESIDENT") => ({ id, kind, display_name: `Demo ${id}`, apartment_id: null, budget_cents: null });
  return { journeys, cases: journeys, properties: page([]), apartments: page([home("102"), home("201")]), prospects: page([person("prospect", "PROSPECT")]),
    residents: page([person("resident", "RESIDENT")]), workOrders: page([]), metrics: {} as MetricsResponse, reports: [], leasing: new Map(), incomplete: false, cut: false, ...more };
}

test("the headline counts in words up to ten, and says when older cases were not checked", () => {
  expect([0, 1, 2, 10, 11, 1200].map((count) => headline(count, false))).toEqual(["Nothing needs you. Go get a coffee.", "One thing needs you today.",
    "Two things need you today.", "Ten things need you today.", "11 things need you today.", "1,200 things need you today."]);
  expect([0, 1, 18].map((count) => headline(count, true))).toEqual(["Nothing in the latest cases needs you.", "At least one thing needs you today.",
    "At least 18 things need you today."]);
  // With one property chosen the others are not on the page, so the words name it.
  expect([0, 1, 2].map((count) => headline(count, false, "Oak House"))).toEqual(["Nothing at Oak House needs you.", "One thing at Oak House needs you today.", "Two things at Oak House need you today."]);
  expect([0, 2].map((count) => headline(count, true, "Oak House"))).toEqual(["Nothing in the latest cases at Oak House needs you.", "At least two things at Oak House need you today."]);
});

test("the line under the headline says what is urgent, and only names lit windows when there are some", () => {
  const list = (...urgency: Task["urgency"][]) => urgency.map((value) => ({ urgency: value }) as Task);
  expect(subline(list("EMERGENCY", "URGENT", undefined), 2, 3)).toBe("Two are urgent. Start with the lit windows, or work down the list.");
  expect(subline(list("URGENT"), 0, 1)).toBe("One is urgent. Work down the list.");
  expect(subline(list(undefined), 1, 1)).toBe("Nothing is marked urgent. The lit windows show where the open work is.");
  expect(subline(list(undefined), 0, 1)).toBe("Nothing is marked urgent. Work down the list.");
  expect([subline([], 0, 4), subline([], 0, null), subline([], 0, 0)]).toEqual(["No open case needs a decision now.", "No open case needs a decision now.", "No case is open right now."]);
  // An emergency can be open in the property that is not shown, so the line always says that there is one.
  expect([subline([], 0, 4, "Oak House"), subline([], 0, 0, "Oak House"), subline(list("URGENT"), 0, 1, "Oak House")]).toEqual(["No open case there needs a decision now. Other properties are not shown.",
    "No case is open there right now. Other properties are not shown.", "One is urgent. Work down the list. Other properties are not shown."]);
});

test("a row says what is wrong and who it is about, with emergencies first", () => {
  const data = records([["answer", "LEASING", "ALTERNATIVE_OFFERED"], ["late", "LEASING", "ALTERNATIVE_OFFERED"], ["declined", "LEASING", "AT_RISK"], ["unclear", "MAINTENANCE", "TRIAGED"],
    ["heater", "MAINTENANCE", "ESCALATED"], ["gas", "MAINTENANCE", "ESCALATED"], ["routine", "MAINTENANCE", "IN_PROGRESS"], ["ended", "LEASING", "RECOVERED"]], {
    workOrders: page([order("heater", "HVAC", "BEDROOM"), order("gas", "OTHER", "UNKNOWN"), order("routine", "WATER_LEAK", "BATHROOM", { priority: "NORMAL" })]),
    reports: [report("unclear"), report("heater", { triage: triage("HIGH", "Reported loss of heat.") }), report("gas", { triage: triage("EMERGENCY", "Reported gas leak or odor.", "IMMEDIATE_GAS") })],
    leasing: new Map([lead("answer", "ALTERNATIVE_OFFERED", { status: "OFFERED", expires_at: after }), lead("late", "ALTERNATIVE_OFFERED", { status: "OFFERED", expires_at: before }),
      lead("declined", "AT_RISK", { status: "REJECTED", expires_at: before })].map((detail) => [detail.journey.id, detail])) });
  const found = tasks(data, now), resident = "Demo resident, apartment 201", needs = "Budget up to $1,750, 1 bedroom, pets";
  expect(found.map(({ id, title, meta, urgency, apartmentId }) => [id, title, meta, urgency, apartmentId])).toEqual([
    ["gas", "Gas leak", resident, "EMERGENCY", "home-201"], ["heater", "HVAC issue, bedroom", resident, "URGENT", "home-201"],
    ["declined", "Demo prospect needs a new offer", needs, undefined, undefined], ["unclear", "Report ready for a work order", resident, undefined, "home-201"],
    ["answer", "Demo prospect has an offer to answer", needs, undefined, "home-102"], ["late", "Demo prospect needs a new offer", needs, undefined, "home-102"]]);
  expect(found.map(({ safety }) => safety)).toEqual([{ heading: "Emergency. Reported gas leak or odor.", guidance: "Leave the building." }, ...Array(5).fill(undefined)]);
});

test("a case whose details could not be read still shows, without guessing", () => {
  const data = records([["offered", "LEASING", "ALTERNATIVE_OFFERED"], ["at-risk", "LEASING", "AT_RISK"], ["unclear", "MAINTENANCE", "TRIAGED"], ["urgent", "MAINTENANCE", "ESCALATED"]]);
  expect(tasks(data, now).map(({ id, title, meta, urgency }) => [id, title, meta, urgency])).toEqual([
    ["urgent", "Urgent repair", "Demo resident", "URGENT"], ["at-risk", "Demo prospect needs an offer", "Create an offer that meets their needs", undefined],
    ["unclear", "Report ready for a work order", "Demo resident", undefined], ["offered", "Demo prospect has an offer to check", "Check the offer and record the outcome", undefined]]);
});

test("a review takes an urgent repair off the list only once its work has started", () => {
  const listed = (state: string, status: string, reviewed_at?: string | null) =>
    tasks(records([["case", "MAINTENANCE", state]], { workOrders: page([order("case", "HVAC", "BEDROOM", { status, reviewed_at })]) }), now).length;
  expect([listed("IN_PROGRESS", "IN_PROGRESS"), listed("IN_PROGRESS", "IN_PROGRESS", null), listed("IN_PROGRESS", "IN_PROGRESS", before)]).toEqual([1, 1, 0]);
  expect(listed("ESCALATED", "OPEN", before)).toBe(1);
  expect([undefined, null, before, "soon", 1].map((reviewed_at) => workOrderRecord({ ...order("case", "HVAC", "BEDROOM"), reviewed_at }))).toEqual([true, true, true, false, false]);
});

test("issues and saved needs read as plain words, and leave out what nobody saved", () => {
  expect([["ELECTRICAL", "KITCHEN"], ["WATER_LEAK", "LIVING_AREA"], ["PLUMBING_OTHER", "OTHER"], ["OTHER", "UNKNOWN"], ["HVAC", "UNKNOWN"]].map(([what, where]) => issueTitle(what, where)))
    .toEqual(["Electrical issue, kitchen", "Water leak, living room", "Plumbing issue, other area", "Repair needed", "HVAC issue"]);
  const needs = (budget_cents: number | null, required_bedrooms?: number | null, pets_required?: boolean) => savedNeeds({ ...lead("any", "ACTIVE").subject, budget_cents, required_bedrooms, pets_required });
  expect([needs(175000, 1, true), needs(200000, 2, false), needs(null, 0, true), needs(null, null, undefined)]).toEqual(["Budget up to $1,750, 1 bedroom, pets",
    "Budget up to $2,000, 2 bedrooms", "studio, pets", ""]);
  // A table has less room.
  const short = (budget_cents: number | null, required_bedrooms?: number | null) => shortNeeds({ ...lead("any", "ACTIVE").subject, budget_cents, required_bedrooms });
  expect([short(175000, 1), short(90000, 0), short(175000), short(null, 2), short(null)]).toEqual(["1 bedroom, up to $1,750", "Studio, up to $900", "Up to $1,750", "2 bedrooms", ""]);
});

const work = (apartmentId?: string) => ({ apartmentId }) as Task, numbers = (places: ReturnType<typeof windows>) => places.map(({ number }) => number ?? "");

test("the building always has twelve windows, numbered from the ground up, and only homes with work are lit", () => {
  const five = windows(["201", "104", "101", "103", "102"].map((label) => home(label)), [work("home-201"), work("home-102"), work("home-102"), work(undefined), work("elsewhere")]);
  expect(numbers(five)).toEqual(["", "", "", "", "201", "", "", "", "101", "102", "103", "104"]);
  expect(five.filter((place) => place.tasks.length).map(({ label }) => label)).toEqual(["Apartment 201, 1 case needs you", "Apartment 102, 2 cases need you"]);
  // With more homes than windows, the ones with work are never left out.
  const twenty = Array.from({ length: 20 }, (_, index) => home(`${1 + Math.floor(index / 4)}0${1 + index % 4}`));
  expect(numbers(windows(twenty, [work("home-502"), work("home-504")]))).toEqual(["301", "302", "502", "504", "201", "202", "203", "204", "101", "102", "103", "104"]);
  expect(numbers(windows([], []))).toEqual(Array(12).fill(""));
  // Apartment 201 is on the second floor, also with room below it. Names that say nothing about a floor fill the building from the ground.
  expect(numbers(windows(["101", "201", "302"].map((label) => home(label)), []))).toEqual(["302", "", "", "", "201", "", "", "", "101", "", "", ""]);
  expect(numbers(windows(["101", "201", "Loft", "1204B"].map((label) => home(label)), []))).toEqual([...Array(8).fill(""), "101", "201", "1204B", "Loft"]);
});

test("two properties have a building each, with its own name and color, and equal numbers are never mixed up", () => {
  const juniper = [home("101"), home("201")], oak = [home("201", "oak"), home("302", "oak")], waiting = [work("home-101"), work("oak-201")];
  const shown = (homes: ApartmentRecord[], ...known: string[]) => ({ apartments: page(homes), properties: page(known.map((name) => ({ id: name.split(" ")[0].toLowerCase(), name }))) });
  const read = (records: ReturnType<typeof shown>) => buildingsIn(records, waiting).map(({ name, color, places }) => [name, color, numbers(places), places.filter((place) => place.tasks.length).map(({ label }) => label)]);
  const both = shown([...juniper, ...oak], "Juniper Court", "Oak House");
  expect(read(both)).toEqual([["Juniper Court", "coral", ["", "", "201", "", "101", ""], ["Apartment 101, Juniper Court, 1 case needs you"]],
    ["Oak House", "blue", ["302", "", "201", "", "", ""], ["Apartment 201, Oak House, 1 case needs you"]]]);
  expect(both.apartments.items.map((item) => homeName(item, sharedNames(both)))).toEqual(["Apartment 101, Juniper Court", "Apartment 201, Juniper Court", "Apartment 201, Oak House", "Apartment 302, Oak House"]);
  // Alone, a property has the large building and keeps its color, and its numbers need no name.
  const one = shown(oak, "Juniper Court", "Oak House");
  expect(read(one)).toEqual([[undefined, "blue", ["302", "", "", "", "201", "", "", "", "", "", "", ""], ["Apartment 201, 1 case needs you"]]]);
  expect(homeName(oak[0], sharedNames(one))).toBe("Apartment 201");
  // One building for three of them would have an apartment 201 twice, so it has no numbers.
  expect(read(shown([...juniper, ...oak, home("201", "elm")], "Elm Yard", "Juniper Court", "Oak House"))).toEqual([[undefined, "coral", Array(12).fill(""), []]]);
});

test("with two properties every row also names its own", () => {
  const cases = records([["heater", "MAINTENANCE", "ESCALATED"], ["declined", "LEASING", "AT_RISK"]], { workOrders: page([order("heater", "HVAC", "BEDROOM")]),
    leasing: new Map([["declined", lead("declined", "AT_RISK")]]), properties: page([{ id: "juniper", name: "Juniper Court" }, { id: "oak", name: "Oak House" }]) });
  const rows = (homes: ApartmentRecord[]) => tasks({ ...cases, apartments: page(homes) }, now).map(({ meta }) => meta);
  expect(rows([home("201"), home("201", "oak")])).toEqual(["Demo resident, apartment 201, Juniper Court", "Budget up to $1,750, 1 bedroom, pets, Juniper Court"]);
  expect(rows([home("201")])).toEqual(["Demo resident, apartment 201", "Budget up to $1,750, 1 bedroom, pets"]);
});

test("a time is in minutes under an hour, from the saved seconds and not from the rounded hours", () => {
  expect([0, 20, 45 * 60, 2400.23, 59.4 * 60, 59.6 * 60, 3600, 5400, 9.96 * 3600, 40.4 * 3600].map(duration)).toEqual(["0 min", "<1 min", "45 min", "40 min", "59 min",
    "1 hr", "1 hr", "1.5 hr", "10 hr", "40 hr"]);
});

test("the four figures use the saved counts, and say so when there is nothing to count", () => {
  const metric = (value: number | null, numerator = 0, denominator: number | null = null): Metric => ({ value, numerator, denominator, unit: "", applicable_states: [], no_data_reason: null });
  const read = (open: Metric, leasing: Metric, time: Metric, repeats: Metric, hours: number) => figures({ metrics: { active_journeys: open, leasing_recovery_rate: leasing,
    average_maintenance_resolution_time: time, duplicate_maintenance_work_orders_prevented: repeats } } as MetricsResponse, hours);
  const week = read(metric(1234), metric(33.3, 1, 3), metric(0.7, 7200.7, 3), metric(3), 168);
  expect(week.map(({ value, share, back }) => [value, share && Number(share.toFixed(2)), back])).toEqual([
    ["1,234", 1, "Cases still open at the end of the last 7 days."], ["1 of 3", 0.33, "One of three leasing cases came back in the last 7 days."],
    ["40 min", 0.67, "Average across three resolved cases. The dial is one full hour."], ["3", 1, "Reports linked to an existing work order, not a new one."]]);
  const quiet = read(metric(null), metric(null, 0, 0), metric(null, 0, 0), metric(0), 24);
  expect(quiet.map(({ value, none, share }) => [value, !!none, share])).toEqual([["Not available", true, undefined], ["No cases", true, 0], ["No cases", true, 0], ["0", false, 0]]);
  expect(read(metric(1), metric(0, 0, 12), metric(0, 0, 1), metric(1), 24).slice(1, 3).map(({ value, back }) => [value, back])).toEqual([
    ["0 of 12", "None of 12 leasing cases came back in the last 24 hours."], ["0 min", "Average across one resolved case. The dial is one full hour."]]);
  // A dial of one hour would be full for every longer time, so from there on it is a whole day.
  const dial = (hours: number) => { const { value, share, back } = read(metric(1), metric(0, 0, 1), metric(hours, hours * 3600, 1), metric(0), 168)[2]; return [value, Number(share!.toFixed(2)), back.split(". ")[1]]; };
  expect([0.75, 1, 18, 60].map(dial)).toEqual([["45 min", 0.75, "The dial is one full hour."], ["1 hr", 0.04, "The dial is one full day."],
    ["18 hr", 0.75, "The dial is one full day."], ["60 hr", 1, "The dial is one full day."]]);
});

const unit = () => "Apartment 102";
const repair = (state: string, status?: string, reports = [report("case")]): RepairDetails => ({ kind: "MAINTENANCE", state, version: 7, reports, total: reports.length,
  order: status ? { ...order("case", "HVAC", "BEDROOM", { status }), version: 3, created_at: before, escalated_at: null, resolved_at: null, closed_at: null } as MaintenanceOrder : undefined });
const leasing = (state: string, offer?: { status: string; effective_status: string }, matches = [home("102")]): LeadDetails => ({ kind: "LEASING", state, version: 7, matches,
  offers: offer ? [{ id: "offer", journey_id: "case", prospect_id: "prospect", apartment_id: "home-102", quoted_rent_cents: 170000, message: null, matching_rationale: [],
    created_at: before, expires_at: after, accepted_at: null, ...offer } as LeadDetails["offers"][number]] : [] });

test("the checklist holds what is saved, and offers only the step that the API allows next", () => {
  const seen = (details: RepairDetails | LeadDetails, finishing?: boolean) => { const { done, next, step } = progress(details, unit, finishing); return [done.join(" / "), next, step]; };
  const marker = report("case", { message: "Synthetic fixture: maintenance:1" });
  expect(seen(repair("TRIAGED"))).toEqual(["Message received / Urgency checked", "Create the work order", "ORDER"]);
  expect(seen(repair("TRIAGED", undefined, []))).toEqual(["Report saved / Urgency checked", "Look at the full case", "NONE"]);
  expect(seen(repair("ESCALATED", "OPEN", [report("case"), report("case"), marker]))).toEqual(["Two messages received / Work order opened / Marked urgent", "Start the repair", "START"]);
  // Only a started repair can be reviewed or finished, and nothing else changes when someone has chosen to finish.
  expect(seen(repair("IN_PROGRESS", "IN_PROGRESS"))).toEqual(["Message received / Work order opened / Marked urgent / Work started", "Your review", "REVIEW"]);
  expect(seen(repair("IN_PROGRESS", "IN_PROGRESS"), true)).toEqual(["Message received / Work order opened / Marked urgent / Work started", "Describe the finished repair", "RESOLVE"]);
  expect([seen(repair("ESCALATED", "OPEN"), true)[2], seen(repair("RESOLVED", "RESOLVED"))[2], seen(repair("RESOLVED", "RESOLVED"), true)[2]]).toEqual(["START", "NONE", "NONE"]);
  expect(seen(leasing("AT_RISK"))).toEqual(["Needs saved", "Choose an apartment to offer", "OFFER"]);
  expect(seen(leasing("AT_RISK", undefined, []))).toEqual(["Needs saved", "No other apartment fits", "NONE"]);
  expect(seen(leasing("AT_RISK", { status: "REJECTED", effective_status: "REJECTED" }))).toEqual(["Needs saved / Apartment 102 offered at $1,700 / Offer declined", "Choose an apartment to offer", "OFFER"]);
  expect(seen(leasing("ALTERNATIVE_OFFERED", { status: "OFFERED", effective_status: "OFFERED" }))).toEqual(["Needs saved / Apartment 102 offered at $1,700", "Record their decision", "DECIDE"]);
  expect(seen(leasing("ALTERNATIVE_OFFERED", { status: "OFFERED", effective_status: "EXPIRED" }))).toEqual(["Needs saved / Apartment 102 offered at $1,700", "Offer expired, send a new one", "RENEW"]);
  expect(seen(leasing("ALTERNATIVE_OFFERED", { status: "OFFERED", effective_status: "EXPIRED" }, []))).toEqual(["Needs saved / Apartment 102 offered at $1,700", "Offer expired, and no other apartment fits", "NONE"]);
  expect(seen(leasing("RECOVERED", { status: "ACCEPTED", effective_status: "ACCEPTED" }))[2]).toBe("NONE");
});

test("every step sends the versions that were on screen, and what was written or chosen for it", () => {
  const offered = leasing("ALTERNATIVE_OFFERED", { status: "OFFERED", effective_status: "OFFERED" }), commands = "/api/v1/journeys/case/commands", order = "/api/v1/work-orders/order-case/commands";
  expect(stepRequest("case", repair("ESCALATED", "OPEN"), "START", "")).toEqual({ path: order, body: { expected_journey_version: 7, expected_work_order_version: 3, command: { type: "START_WORK" } } });
  expect(stepRequest("case", repair("IN_PROGRESS", "IN_PROGRESS"), "RESOLVE", "New seal.")).toEqual({ path: order,
    body: { expected_journey_version: 7, expected_work_order_version: 3, command: { type: "RESOLVE_WORK", details: "New seal." } } });
  expect(stepRequest("case", repair("IN_PROGRESS", "IN_PROGRESS"), "REVIEW", "")).toEqual({ path: order, body: { expected_journey_version: 7, expected_work_order_version: 3, command: { type: "REVIEW_WORK" } } });
  // The work order comes from the first report, however the API lists them.
  const reports = [report("case", { id: "later", received_at: after }), report("case", { id: "first" })];
  expect(stepRequest("case", repair("TRIAGED", undefined, reports), "ORDER", "Still broken.")).toEqual({ path: "/api/v1/maintenance-requests/first/work-order",
    body: { expected_journey_version: 7, reason: "Still broken." } });
  expect(stepRequest("case", leasing("AT_RISK"), "OFFER", "home-102")).toEqual({ path: "/api/v1/journeys/case/offers", body: { expected_journey_version: 7, apartment_id: "home-102" } });
  expect(stepRequest("case", offered, "DECIDE", "REJECT_OFFER")).toEqual({ path: commands, body: { expected_journey_version: 7, command: { type: "REJECT_OFFER", offer_id: "offer" } } });
  expect(stepRequest("case", offered, "RENEW", "")).toEqual({ path: commands, body: { expected_journey_version: 7, command: { type: "EXPIRE_OFFER", offer_id: "offer" } } });
});
