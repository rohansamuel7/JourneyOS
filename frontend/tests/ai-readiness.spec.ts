import { expect, test } from "@playwright/test";

test("AI controls reflect backend mode and limits without browser activation or credentials", async ({ page, request }) => {
  const status = await (await request.get("http://127.0.0.1:8000/api/v1/ai-status")).json();
  const mutations: string[] = [];
  page.on("request", (entry) => { if (entry.method() === "POST") mutations.push(entry.url()); });
  await page.goto("/activity");
  const configuration = page.getByRole("region", { name: "AI execution configuration" });
  await expect(configuration.getByRole("combobox", { name: "Execution mode" })).toHaveValue(status.mode);
  await expect(configuration.getByRole("combobox", { name: "Execution mode" })).toBeDisabled();
  await expect(configuration).toContainText(status.model);
  await expect(configuration).toContainText(`$${status.spending_limit_usd} total`);
  await expect(configuration).toContainText("Credentials are never entered in this interface");
  await expect(configuration.locator('input[type="password"]')).toHaveCount(0);
  await configuration.getByRole("button", { name: "Refresh AI status" }).click();
  await expect(configuration).toContainText(status.model);
  expect(mutations).toEqual([]);
});

test("saved AI comparison clearly identifies simulated responses and keeps operational metrics isolated", async ({ page, request }) => {
  const api = "http://127.0.0.1:8000/api/v1";
  const before = (await (await request.get(`${api}/metrics`)).json()).metrics;
  await page.goto("/evaluations");
  await page.getByRole("combobox", { name: "Evaluation set", exact: true }).selectOption("AI_OFFLINE");
  const completed = page.waitForResponse((response) => response.url().endsWith("/api/v1/evaluations") && response.request().method() === "POST");
  await page.getByRole("button", { name: "Run new evaluation", exact: true }).click();
  const result = await (await completed).json();
  expect(result.comparison).toBe("AI_OFFLINE");
  expect(result.mode).toBe("MOCK");
  expect(result.status).toBe("SUCCEEDED");
  expect(result.total).toBe(16);
  const detail = page.getByRole("region", { name: "Evaluation assertion details" });
  await expect(detail).toContainText("No real model quality was measured");
  await expect(detail.getByText("Pass", { exact: true })).toHaveCount(16);
  expect((await (await request.get(`${api}/metrics`)).json()).metrics).toEqual(before);
  await page.reload();
  await page.getByRole("button", { name: "AI offline comparison", exact: true }).first().click();
  await expect(detail).toContainText("No real model quality was measured");
});
