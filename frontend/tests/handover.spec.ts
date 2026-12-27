import { expect, type Locator, type Page } from "@playwright/test";
import { caseEntries } from "../lib/case-history";
import { nextAction, progressSteps, safetyNotice } from "../lib/case-status";
import { easternTime, label } from "../lib/format";
import type { JourneyAudit, JourneyDetailData, JourneyHistoryData } from "../lib/journey-api";
import { actionName, activityLine, sourceName } from "../lib/presentation";
import { test } from "./today-page";

const api = "http://127.0.0.1:8000/api/v1";
const at = (second: number) => new Date(Date.UTC(2026, 11, 22, 18, 28, second)).toISOString();
let sequence = 0;
function event(kind: string, result: Record<string, unknown> = {}, more: Partial<JourneyAudit> = {}): JourneyAudit {
  sequence += 1;
  return { id: `event-${sequence}`, sequence, kind, actor_kind: "POLICY", from_state: null, to_state: null,
    occurred_at: at(sequence % 60), run_id: null, result_json: result, ...more };
}
const moved = (from: string | null, to: string, more: Partial<JourneyAudit> = {}) => event("STATE_TRANSITION", {}, { from_state: from, to_state: to, ...more });
const page = <T,>(items: T[], total = items.length) => ({ items, total, limit: 25, offset: 0, has_more: total > items.length });
const detail = (state: string, workflow = "MAINTENANCE"): JourneyDetailData => ({ offers: [], offers_truncated: false, work_order: null,
  journey: { id: "case", property_id: "property", workflow, state, prospect_id: null, resident_id: "person", created_at: at(0) },
  subject: { id: "person", kind: workflow === "LEASING" ? "PROSPECT" : "RESIDENT", display_name: "Demo person", apartment_id: null, budget_cents: null } });
function read(events: JourneyAudit[], messages: JourneyHistoryData["interactions"]["items"] = []) {
  return caseEntries({ interactions: page(messages), events: page(events) }, detail("ESCALATED"), () => undefined);
}

test("only known bookkeeping is folded, and every record stays in the list", () => {
  const run = { run_id: "run-1" };
  const events = [event("CONTEXT_RETRIEVED", { truncated: true }, run), event("TOOL_EXECUTED", { work_order_id: "order" }, run),
    event("URGENCY_CLASSIFIED", { severity: "EMERGENCY", priority: "URGENT", reason: "Sparking." }, run), moved("REPORTED", "TRIAGED", run),
    moved("TRIAGED", "WORK_ORDER_CREATED", run), event("SOMETHING_NEW", {}, run), event("MAINTENANCE_RUN_FINISHED", { status: "SUCCEEDED", error: null }, run)];
  const entries = read(events);
  expect(entries.map((entry) => entry.id)).toEqual(events.map((item) => item.id));
  expect(entries.filter((entry) => !entry.routine).map((entry) => entry.title))
    .toEqual(["Emergency, urgent", "Work order created", "Something new", "Reply saved"]);
  // A run made only of bookkeeping still needs one visible step to open its saved evidence from.
  expect(read([event("CONTEXT_RETRIEVED", {}, run), event("TOOL_EXECUTED", {}, run)]).map((entry) => entry.routine)).toEqual([true, false]);
});

test("errors, timeouts, rejected actions and review requests are never folded", () => {
  const problems = [event("TOOL_EXECUTED", { status: "REJECTED", error: "TOOL_DENIED" }, { actor_kind: "AGENT" }), event("TOOL_EXECUTED", { status: "ATTEMPTED" }),
    event("TOOL_EXECUTED", { work_order_id: null, outcome: "NEEDS_REVIEW" }), event("CONTEXT_RETRIEVED", { error: { nested: true } }),
    event("LEASING_RUN_FINISHED", { status: "PARTIAL", outcome: "OFFER_CREATED", error: "MODEL_TIMEOUT" }), event("LEASING_RUN_TIMED_OUT", { error: "RUN_TIMEOUT" }),
    event("MAINTENANCE_RUN_TIMED_OUT", { error: "RUN_TIMEOUT" }), event("OFFER_GENERATED", { source: "FALLBACK", error: "MODEL_INVALID" }),
    event("COMMAND_REJECTED", { code: "OFFER_EXPIRED" }, { actor_kind: "OPERATOR" }), event("FUTURE_STEP_FAILED"), event("FUTURE_STEP", { status: "FAILED" })];
  for (const entry of read(problems)) expect(entry, entry.title).toMatchObject({ problem: true, routine: false });
  // A replaced offer the customer declined is an ordinary outcome, not a failure.
  expect(read([event("OFFER_SUPERSEDED", { status: "REJECTED" })])[0]).toMatchObject({ problem: false, routine: false });
});

test("a team action is one step, and a rejected one names what was tried", () => {
  sequence = 0;
  const sent = (second: number) => ({ id: `sent-${second}`, message: null, event_type: "START_WORK", received_at: at(second) });
  const team = { actor_kind: "OPERATOR" };
  const entries = read([moved("ESCALATED", "IN_PROGRESS", { ...team, occurred_at: at(2) }), event("START_WORK", {}, { ...team, occurred_at: at(2) }),
    event("COMMAND_REJECTED", { code: "INVALID_TRANSITION" }, { ...team, occurred_at: at(4) })], [sent(1), sent(3), sent(5)]);
  expect(entries.filter((entry) => !entry.routine).map(({ lane, title, detail: note }) => [lane, title, note])).toEqual([["team", "Work started", ""],
    ["team", "Action rejected", "Start work. Not possible at this stage"], ["team", "Start work", ""]]);
});

test("a request keeps its own words, and only a saved action is said in the past", () => {
  for (const [kind, asked, saved] of [["START_WORK", "Start work", "Work started"], ["RESOLVE_WORK", "Mark resolved", "Repair resolved"], ["CLOSE_WORK", "Close case", "Case closed"],
    ["REVIEW_WORK", "Mark as reviewed", "Marked as reviewed"], ["UNREVIEW_WORK", "Undo review", "Review undone"]]) {
    expect([label(kind), actionName(kind)]).toEqual([asked, saved]);
  }
  expect(["MESSAGE", "START_WORK", "ACCEPT_OFFER", "RESIDENT_FEEDBACK"].map(sourceName)).toEqual(["Customer message", "Team action", "Customer decision", "Resident feedback"]);
  const line = (event_type: string, message: string | null) => activityLine({ id: "sent", message, event_type, received_at: at(0) });
  expect([line("START_WORK", null), line("MESSAGE", "The sink drips.")]).toEqual(["Team action: start work", "The sink drips."]);
});

test("the case status decides who acts next, and an ended case waits for nobody", () => {
  const next = (state: string, workflow?: string, offers: JourneyDetailData["offers"] = []) => nextAction({ ...detail(state, workflow), offers }, Date.parse(at(30)), (value) => value);
  for (const state of ["REPORTED", "TRIAGED", "WORK_ORDER_CREATED", "ESCALATED", "IN_PROGRESS", "RESOLVED"]) expect(next(state)?.lane, state).toBe("team");
  for (const state of ["CLOSED", "RECOVERED", "LOST"]) {
    expect(next(state)?.title, state).toBe("Nothing is waiting");
    expect(next(state)?.lane, state).toBeUndefined();
  }
  const offer = (expires: string) => [{ id: "offer", apartment_id: "home", quoted_rent_cents: 170000, status: "OFFERED", created_at: at(0), expires_at: expires, accepted_at: null }];
  expect(next("ALTERNATIVE_OFFERED", "LEASING", offer(at(59)))).toMatchObject({ lane: "customer", text: `Record their answer by ${at(59)}.` });
  expect(next("ALTERNATIVE_OFFERED", "LEASING", offer(at(1)))).toMatchObject({ lane: "team", text: "The offer has expired. If an apartment still fits, prepare a new offer in Leasing." });
  expect(next("A_LATER_STATUS")).toBeNull();
  expect(progressSteps(detail("IN_PROGRESS"), false).map((step) => step.state)).not.toContain("ESCALATED");
  expect(progressSteps(detail("IN_PROGRESS"), true).find((step) => step.state === "ESCALATED")?.status).toBe("done");
});

test("the safety notice shows the most serious finding while a case is open", () => {
  const order = { escalation_reason: "The resident has a newborn.", requests: { items: [{ triage: { severity: "NORMAL", reason: "Routine." } },
    { triage: { severity: "HIGH", reason: "No heat." } }, { triage: { severity: "EMERGENCY", reason: "Sparking.", safety_guidance: "Call for help." } }] } };
  expect(safetyNotice(detail("ESCALATED"), [], order)).toEqual({ heading: "Emergency. Sparking.", guidance: "Call for help." });
  expect(safetyNotice(detail("ESCALATED"), [], { ...order, requests: { items: [] } })?.heading).toBe("Urgent. The resident has a newborn.");
  // A report can be urgent before it has a work order, so the saved check alone must be enough.
  expect(safetyNotice(detail("TRIAGED"), [event("URGENCY_CLASSIFIED", { severity: "HIGH", reason: "No heat." })])?.heading).toBe("High. No heat.");
  for (const state of ["RESOLVED", "CLOSED"]) expect(safetyNotice(detail(state), [], order), state).toBeNull();
  // Without its order nobody can say why a repair is urgent, but it still never looks like an ordinary one.
  const urgent = { ...detail("ESCALATED"), work_order: { id: "order", journey_id: "case", apartment_id: "home", category: "HVAC", location: "BEDROOM", status: "OPEN", priority: "URGENT" } };
  expect(safetyNotice(urgent, [])?.heading).toBe("Urgent. The reason could not be loaded.");
});

async function showCase(browser: Page, total?: number) {
  const listed = await (await browser.request.get(`${api}/journeys?workflow=MAINTENANCE&state=IN_PROGRESS`)).json();
  const id = listed.items[0].id, saved = await (await browser.request.get(`${api}/journeys/${id}`)).json();
  sequence = 0;
  const run = { run_id: "run-1" };
  const events = [moved(null, "REPORTED", run), event("URGENCY_CLASSIFIED", { severity: "EMERGENCY", priority: "URGENT", reason: "Reported electrical sparking.",
    safety_guidance: "Contact your local emergency services now." }, run), moved("REPORTED", "TRIAGED", run), event("CONTEXT_RETRIEVED", { truncated: true }, run),
    event("MAINTENANCE_RUN_TIMED_OUT", { error: "RUN_TIMEOUT" }, run)];
  const messages = [{ id: "message", message: "The outlet is sparking.", event_type: "MESSAGE", received_at: at(0) },
    ...(total ? [{ id: "later", message: "It is still sparking.", event_type: "MESSAGE", received_at: at(50) }] : [])];
  await browser.route(`**/api/v1/journeys/${id}`, (route) => route.fulfill({ json: { ...saved, journey: { ...saved.journey, state: "ESCALATED" } } }));
  await browser.route(`**/api/v1/journeys/${id}/timeline?*`, (route) => route.fulfill({ json: { interactions: page(messages), events: page(events, total) } }));
  await browser.goto(`/journeys/${id}`);
  return browser.getByRole("region", { name: "Case history" });
}

test("the case page shows who acted, what went wrong and what is waiting", async ({ page: browser }) => {
  const chart = await showCase(browser), steps = chart.locator("ol > li");
  await expect(steps).toHaveCount(3);
  await expect(steps.nth(2)).toContainText("AI action timed out");
  await expect(steps.nth(2).getByRole("button", { name: "View saved AI action 1" })).toBeVisible();
  await expect(browser.getByRole("region", { name: "Safety guidance" })).toContainText("Contact your local emergency services now.");
  await expect(chart.getByRole("heading", { name: "Next step" })).toBeVisible();
  await expect(chart.getByRole("link", { name: "Open maintenance" })).toHaveAttribute("href", `/maintenance?case=${browser.url().split("/").pop()}`);
  await chart.getByText("Show all 6 recorded entries").click();
  await expect(chart.getByRole("table").getByRole("row")).toHaveCount(7);
  await expect(chart.getByRole("table")).toContainText("Issue reported to Urgency checked");
  // Who and when are read by position on a wide screen, so every step must start exactly under the names of its columns.
  const start = async (part: Locator) => (await part.boundingBox())!.x, names = chart.locator(".step-names > span");
  await expect(names).toHaveText(["What happened", "Who", "When"]);
  for (const [column, part] of [".step-what", ".step-who", ".step-when"].entries()) for (const step of await steps.all()) {
    expect(Math.abs(await start(step.locator(part)) - await start(names.nth(column))), part).toBeLessThanOrEqual(1);
  }
  await expect(steps.nth(1).locator(".step-who")).toHaveText("Safety rules");

  await browser.setViewportSize({ width: 375, height: 812 });
  await expect(chart.locator(".step-names")).toBeHidden();
  await expect(steps.nth(1).locator(".step-who")).toBeVisible();
  const next = (await chart.locator(".case-next").boundingBox())!, first = (await steps.first().boundingBox())!;
  expect(next.y + next.height).toBeLessThanOrEqual(first.y);
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("a case keeps its history and its safety notice when other records fail, and each place says what is missing", async ({ page: browser }) => {
  const failing = [/\/api\/v1\/residents\/.+\/context/, /\/api\/v1\/work-orders\//];
  for (const path of failing) await browser.route(path, (route) => route.fulfill({ status: 503, body: "Unavailable" }));
  const chart = await showCase(browser, 40), steps = chart.locator("ol > li"), records = browser.getByRole("region", { name: "Work order", exact: true });
  await expect(browser.getByRole("region", { name: "Safety guidance" })).toContainText("Contact your local emergency services now.");
  await expect(steps).toHaveCount(4);
  await expect(records.getByRole("alert")).toHaveText("The reports, resolution and feedback could not be loaded. Refresh the case to try again.");
  const connections = browser.getByRole("alert").filter({ hasText: "The connections of this case could not be loaded." });
  await expect(connections).toBeVisible();

  // The rest of the history that cannot be loaded says so beside its own button, and what is there stays.
  await browser.route(/\/timeline\?offset=25/, (route) => route.fulfill({ status: 503, body: "Unavailable" }));
  await chart.getByRole("button", { name: "Load more case history" }).click();
  await expect(chart.getByRole("alert")).toContainText("503");
  await expect(steps).toHaveCount(4);

  for (const path of failing) await browser.unroute(path);
  await browser.getByRole("button", { name: "Refresh case", exact: true }).click();
  await expect(browser.getByRole("region", { name: "Connected records", exact: true })).toBeVisible();
  for (const alert of [connections, chart.getByRole("alert"), records.getByRole("alert")]) await expect(alert).toHaveCount(0);
});

test("the link from a case opens that same case, not the one its workspace would pick", async ({ page: browser }) => {
  const read = async (path: string) => (await browser.request.get(`${api}/${path}`)).json();
  const [searching] = (await read("journeys?workflow=LEASING&state=ACTIVE")).items, [repairing] = (await read("journeys?workflow=MAINTENANCE&state=IN_PROGRESS")).items;
  const { subject } = await read(`journeys/${searching.id}`), history = browser.getByRole("region", { name: "Case history" });
  await browser.goto(`/journeys/${searching.id}`);
  await history.getByRole("link", { name: "Open leasing", exact: true }).click();
  const leasing = browser.getByRole("group", { name: "Selected customer details", exact: true });
  await expect(leasing).toBeFocused();
  await expect(leasing.getByRole("heading", { level: 2 })).toHaveText(subject.display_name);
  // Later reports about the same problem are linked to the case too. Its first one says what the case is about.
  const reports = (await read("maintenance-requests?limit=100")).items.filter((report: { journey_id: string }) => report.journey_id === repairing.id);
  const [first] = reports.map((report: { received_at: string }) => report.received_at).sort();
  await browser.goto(`/journeys/${repairing.id}`);
  await history.getByRole("link", { name: "Open maintenance", exact: true }).click();
  const maintenance = browser.getByRole("group", { name: "Selected maintenance details", exact: true });
  await expect(maintenance).toBeFocused();
  await expect(maintenance).toContainText(`Received ${easternTime(first)}`);
  await expect(maintenance.getByTestId("maintenance-current-state")).toHaveText("In progress");
});

test("a partly loaded history is not drawn as complete", async ({ page: browser }) => {
  const chart = await showCase(browser, 40);
  await expect(chart.getByRole("button", { name: "Load more case history" })).toBeVisible();
  await expect(chart.getByText("Show 7 of 42 recorded entries")).toBeVisible();
  // The later message is known, but the actions before it are not, so the line must stop short of it.
  const later = chart.locator(".step.unjoined");
  await expect(later).toHaveText(/It is still sparking/);
  await expect(later.locator(".step-line")).toHaveCount(0);
  const mark = (await later.locator(".step-node").boundingBox())!;
  const ends = await chart.locator(".step-line").evaluateAll((lines) => lines.map((line) => line.getBoundingClientRect().bottom));
  expect(ends.length).toBeGreaterThan(0);
  for (const end of ends) expect(end).toBeLessThan(mark.y);
  // Its mark is a plain dot. A broken ring would look as if something were still loading.
  expect(await later.locator(".step-node").evaluate((node) => [getComputedStyle(node).borderTopWidth, ...[...node.firstElementChild!.children].map((shape) => shape.tagName)])).toEqual(["0px", "circle"]);
  await expect(chart.getByText("Steps with a plain dot came later. The entries between them are not loaded yet.")).toBeVisible();
  await expect(chart.getByRole("heading", { name: "Next step" })).toBeVisible();
});
