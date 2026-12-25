import { expect, test } from "@playwright/test";
import { openRecords } from "./today-page";

const api = "http://127.0.0.1:8000/api/v1";

test("unverified model prose stays out of the operational action summary", async ({ page }) => {
  const unverified = "Emergency services have been dispatched and the repair is complete.";
  const at = new Date().toISOString();
  await page.route("**/api/v1/agent-runs/audit-unverified/activity?*", (route) => route.fulfill({ json: {
    summary: { id: "audit-unverified", journey_id: "audit-journey", workflow: "MAINTENANCE",
      status: "SUCCEEDED", started_at: at, ended_at: at, latency_ms: 1, needs_review: false,
      partial_effects: false, outcome: "NEW_ORDER", error_code: null, usage_json: { mode: "MOCK" } },
    events: { items: [], total: 0, limit: 25, offset: 0, has_more: false },
    run: { status: "SUCCEEDED", reply_text: "A work order was recorded. No responder has been contacted.",
      decision_summary_json: { outcome: "NEW_ORDER", ai_extraction: { decision_summary: unverified } },
      evidence_json: [{ unverified_model_output: { decision_summary: unverified } }],
      limits_json: {}, usage_json: { mode: "MOCK" } },
  } }));
  await page.goto("/activity?run=audit-unverified");
  const evidence = page.getByRole("region", { name: "Saved AI action", exact: true });
  await expect(evidence.getByText("A work order was recorded. No responder has been contacted.", { exact: true })).toBeVisible();
  expect(await evidence.innerText()).not.toContain(unverified);
  await evidence.getByText("Technical details", { exact: true }).click();
  await expect(evidence.getByText("AI-generated summaries are unverified. Use audited actions to confirm saved effects.", { exact: true })).toBeVisible();
  await evidence.locator(".decision-summary summary").click();
  await expect(evidence.locator(".decision-summary pre")).toContainText(unverified);
});

function contrast(foreground: string, background: string) {
  const luminance = (color: string) => {
    const channels = color.match(/[\d.]+/g)!.slice(0, 3).map(Number).map((value) => value / 255)
      .map((value) => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
    return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
  };
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (values[0] + .05) / (values[1] + .05);
}

test("attention status labels meet normal-text contrast in both themes", async ({ page, request }) => {
  const original = await (await request.get(`${api}/journeys`)).json();
  expect(original.items.length).toBeGreaterThanOrEqual(2);
  const attention = { ...original, items: original.items.map((item: { state: string }, index: number) =>
    ({ ...item, state: index === 0 ? "AT_RISK" : index === 1 ? "ESCALATED" : item.state })) };
  await page.route("**/api/v1/journeys?*", (route) => route.fulfill({ json: attention }));
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await openRecords(page, "Customer cases");
  const records = page.getByRole("table", { name: "Customer cases", exact: true });
  for (const theme of ["light", "dark"]) {
    if (theme === "dark") await page.getByRole("button", { name: "Switch to night" }).click();
    for (const state of ["at_risk", "escalated"]) {
      const badge = records.locator(`.state-label.${state}`).first();
      await expect(badge).toBeVisible();
      const colors = await badge.evaluate((element) => {
        const style = getComputedStyle(element);
        return { foreground: style.color, background: style.backgroundColor };
      });
      expect(contrast(colors.foreground, colors.background), `${theme} ${state}`).toBeGreaterThanOrEqual(4.5);
    }
  }
});

test("mobile work-order records keep whole words and show every value without sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await openRecords(page, "Work orders");
  const table = page.getByRole("table", { name: "Work orders", exact: true });
  const issue = table.locator("tbody tr").first().locator("td").nth(1);
  await expect(issue).toContainText("Plumbing");
  const wordLines = await issue.evaluate((element) => {
    const text = element.firstChild!;
    const start = text.textContent!.indexOf("Plumbing");
    const range = document.createRange();
    range.setStart(text, start); range.setEnd(text, start + "Plumbing".length);
    return range.getClientRects().length;
  });
  expect(wordLines).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  // The headings are hidden at this width, so each value needs its name beside it and must fit inside the panel.
  const panel = (await table.locator("..").boundingBox())!, cells = await table.locator("tbody tr").first().locator("td").all();
  expect(cells).toHaveLength(4);
  for (const cell of cells) {
    const box = (await cell.boundingBox())!, name = await cell.getAttribute("data-name");
    expect(box.x, `${name} starts inside the panel`).toBeGreaterThanOrEqual(panel.x);
    expect(box.x + box.width, `${name} ends inside the panel`).toBeLessThanOrEqual(panel.x + panel.width);
    expect(await cell.evaluate((element) => element.scrollWidth <= element.clientWidth), `${name} is not cut off`).toBe(true);
    if (name !== "Apartment") expect(await cell.evaluate((element) => getComputedStyle(element, "::before").content)).toBe(`"${name}"`);
  }
  expect(await table.evaluate((element) => element.parentElement!.scrollWidth <= element.parentElement!.clientWidth)).toBe(true);
  await page.screenshot({ path: "test-results/audit-mobile-tables.png", fullPage: true });
});

test("the latest update is the last entry, even when several were saved in the same moment", async ({ page, request }) => {
  const { id } = (await (await request.get(`${api}/journeys`)).json()).items[0];
  const { interactions, events } = await (await request.get(`${api}/journeys/${id}/timeline`)).json();
  const items = ["FIRST_ENTRY", "MIDDLE_ENTRY", "LAST_ENTRY"].map((kind, index) => ({ ...events.items[0], id: `same-moment-${index}`,
    kind, sequence: index + 1, from_state: null, to_state: null, occurred_at: new Date().toISOString().replace(/\.\d+Z$/, "Z") }));
  await page.route(`**/api/v1/journeys/${id}/timeline?*`, (route) => route.fulfill({ json: { interactions,
    events: { items, total: items.length, limit: 100, offset: 0, has_more: false } } }));
  await page.goto("/journeys");
  await expect(page.getByRole("row").filter({ has: page.locator(`a[href="/journeys/${id}"]`) }).getByRole("cell").last()).toHaveText("Last entry");
});
