import { expect, test } from "@playwright/test";
import path from "node:path";
import { saves } from "./today-page";

const api = "http://127.0.0.1:8000/api/v1";

test("records a routine report, prevents a duplicate, and completes an explicit repair", async ({ page, request }) => {
  const beforeOrders = (await (await request.get(`${api}/work-orders`)).json()).total;
  const beforeDuplicates = (await (await request.get(`${api}/metrics`)).json()).metrics.duplicate_maintenance_work_orders_prevented.value;
  await page.goto("/maintenance");
  const intake = page.getByRole("region", { name: "Maintenance intake", exact: true });
  await intake.getByLabel(/^Describe it in .+ words$/).fill("The kitchen sink is dripping slowly.");
  await intake.getByRole("button", { name: "Save report and check urgency", exact: true }).click();
  const detail = page.getByRole("region", { name: "Maintenance request detail", exact: true });
  await expect(detail.getByTestId("maintenance-current-state")).toHaveText("Work order created");
  await expect(detail.getByTestId("maintenance-severity")).toHaveText("Normal");
  expect((await (await request.get(`${api}/work-orders`)).json()).total).toBe(beforeOrders + 1);
  // A saved report leaves the form, so it is not saved twice by accident. Here the resident writes the same again.
  await expect(intake.getByLabel(/^Describe it in .+ words$/)).toHaveValue("");
  await intake.getByLabel(/^Describe it in .+ words$/).fill("The kitchen sink is dripping slowly.");
  await intake.getByRole("button", { name: "Save report and check urgency", exact: true }).click();
  await expect(detail.locator(".maintenance-muted").filter({ hasText: "Received" })).toContainText("Duplicate avoided");
  expect((await (await request.get(`${api}/work-orders`)).json()).total).toBe(beforeOrders + 1);
  const metrics = (await (await request.get(`${api}/metrics`)).json()).metrics;
  expect(metrics.duplicate_maintenance_work_orders_prevented.value).toBe(beforeDuplicates + 1);
  await detail.locator("summary").filter({ hasText: /^Technical details$/ }).first().click();
  await detail.getByRole("button", { name: "Confirm work-order link" }).click();
  await expect(detail.getByRole("button", { name: "Start work", exact: true })).toBeEnabled();
  await detail.getByRole("button", { name: "Start work", exact: true }).click();
  await expect(detail.getByTestId("maintenance-current-state")).toHaveText("In progress");
  await detail.getByLabel("What was repaired?", { exact: true }).fill("Synthetic operator repaired the kitchen sink seal and verified the drip stopped.");
  await detail.getByRole("button", { name: "Mark resolved", exact: true }).click();
  await expect(detail.getByTestId("maintenance-current-state")).toHaveText("Resolved");
  // No rating is chosen at first, and without a choice nothing is saved.
  const words = detail.getByLabel("Resident feedback", { exact: true }), rating = detail.getByLabel("Resident rating", { exact: true });
  const save = detail.getByRole("button", { name: "Save resident feedback", exact: true }), recorded = detail.getByRole("region", { name: "Recorded resident feedback", exact: true }), sent = saves(page);
  await expect(rating).toHaveValue("");
  await words.fill("The synthetic repair is complete and the sink is working.");
  await save.click();
  await expect(detail.getByRole("alert")).toHaveText("Choose a rating first, or “Not provided” if they gave none.");
  await expect(rating).toBeFocused();
  await rating.selectOption("4 out of 5");
  await expect(detail.getByRole("alert")).toHaveCount(0);
  await save.click();
  await expect(recorded).toContainText("sink is working");
  await expect(words).toHaveValue(""); // Left there, it could be saved twice.
  await expect(rating).toHaveValue("");
  await words.fill("They gave no rating.");
  await rating.selectOption("Not provided");
  await save.click();
  await expect(recorded).toContainText("They gave no rating.");
  expect(sent.map((body) => body.rating)).toEqual([4, null]);
  await detail.getByRole("button", { name: "Close case", exact: true }).click();
  await expect(detail.getByTestId("maintenance-current-state")).toHaveText("Closed");
  await detail.locator("summary").filter({ hasText: /^Technical details$/ }).first().click();
  await expect(detail.getByRole("region", { name: "Current maintenance connections", exact: true })).toBeVisible();
  const reports = (await (await request.get(`${api}/maintenance-requests?limit=100`)).json()).items;
  const report = reports.find((item: { message: string }) => item.message === "The kitchen sink is dripping slowly.");
  const saved = await (await request.get(`${api}/work-orders/${report.work_order_id}`)).json();
  expect(saved.work_order.status).toBe("CLOSED");
  expect(saved.resolution_details).toContain("verified the drip stopped");
  expect(saved.feedback.find((item: { rating: number | null }) => item.rating === 4).comment).toContain("sink is working");
  expect(saved.requests.total).toBe(2);
  await page.goto("/journeys");
  const row = page.getByRole("row").filter({ has: page.locator(`a[href="/journeys/${report.journey_id}"]`) });
  await expect(row.locator('[data-name="Latest update"]')).toHaveText("Case closed");
});

test("escalates an emergency internally and displays truthful safety guidance", async ({ page, request }) => {
  await page.goto("/maintenance");
  const intake = page.getByRole("region", { name: "Maintenance intake", exact: true });
  await page.getByRole("region", { name: "Example messages", exact: true }).getByRole("button", { name: "Emergency electrical example" }).click();
  await intake.getByRole("button", { name: "Save report and check urgency", exact: true }).click();
  const detail = page.getByRole("region", { name: "Maintenance request detail", exact: true });
  await expect(detail.getByTestId("maintenance-current-state")).toHaveText("Urgent review");
  await expect(detail.getByTestId("maintenance-severity")).toHaveText("Emergency");
  await expect(detail.locator(".maintenance-guidance")).toContainText(/emergency services/i);
  await expect(detail.locator(".maintenance-escalation")).toContainText("Flagged for urgent review");
  await expect(detail).toContainText("has not contacted a responder or emergency services");
  const reports = (await (await request.get(`${api}/maintenance-requests?limit=100`)).json()).items;
  const report = reports.find((item: { message: string }) => item.message === "Electrical outlet sparking in the kitchen.");
  const saved = await (await request.get(`${api}/work-orders/${report.work_order_id}`)).json();
  expect(saved.work_order.priority).toBe("URGENT");
  expect(saved.work_order.status).toBe("OPEN");
  expect(saved.work_order.escalated_at).toBeTruthy();
  expect(saved.escalation_reason).toBeTruthy();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: path.resolve("../.cache/m4-desktop.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: path.resolve("../.cache/m4-mobile.png"), fullPage: true });
});

test("keeps an uncertain maintenance event key for replay without repeated effects", async ({ page, request }) => {
  const payloads: string[] = [];
  await page.route("**/api/v1/events", async (route) => {
    payloads.push(route.request().postData()!);
    if (payloads.length === 1) {
      const response = await route.fetch();
      expect(response.ok()).toBeTruthy();
      await route.abort("connectionreset");
    } else await route.continue();
  });
  await page.goto("/maintenance");
  const intake = page.getByRole("region", { name: "Maintenance intake", exact: true });
  await intake.getByLabel(/^Describe it in .+ words$/).fill("The bedroom air conditioning is making a rattling noise.");
  await intake.getByRole("button", { name: "Save report and check urgency", exact: true }).click();
  await expect(intake.getByRole("button", { name: "Retry last action" })).toBeVisible();
  await expect(intake.getByRole("alert")).toHaveText(/could not confirm that this was saved.*Retry last action$/);
  await expect(intake.getByRole("button", { name: "Save report and check urgency", exact: true })).toBeDisabled();
  const before = await (await request.get(`${api}/maintenance-requests?limit=100`)).json();
  const beforeOrders = await (await request.get(`${api}/work-orders`)).json();
  await intake.getByRole("button", { name: "Retry last action" }).click();
  await expect(page.getByRole("region", { name: "Maintenance request detail", exact: true })).toBeVisible();
  const after = await (await request.get(`${api}/maintenance-requests?limit=100`)).json();
  expect(payloads).toHaveLength(2);
  expect(payloads[0]).toBe(payloads[1]);
  expect(after.total).toBe(before.total);
  expect((await (await request.get(`${api}/work-orders`)).json()).total).toBe(beforeOrders.total);
});

test("rejects malformed maintenance context without showing operational controls", async ({ page }) => {
  await page.route("**/api/v1/residents/*/context?*", (route) => route.fulfill({ status: 200,
    contentType: "application/json", body: JSON.stringify({ nodes: [{ id: "invalid" }], edges: [] }) }));
  await page.goto("/maintenance");
  await page.getByRole("table", { name: "Maintenance reports", exact: true }).getByRole("button").first().click();
  const detail = page.getByRole("region", { name: "Maintenance request detail", exact: true });
  await expect(detail.getByRole("alert")).toContainText("Maintenance details could not be loaded");
  await expect(detail.getByRole("button", { name: "Start work", exact: true })).toHaveCount(0);
});
