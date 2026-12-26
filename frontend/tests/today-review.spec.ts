import { expect, type Page as BrowserPage } from "@playwright/test";
import { counted } from "../lib/today";
import { command, openToday, quiet, read, report, saves, started, test } from "./today-page";

const place = (path: string) => `**/api/v1/work-orders/${path}`;
/** Cuts off the answer to the next step of this repair. The API has saved it by then. */
const loseAnswer = (page: BrowserPage, id: string | null) => page.route(place(`${id}/commands`), async (route) => {
  expect((await route.fetch()).ok()).toBeTruthy();
  await route.abort("connectionreset");
}, { times: 1 });

test("a repair can be reviewed once its work has started, and Undo brings it back, also when only leasing is shown", async ({ page, request }) => {
  const { work_order_id: id } = await report(request, "The bathroom heating is not working."), title = "HVAC issue, bathroom";
  const { list, rows, row, panel, message, press } = await openToday(page), sent = saves(page), before = await rows.count();
  const review = panel.getByRole("button", { name: "Mark as reviewed", exact: true });
  const menu = page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Today", exact: true });
  const expectCases = async (count: number) => {
    await expect(rows).toHaveCount(count);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(new RegExp(`^${counted(count)} things? needs? you today\\.$`));
    await expect(menu).toHaveAccessibleDescription(new RegExp(`^${count} cases? needs? you$`));
  };
  await row(title).click();
  await expect(panel.getByRole("button", { name: "Start work", exact: true })).toBeVisible();
  await expect(review).toHaveCount(0);
  await press("Start work");
  await expect(panel.locator(".task-next")).toHaveText("Next: Your review");
  await expectCases(before);
  // The second press of a double click must not reach the next case, whose button can be in the same place.
  await review.dblclick();
  await expect(message).toContainText("HVAC case reviewed");
  await expectCases(before - 1);
  await expect(row(title)).toHaveCount(0);
  await expect(panel).toBeFocused();
  await list.getByRole("button", { name: "Leasing", exact: true }).click();
  await message.getByRole("button", { name: "Undo", exact: true }).dblclick();
  await expect(message).toHaveCount(0);
  await expect(list.getByRole("button", { name: "All", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expectCases(before);
  await expect(row(title)).toHaveAttribute("aria-pressed", "true");
  await expect(panel.getByRole("heading", { level: 2 })).toHaveText(title);
  await expect(panel).toBeFocused();
  await expect(review).toBeVisible();
  expect(sent.map(({ command }) => command)).toEqual([{ type: "START_WORK" }, { type: "REVIEW_WORK" }, { type: "UNREVIEW_WORK" }]);
  expect((await read(request, `work-orders/${id}`)).work_order).toMatchObject({ status: "IN_PROGRESS", priority: "URGENT", reviewed_at: null });
});

test("a reviewed case stays in Maintenance with its history, and the message closes without undoing anything", async ({ page, request }) => {
  const { journey_id: journey, work_order_id: id } = await report(request, "The bedroom heating is not working."), title = "HVAC issue, bedroom";
  await command(request, id, "START_WORK");
  const { rows, row, panel, message, press } = await openToday(page), before = await rows.count();
  await row(title).click();
  await press("Mark as reviewed");
  await expect(message).toContainText("HVAC case reviewed");
  await message.getByRole("button", { name: "Close message", exact: true }).click();
  await expect(message).toHaveCount(0);
  await expect(panel).toBeFocused();
  await expect(rows).toHaveCount(before - 1);
  expect((await read(request, `work-orders/${id}`)).work_order).toMatchObject({ status: "IN_PROGRESS", reviewed_at: expect.any(String) });
  await page.goto(`/maintenance?case=${journey}`);
  const listed = page.getByRole("table", { name: "Maintenance reports", exact: true }).getByRole("row").filter({ hasText: "HVAC, bedroom" }).first();
  await expect(listed).toContainText("In progress");
  await expect(listed).toContainText("High");
  const detail = page.getByRole("region", { name: "Maintenance request detail", exact: true }), history = detail.getByRole("region", { name: "Repair history", exact: true });
  await expect(detail.getByTestId("maintenance-current-state")).toHaveText("In progress");
  await expect(history).toContainText("Marked as reviewed");
  await command(request, id, "UNREVIEW_WORK");
  await page.reload();
  await expect(history).toContainText("Review undone");
});

test("an emergency keeps its safety notice through a review, and a new report brings it back", async ({ page, request }) => {
  const words = "The bathroom outlet is sparking.", title = "Electrical sparks, bathroom", guidance = "contact your local emergency services now";
  const { journey_id: journey, work_order_id: id } = await report(request, words), notice = page.getByRole("region", { name: "Safety guidance", exact: true });
  await command(request, id, "START_WORK");
  const { row, panel, message, press } = await openToday(page);
  await row(title).click();
  const expectNoticeOnTop = async () => {
    await expect(panel.getByRole("button", { name: "Mark as reviewed", exact: true })).toBeVisible();
    await expect(notice).toContainText(guidance);
    expect(await notice.evaluate((element) => element === element.parentElement!.firstElementChild)).toBe(true);
  };
  await expectNoticeOnTop();
  await press("Mark as reviewed");
  await expect(message).toContainText("Electrical sparks case reviewed");
  await expect(row(title)).toHaveCount(0);
  await page.goto(`/maintenance?case=${journey}`);
  await expect(page.getByRole("region", { name: "Maintenance request detail", exact: true }).locator(".maintenance-guidance")).toContainText(guidance);
  await page.goto(`/journeys/${journey}`);
  await expect(notice).toContainText(guidance);
  // The same problem again is news about this repair, so someone has to look again.
  expect((await report(request, words)).work_order_id).toBe(id);
  await openToday(page);
  await expect(row(title).locator(".task-chip")).toHaveText("Emergency");
  await row(title).click();
  await expectNoticeOnTop();
});

test("a report that comes in while a step is already on its way is not missed", async ({ page, request }) => {
  const title = "Electrical sparks, living room", words = "Replaced the outlet.", { work_order_id: id } = await started(request, "The living room outlet is sparking.");
  const { row, panel, message, press } = await openToday(page), note = panel.getByLabel("What was repaired?", { exact: true });
  // The page has looked for new reports before it sends the step, so only the API can notice this one.
  const pressTooEarly = async (name: string, news: string) => {
    await page.route(place(`${id}/commands`), async (route) => { await report(request, news); await route.continue(); }, { times: 1 });
    await press(name);
    await expect(panel.getByRole("alert")).toContainText("This case changed in the meantime, so your step was not saved.");
    await expect(panel.getByRole("blockquote")).toHaveText(news);
    await quiet(page);
  };
  await row(title).click();
  await pressTooEarly("Mark as reviewed", "The living room outlet is sparking again.");
  await press("Finish the repair");
  await note.fill(words);
  await pressTooEarly("Mark resolved", "The living room outlet is still sparking.");
  expect((await read(request, `work-orders/${id}`)).work_order).toMatchObject({ status: "IN_PROGRESS", reviewed_at: null });
  // Both reports are on screen now, and nothing that was written is lost.
  await expect(note).toHaveValue(words);
  await press("Mark resolved");
  await expect(message).toContainText(`Repair resolved: ${title}`);
  await quiet(page);
  await command(request, id, "CLOSE_WORK");
});

test("a lost answer never saves a review or its Undo twice, and an Undo that fails can be tried again", async ({ page, request }) => {
  const { journey_id: journey, work_order_id: id } = await report(request, "The kitchen heating is not working."), title = "HVAC issue, kitchen";
  await command(request, id, "START_WORK");
  const { row, panel, message, press } = await openToday(page), sent = saves(page), again = message.getByRole("button", { name: "Try again", exact: true });
  await row(title).click();
  await loseAnswer(page, id);
  await press("Mark as reviewed");
  await expect(panel.getByRole("alert")).toContainText("could not confirm that this was saved");
  for (const name of ["Mark as reviewed", "Finish the repair"]) await expect(panel.getByRole("button", { name, exact: true })).toHaveAttribute("aria-disabled", "true");
  await press("Retry last action");
  await expect(message).toContainText("HVAC case reviewed");
  await page.route(place(`${id}`), (route) => route.fulfill({ status: 503, body: "Unavailable" }), { times: 1 });
  await message.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(message).toContainText("Undo did not finish. We could not load this information (error 503).");
  await loseAnswer(page, id);
  await again.click();
  await expect(message).toContainText("Undo did not finish. We could not confirm that this was saved.");
  await again.click();
  await expect(message).toHaveCount(0);
  await expect(row(title)).toHaveAttribute("aria-pressed", "true");
  expect(sent).toHaveLength(3);
  expect(sent[1]).toEqual(sent[0]);
  const { events: { items } } = await read(request, `journeys/${journey}/timeline?limit=100`), kinds = items.map(({ kind }: { kind: string }) => kind);
  expect(kinds.filter((kind: string) => kind.endsWith("REVIEW_WORK"))).toEqual(["REVIEW_WORK", "UNREVIEW_WORK"]);
});

test("a review cannot be undone once the repair is finished, and the message says so", async ({ page, request }) => {
  const { work_order_id: id } = await report(request, "The bedroom outlet is sparking.");
  await command(request, id, "START_WORK");
  const { row, message, press } = await openToday(page);
  await row("Electrical sparks, bedroom").click();
  await press("Mark as reviewed");
  await expect(message).toContainText("Electrical sparks case reviewed");
  await command(request, id, "RESOLVE_WORK", "Replaced the outlet.");
  await message.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(message).toContainText("Undo did not finish. Only open work can be reviewed.");
  await message.getByRole("button", { name: "Close message", exact: true }).click();
  await expect(message).toHaveCount(0);
  expect((await read(request, `work-orders/${id}`)).work_order.status).toBe("RESOLVED");
});

test("on a phone the message with Undo fits, its buttons are large enough, and the case comes back into view", async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 375, height: 812 });
  const { work_order_id: id } = await report(request, "The kitchen socket is sparking.");
  await command(request, id, "START_WORK");
  const { row, panel, message, press } = await openToday(page), title = panel.getByRole("heading", { level: 2 });
  await row("Electrical sparks, kitchen").click();
  await press("Mark as reviewed");
  await expect(message).toContainText("Electrical sparks case reviewed");
  const box = (await message.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(375);
  for (const button of await message.getByRole("button").all()) {
    const { width, height } = (await button.boundingBox())!;
    expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
  }
  await message.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(message).toHaveCount(0);
  await expect(panel).toBeFocused();
  await expect(title).toHaveText("Electrical sparks, kitchen");
  await expect(title).toBeInViewport();
});
