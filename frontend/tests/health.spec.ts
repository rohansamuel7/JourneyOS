import { expect } from "@playwright/test";
import { openRecords, test } from "./today-page";

const healthRoute = "http://127.0.0.1:8000/api/v1/health";

test("displays the real backend response and a responsive shell", async ({ page, request }) => {
  const actual = await request.get(healthRoute);
  expect(actual.ok()).toBeTruthy();
  const health = await actual.json();
  expect(health).toEqual({ status: "ok", service: "journeyos-api", version: "0.1.0", model_mode: "mock", live_model_enabled: false });
  console.log("Verified HTTP health contract:", JSON.stringify(health));
  await page.goto("/");
  await openRecords(page);
  await expect(page.getByRole("status")).toContainText("Connected");
  await expect(page.getByText("Demo mode", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Check connection" })).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/workspace-desktop.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(page.getByRole("heading", { name: "Service health" })).toBeVisible();
  await page.screenshot({ path: "test-results/workspace-mobile.png", fullPage: true });
});

test("shows loading until a response arrives", async ({ page }) => {
  let release!: () => void;
  const wait = new Promise<void>((resolve) => { release = resolve; });
  await page.route(healthRoute, async (route) => { await wait; await route.continue(); });
  await page.goto("/");
  await openRecords(page);
  await expect(page.getByRole("status")).toContainText("Connecting…");
  await expect(page.getByRole("button", { name: "Check connection" })).toBeDisabled();
  release();
  await expect(page.getByRole("status")).toContainText("Connected");
});

test("shows disconnected and can recover with a real retry", async ({ page }) => {
  let disconnected = true;
  await page.route(healthRoute, (route) => disconnected ? route.abort("connectionrefused") : route.continue());
  await page.goto("/");
  await openRecords(page);
  await expect(page.getByRole("status")).toContainText("Not connected");
  disconnected = false;
  await page.getByRole("button", { name: "Check connection" }).click();
  await expect(page.getByRole("status")).toContainText("Connected");
});

test("a page opened at localhost says which address to open instead", async ({ page }) => {
  await page.goto("http://localhost:3000");
  await expect(page.getByRole("alert").filter({ hasText: "not connected" })).toContainText("If it is running, open http://127.0.0.1:3000 instead of localhost.");
  for (const path of ["/leasing", "/maintenance", "/journeys", "/context", "/activity", "/evaluations"]) {
    await page.goto(`http://localhost:3000${path}`);
    await expect(page.getByRole("alert").filter({ hasText: "is running, open http://127.0.0.1:3000 instead of localhost." }).first(), path).toBeVisible();
  }
});

test("shows an error for an unsuccessful backend response", async ({ page }) => {
  await page.route(healthRoute, (route) => route.fulfill({ status: 503, body: "Unavailable" }));
  await page.goto("/");
  await openRecords(page);
  await expect(page.getByRole("status")).toContainText("Connection problem");
  await expect(page.getByRole("status")).toContainText("503");
});

test("rejects a successful HTTP response with an invalid health contract", async ({ page }) => {
  await page.route(healthRoute, (route) => route.fulfill({
    status: 200, contentType: "application/json", body: JSON.stringify({ status: "ok" }),
  }));
  await page.goto("/");
  await openRecords(page);
  await expect(page.getByRole("status")).toContainText("Connection problem");
  await expect(page.getByText("Connected", { exact: true })).toHaveCount(0);
});

test("turns an unresponsive service into a disconnected state", async ({ page }) => {
  await page.route(healthRoute, () => {});
  await page.goto("/");
  await openRecords(page);
  await expect(page.getByRole("status")).toContainText("Not connected", { timeout: 7000 });
  // Its request never gets an answer, so the end of the test must not wait for one.
  await page.unrouteAll({ behavior: "ignoreErrors" });
});
