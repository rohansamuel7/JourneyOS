import { expect, type Page } from "@playwright/test";
import { command, finish, quiet, started, test } from "./today-page";

const words = "Replaced the outlet and tested the circuit.", question = "What was repaired?", commands = "**/api/v1/work-orders/*/commands";
const menu = (page: Page, name: string) => page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name, exact: true });

/** Two started repairs, and Maintenance with the first one open. */
async function twoRepairs(page: Page, request: Parameters<typeof started>[0]) {
  const first = await started(request, "The bathroom outlet is sparking."), second = await started(request, "The bedroom outlet is sparking.");
  await page.goto(`/maintenance?case=${first.journey_id}`);
  const panel = page.getByRole("group", { name: "Selected maintenance details", exact: true }), rows = page.getByRole("region", { name: "Latest reports", exact: true }).locator(".task");
  return { first, second, panel, note: panel.getByLabel(question, { exact: true }), row: (room: string) => rows.filter({ hasText: `Electrical sparks, ${room}` }).first() };
}

test("a repair note waits while someone opens another report or another page, until it is saved", async ({ page, request }) => {
  test.setTimeout(60000);
  const { first, second, panel, note, row } = await twoRepairs(page, request), mark = page.locator(".task").filter({ hasText: "note not saved" });
  await note.fill(words);
  await expect(mark).toHaveCount(0);
  await row("bedroom").click();
  await expect(panel.getByRole("heading", { level: 2 })).toHaveText("Electrical sparks, bedroom");
  // It belongs to the other case, and the list says where it is.
  await expect(note).toHaveValue("");
  await expect(mark).toHaveCount(1);
  await expect(row("bathroom")).toContainText("note not saved");
  await row("bathroom").click();
  await expect(note).toHaveValue(words);
  await expect(mark).toHaveCount(0);
  await panel.getByRole("button", { name: "Close report", exact: true }).click();
  await expect(row("bathroom")).toContainText("note not saved");

  // Today has the same note.
  await menu(page, "Today").click();
  const list = page.getByRole("region", { name: "Needs you", exact: true }), today = page.getByRole("group", { name: "Selected case", exact: true }), field = today.getByLabel(question, { exact: true });
  const all = page.getByRole("button", { name: /^Show all \d+$/ }), task = (room: string) => list.locator(".task").filter({ hasText: `Electrical sparks, ${room}` }).first();
  await expect(list.locator(".task").first()).toBeVisible();
  if (await all.isVisible()) await all.click();
  await expect(task("bathroom")).toContainText("note not saved");
  await task("bathroom").click();
  await expect(field).toHaveValue(words);
  // Nobody has asked to write just now, so the keyboard is not taken into the field.
  await expect(field).not.toBeFocused();
  await field.fill(`${words} The old one is in the van.`);
  await task("bedroom").click();
  await expect(today.getByRole("button", { name: "Mark as reviewed", exact: true })).toBeVisible();
  await task("bathroom").click();
  await expect(field).toHaveValue(`${words} The old one is in the van.`);
  await today.getByRole("button", { name: "Mark resolved", exact: true }).click();
  await expect(page.locator(".toast")).toContainText("Repair resolved: Electrical sparks, bathroom");

  await menu(page, "Maintenance").click();
  await expect(row("bedroom")).toBeVisible();
  await expect(mark).toHaveCount(0);
  await quiet(page);
  await command(request, first.work_order_id, "CLOSE_WORK");
  await finish(request, second.work_order_id);
});

test("a note stays when its step never arrived, and is gone when only the answer was lost", async ({ page, request }) => {
  test.setTimeout(60000);
  const { first, second, panel, note, row } = await twoRepairs(page, request), message = page.locator(".toast"), resolve = panel.getByRole("button", { name: "Mark resolved", exact: true });
  const leave = async () => {
    await resolve.click();
    await expect(panel.getByRole("alert")).toContainText("could not confirm that this was saved");
    await row("bedroom").click();
    await expect(message).toContainText(`We could not confirm the last step. Open the report to see what was saved. You wrote: “${words}”`);
    await message.getByRole("button", { name: "Open report", exact: true }).click();
    await expect(panel.getByRole("heading", { level: 2 })).toHaveText("Electrical sparks, bathroom");
  };
  await note.fill(words);
  await page.route(commands, (route) => route.abort("connectionreset"), { times: 1 });
  await leave();
  await expect(note).toHaveValue(words);
  await page.route(commands, async (route) => { expect((await route.fetch()).ok()).toBeTruthy(); await route.abort("connectionreset"); }, { times: 1 });
  await leave();
  await expect(panel.locator("section.part").filter({ hasText: "Recorded resolution" })).toContainText(words);
  await expect(panel.getByText("Not saved: ")).toHaveCount(0);
  await quiet(page);
  await command(request, first.work_order_id, "CLOSE_WORK");
  await finish(request, second.work_order_id);
});

test("a note without a place any more stays until someone discards it", async ({ page, request }) => {
  const { first, second, panel, note, row } = await twoRepairs(page, request), lost = panel.getByRole("alert").filter({ hasText: "Not saved: " });
  await note.fill(words);
  await row("bedroom").click();
  await quiet(page);
  await command(request, first.work_order_id, "RESOLVE_WORK", "Somebody else repaired it.");
  await page.getByRole("button", { name: "Refresh maintenance records", exact: true }).click();
  await quiet(page);
  // Finished repairs are only in the table.
  const report = page.getByRole("table", { name: "Maintenance reports", exact: true }).locator("tbody tr").filter({ hasText: "bathroom" }).filter({ hasText: "Resolved" }).first();
  await report.getByRole("button").click();
  await expect(lost).toHaveText(`Not saved: “${words}”`);
  await panel.getByRole("button", { name: "Discard note", exact: true }).press("Enter");
  await expect(lost).toHaveCount(0);
  await expect(panel).toBeFocused();
  await quiet(page);
  await command(request, first.work_order_id, "CLOSE_WORK");
  await finish(request, second.work_order_id);
});
