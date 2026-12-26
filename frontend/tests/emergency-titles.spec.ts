import { expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { caseEntries } from "../lib/case-history";
import { caseIssue, casesIn } from "../lib/case-list";
import { safetyNotice } from "../lib/case-status";
import { aboutStop, lineTitle, stopsOn, type Connections, type ContextNode } from "../lib/connections";
import { dangerIn, emergencyNotice } from "../lib/emergency";
import type { JourneyAudit, JourneyDetailData } from "../lib/journey-api";
import type { MaintenanceRequest } from "../lib/maintenance-types";
import type { JourneyRecord, Page, WorkOrderRecord } from "../lib/records";
import { repairTitle } from "../lib/repairs";
import { answerWith, checksInApi, finish, openRecords, openToday, quiet, report, test } from "./today-page";

const gas = "IMMEDIATE_GAS", sparks = "IMMEDIATE_ELECTRICAL", smoke = "IMMEDIATE_FIRE_SMOKE", water = "IMMEDIATE_FLOODING";
const found = (reason: string, ...matched_rule_ids: string[]) => ({ severity: "EMERGENCY", reason, matched_rule_ids, safety_guidance: "Leave the building.", category: "ELECTRICAL", location: "KITCHEN" });

test("whatever the kind of repair, an emergency is named after every danger that the API found", () => {
  const titles: [message: string, title: string][] = [["I smell gas in the kitchen.", "Gas leak, kitchen"], ["There is a gas leak by the bathroom heater.", "Gas leak, bathroom"], ["A gas odor near the bedroom outlet.", "Gas leak, bedroom"],
    ["There is a fire in the kitchen.", "Fire or smoke, kitchen"], ["Smoke comes from the bedroom heating.", "Fire or smoke, bedroom"], ["The bathroom outlet is sparking.", "Electrical sparks, bathroom"],
    ["Water is pouring continuously from the kitchen ceiling.", "Flooding, kitchen"], ["A burst pipe in the bathroom.", "Flooding, bathroom"], ["The whole apartment is flooded.", "Flooding"],
    ["The kitchen socket sparks and there is smoke.", "Fire or smoke and electrical sparks, kitchen"], ["Sparks, smoke, a gas smell and flooding in the bedroom.", "Fire or smoke, gas leak, electrical sparks and flooding, bedroom"],
    ["The kitchen smells of gas.", "Gas leak, kitchen"], ["The kitchen outlet is smoking.", "Fire or smoke, kitchen"], ["Carbon monoxide comes from the bedroom heater.", "Carbon monoxide, bedroom"],
    ["I got an electric shock from the kitchen outlet.", "Electric shock, kitchen"], ["The smoke alarm is going off in the bedroom.", "Alarm going off, bedroom"],
    // The check cannot tell what these are, so they count as a danger.
    ["Something smells strange in the kitchen.", "Possible danger, kitchen"], ["The bedroom wall feels hot.", "Possible danger, bedroom"], ["Please come, it is really bad.", "Possible danger"]];
  const checks = checksInApi(titles.map(([message]) => message));
  expect(checks.map(({ severity }) => severity)).toEqual(titles.map(() => "EMERGENCY"));
  expect(checks.map((check) => repairTitle(check.category, check.location, dangerIn([check])))).toEqual(titles.map(([, title]) => title));
  // What is only urgent keeps the name of its repair.
  expect(checksInApi(["The kitchen smoke alarm is not working.", "No smoke, but the bedroom heating is broken.", "The sink drips."]).map((check) => dangerIn([check]))).toEqual([undefined, undefined, undefined]);
  // A new rule in the API needs a name here. Until it has one, its reason says what it found.
  const rules = [...new Set(readFileSync(path.resolve("../backend/app/services/danger_words.py"), "utf8").match(/IMMEDIATE_\w+/g))];
  expect(rules.map((rule) => dangerIn([found("Without a name.", rule)]))).toEqual(["Fire or smoke", "Gas leak", "Carbon monoxide", "Electrical sparks", "Electric shock", "Flooding", "Alarm going off", "Possible danger"]);
  expect(dangerIn([found("Reported carbon monoxide alarm. Reported dizziness.", "IMMEDIATE_LATER_RULE")])).toBe("Carbon monoxide alarm");
  expect([dangerIn([]), dangerIn([null, undefined]), dangerIn([{ severity: "EMERGENCY" }]), emergencyNotice([null, { severity: "HIGH", reason: "No heat." }])]).toEqual([undefined, undefined, undefined, undefined]);
});

test("a later report adds its danger to the title and its reason to the notice, each once", () => {
  const first = found("Reported electrical sparking.", sparks), routine = { ...found("Routine repair classification.", "ROUTINE_REPAIR"), severity: "NORMAL", safety_guidance: null };
  const later = found("Reported fire or smoke. Reported electrical sparking.", smoke, sparks), reasons = "Emergency. Reported electrical sparking. Reported fire or smoke.";
  expect([dangerIn([routine, first, later]), dangerIn([later, first])]).toEqual(["Fire or smoke and electrical sparks", "Fire or smoke and electrical sparks"]);
  expect(emergencyNotice([routine, first, later])).toEqual({ heading: reasons, guidance: "Leave the building." });

  // The full case page knows the reports from the work order, and from the history until there is one. An entry about a raised urgency has no rules and no guidance.
  const event = (kind: string, result_json: Record<string, unknown>, to_state: string | null = null) => ({ id: `${kind}-${to_state}`, sequence: 1, kind, actor_kind: "POLICY", from_state: null, to_state, occurred_at: "2026-12-23T14:00:00Z", result_json }) as JourneyAudit;
  const order = { id: "order", journey_id: "case", apartment_id: "home", category: "ELECTRICAL", location: "KITCHEN", status: "OPEN", priority: "URGENT" } as WorkOrderRecord;
  const detail = { journey: { id: "case", workflow: "MAINTENANCE", state: "ESCALATED" }, subject: { kind: "RESIDENT" }, offers: [], work_order: order } as unknown as JourneyDetailData;
  const events = [event("URGENCY_CLASSIFIED", first), event("STATE_TRANSITION", {}, "WORK_ORDER_CREATED"), event("SAFETY_SEVERITY_RAISED", { severity: "EMERGENCY", reason: "Reported electrical sparking.", work_order_id: "order" })];
  const reports = { requests: { items: [{ triage: later }, { triage: null }, { triage: first }] } };
  expect([caseIssue(detail, events), caseIssue(detail, events, reports), caseIssue(detail, [])]).toEqual(["Electrical sparks, kitchen", "Fire or smoke and electrical sparks, kitchen", "Electrical, kitchen"]);
  expect([safetyNotice(detail, events), safetyNotice(detail, events, reports)?.heading]).toEqual([{ heading: "Emergency. Reported electrical sparking.", guidance: "Leave the building." }, "Emergency. Reported fire or smoke. Reported electrical sparking."]);
  // The history says what was known when the work order was made.
  const page = <T,>(items: T[]): Page<T> => ({ items, total: items.length, limit: 25, offset: 0, has_more: false });
  expect(caseEntries({ interactions: page([]), events: page([...events, event("URGENCY_CLASSIFIED", later)]) }, detail, () => undefined).find(({ title }) => title === "Work order created")?.detail).toBe("Electrical sparks, kitchen");

  // The connections of an apartment leave out its older reports, so there the page says what it knows about its own case.
  const node = (id: string, kind: string, fields: ContextNode["fields"]) => ({ id, kind, label: "OPEN", version: 1, fields }) as ContextNode;
  const context = { roots: ["case"], nodes: [node("case", "Journey", { workflow: "MAINTENANCE", state: "ESCALATED", created_at: "2026-12-23T14:00:00Z" }), node("order", "WorkOrder", { ...order }), node("report", "MaintenanceRequest", { work_order_id: "order", category: "ELECTRICAL", location: "KITCHEN", outcome: "NEW_ORDER", triage: later })],
    edges: [{ source: "case", target: "order", kind: "HAS_WORK_ORDER" }, { source: "order", target: "report", kind: "HAS_WORK_ORDER" }] } as unknown as Connections;
  const said = (known: Connections) => stopsOn(known, "case", 0).map((stop) => aboutStop(stop, known.nodes[0], known, 0).split(".")[0]), without = { ...context, nodes: context.nodes.slice(0, 2) };
  expect([said(context), said({ ...without, issue: "Gas leak, kitchen" }), said(without)]).toEqual([["Fire or smoke and electrical sparks, kitchen"], ["Gas leak, kitchen"], ["Electrical, kitchen"]]);
  expect(stopsOn(context, "order", 0).map(({ relation, name, detail }) => [relation, name, detail])).toEqual([["Maintenance case", "Fire or smoke and electrical sparks, kitchen", "Urgent review"], ["Reported issue", "Fire or smoke and electrical sparks, kitchen", undefined]]);
  expect([context, { ...without, issue: "Gas leak, kitchen" }, without].map((known) => lineTitle(known.nodes[0], known, 0))).toEqual(["Fire or smoke and electrical sparks, kitchen (urgent review)", "Gas leak, kitchen (urgent review)", "Maintenance case, urgent review"]);
  expect(aboutStop(stopsOn(context, "order", 0)[0], context.nodes[1], context, 0)).toMatch(/^Urgent review\. Opened on Dec\s23/);
  // A search for the kind of repair still finds the case.
  const list = casesIn({ journeys: page([detail.journey as JourneyRecord]), prospects: page([]), offers: new Map(), repairs: { residents: page([]), apartments: page([]), orders: page([order]),
    requests: page([{ id: "report", journey_id: "case", received_at: "2026-12-23T14:00:00Z", triage: found("Reported uncontrolled water or flooding.", water) } as unknown as MaintenanceRequest]) } }, 0);
  expect(list.map(({ issue, repair }) => [issue, repair])).toEqual([["Flooding, kitchen", "Electrical, kitchen"]]);
  expect(dangerIn([found("Reported gas leak or odor.", gas), found("Reported uncontrolled water or flooding.", water)])).toBe("Gas leak and flooding");
});

test("Today, Maintenance, Customer cases, the full case and Connections all name the danger", async ({ page, request }) => {
  test.setTimeout(60000);
  const saved: { title: string; id: string; order: string | null }[] = [];
  for (const [title, ...messages] of [["Gas leak, kitchen", "I smell gas in the kitchen."], ["Fire or smoke, bathroom", "There is smoke in the bathroom."], ["Flooding, bathroom", "Another bathroom ceiling is flooding."],
    ["Fire or smoke and electrical sparks, bedroom", "The bedroom outlet is sparking.", "There is smoke from the bedroom outlet."]]) {
    const made = []; for (const message of messages) made.push(await report(request, message));
    expect(new Set(made.map(({ journey_id }) => journey_id)).size).toBe(1);
    saved.push({ title, id: made[0].journey_id, order: made[0].work_order_id });
  }
  const { row, panel } = await openToday(page), { rows: orders } = await openRecords(page, "Work orders");
  for (const { title, id } of saved) {
    await expect(row(title).locator(".task-chip")).toHaveText("Emergency");
    await row(title).click();
    await expect(panel.getByRole("heading", { level: 2 })).toHaveText(title);
    await expect(panel.getByRole("link", { name: "View full case", exact: true })).toHaveAttribute("href", `/journeys/${id}`);
    await expect(panel.getByRole("region", { name: "Safety guidance", exact: true })).toContainText("contact your local emergency services now");
    await expect(orders.filter({ hasText: title }).filter({ hasText: "Emergency" })).not.toHaveCount(0);
  }
  await page.getByRole("group", { name: "Record type", exact: true }).getByRole("button", { name: "Customer cases", exact: true }).click();
  await expect(page.getByRole("table", { name: "Customer cases", exact: true }).locator("tbody tr").first()).toContainText("Emergency");
  await page.goto(`/maintenance?case=${saved[2].id}`);
  await expect(page.getByRole("group", { name: "Selected maintenance details", exact: true }).getByRole("heading", { level: 2 })).toHaveText("Flooding, bathroom");
  const latest = page.getByRole("region", { name: "Latest reports", exact: true }).locator(".task"), reports = page.getByRole("table", { name: "Maintenance reports", exact: true }).locator("tbody tr");
  for (const { title } of saved) for (const list of [latest, reports]) await expect(list.filter({ hasText: title }).first()).toContainText("Emergency");
  const find = page.getByRole("textbox", { name: "Search maintenance reports", exact: true });
  await find.fill("emergency");
  for (const { title } of saved) await expect(reports.filter({ hasText: title })).not.toHaveCount(0);
  await find.fill("water leak, bathroom");
  await expect(reports.filter({ hasText: "Flooding, bathroom" })).not.toHaveCount(0);

  await page.goto("/journeys");
  const needs = page.getByRole("region", { name: "Needs you", exact: true }).locator(".board-button"), search = page.getByRole("textbox", { name: "Search customers or status", exact: true });
  for (const { title } of saved) {
    const card = needs.filter({ hasText: title }).first();
    await expect(card.locator("strong")).toHaveText(title);
    await expect(card).toContainText("Emergency");
  }
  await search.fill("water leak");
  await expect(needs.filter({ hasText: "Flooding, bathroom" })).not.toHaveCount(0);
  await search.fill("emergency");
  await expect(needs.filter({ hasNotText: "Emergency" })).toHaveCount(0);
  for (const { title } of saved) await expect(needs.filter({ hasText: title })).not.toHaveCount(0);
  // The table below says it too, and finds it.
  const table = page.getByRole("table", { name: "Customer cases", exact: true }).locator("tbody tr");
  await expect(table.first()).toContainText("Emergency");
  await page.getByRole("textbox", { name: "Search cases on this page", exact: true }).fill("gas leak");
  await expect(table.first()).toContainText("Emergency");
  for (const { title, id } of saved) {
    await page.goto(`/journeys/${id}`);
    await expect(page.getByRole("region", { name: "Summary", exact: true })).toContainText(`Maintenance case: ${title}`);
    await expect(page.getByRole("region", { name: "Work order", exact: true })).toContainText(title);
  }
  await page.goto("/context");
  for (const { title, id } of saved) {
    const cases = page.getByLabel("Choose a case", { exact: true });
    await cases.selectOption(id);
    await expect(cases.locator("option:checked")).toHaveText(new RegExp(`: ${title} \\(emergency, `));
    await expect(page.getByRole("region", { name: "Connected records", exact: true }).getByRole("heading", { level: 2 })).toHaveText(`${title} (urgent review)`);
    await expect(page.getByRole("region", { name: "This case", exact: true })).toContainText(title);
    await expect(page.getByRole("region", { name: "Safety guidance", exact: true })).toContainText("contact your local emergency services now");
    await page.locator(".line-stop").filter({ hasText: "Work order" }).click();
    await expect(page.getByRole("region", { name: "Selected record", exact: true })).toContainText(`${title}. A work order exists`);
  }
  for (const { order } of saved) await finish(request, order);
  // A finished repair is no emergency any more.
  await page.getByRole("button", { name: "Refresh connections", exact: true }).click();
  await expect(page.getByRole("region", { name: "Safety guidance", exact: true })).toHaveCount(0);
});

test("AI activity labels what the AI did with an emergency report, also once the repair is finished", async ({ page, request }) => {
  const emergency = await report(request, "I smell gas in the bedroom."), usual = await report(request, "The kitchen sink drips a little.");
  const row = (id: string) => page.locator(`[data-run="${id}"]`), details = page.getByRole("region", { name: "Saved AI action", exact: true });
  const table = page.getByRole("table", { name: "AI actions", exact: true }).locator("tbody tr"), find = page.getByRole("textbox", { name: "Search this page", exact: true });
  await page.goto("/activity", { waitUntil: "networkidle" });
  // The newest is the first.
  await expect(row(usual.run_id)).not.toContainText("Emergency");
  await expect(row(emergency.run_id)).toContainText("Emergency Done");
  await expect(page.getByRole("button", { name: /^Action 2, .+, emergency$/ })).toBeVisible();
  await row(emergency.run_id).click();
  await expect(details.locator(".card-head")).toContainText(/Emergency\s*Done/);
  await row(usual.run_id).click();
  await expect(details.locator(".card-head")).toContainText("Done");
  await expect(details.locator(".card-head")).not.toContainText("Emergency");
  await expect(table.nth(1)).toContainText(/Emergency\s*Done/);
  await expect(table.first()).not.toContainText("Emergency");
  await find.fill("emergency");
  await expect(table.first()).toContainText("Emergency");
  await expect(table.filter({ hasNotText: "Emergency" })).toHaveCount(0);

  // The label is about the report, and not about its case.
  await quiet(page);
  for (const { work_order_id: id } of [emergency, usual]) await finish(request, id);
  await page.reload();
  await expect(row(emergency.run_id)).toContainText("Emergency Done");
  // Without the reports the page says that labels are missing.
  await page.route("**/api/v1/maintenance-requests?*", (route) => route.fulfill({ status: 503, body: "Unavailable" }));
  await page.reload();
  await expect(row(emergency.run_id)).toContainText("Done");
  for (const part of ["Summary", "All actions"]) await expect(page.getByRole("region", { name: part, exact: true }).getByRole("alert")).toHaveText("The maintenance reports could not be loaded, so an emergency may have no label.");
});

test("with more reports than a page reads, it says that an emergency may have no label", async ({ page }) => {
  const note = page.getByRole("alert").filter({ hasText: "Only the first 1,000 maintenance reports are read here, so an emergency may be missing or have no label." });
  await answerWith<MaintenanceRequest>(page, /\/api\/v1\/maintenance-requests\?/, ([saved]) => Array.from({ length: 1100 }, (_, index) => ({ ...saved, id: `report-${index}`, journey_id: `case-${index}` })));
  for (const path of ["/", "/journeys", "/context", "/activity"]) {
    await page.goto(path);
    await expect(note.first(), path).toBeVisible();
    // The cases themselves were all read.
    await expect(page.getByText(/1,000 cases/), path).toHaveCount(0);
  }
});
