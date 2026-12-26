import { expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { command, read, report, save, saves, test } from "./today-page";

// These save cases, so they have to run after dashboard.spec.ts, which counts the records of a new database. The files run in the order of their names.

test("customer cases open with the emergency and its notice, and Show more goes on with the next case", async ({ page, request }) => {
  const { journey_id: id, work_order_id: order } = await report(request, "Another bathroom outlet is sparking."), sent = saves(page);
  // Copies of a finished case, because so many would take too long to save. Only the columns read the cases this way.
  await page.route(/\/api\/v1\/journeys\?limit=100&offset=0$/, async (route) => {
    const response = await route.fetch(), list = await response.json(), copies = Array.from({ length: 20 }, () => ({ ...list.items[0], id: randomUUID(), workflow: "MAINTENANCE", state: "CLOSED" }));
    await route.fulfill({ response, json: { ...list, items: [...list.items, ...copies], total: list.total + copies.length } });
  });
  await page.goto("/journeys");
  const column = (name: string) => page.getByRole("region", { name, exact: true }), needs = column("Needs you"), [first, second] = [0, 1].map((index) => needs.locator(".board-button").nth(index));
  await expect(first).toContainText("Electrical sparks, bathroom Demo resident 001, Maintenance, urgent review Emergency");
  await expect(first).toHaveAttribute("aria-expanded", "true");
  await expect(needs.getByRole("region", { name: "Safety guidance", exact: true })).toContainText(/^Emergency\. .+ emergency services/);
  await expect(needs.getByText(/^Latest update: /)).toBeVisible();
  await expect(needs.getByRole("link", { name: "Open in maintenance", exact: true })).toHaveAttribute("href", `/maintenance?case=${id}`);
  await expect(needs.getByRole("link", { name: "View full case", exact: true })).toHaveAttribute("href", `/journeys/${id}`);
  await second.click();
  await expect(first).toHaveAttribute("aria-expanded", "false");
  await expect(second).toHaveAttribute("aria-expanded", "true");

  const done = column("Done").locator(".board-button");
  await expect(done).toHaveCount(8);
  await column("Done").getByRole("button", { name: "Show more of Done", exact: true }).focus(); await page.keyboard.press("Enter");
  await expect(done).toHaveCount(16);
  await expect(done.nth(8)).toBeFocused();

  await page.getByRole("group", { name: "Show", exact: true }).getByRole("button", { name: "Leasing", exact: true }).click();
  await expect(page.locator('.board-strip[data-kind="MAINTENANCE"]')).toHaveCount(0);
  await expect(page.locator('.board-strip[data-kind="LEASING"]').first()).toBeVisible();
  await page.getByRole("textbox", { name: "Search customers or status", exact: true }).fill("nobody has this name");
  await expect(page.getByText("No matches here.", { exact: true })).toHaveCount(3);
  expect(sent).toEqual([]);
  // Finished, so later tests can report the same problem without finding this one.
  for (const [type, details] of [["START_WORK"], ["RESOLVE_WORK", "Repaired and tested."], ["CLOSE_WORK"]]) await command(request, order, type, details);
});

test("an AI action needs you only while its case does, and a block leads to its row and on to its details", async ({ page, request }) => {
  const { journey_id: id, run_id: run } = await report(request, "The stairwell lamp hums at night.");
  await page.goto("/activity");
  const summary = page.getByRole("region", { name: "Summary", exact: true }), list = page.getByRole("region", { name: "What happened", exact: true }), details = page.getByRole("region", { name: "Saved AI action", exact: true });
  const row = list.locator(`[data-run="${run}"]`), title = summary.getByRole("heading", { level: 1 });
  await expect(title).toHaveText(/^The AI .+ needs? you\.$/);
  await expect(summary).toContainText("ran in demo mode. No real AI model was used.");
  const waiting = summary.getByRole("button", { name: "Action 1, Asked for your review, needs you", exact: true });
  await expect(waiting).toHaveAttribute("aria-pressed", "true");
  await expect(row).toContainText("Needs you");
  await expect(details).toContainText("Review this case.");

  // Someone else creates the work order. The saved action does not change, but its case needs nobody now. One that was chosen by hand stays chosen.
  await waiting.click();
  const { journey } = await read(request, `journeys/${id}`), asked = (await read(request, "maintenance-requests?limit=100")).items.find((item: { journey_id: string }) => item.journey_id === id), before = await title.textContent();
  await save(request, `maintenance-requests/${asked.id}/work-order`, { expected_journey_version: journey.version, reason: "The lamp is loose." });
  await page.getByRole("button", { name: "Refresh activity", exact: true }).click();
  const block = summary.getByRole("button", { name: "Action 1, Asked for your review", exact: true });
  await expect(block).toBeVisible();
  await expect(row).toContainText("Done");
  await expect(title).not.toHaveText(before!);
  await expect(details).toContainText("Its case needs nobody now");
  await expect(details).not.toContainText("Review this case.");

  // A block finds its row, also behind a filter. The row goes on to the details, and the address keeps the choice.
  await list.getByRole("button", { name: "Leasing", exact: true }).click();
  await expect(row).toHaveCount(0);
  await block.click();
  await expect(row).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("group", { name: "Selected action", exact: true })).toBeFocused();
  await expect(page).toHaveURL(`/activity?run=${run}`);
});

test("AI activity shows the latest 24 actions at most, and says where the older ones are", async ({ page, request }) => {
  const { items: [saved] } = await read(request, "agent-runs?limit=1"), all = Array.from({ length: 60 }, (_, index) => ({ ...saved, id: `run-${index + 1}`, outcome: "NEW_ORDER", needs_review: false }));
  await page.route(/\/api\/v1\/agent-runs\?/, (route) => {
    const query = new URL(route.request().url()).searchParams, limit = Number(query.get("limit")), offset = Number(query.get("offset"));
    return route.fulfill({ json: { items: all.slice(offset, offset + limit), total: all.length, limit, offset, has_more: offset + limit < all.length } });
  });
  await page.goto("/activity");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("The AI did 60 things. None of the latest 24 needs your review now.");
  await expect(page.locator(".action-block")).toHaveCount(24);
  const list = page.getByRole("region", { name: "What happened", exact: true }), rows = list.locator(".action-row");
  await expect(rows).toHaveCount(12);
  await expect(list).toContainText("These are the latest 24 of 60. The older ones are under All actions.");
  await list.getByRole("button", { name: "Show all 24", exact: true }).focus(); await page.keyboard.press("Enter");
  await expect(rows).toHaveCount(24);
  await expect(rows.nth(12)).toBeFocused();
  await page.getByRole("button", { name: "Next actions", exact: true }).click();
  await expect(page.locator('.table-link[href="/activity?run=run-26#action-details"]')).toBeVisible();
});
