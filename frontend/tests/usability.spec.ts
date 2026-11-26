import { expect, test } from "@playwright/test";

const routes = ["/", "/journeys", "/leasing", "/maintenance", "/context", "/activity", "/evaluations"];
const navigation = ["Dashboard", "Customer cases", "Leasing", "Maintenance", "Customer connections", "AI activity", "AI performance"];

test("missing metrics remain unavailable while real zeros and reporting periods stay clear", async ({ page, request }) => {
  const api = "http://127.0.0.1:8000/api/v1/metrics";
  const actual = await (await request.get(api)).json();
  const empty = structuredClone(actual);
  empty.metrics.active_journeys.value = 0;
  empty.metrics.active_journeys.numerator = 0;
  for (const key of ["leasing_recovery_rate", "average_maintenance_resolution_time"]) {
    Object.assign(empty.metrics[key], { value: null, numerator: 0, denominator: 0 });
  }
  empty.metrics.duplicate_maintenance_work_orders_prevented.value = 0;
  empty.metrics.duplicate_maintenance_work_orders_prevented.numerator = 0;
  await page.route("**/api/v1/metrics?*", async (route) => {
    const hours = (Date.now() - Date.parse(new URL(route.request().url()).searchParams.get("start")!)) / 3600000;
    await route.fulfill({ json: hours < 25 ? empty : actual });
  });
  await page.goto("/");
  await expect(page.locator(".metric-value")).toHaveText(["0", "Not available", "Not available", "0"]);
  await expect(page.getByText("No leasing cases first needed an alternative in this period.", { exact: true })).toBeVisible();
  await expect(page.getByText("No maintenance cases were resolved in this period.", { exact: true })).toBeVisible();
  await expect(page.locator(".metric-period")).toContainText("Reporting period:");
  await page.getByRole("button", { name: "View last 7 days", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Reporting period", exact: true })).toHaveValue("168");
  const expected = Object.entries(actual.metrics).map(([name, metric]) => {
    const value = (metric as { value: number | null }).value;
    if (value === null) return "Not available";
    if (name === "leasing_recovery_rate") return `${Number(value.toFixed(1))}%`;
    if (name === "average_maintenance_resolution_time") return `${Number(value.toFixed(1))} ${value === 1 ? "hour" : "hours"}`;
    return value.toLocaleString();
  });
  await expect(page.locator(".metric-value")).toHaveText(expected);
  Object.assign(empty.metrics.leasing_recovery_rate, { value: 0, numerator: 0, denominator: 2 });
  Object.assign(empty.metrics.average_maintenance_resolution_time, { value: 0, numerator: 0, denominator: 1 });
  await page.getByRole("combobox", { name: "Reporting period", exact: true }).selectOption("24");
  await expect(page.locator(".metric-value")).toHaveText(["0", "0%", "0 hours", "0"]);
  expect((await (await request.get(api)).json()).metrics).toEqual(actual.metrics);
});

function contrast(a: string, b: string) {
  const luminance = (color: string) => {
    const hex = color.trim().replace("#", "");
    const expanded = hex.length === 3 ? hex.split("").map((part) => part + part).join("") : hex;
    const channels = [0, 2, 4].map((offset) => parseInt(expanded.slice(offset, offset + 2), 16) / 255)
      .map((value) => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
    return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
  };
  const values = [luminance(a), luminance(b)].sort((x,y) => y-x);
  return (values[0] + .05) / (values[1] + .05);
}

test("every screen has readable text, large controls and clear navigation in both themes", async ({ page }) => {
  test.setTimeout(90000);
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 1000 });
  for (const theme of ["light", "dark"]) {
    await page.goto("/");
    if (theme === "dark") await page.getByRole("button", { name: "Switch to dark theme" }).click();
    await expect(page.getByRole("navigation", { name: "Main navigation" }).getByRole("link")).toHaveText(navigation);
    for (const route of routes) {
      await page.goto(route, { waitUntil: "networkidle" });
      await expect(page.locator(".data-loading")).toHaveCount(0);
      const smallText = await page.locator("main :is(p,label,td,th,dt,dd,small,time,summary):visible").evaluateAll((elements) =>
        elements.filter((element) => !element.closest(".sr-only") && parseFloat(getComputedStyle(element).fontSize) < 15.9).map((element) => element.textContent?.slice(0,60)));
      expect(smallText, `${theme} ${route} readable text`).toEqual([]);
      const smallControls = await page.locator("main button:visible, aside button:visible, main select:visible, main input:not([type=checkbox]):visible").evaluateAll((elements) =>
        elements.filter((element) => element.getBoundingClientRect().height < 43.9).map((element) => element.textContent?.slice(0,60)));
      expect(smallControls, `${theme} ${route} control targets`).toEqual([]);
      const colors = await page.evaluate(() => {
        const css = getComputedStyle(document.documentElement);
        return ["--foreground", "--muted-text", "--surface"].map((name) => css.getPropertyValue(name));
      });
      expect(contrast(colors[0], colors[2])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors[1], colors[2])).toBeGreaterThanOrEqual(4.5);
    }
  }
  await page.goto("/");
  await page.getByRole("link", { name: "Skip to main content" }).focus();
  await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
  const toggle = page.getByRole("button", { name: "Switch to light theme" });
  await toggle.focus();
  expect(await toggle.evaluate((element) => getComputedStyle(element).outlineStyle)).not.toBe("none");
  await page.keyboard.press("Enter");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("screens reflow at a 200 percent desktop zoom equivalent without page overflow", async ({ page }) => {
  test.setTimeout(60000);
  // A 1440px desktop at 200% zoom has a 720 CSS-pixel layout viewport.
  await page.setViewportSize({ width: 720, height: 500 });
  for (const route of routes) {
    await page.goto(route, { waitUntil: "networkidle" });
    await expect(page.locator(".data-loading")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), route).toBe(true);
    await expect(page.getByRole("button", { name: "Menu", exact: true })).toBeVisible();
  }
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Customer cases", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Customer cases", exact: true })).toBeVisible();
});

test("selecting a customer or report moves keyboard focus to its details without saving changes", async ({ page }) => {
  const writes: string[] = [];
  page.on("request", (request) => { if (request.method() === "POST") writes.push(request.url()); });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/leasing");
  await page.locator(".leasing-journey").first().click();
  await expect(page.getByRole("group", { name: "Selected customer details", exact: true })).toBeFocused();
  await page.locator(".leasing-journey").first().click();
  await expect(page.getByRole("group", { name: "Selected customer details", exact: true })).toBeFocused();
  await page.goto("/maintenance");
  await page.getByRole("table", { name: "Maintenance reports", exact: true }).getByRole("button").first().click();
  await expect(page.getByRole("group", { name: "Selected maintenance details", exact: true })).toBeFocused();
  expect(writes).toEqual([]);
});
