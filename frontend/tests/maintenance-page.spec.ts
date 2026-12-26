import { expect, type APIRequestContext, type Page as BrowserPage } from "@playwright/test";
import type { MaintenanceRequest } from "../lib/maintenance-types";
import type { WorkOrderRecord } from "../lib/records";
import { finish, flooding, read, report, save as send, saves, test } from "./today-page";

/** Opens Maintenance and names its parts. */
async function openMaintenance(page: BrowserPage) {
  await page.goto("/maintenance", { waitUntil: "networkidle" });
  const form = page.getByRole("region", { name: "New report", exact: true }), list = page.getByRole("region", { name: "Latest reports", exact: true });
  const panel = page.getByRole("group", { name: "Selected maintenance details", exact: true });
  return { form, list, panel, field: form.getByRole("textbox"), save: form.getByRole("button", { name: "Save report and check urgency", exact: true }), rows: list.locator(".task"),
    room: (name: string) => page.getByRole("button", { name: new RegExp(`^${name}, \\d+ open$`) }), message: page.locator(".toast"), notice: panel.getByRole("region", { name: "Safety guidance", exact: true }),
    press: (name: string) => panel.getByRole("button", { name, exact: true }).click() };
}

/** The newest report with these words. The API does not sort them by date, and another test can have saved the same. */
const savedAs = async (request: APIRequestContext, message: string): Promise<MaintenanceRequest> => (await read(request, "maintenance-requests?limit=100")).items
  .filter((item: MaintenanceRequest) => item.message === message).sort((a: MaintenanceRequest, b: MaintenanceRequest) => Date.parse(b.received_at) - Date.parse(a.received_at))[0];

test("the rooms count the real open work, and a tapped room filters the reports and keeps typed words", async ({ page, request }) => {
  const reports: MaintenanceRequest[] = (await read(request, "maintenance-requests?limit=100")).items, orders: WorkOrderRecord[] = (await read(request, "work-orders?limit=100")).items;
  const open = orders.filter(({ status }) => !["RESOLVED", "CLOSED"].includes(status)), waiting = new Map(reports.filter((item) => !item.work_order_id).map((item) => [item.journey_id, item.location]));
  const places = [...open.map(({ location }) => location), ...waiting.values()], { list, rows, field, form, room } = await openMaintenance(page), sent = saves(page);
  await expect(page.locator(".repair-counts")).toHaveText(new RegExp(`^${open.length} open of ${orders.length} work orders, ${open.filter(({ priority }) => priority === "URGENT").length} urgent, `));
  await expect(page.getByRole("region", { name: "Apartment 201", exact: true })).toContainText("Illustration, not the real layout");
  await field.fill("The light flickers.");
  for (const [name, place] of [["Kitchen", "KITCHEN"], ["Bathroom", "BATHROOM"], ["Bedroom", "BEDROOM"], ["Living room", "LIVING_AREA"]]) {
    const count = places.filter((saved) => saved === place).length;
    await expect(room(name)).toHaveAccessibleName(`${name}, ${count} open`);
    await room(name).click();
    await expect(room(name)).toHaveAttribute("aria-pressed", "true");
    await expect(field).toHaveValue(`In the ${name.toLowerCase()}: The light flickers.`);
    await expect(form.getByRole("heading")).toHaveText(`New ${name.toLowerCase()} report`);
    await expect(list.getByRole("heading")).toHaveText(`${name} reports`);
    await expect(rows).toHaveCount(count);
    if (!count) await expect(list).toContainText("No open reports in this room.");
  }
  await room("Somewhere else").click();
  await expect(field).toHaveValue("The light flickers.");
  await expect(form).toContainText("such as the hallway or the whole apartment");
  await expect(rows).toHaveCount(places.filter((saved) => !["KITCHEN", "BATHROOM", "BEDROOM", "LIVING_AREA"].includes(saved)).length);
  await list.getByRole("button", { name: "Whole apartment", exact: true }).click();
  await expect(field).toHaveValue("The light flickers.");
  if (places.length > 8) await list.getByRole("button", { name: `Show all ${places.length}`, exact: true }).click();
  await expect(rows).toHaveCount(places.length);
  expect(sent).toEqual([]);
});

test("a saved report shows the room and the urgency that the API saved, also when another room was tapped", async ({ page, request }) => {
  const { form, field, save, room, message, panel, rows } = await openMaintenance(page), sent = saves(page), words = "In the bedroom: the socket by the kitchen wall is sparking.";
  await expect(form).toContainText("Urgent flags are saved here only. No responder or emergency service is contacted.");
  await room("Bedroom").click();
  await expect(field).toHaveValue("In the bedroom: ");
  await save.click();
  await expect(form.getByRole("alert")).toHaveText("Describe the problem first.");
  await expect(field).toBeFocused();
  expect(sent).toEqual([]);
  await field.fill(words);
  await expect(form).toContainText("More than one room is named. This will be saved for the kitchen.");
  await expect(form.getByRole("heading")).toHaveText("New kitchen report");
  await save.press("Enter");
  await expect(message).toContainText("Report saved: kitchen, emergency");
  await expect(form).toContainText("Report saved. Emergency. Reported electrical sparking.");
  // A screen reader says this at once.
  await expect(form.getByRole("alert")).toContainText("contact your local emergency services now");
  await expect(field).toHaveValue("");
  // The new report opens beside the list, but the keyboard stays with the form.
  await expect(panel.getByRole("heading", { level: 2 })).toHaveText("Electrical sparks, kitchen");
  expect(await form.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  const saved = await savedAs(request, words);
  expect([saved.location, saved.triage?.severity]).toEqual(["KITCHEN", "EMERGENCY"]);
  await message.getByRole("button", { name: "Open report", exact: true }).click();
  await expect(message).toHaveCount(0);
  await expect(panel).toBeFocused();
  await expect(rows.filter({ hasText: "Electrical sparks, kitchen" })).toHaveAttribute("aria-pressed", "true");
  await finish(request, saved.work_order_id);
});

test("emergencies come first with their notice above everything else, also once they are reviewed, and a review can be undone", async ({ page, request }) => {
  const { work_order_id: id } = await report(request, "The living room outlet is sparking."), { work_order_id: other } = await report(request, "The living room heating hums."), review = "Mark as reviewed";
  const { list, rows, panel, notice, message, press } = await openMaintenance(page), row = rows.filter({ hasText: "Electrical sparks, living room" }), button = panel.getByRole("button", { name: review, exact: true });
  await expect(rows.first().locator(".task-chip").first()).toHaveText("Emergency");
  const ranks = await rows.evaluateAll((all) => all.map((each) => ["EMERGENCY", "URGENT"].indexOf(each.querySelector<HTMLElement>("[data-urgency]")?.dataset.urgency ?? "") + 3).map((rank) => rank === 2 ? 9 : rank));
  expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  await row.click();
  await expect(panel).toBeFocused();
  const expectNoticeOnTop = async () => {
    await expect(notice).toContainText("Emergency. Reported electrical sparking.");
    await expect(notice).toContainText("If there is immediate danger, contact your local emergency services now. This demo has not contacted emergency services or a human responder.");
    expect(await notice.evaluate((element) => element === element.parentElement!.firstElementChild && element.getBoundingClientRect().top <= element.closest(".repair-panel")!.getBoundingClientRect().top + 1)).toBe(true);
  };
  await expectNoticeOnTop();
  await expect(panel.getByRole("button", { name: "Start work", exact: true })).toBeVisible();
  await expect(button).toHaveCount(0);
  await press("Start work");
  await press(review);
  await expect(message).toContainText("Electrical sparks case reviewed");
  await expect(panel).toContainText("A new report about this repair asks for another look.");
  await expect(row.locator(".task-chip").first()).toHaveText("Emergency");
  await expectNoticeOnTop();
  await message.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(message).toHaveCount(0);
  await expect(button).toBeVisible();
  expect((await read(request, `work-orders/${id}`)).work_order).toMatchObject({ status: "IN_PROGRESS", reviewed_at: null });
  await press("Close report");
  await expect(panel).toHaveCount(0);
  await expect(row).toBeFocused();
  await finish(request, id);
  await finish(request, other);
  await page.reload();
  await expect(list).toBeVisible();
  await expect(row).toHaveCount(0);
});

test("a report without a room waits for review, and gets its work order and its urgent flag in the panel", async ({ page, request }) => {
  const { form, field, save, room, message, panel, press, rows } = await openMaintenance(page), words = "The hallway ceiling has a crack.", another = "The living room heating hums.", row = rows.and(page.locator('[aria-pressed="true"]'));
  await field.fill(words);
  await room("Somewhere else").click();
  await expect(field).toHaveValue(words);
  await save.click();
  // Nobody has looked at it yet, so nothing may call it normal.
  await expect(message).toContainText("Report saved: no room, needs your review");
  await expect(form).toContainText("Needs review");
  await message.getByRole("button", { name: "Open report", exact: true }).click();
  await expect(panel.locator("blockquote")).toHaveText(words);
  await expect(panel.getByTestId("maintenance-severity")).toHaveText("Needs your review");
  await expect(panel.getByRole("region", { name: "Urgency check", exact: true })).toContainText("The room or the kind of repair is not clear.");
  await expect(row).toContainText("Needs review");
  await press("Create work order");
  await expect(panel.getByRole("alert")).toHaveText("Write the reason first.");
  await panel.getByLabel("Why is a new work order needed?", { exact: true }).fill("Nobody has looked at the crack.");
  // Another report is saved before this is finished. The words here are not lost.
  await field.fill(another);
  await save.click();
  await expect(message).toContainText("Report saved: living room, normal urgency");
  await expect(rows.filter({ hasText: "HVAC, living room" })).toBeVisible();
  await press("Create work order");
  await expect(message).toContainText("Work order created: Repair needed");
  await expect(panel.getByTestId("maintenance-order-status")).toHaveText("Open");
  await panel.getByLabel("Why does this need urgent review?", { exact: true }).fill("Plaster is falling down.");
  await press("Flag for urgent review");
  await expect(message).toContainText("Flagged for urgent review: Repair needed");
  await expect(panel.locator(".maintenance-escalation")).toContainText("Plaster is falling down.");
  await expect(row.locator(".task-chip")).toHaveText(["Urgent", "Work order open"]);
  await expect(panel.getByRole("button", { name: "Flag for urgent review", exact: true })).toHaveCount(0);
  for (const saved of [words, another]) await finish(request, (await savedAs(request, saved)).work_order_id);
});

test("the floor plan and the report follow the chosen resident, and a report that was not saved keeps its words", async ({ page, request }) => {
  const { items: homes } = await read(request, "apartments?limit=100"), second = homes.find((home: { unit_label: string }) => home.unit_label !== "201"), words = "The bedroom socket is loose.";
  await page.route(/\/api\/v1\/customers\?/, async (route) => {
    const response = await route.fetch(), list = await response.json();
    list.items.push({ ...list.items[0], id: "second", display_name: "Demo resident 002", apartment_id: second.id }, { ...list.items[0], id: "roommate", display_name: "Demo resident 003" });
    await route.fulfill({ response, json: list });
  });
  // Two people in one apartment have reported the same problem.
  await page.route(/\/api\/v1\/maintenance-requests\?/, async (route) => {
    const response = await route.fetch(), list = await response.json();
    list.items.push({ ...list.items[0], id: "same-problem", resident_id: "roommate", received_at: "2026-11-02T12:00:00Z" });
    await route.fulfill({ response, json: list });
  });
  const answers = [() => ({ status: 409, json: { detail: "Case changed." } }), undefined];
  await page.route("**/api/v1/events", (route) => { const answer = answers.shift(); return answer ? route.fulfill(answer()) : route.abort("connectionreset"); });
  const { form, field, save, room, list, panel, message } = await openMaintenance(page), sent = saves(page), resident = page.getByRole("combobox", { name: "Resident", exact: true });
  await field.fill(words);
  await form.getByRole("button", { name: "Choose another resident", exact: true }).click();
  await expect(resident).toBeFocused();
  await resident.selectOption("second");
  await expect(page.getByRole("region", { name: `Apartment ${second.unit_label}`, exact: true })).toBeVisible();
  await expect(room("Bathroom")).toHaveAccessibleName("Bathroom, 0 open");
  await expect(form.getByLabel("Describe it in Demo resident 002's words", { exact: true })).toHaveValue(words);
  // Work in the other apartment does not hide.
  await expect(list.getByRole("button", { name: "All apartments", exact: true })).toHaveAttribute("aria-pressed", "true");
  await list.getByRole("button", { name: "Whole apartment", exact: true }).click();
  await expect(list).toContainText("No open reports in this apartment.");
  await page.getByRole("button", { name: /^Routine sink example/ }).click();
  await expect(message).toContainText("Your own words were kept.");
  await save.click();
  await expect(form.getByRole("alert")).toHaveText("Case changed.");
  // The message from before says nothing about this save.
  await expect(message).toHaveCount(0);
  await expect(field).toHaveValue(words);
  await save.click();
  await expect(form.getByRole("alert")).toContainText("could not confirm that this was saved");
  // The same words have to be sent again to find out, so until then nothing changes them.
  await expect(field).not.toBeEditable();
  await room("Kitchen").click();
  await expect(field).toHaveValue(words);
  await expect(resident).toBeDisabled();
  expect(sent).toMatchObject(Array(2).fill({ workflow: "MAINTENANCE", customer: { kind: "RESIDENT", id: "second" }, apartment_id: second.id, message: words }));
  const roommate = page.getByRole("table", { name: "Maintenance reports", exact: true }).getByRole("button", { name: "Demo resident 003", exact: true });
  await roommate.click();
  await expect(panel).toContainText("Demo resident 003, apartment 201");
  await panel.getByRole("button", { name: "Close report", exact: true }).click();
  await expect(roommate).toBeFocused();
});

test("a step that was not confirmed keeps its report open, and closing that report says so", async ({ page, request }) => {
  const { work_order_id: id } = await report(request, "The living room heating hums."), words = "The kitchen heating hums.";
  const { field, save, rows, panel, message, press } = await openMaintenance(page), title = panel.getByRole("heading", { level: 2 }), warning = panel.getByRole("alert"), open = message.getByRole("button", { name: "Open report", exact: true });
  await page.route("**/commands", (route) => route.abort("connectionreset"));
  await rows.filter({ hasText: "HVAC, living room" }).click();
  await press("Start work");
  await expect(warning).toContainText("could not confirm that this was saved");
  // A new report would normally open now.
  await field.fill(words);
  await save.click();
  await expect(message).toContainText("Report saved: kitchen, normal urgency");
  await expect(rows.filter({ hasText: "HVAC, kitchen" })).toBeVisible();
  await expect(title).toHaveText("HVAC, living room");
  await expect(warning).toContainText("could not confirm that this was saved");
  await open.click();
  await expect(title).toHaveText("HVAC, kitchen");
  await expect(message).toContainText("HVAC, living room: We could not confirm the last step. Open the report to see what was saved.");
  await open.click();
  await expect(title).toHaveText("HVAC, living room");
  await expect(panel.getByRole("button", { name: "Start work", exact: true })).toBeEnabled();
  for (const order of [id, (await savedAs(request, words)).work_order_id]) await finish(request, order);
});

test("the page tells what was really saved, also when the list cannot be read or someone else was faster", async ({ page, request }) => {
  const { field, save, panel, message, press } = await openMaintenance(page), words = "The hallway door squeaks.", open = message.getByRole("button", { name: "Open report", exact: true });
  await page.route(/\/api\/v1\/maintenance-requests\?/, (route) => route.abort());
  await field.fill(words);
  await save.click();
  await expect(page.getByRole("alert").filter({ hasText: "Maintenance records could not be loaded." })).toBeVisible();
  await open.click();
  await expect(message).toContainText("Report saved: no room, needs your review");
  await page.unroute(/\/api\/v1\/maintenance-requests\?/);
  await open.click();
  await expect(panel).toBeFocused();
  await expect(panel.locator("blockquote")).toHaveText(words);
  const saved = await savedAs(request, words), { journey } = await read(request, `journeys/${saved.journey_id}`);
  await send(request, `maintenance-requests/${saved.id}/work-order`, { expected_journey_version: journey.version, reason: "The hinge is worn." });
  await panel.getByLabel("Why is a new work order needed?", { exact: true }).fill("The door is loud.");
  await press("Create work order");
  await expect(message).toContainText("Repair needed: This report already had a work order, so your reason was not saved.");
  await finish(request, (await savedAs(request, words)).work_order_id);
});

test("no emergency is left out without a word, and showing all reports keeps the keyboard", async ({ page }) => {
  // Ten emergencies in the living room, and after them more reports than either list shows at first.
  await page.route(/\/api\/v1\/maintenance-requests\?/, async (route) => {
    const response = await route.fetch(), list = await response.json();
    const items = Array.from({ length: 120 }, (_, index) => ({ ...list.items[0], id: `report-${index}`, journey_id: `case-${index}`, work_order_id: null, outcome: "NEEDS_REVIEW", category: "OTHER",
      ...(index < 10 ? { urgency: "URGENT", location: "LIVING_AREA", triage: flooding } : { urgency: "REVIEW", location: "UNKNOWN", triage: null }) }));
    await route.fulfill({ response, json: { ...list, items, total: items.length } });
  });
  const { list, rows, room } = await openMaintenance(page), emergencies = rows.filter({ hasText: "Emergency" }), note = "10 open emergencies are not in this list.";
  const cases = await rows.count();
  await expect(emergencies).toHaveCount(10);
  await expect(list).not.toContainText(note);
  await list.getByRole("button", { name: /^Show all \d+$/ }).press("Enter");
  await expect(rows.nth(cases)).toBeFocused();
  await room("Kitchen").click();
  await expect(emergencies).toHaveCount(0);
  await expect(list).toContainText(note);
  await list.getByRole("button", { name: "Show all open reports", exact: true }).click();
  await expect(emergencies).toHaveCount(10);
  await expect(list).toBeFocused();
  await page.getByRole("button", { name: "Show all 120 reports", exact: true }).press("Enter");
  await expect(page.getByRole("table", { name: "Maintenance reports", exact: true }).locator("tbody tr").nth(100).getByRole("button")).toBeFocused();
});
