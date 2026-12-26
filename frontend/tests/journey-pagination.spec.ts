import { expect } from "@playwright/test";
import { label } from "../lib/format";
import { test } from "./today-page";

test("journey history retries a failed page without skipping or duplicating records", async ({ page, request }) => {
  const api = "http://127.0.0.1:8000/api/v1";
  const journeys = await (await request.get(`${api}/journeys?workflow=LEASING`)).json();
  const id = journeys.items[0].id;
  const original = await (await request.get(`${api}/journeys/${id}/timeline`)).json();
  const interactions = Array.from({ length: 55 }, (_, index) => ({ ...original.interactions.items[0],
    id: `interaction-${index}`, message: `History message ${String(index).padStart(3, "0")}` }));
  const events = Array.from({ length: 55 }, (_, index) => ({ ...original.events.items[0],
    id: `audit-${index}`, sequence: index + 1, kind: `PAGE_EVENT_${String(index).padStart(3, "0")}`,
    from_state: null, to_state: null, result_json: {}, run_id: `saved-run-${index}` }));
  const offsets: number[] = [];
  let failSecondPage = true;
  await page.route(`**/api/v1/journeys/${id}/timeline?*`, async (route) => {
    const offset = Number(new URL(route.request().url()).searchParams.get("offset"));
    offsets.push(offset);
    if (offset === 25 && failSecondPage) {
      failSecondPage = false;
      return route.fulfill({ status: 503, body: "Temporary history failure" });
    }
    const envelope = <T,>(items: T[]) => ({ items: items.slice(offset, offset + 25),
      total: items.length, offset, limit: 25, has_more: offset + 25 < items.length });
    await route.fulfill({ status: 200, contentType: "application/json",
      body: JSON.stringify({ interactions: envelope(interactions), events: envelope(events) }) });
  });
  await page.goto(`/journeys/${id}`);
  const history = page.getByRole("region", { name: "Case history" });
  const more = history.getByRole("button", { name: "Load more case history", exact: true });
  await expect(history.locator("ol > li")).toHaveCount(50);
  await expect(history.getByRole("button", { name: /^View saved AI action / })).toHaveCount(25);
  await more.click();
  await expect(page.locator(".data-error[role=alert]")).toContainText("503");
  await expect(history.locator("ol > li")).toHaveCount(50);
  await expect(history.getByRole("button", { name: /^View saved AI action / })).toHaveCount(25);
  await more.click();
  await expect(history.locator("ol > li")).toHaveCount(100);
  await expect(history.getByRole("button", { name: /^View saved AI action / })).toHaveCount(50);
  await expect(page.locator(".data-error[role=alert]")).toHaveCount(0);
  await more.press("Enter");
  await expect(history.locator("ol > li")).toHaveCount(110);
  await expect(history.getByRole("button", { name: /^View saved AI action / })).toHaveCount(55);
  await expect(more).toHaveCount(0);
  // The button is gone, so the keyboard goes on with the first step that is new.
  await expect(history.locator("ol > li").filter({ hasText: "History message 050" })).toBeFocused();
  // Development Strict Mode can repeat the initial read before any pagination.
  const firstNextPage = offsets.indexOf(25);
  expect(firstNextPage).toBeGreaterThan(0);
  expect(offsets.slice(0, firstNextPage).every((offset) => offset === 0)).toBe(true);
  expect(offsets.slice(firstNextPage)).toEqual([25, 25, 50]);
  for (let index = 0; index < 55; index++) {
    const suffix = String(index).padStart(3, "0");
    await expect(history.locator("ol > li").filter({ hasText: `History message ${suffix}` })).toHaveCount(1);
    await expect(history.locator("ol > li").filter({ hasText: label(`PAGE_EVENT_${suffix}`) })).toHaveCount(1);
  }
});
