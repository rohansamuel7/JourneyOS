import { expect, test } from "@playwright/test";
import path from "node:path";

const api = "http://127.0.0.1:8000/api/v1";

test("runs pricing rejection through an actual offer and explicit recovery", async ({ page, request }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Open leasing" }).click();
  await page.getByTestId("leasing-journey-ACTIVE").click();
  const detail = page.getByRole("region", { name: "Leasing journey detail", exact: true });
  await expect(detail.getByTestId("leasing-current-state")).toHaveText("Active");
  await expect(detail.getByRole("heading", { name: "Apartment 102", exact: true })).toBeVisible();
  await detail.getByLabel("Customer concern").fill("At $1,900 this is over my saved budget. Do you have a pet-friendly one-bedroom?");
  await detail.getByRole("button", { name: "Create an offer", exact: true }).click();
  await expect(detail.getByTestId("leasing-current-state")).toHaveText("Offer ready");
  await expect(detail.locator(".leasing-offer")).toHaveCount(1);
  await expect(detail.locator(".leasing-offer")).toContainText("$1,700");
  await expect(detail.getByRole("button", { name: "Accept offer", exact: true })).toBeEnabled();
  await detail.getByRole("button", { name: "Accept offer", exact: true }).click();
  await expect(detail.getByTestId("leasing-current-state")).toHaveText("Offer accepted");
  const response = await request.get(`${api}/metrics`);
  const metrics = (await response.json()).metrics;
  expect(metrics.leasing_recovery_rate.numerator).toBe(2);
  expect(metrics.leasing_recovery_rate.denominator).toBe(3);
  expect(metrics.leasing_recovery_rate.value).toBeCloseTo(200 / 3);
  await expect(page.locator(".metric-value").nth(1)).toHaveText(/66\.7/);
  await detail.locator("summary").filter({ hasText: /^Technical details$/ }).first().click();
  await expect(detail.getByRole("region", { name: "Current leasing connections", exact: true })).toBeVisible();
  const graph = detail.getByRole("region", { name: "Current leasing connections", exact: true });
  await expect(graph.getByRole("button", { name: /^View Leasing offer:/ })).toBeVisible();
  await detail.getByRole("button", { name: "View saved action 1", exact: true }).click();
  await expect(detail.getByRole("region", { name: "Saved leasing connections", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: path.resolve("../.cache/m3-desktop.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: path.resolve("../.cache/m3-mobile.png"), fullPage: true });
});

test("retries an uncertain rejection with the same event and no repeated effect", async ({ page, request }) => {
  const payloads: string[] = [];
  let interrupted = false;
  await page.route("**/api/v1/journeys/*/commands", async (route) => {
    payloads.push(route.request().postData()!);
    if (!interrupted) {
      interrupted = true;
      const response = await route.fetch();
      expect(response.ok()).toBeTruthy();
      await route.abort("connectionreset");
    } else await route.continue();
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Open leasing" }).click();
  await page.getByTestId("leasing-journey-ALTERNATIVE_OFFERED").click();
  const detail = page.getByRole("region", { name: "Leasing journey detail", exact: true });
  await detail.getByRole("button", { name: "Reject offer", exact: true }).click();
  await expect(detail.getByRole("button", { name: "Retry same request" })).toBeVisible();
  expect(JSON.parse(payloads[0]).event_id).toBeTruthy();
  const listing = await request.get(`${api}/journeys?workflow=LEASING&state=AT_RISK`);
  const id = (await listing.json()).items[0].id;
  const before = await (await request.get(`${api}/journeys/${id}/timeline?limit=100`)).json();
  await detail.getByRole("button", { name: "Retry same request" }).click();
  await expect(detail.getByTestId("leasing-current-state")).toHaveText("Needs attention");
  const after = await (await request.get(`${api}/journeys/${id}/timeline?limit=100`)).json();
  expect(payloads).toHaveLength(2);
  expect(payloads[1]).toBe(payloads[0]);
  expect(after.events.total).toBe(before.events.total);
  expect(after.interactions.total).toBe(before.interactions.total);
  await expect(detail.locator(".leasing-offer")).toContainText("Declined");
});

test("surfaces malformed leasing context instead of rendering invented records", async ({ page }) => {
  await page.route("**/api/v1/journeys/*/context", (route) => route.fulfill({ status: 200,
    contentType: "application/json", body: JSON.stringify({ nodes: [{ id: "invalid" }], edges: [] }) }));
  await page.goto("/");
  await page.getByRole("button", { name: "Open leasing" }).click();
  await page.locator(".leasing-journey").first().click();
  await expect(page.getByRole("alert").filter({ hasText: "Customer details could not be loaded" })).toBeVisible();
  await expect(page.locator(".leasing-rejection")).toHaveCount(0);
});
