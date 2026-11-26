import { expect, test } from "@playwright/test";
import { label } from "../lib/format";

const api = "http://127.0.0.1:8000/api/v1";

test("overview journey distribution filters persisted records and can be reset", async ({ page, request }) => {
  const allResponse = await request.get(`${api}/journeys`);
  const leasingResponse = await request.get(`${api}/journeys?workflow=LEASING`);
  expect(allResponse.ok()).toBeTruthy();
  expect(leasingResponse.ok()).toBeTruthy();
  const all = await allResponse.json();
  const leasing = await leasingResponse.json();
  await page.goto("/");
  const table = page.getByRole("table", { name: "Customer cases", exact: true });
  await expect(table.locator("tbody tr")).toHaveCount(all.items.length);
  await page.getByRole("region", { name: "Journey distribution" }).getByRole("button", { name: /^Leasing/ }).click();
  await expect(page.getByRole("combobox", { name: "Case type", exact: true })).toHaveValue("LEASING");
  await expect(table.locator("tbody tr")).toHaveCount(leasing.items.length);
  for (const row of await table.locator("tbody tr").all()) {
    await expect(row.getByRole("cell").nth(1)).toHaveText(label("LEASING"));
  }
  await page.getByRole("combobox", { name: "Case type", exact: true }).selectOption("");
  await expect(table.locator("tbody tr")).toHaveCount(all.items.length);
});

test("journey page search finds a real journey and handles no results", async ({ page, request }) => {
  const response = await request.get(`${api}/journeys`);
  expect(response.ok()).toBeTruthy();
  const journeys = await response.json();
  expect(journeys.items.length).toBeGreaterThan(0);
  const journey = journeys.items[0];
  await page.goto("/journeys");
  const records = page.getByRole("region", { name: "Journey explorer" });
  await expect(records.locator("tbody tr")).toHaveCount(journeys.items.length);
  const search = page.getByRole("textbox", { name: "Search cases on this page" });
  await search.fill(journey.id);
  await expect(records.locator("tbody tr")).toHaveCount(1);
  await expect(records.locator(`a[href="/journeys/${journey.id}"]`)).toBeVisible();
  await search.fill("no-matching-journey-000000000000");
  await expect(records.locator("tbody tr")).toHaveCount(0);
  await expect(records.getByText("No cases match these filters.")).toBeVisible();
  await search.clear();
  await expect(records.locator("tbody tr")).toHaveCount(journeys.items.length);
});

test("context graph explores actual neighboring records at readable size without mutations", async ({ page, request }) => {
  const mutations: string[] = [];
  page.on("request", (incoming) => { if (incoming.method() === "POST") mutations.push(incoming.url()); });
  await page.goto("/context");
  const focus = page.locator(".context-node-root");
  await expect(focus).toBeVisible();
  const initial = await focus.getAttribute("data-node-id");
  const selected = await page.getByRole("combobox", { name: "Choose a case", exact: true }).inputValue();
  const detail = await (await request.get(`${api}/journeys/${selected}`)).json();
  const path = detail.journey.workflow === "LEASING" ? `/journeys/${selected}/context`
    : `/residents/${detail.subject.id}/context?journey_id=${selected}`;
  const projection = await (await request.get(api + path)).json();
  const connected = page.locator(".neighborhood-connections .context-node");
  async function verifyNeighbors() {
    const id = await focus.getAttribute("data-node-id");
    const ids = await connected.evaluateAll((buttons) => buttons.map((button) => button.getAttribute("data-node-id")));
    expect(ids.length).toBeLessThanOrEqual(6);
    for (const other of ids) expect(projection.edges.some((edge: { source: string; target: string }) =>
      (edge.source === id && edge.target === other) || (edge.target === id && edge.source === other))).toBe(true);
    expect(await focus.locator("strong").evaluate((node) => parseFloat(getComputedStyle(node).fontSize))).toBeGreaterThanOrEqual(14);
  }
  await verifyNeighbors();
  await expect(page.getByRole("button", { name: /^View Recorded action:/ })).toHaveCount(0);
  await page.getByRole("checkbox", { name: "Include recorded actions", exact: true }).check();
  await verifyNeighbors();
  await focus.focus(); await page.keyboard.press("Enter");
  const inspector = page.getByRole("region", { name: "Selected context record" });
  await expect(inspector.getByRole("heading", { level: 3 })).toBeVisible();
  await expect(inspector.locator("details")).not.toHaveAttribute("open", "");
  await inspector.getByText("Technical details", { exact: true }).click();
  await expect(inspector.locator("pre")).toContainText(initial!);
  if (await page.getByRole("button", { name: "Next connections", exact: true }).count()) {
    const before = await connected.first().getAttribute("data-node-id");
    await page.getByRole("button", { name: "Next connections", exact: true }).click();
    await expect(connected.first()).not.toHaveAttribute("data-node-id", before!);
    await verifyNeighbors();
    await page.getByRole("button", { name: "Previous connections", exact: true }).click();
  }
  const neighbor = await connected.first().getAttribute("data-node-id");
  await connected.first().focus(); await page.keyboard.press("Enter");
  await expect(focus).toHaveAttribute("data-node-id", neighbor!);
  await expect(focus).toBeFocused();
  await verifyNeighbors();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(focus).toHaveAttribute("data-node-id", initial!);
  await expect(focus).toBeFocused();
  await connected.first().click();
  await page.getByRole("button", { name: "Back to case", exact: true }).click();
  await expect(focus).toHaveAttribute("data-node-id", initial!);
  await expect(focus).toBeFocused();
  expect(mutations).toEqual([]);
});

for (const viewport of [{ width: 1440, height: 1000 }, { width: 820, height: 1180 }, { width: 760, height: 1000 }, { width: 390, height: 844 }]) {
  test(`all seven redesigned pages contain their content at ${viewport.width}px`, async ({ page }) => {
    test.setTimeout(60000);
    await page.setViewportSize(viewport);
    for (const path of ["/", "/journeys", "/context", "/activity", "/leasing", "/maintenance", "/evaluations"]) {
      await page.goto(path, { waitUntil: "networkidle" });
      await expect(page.locator("main h1")).toBeVisible();
      await expect(page.locator(".data-loading")).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} at ${viewport.width}px`).toBe(true);
    }
  });
}
