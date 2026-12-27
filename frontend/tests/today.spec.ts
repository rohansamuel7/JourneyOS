import { expect, type APIRequestContext } from "@playwright/test";
import { easternDay } from "../lib/format";
import { counted } from "../lib/today";
import { finish, moveAcceptance, openToday, quiet, read, report, save, saves, setRent, test } from "./today-page";

test("the headline, the list, the lit windows and the menu agree, under today's date and the page's own controls", async ({ page, request }) => {
  await report(request, "The living room heating is not working.");
  await report(request, "The wardrobe door sticks.");
  const { sky, rows } = await openToday(page), count = await rows.count();
  expect(count).toBeGreaterThanOrEqual(2);
  await expect(sky.getByRole("heading", { level: 1 })).toHaveText(`${counted(count)} things need you today.`);
  await expect(page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Today", exact: true })).toHaveAccessibleDescription(`${count} cases need you`);
  await expect(sky.getByText(easternDay(Date.now()), { exact: true })).toBeVisible();
  // There is only one property, so its name is plain text and only the period can be chosen.
  await expect(sky.getByText("Juniper Court", { exact: true })).toBeVisible();
  await expect(sky.getByRole("combobox")).toHaveCount(1);
  await expect(sky.getByRole("combobox", { name: "Reporting period", exact: true })).toBeVisible();
  await expect(sky.getByRole("button", { name: "Refresh data", exact: true })).toBeVisible();
  // Five real homes have numbers, and the other windows are only drawn. The one resident lives in 201.
  await expect(sky.locator(".window")).toHaveCount(12);
  expect((await sky.locator(".window").allInnerTexts()).filter(Boolean).sort()).toEqual((await read(request, "apartments")).items.map((home: { unit_label: string }) => home.unit_label).sort());
  const inside = await rows.filter({ hasText: "apartment 201" }).count();
  await expect(sky.getByRole("button", { name: `Apartment 201, ${inside} cases need you`, exact: true })).toHaveText("201");
});

test("a window, a row and a filter each choose the case beside the list, and nothing is saved by looking", async ({ page }) => {
  const { sky, list, rows, row, panel } = await openToday(page), sent = saves(page), title = panel.getByRole("heading", { level: 2 });
  await expect(rows.first()).toHaveAttribute("aria-pressed", "true");
  await row("Report ready for a work order").click();
  await expect(title).toHaveText("Report ready for a work order");
  await expect(panel).toBeFocused();
  await expect(panel.getByRole("blockquote")).toHaveText("The wardrobe door sticks.");
  await expect(list.locator('.task[aria-pressed="true"]')).toHaveCount(1);
  await list.getByRole("button", { name: "Leasing", exact: true }).click();
  await expect(rows.locator('[data-kind="MAINTENANCE"]')).toHaveCount(0);
  // A window can belong to a case that the filter hides, so choosing one shows every case again.
  await sky.getByRole("button", { name: /^Apartment 201/ }).click();
  await expect(list.getByRole("button", { name: "All", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(title).toHaveText((await rows.filter({ hasText: "apartment 201" }).first().locator("strong").innerText()).trim());
  await list.getByRole("button", { name: "Maintenance", exact: true }).click();
  await expect(rows.locator('[data-kind="LEASING"]')).toHaveCount(0);
  expect(await rows.count()).toBeGreaterThan(0);
  expect(sent).toEqual([]);
});

test("an emergency comes before everything else, with its label in the list and the safety notice on top of its details", async ({ page, request }) => {
  await report(request, "The living room outlet is sparking.");
  const { rows, row, panel } = await openToday(page);
  await expect(row("Electrical sparks, living room").locator(".task-chip")).toHaveText("Emergency");
  const labels = await rows.evaluateAll((items) => items.map((item) => item.querySelector(".task-chip")?.textContent ?? ""));
  expect(labels.lastIndexOf("Emergency")).toBe(labels.filter((label) => label === "Emergency").length - 1);
  await row("Electrical sparks, living room").click();
  const notice = panel.getByRole("region", { name: "Safety guidance", exact: true });
  await expect(notice).toContainText("Emergency. Reported electrical sparking.");
  await expect(notice).toContainText("contact your local emergency services now");
  expect(await notice.evaluate((element) => element === element.parentElement!.firstElementChild)).toBe(true);
});

test("a repair is started and finished beside the list, and the note is asked for first", async ({ page, request }) => {
  const { work_order_id: id } = await report(request, "The living room heating has stopped working."), title = "HVAC issue, living room";
  const { rows, row, panel, message, press } = await openToday(page), sent = saves(page), before = await rows.count();
  await row(title).click();
  // The second press of a double click must not reach the next step, which appears in the same place.
  await panel.getByRole("button", { name: "Start work", exact: true }).dblclick();
  await expect(message).toContainText(`Work started: ${title}`);
  const note = panel.getByLabel("What was repaired?", { exact: true });
  await press("Finish the repair");
  await expect(note).toBeFocused();
  await expect(panel.getByRole("alert")).toHaveCount(0);
  // Going back to the review saves nothing, and keeps what was written.
  await note.fill("Bled the radiator.");
  await press("Back");
  await expect(panel.getByRole("button", { name: "Mark as reviewed", exact: true })).toBeVisible();
  await press("Finish the repair");
  await expect(note).toHaveValue("Bled the radiator.");
  await note.clear();
  await press("Mark resolved");
  await expect(panel.getByRole("alert")).toHaveText("Describe the repair first.");
  await expect(note).toBeFocused();
  expect(sent.map(({ command }) => command)).toEqual([{ type: "START_WORK" }]);
  await note.fill("Bled the radiator and tested the thermostat.");
  await press("Mark resolved");
  await expect(message).toContainText(`Repair resolved: ${title}`);
  await expect(rows).toHaveCount(before - 1);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(new RegExp(`^${counted(before - 1)} `));
  await expect(panel).toBeFocused();
  await message.getByRole("button", { name: "Got it", exact: true }).click();
  await expect(message).toHaveCount(0);
  await expect(panel).toBeFocused();
  expect(await read(request, `work-orders/${id}`)).toMatchObject({ work_order: { status: "RESOLVED" }, resolution_details: "Bled the radiator and tested the thermostat." });
});

test("a key that is pressed again or held down saves only the step it was meant for", async ({ page, request }) => {
  const { work_order_id: id } = await report(request, "There is a gas smell in the bathroom."), { row, panel, message } = await openToday(page), sent = saves(page);
  await row("Gas leak, bathroom").click();
  await panel.getByRole("button", { name: "Start work", exact: true }).press("Enter");
  await expect(message).toContainText("Work started: Gas leak, bathroom");
  const review = panel.getByRole("button", { name: "Mark as reviewed", exact: true });
  await expect(review).toBeVisible();
  await expect(review).not.toHaveAttribute("aria-disabled");
  for (let again = 0; again < 4; again += 1) await page.keyboard.press("Enter");
  await quiet(page);
  await expect(panel).toBeFocused();
  await expect(review).toBeVisible();
  expect(sent.map(({ command }) => command)).toEqual([{ type: "START_WORK" }]);
  await finish(request, id);
});

test("a report without a work order gets one beside the list, with the reason that was written", async ({ page, request }) => {
  const { journey_id: id } = await report(request, "The coat hook came loose."), { rows, row, panel, message, press } = await openToday(page), sent = saves(page), before = await rows.count();
  await row("Report ready for a work order").click();
  await expect(panel.getByRole("blockquote")).toHaveText("The coat hook came loose.");
  await press("Create work order");
  await expect(panel.getByRole("alert")).toHaveText("Write the reason first.");
  expect(sent).toEqual([]);
  await panel.getByLabel("Why is a new work order needed?", { exact: true }).fill("Nobody has looked at it.");
  await press("Create work order");
  await expect(message).toContainText("Work order created: Repair needed");
  await expect(rows).toHaveCount(before - 1);
  expect(sent).toMatchObject([{ reason: "Nobody has looked at it." }]);
  expect((await read(request, `journeys/${id}`)).journey.state).toBe("WORK_ORDER_CREATED");
});

test("on a phone the next case comes into view once one is finished", async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 375, height: 812 });
  for (const message of ["The cellar shelf wobbles.", "The attic window squeaks."]) await report(request, message);
  const { rows, row, panel, message, press } = await openToday(page), before = await rows.count(), top = async () => Math.round((await panel.boundingBox())!.y);
  await row("Report ready for a work order").click();
  await panel.getByLabel("Why is a new work order needed?", { exact: true }).fill("Nobody has looked at it.");
  // With the button at the top of the window, the panel starts far above it.
  await panel.getByRole("button", { name: "Create work order", exact: true }).evaluate((button) => button.scrollIntoView({ block: "start" }));
  await press("Create work order");
  await expect(message).toContainText("Work order created");
  await expect(rows).toHaveCount(before - 1);
  await expect(panel).toBeFocused();
  await expect.poll(top).toBeGreaterThanOrEqual(0);
  await expect(panel.getByRole("heading", { level: 2 })).toBeInViewport();
});

/** A customer who waits for an offer. One that is still open is declined first. */
async function waiting(request: APIRequestContext): Promise<{ id: string; name: string }> {
  const { items } = await read(request, "journeys?workflow=LEASING"), offered = items.find(({ state }: { state: string }) => state === "ALTERNATIVE_OFFERED");
  const { id } = offered ?? items.find(({ state }: { state: string }) => state === "AT_RISK"), { subject: { display_name: name } } = await read(request, `journeys/${id}`);
  if (offered) await save(request, `journeys/${id}/commands`, { expected_journey_version: offered.version,
    command: { type: "REJECT_OFFER", offer_id: (await read(request, `journeys/${id}/offers`)).items[0].id } });
  return { id, name };
}

test("a yes is refused here too once somebody else has accepted the apartment, and the next step says what is left", async ({ page, request }) => {
  const { id, name } = await waiting(request);
  setRent("103", 1715);
  const { items: [{ apartment: home }] } = await read(request, `journeys/${id}/alternatives`), { journey: { version } } = await read(request, `journeys/${id}`);
  await save(request, `journeys/${id}/offers`, { expected_journey_version: version, apartment_id: home.id });
  const { row, panel, press } = await openToday(page);
  await row(`${name} has an offer to answer`).click();
  await panel.getByRole("radio", { name: "Accepted", exact: true }).check();
  moveAcceptance("104", home.unit_label);
  await press("Record decision");
  await expect(panel.getByRole("alert")).toHaveText("Another customer has already accepted the apartment in this offer, so the answer was not saved. The offer has ended. If another apartment fits, you can offer that one.");
  await expect(panel).toContainText("No other apartment fits");
  await expect(panel.getByRole("link", { name: "Open the full case", exact: true })).toBeVisible();
  moveAcceptance(home.unit_label, "104");
});

test("an offer and the customer's answer are saved beside the list, each only after a choice", async ({ page, request }) => {
  const { id, name } = await waiting(request);
  const { sky, rows, row, panel, cards, message, press } = await openToday(page), sent = saves(page), before = await rows.count();
  for (const [answer, told, dollars] of [["Declined", "Decline recorded", 1710], ["Accepted", "Acceptance recorded", 1705]] as const) {
    // After a no, the same apartment is only offered again once it costs less.
    setRent("103", dollars);
    await page.getByRole("button", { name: "Refresh data", exact: true }).click();
    await row(`${name} needs a new offer`).click();
    await press("Create offer");
    await expect(panel.getByRole("alert")).toHaveText("Choose an apartment first.");
    await panel.getByRole("radio", { name: `Apartment 103, $${dollars.toLocaleString("en-US")} a month`, exact: true }).check();
    await press("Create offer");
    await expect(message).toContainText(`Offer created: ${name}`);
    await expect(row(`${name} has an offer to answer`)).toHaveAttribute("aria-pressed", "true");
    await expect(sky.getByRole("button", { name: "Apartment 103, 1 case needs you", exact: true })).toBeVisible();
    await press("Record decision");
    await expect(panel.getByRole("alert")).toHaveText("Choose their decision first.");
    await panel.getByRole("radio", { name: answer, exact: true }).check();
    await press("Record decision");
    await expect(message).toContainText(`${told}: ${name}`);
  }
  await expect(rows).toHaveCount(before - 1);
  expect(sent).toHaveLength(4);
  expect((await read(request, `journeys/${id}`)).journey.state).toBe("RECOVERED");
  // The cards follow what was saved beside the list.
  const { leasing_recovery_rate: won } = (await read(request, "metrics")).metrics;
  await expect(cards.nth(1).locator(".metric-value")).toHaveText(`${won.numerator} of ${won.denominator}`);
});

test("an expired offer is marked expired before a new one can be made", async ({ page, request }) => {
  // Offers last 15 minutes, so this one is only shown as expired. Its answer is prepared, because the API would rightly refuse to end it early.
  const { items } = await read(request, "journeys?workflow=LEASING"), past = "2026-12-22T12:00:00Z";
  const { id } = items.find(({ state }: { state: string }) => state === "RECOVERED"), sent = saves(page);
  let state = "ALTERNATIVE_OFFERED";
  const change = (pattern: RegExp, edit: (answer: never) => void) => page.route(pattern, async (route) => {
    if (route.request().method() === "POST") return route.fallback();
    const response = await route.fetch(), answer = await response.json();
    edit(answer as never);
    await route.fulfill({ response, json: answer });
  });
  await change(/\/api\/v1\/journeys\?/, (answer: { items: { id: string; state: string }[] }) => answer.items.filter((item) => item.id === id).forEach((item) => { item.state = state; }));
  await change(new RegExp(`/journeys/${id}$`), (answer: { journey: { state: string }; offers: object[] }) => { answer.journey.state = state; answer.offers.forEach((offer) => Object.assign(offer, { status: "OFFERED", expires_at: past })); });
  await change(new RegExp(`/journeys/${id}/offers\\?`), (answer: { items: object[] }) => answer.items.forEach((offer) => Object.assign(offer, { status: "OFFERED", effective_status: "EXPIRED", expires_at: past })));
  // Earlier tests can have given away every apartment that fits, so the one to offer next is prepared too.
  const { items: [home] } = await read(request, "apartments?limit=1");
  await change(new RegExp(`/journeys/${id}/alternatives$`), (answer: { items: object[] }) => { answer.items = [{ apartment: home, score: 0, rationale: [] }]; });
  await page.route(`**/api/v1/journeys/${id}/commands`, (route) => {
    state = "AT_RISK";
    return route.fulfill({ status: 201, json: { event_id: route.request().postDataJSON().event_id, journey_id: id, run_status: "SUCCEEDED", outcome: "EXPIRED", reply: "Saved.", needs_review: false, partial_effects: false, offer_id: null } });
  });
  const { row, panel, message, press } = await openToday(page), { subject: { display_name: name } } = await read(request, `journeys/${id}`);
  await row(`${name} needs a new offer`).click();
  await expect(panel).toContainText("Offer expired, send a new one");
  await press("Prepare a new offer");
  await expect(message).toContainText(`Old offer marked expired: ${name}`);
  await expect(panel.getByRole("button", { name: "Create offer", exact: true })).toBeVisible();
  expect(sent).toMatchObject([{ command: { type: "EXPIRE_OFFER" } }]);
});

test("a refused save shows the case as it is now, and a lost answer is checked again without saving twice", async ({ page, request }) => {
  const { work_order_id: id } = await report(request, "There is no power in the living room."), title = "Repair needed, living room";
  const { row, panel, message, press } = await openToday(page), sent = saves(page);
  await row(title).click();
  await expect(panel.getByRole("button", { name: "Start work", exact: true })).toBeVisible();
  // Somebody else starts the work while this page still shows it as waiting.
  const { work_order: order, journey } = await read(request, `work-orders/${id}`);
  await save(request, `work-orders/${id}/commands`, { expected_work_order_version: order.version, expected_journey_version: journey.version, command: { type: "START_WORK" } });
  await press("Start work");
  await expect(panel.getByRole("alert")).toContainText("This case changed in the meantime, so your step was not saved.");
  await press("Finish the repair");
  await panel.getByLabel("What was repaired?", { exact: true }).fill("Replaced the fuse.");
  let lost = false;
  await page.route(`**/api/v1/work-orders/${id}/commands`, async (route) => {
    if (lost) return route.continue();
    lost = true;
    expect((await route.fetch()).ok()).toBeTruthy();
    await route.abort("connectionreset");
  });
  await press("Mark resolved");
  await expect(panel.getByRole("alert")).toContainText("could not confirm that this was saved");
  // Until it is known what became of the first request, the button sends nothing new.
  await expect(panel.getByRole("button", { name: "Mark resolved", exact: true })).toHaveAttribute("aria-disabled", "true");
  await panel.getByRole("button", { name: "Mark resolved", exact: true }).click({ force: true });
  await press("Retry last action");
  await expect(message).toContainText(`Repair resolved: ${title}`);
  expect(sent).toHaveLength(3);
  expect(sent[2]).toEqual(sent[1]);
});
