import { expect, test } from "@playwright/test";
import { openRecords } from "./today-page";

test("shows the four database KPIs and persisted records", async ({ page, request }) => {
  const response = await request.get("http://127.0.0.1:8000/api/v1/metrics");
  expect(response.ok()).toBeTruthy();
  const data = await response.json();
  expect(Object.values(data.metrics).map((metric: unknown) => (metric as { value: number }).value)).toEqual([3, 50, 1, 2]);
  await page.goto("/");
  await expect(page.locator(".metric-card")).toHaveCount(4);
  await expect(page.locator(".metric-value")).toHaveText(["3", "1 of 2", "1 hr", "2"]);
  await openRecords(page, "Customer cases");
  await expect(page.getByRole("table", { name: "Customer cases" }).locator("tbody tr")).toHaveCount(6);
  await page.getByLabel("Case type", { exact: true }).selectOption("LEASING");
  await expect(page.getByRole("table", { name: "Customer cases" }).locator("tbody tr")).toHaveCount(3);
  await page.getByRole("table", { name: "Customer cases" }).getByRole("button").first().click();
  await expect(page.getByRole("region", { name: "Case history" })).toBeVisible();
  await expect(page.getByText("Messages received", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Close history" }).click();
  await page.getByRole("button", { name: "Apartments", exact: true }).click();
  await expect(page.getByRole("table", { name: "Apartments" }).locator("tbody tr")).toHaveCount(5);
  await page.getByRole("button", { name: "People", exact: true }).click();
  await expect(page.getByRole("table", { name: "People" }).locator("tbody tr")).toHaveCount(4);
  await page.getByRole("button", { name: "Work orders", exact: true }).click();
  await expect(page.getByRole("table", { name: "Work orders" }).locator("tbody tr")).toHaveCount(3);
  await page.getByLabel("Reporting period").selectOption("24");
  await expect(page.locator(".metric-card")).toHaveCount(4);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/m2-desktop.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/m2-mobile.png", fullPage: true });
});

test("shows an error rather than invented metrics when the API fails", async ({ page }) => {
  await page.route("**/api/v1/metrics?*", (route) => route.fulfill({ status: 503, body: "Unavailable" }));
  await page.goto("/");
  await expect(page.getByRole("alert").filter({ hasText: "We could not load the dashboard" })).toBeVisible();
  await expect(page.locator(".metric-card")).toHaveCount(0);
});

test("rejects malformed metric data", async ({ page }) => {
  await page.route("**/api/v1/metrics?*", (route) => route.fulfill({ status: 200,
    contentType: "application/json", body: JSON.stringify({ metrics: { active_journeys: 999 } }) }));
  await page.goto("/");
  await expect(page.getByRole("alert").filter({ hasText: "We could not load the dashboard" })).toBeVisible();
  await expect(page.locator(".metric-card")).toHaveCount(0);
});

test("renders a real empty record response without placeholder rows", async ({ page }) => {
  await page.route("**/api/v1/journeys?*", (route) => route.fulfill({ status: 200,
    contentType: "application/json", body: JSON.stringify({ items: [], total: 0, limit: 25, offset: 0, has_more: false }) }));
  await page.goto("/");
  await openRecords(page, "Customer cases");
  await expect(page.getByText("No records match these filters.")).toBeVisible();
  await expect(page.locator(".metric-card")).toHaveCount(4);
});

test("rejects a malformed record before rendering", async ({ page }) => {
  await page.route("**/api/v1/work-orders?*", (route) => route.fulfill({ status: 200,
    contentType: "application/json", body: JSON.stringify({ items: [{ id: "bad", category: "HVAC",
      status: "OPEN", priority: "NORMAL" }], total: 1, limit: 100, offset: 0, has_more: false }) }));
  await page.goto("/");
  await expect(page.getByRole("alert").filter({ hasText: "We could not load the dashboard" })).toBeVisible();
  await expect(page.locator(".metric-card")).toHaveCount(0);
});
