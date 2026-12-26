import { expect, type Page } from "@playwright/test";
import { comeBack, command, finish, openToday, quiet, read, report, started, test } from "./today-page";

const menu = (page: Page, name: string) => page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name, exact: true });

test("a report that someone has begun waits with its resident while they open another page", async ({ page }) => {
  await page.route(/\/api\/v1\/customers\?/, async (route) => {
    const response = await route.fetch(), list = await response.json();
    list.items.push({ ...list.items[0], id: "second", display_name: "Demo resident 002" });
    await route.fulfill({ response, json: list });
  });
  const field = page.getByLabel(/^Describe it in .+ words$/), resident = page.getByRole("combobox", { name: "Resident", exact: true }), words = "There is a gas smell in the bedroom and my son feels sick.";
  const leaveAndReturn = async () => {
    await menu(page, "Today").click();
    await expect(page.getByRole("region", { name: "Needs you", exact: true })).toBeVisible();
    await menu(page, "Maintenance").click();
  };
  await page.goto("/maintenance");
  const example = await field.inputValue();
  await resident.selectOption("second");
  await field.fill(words);
  await leaveAndReturn();
  await expect(field).toHaveValue(words);
  await expect(resident).toHaveValue("second");
  // Without any words of theirs the next visit starts with the example again.
  await field.fill("");
  await leaveAndReturn();
  await expect(field).toHaveValue(example);
  await expect(resident).not.toHaveValue("second");
});

test("a page that stayed open is read again when someone comes back to it after a minute", async ({ page, request }) => {
  await page.clock.install();
  const { rows } = await openToday(page), title = "Fire or smoke, bathroom", back = () => page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); });
  await quiet(page);
  const { work_order_id: id } = await report(request, "There is a fire in the bathroom.");
  let reads = 0;
  page.on("request", () => { reads += 1; });
  await back();
  await quiet(page);
  expect(reads).toBe(0);
  await page.clock.fastForward("01:01");
  await back();
  await expect(rows.first()).toContainText(title);
  await expect(menu(page, "Today")).toHaveAccessibleDescription(/need you$/);
  await quiet(page);
  await finish(request, id);
});

test("checks that could not be saved are told on the next page", async ({ page }) => {
  let answer = () => {};
  const asked = new Promise<void>((resolve) => { answer = resolve; }), message = page.locator(".toast");
  await page.route("**/api/v1/evaluations", async (route) => { await asked; await route.fulfill({ status: 503, json: {} }); });
  await page.goto("/evaluations");
  await page.getByRole("button", { name: "Run checks", exact: true }).click();
  await expect(page.getByRole("button", { name: "Running checks…", exact: true })).toBeVisible();
  await menu(page, "Leasing").click();
  await expect(page.getByRole("region", { name: "Leasing workspace", exact: true })).toBeVisible();
  answer();
  await expect(message).toContainText("Sample case checks: We could not confirm that they were saved. Look under Saved checks.");
  await message.getByRole("link", { name: "Open AI performance", exact: true }).click();
  await expect(page).toHaveURL("/evaluations");
});

test("a filter never hides an open emergency without saying so", async ({ page, request }) => {
  const { work_order_id: id } = await report(request, "I smell gas in the kitchen.");
  await page.goto("/journeys", { waitUntil: "networkidle" });
  const board = page.locator(".case-board"), note = board.getByRole("status").filter({ hasText: "not in these columns" }), show = page.getByRole("group", { name: "Show", exact: true });
  await expect(board.getByRole("button", { name: /^Gas leak, kitchen/ })).toBeVisible();
  await expect(note).toHaveCount(0);
  await show.getByRole("button", { name: "Leasing", exact: true }).click();
  await expect(note).toContainText(/An open emergency is|\d+ open emergencies are/);
  await note.getByRole("button", { name: "Show everyone", exact: true }).press("Enter");
  await expect(note).toHaveCount(0);
  await expect(show.getByRole("button", { name: "All", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(show.getByRole("button", { name: "All", exact: true })).toBeFocused();

  const { list, rows } = await openToday(page), left = list.getByRole("status");
  await expect(rows.first()).toContainText("Emergency");
  await expect(left).toHaveCount(0);
  await list.getByRole("button", { name: "Leasing", exact: true }).click();
  await expect(left).toContainText(/An open emergency is|\d+ open emergencies are/);
  await left.getByRole("button", { name: "Show everything", exact: true }).press("Enter");
  await expect(left).toHaveCount(0);
  await expect(list.getByRole("button", { name: "All", exact: true })).toBeFocused();
  await expect(rows.first()).toContainText("Emergency");
  await quiet(page);
  await finish(request, id);
});

test("a review can also be taken back once its message is gone", async ({ page, request }) => {
  const { journey_id: journey, work_order_id: id } = await started(request, "The bathroom outlet is sparking."), title = "Electrical sparks, bathroom";
  await command(request, id, "REVIEW_WORK");
  await page.goto(`/maintenance?case=${journey}`, { waitUntil: "networkidle" });
  const panel = page.getByRole("group", { name: "Selected maintenance details", exact: true });
  await panel.getByRole("button", { name: "Undo review", exact: true }).click();
  await expect(page.locator(".toast")).toContainText(`Review undone: ${title}`);
  await expect(panel.getByRole("button", { name: "Mark as reviewed", exact: true })).toBeVisible();
  expect((await read(request, `work-orders/${id}`)).work_order.reviewed_at).toBeNull();
  // So it is on Today again.
  const { row } = await openToday(page);
  await expect(row(title)).toBeVisible();
  await quiet(page);
  await finish(request, id);
});

test("what someone was typing stays on the page when somebody else has moved the case on", async ({ page, request }) => {
  const { journey_id: repair, work_order_id: id } = await started(request, "The bathroom outlet is sparking."), note = page.getByRole("alert").filter({ hasText: "Not saved: " });
  await page.clock.install();
  await page.goto(`/maintenance?case=${repair}`, { waitUntil: "networkidle" });
  const panel = page.getByRole("group", { name: "Selected maintenance details", exact: true });
  await panel.getByLabel("What was repaired?", { exact: true }).fill("Replaced the outlet. The old one is in the van.");
  await command(request, id, "RESOLVE_WORK", "Somebody else repaired it.");
  await comeBack(page);
  await expect(panel.getByTestId("maintenance-current-state")).toHaveText("Resolved");
  await expect(note).toHaveText("Not saved: “Replaced the outlet. The old one is in the van.”");
  // Words that were saved are not among them.
  await panel.getByLabel("Resident feedback", { exact: true }).fill("It works again.");
  await panel.getByLabel("Resident rating", { exact: true }).selectOption("NONE");
  await panel.getByRole("button", { name: "Save resident feedback", exact: true }).click();
  await expect(panel.getByRole("region", { name: "Recorded resident feedback", exact: true })).toContainText("It works again.");
  await expect(note).toHaveCount(1);
  await quiet(page);
  await command(request, id, "CLOSE_WORK");

  const { items: [search] } = await read(request, "journeys?workflow=LEASING&limit=1"), concern = page.getByLabel("Customer concern", { exact: true });
  let state = "AT_RISK";
  await page.route(new RegExp(`/api/v1/journeys/${search.id}$`), async (route) => {
    const response = await route.fetch(), answer = await response.json();
    await route.fulfill({ response, json: { ...answer, journey: { ...answer.journey, state } } });
  });
  await page.goto(`/leasing?case=${search.id}`, { waitUntil: "networkidle" });
  await concern.fill("They also need a parking place.");
  state = "RECOVERED";
  await comeBack(page);
  await expect(concern).toBeDisabled();
  await expect(note).toHaveText("Not saved: “They also need a parking place.”");
});

test("a decision that was chosen for one offer is not kept for another one", async ({ page, request }) => {
  // Earlier tests can have answered every open offer, so a case that was won back is shown as one that still has one.
  const { items: [{ id }] } = await read(request, "journeys?workflow=LEASING&state=RECOVERED&limit=1"), { subject } = await read(request, `journeys/${id}`);
  await page.route(new RegExp(`/api/v1/journeys(\\?|/${id}$)`), async (route) => {
    const response = await route.fetch(), answer = await response.json();
    for (const journey of answer.items ?? [answer.journey]) if (journey.id === id) journey.state = "ALTERNATIVE_OFFERED";
    await route.fulfill({ response, json: answer });
  });
  let offer = "first";
  await page.route(new RegExp(`/api/v1/journeys/${id}/offers\\?`), async (route) => {
    const response = await route.fetch(), answer = await response.json();
    await route.fulfill({ response, json: { ...answer, items: [{ ...answer.items[0], id: offer, status: "OFFERED", effective_status: "OFFERED" }], total: 1 } });
  });
  await page.clock.install();
  const { row, panel, press } = await openToday(page), accepted = panel.getByRole("radio", { name: "Accepted", exact: true });
  await row(subject.display_name).click();
  await accepted.check();
  await comeBack(page);
  await expect(accepted).toBeChecked();
  offer = "second";
  await comeBack(page);
  await expect(accepted).not.toBeChecked();
  await press("Record decision");
  await expect(panel.getByRole("alert")).toHaveText("Choose their decision first.");
});
