import { expect } from "@playwright/test";
import { duration } from "../lib/figures";
import { allRead, allRecords, openRecords, test } from "./today-page";

const routes = ["/", "/journeys", "/leasing", "/maintenance", "/context", "/activity", "/evaluations"];
const navigation = ["Today", "Leasing", "Maintenance", "Customer cases", "Connections", "AI activity", "AI performance"];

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
  const expected = Object.entries(actual.metrics).map(([name, metric]) => {
    const { value, numerator, denominator } = metric as { value: number; numerator: number; denominator: number };
    if (name === "leasing_recovery_rate") return `${numerator} of ${denominator}`;
    if (name === "average_maintenance_resolution_time") return duration(numerator / denominator);
    return value.toLocaleString();
  });
  const period = page.getByRole("combobox", { name: "Reporting period", exact: true });
  await page.goto("/");
  await expect(period).toHaveValue("168");
  await expect(period.locator("option")).toHaveText(["Last 24 hours", "Last 7 days"]);
  await expect(page.locator(".metric-value")).toHaveText(expected);
  await period.selectOption("24");
  await expect(page.locator(".metric-value")).toHaveText(["0", "No cases", "No cases", "0"]);
  for (const [name, reason] of [["leasing_recovery_rate", "No leasing cases first needed an alternative in this period."],
    ["average_maintenance_resolution_time", "No maintenance cases were resolved in this period."]]) {
    const card = page.getByTestId(`metric-${name}`);
    await card.click();
    await expect(card).toContainText(reason);
    await card.click();
  }
  await expect(page.locator(".metric-period")).toContainText("Reporting period:");
  await page.getByRole("button", { name: "View last 7 days", exact: true }).click();
  await expect(period).toHaveValue("168");
  await expect(page.locator(".metric-value")).toHaveText(expected);
  Object.assign(empty.metrics.leasing_recovery_rate, { value: 0, numerator: 0, denominator: 2 });
  Object.assign(empty.metrics.average_maintenance_resolution_time, { value: 0, numerator: 0, denominator: 1 });
  await period.selectOption("24");
  await expect(page.locator(".metric-value")).toHaveText(["0", "0 of 2", "0 min", "0"]);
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
    if (theme === "dark") await page.getByRole("button", { name: "Switch to night" }).click();
    const links = page.getByRole("navigation", { name: "Main navigation" }).getByRole("link");
    // A link can show a count after its name. The count is not part of the name that is read out.
    await expect(links).toHaveText(navigation.map((name) => new RegExp(`^${name}(\\d+\\+?)?$`)));
    for (const [index, name] of navigation.entries()) await expect(links.nth(index)).toHaveAccessibleName(name);
    for (const route of routes) {
      await page.goto(route, { waitUntil: "networkidle" });
      await expect(page.locator(".data-loading")).toHaveCount(0);
      if (route === "/") {
        await openRecords(page, "Customer cases");
        await allRead(page);
      }
      // The approved design sets labels and second lines in 13 to 15px, in the menu, in its three parts of Today, and in the chart and the two blocks below them,
      // which follow the four cards. On Leasing it does so in the customers' cards and the panel under them, and on Maintenance in the floor plan, the form beside it
      // and the list below them. On Customer cases it does so in the search and the three columns, on Connections in the line and the record below it, on AI activity
      // in the list of what happened, and on AI performance on the pink block's button and in the line under the quality checks. Everything else keeps 16px, apart from the status labels.
      const smallText = await page.locator(`${route === "/" ? "main > :not(.sky, .figures, .today)" : "main"} :is(p,a,label,td,th,dt,dd,small,time,summary):visible`).evaluateAll((elements) =>
        elements.filter((element) => !element.closest(".sr-only, .prospects, .lead, .plan, .report-form, .repair-list, .page-header .search, .case-board, .line, .line-record, .activity-list, .number-block a, .quality-from") && parseFloat(getComputedStyle(element).fontSize) < 15.9).map((element) => element.textContent?.slice(0,60)));
      expect(smallText, `${theme} ${route} readable text`).toEqual([]);
      // Nothing with words of its own is ever smaller than 13px, whatever element it is.
      const tinyText = await page.locator(":is(main, aside, .toast-place) :visible").evaluateAll((elements) => elements.filter((element) => !element.closest(".sr-only") && parseFloat(getComputedStyle(element).fontSize) < 12.9
        && [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim())).map((element) => element.textContent?.slice(0,60)));
      expect(tinyText, `${theme} ${route} smallest text`).toEqual([]);
      // A choice is pressed anywhere on its label, so that is what has to be large.
      const smallControls = await page.locator("main button:visible, aside :is(a, button):visible, main select:visible, main input:not([type=checkbox], [type=radio]):visible, main label:has(> :is([type=checkbox], [type=radio])):visible").evaluateAll((elements) =>
        elements.filter((element) => element.getBoundingClientRect().height < 43.9).map((element) => element.textContent?.slice(0,60)));
      expect(smallControls, `${theme} ${route} control targets`).toEqual([]);
      const colors = await page.evaluate(() => {
        const css = getComputedStyle(document.documentElement);
        return ["--foreground", "--muted-text", "--surface", "--background"].map((name) => css.getPropertyValue(name));
      });
      expect(contrast(colors[0], colors[2])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors[1], colors[2])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors[0], colors[3])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors[1], colors[3])).toBeGreaterThanOrEqual(4.5);
    }
  }
  await page.goto("/");
  await page.getByRole("link", { name: "Skip to main content" }).focus();
  await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
  const toggle = page.getByRole("button", { name: "Switch to day" });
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
    if (route === "/") {
      await openRecords(page, "Customer cases");
      await allRead(page);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), route).toBe(true);
    await expect(page.getByRole("button", { name: "Menu", exact: true })).toBeVisible();
  }
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Customer cases", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Everyone, and where they stand.", exact: true })).toBeVisible();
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
  await page.goto("/");
  await openRecords(page, "Customer cases");
  const cases = page.getByRole("table", { name: "Customer cases", exact: true }), name = cases.getByRole("button").first();
  const history = page.getByRole("group", { name: "Selected case history", exact: true });
  await name.click();
  await expect(history).toBeFocused();
  await expect(history.getByRole("heading", { name: "Case history", exact: true })).toBeInViewport();
  await expect(cases.locator("tr.selected-run")).toHaveCount(1);
  await history.getByRole("button", { name: "Close history", exact: true }).click();
  await expect(name).toBeFocused();
  expect(writes).toEqual([]);
});

test("a search says how many of the cases on the page it found, also when there are none", async ({ page }) => {
  await page.goto("/journeys");
  const rows = page.getByRole("table", { name: "Customer cases", exact: true }).locator("tbody tr"), footer = page.locator(".pager p"), search = page.getByLabel("Search cases on this page");
  await expect(footer).toContainText("most recently opened first");
  const all = await rows.count();
  await search.fill("leasing");
  await expect(footer).toHaveText(`${await rows.count()} of ${all} on this page match`);
  expect(await rows.count()).toBeLessThan(all);
  await search.fill("nobody has this name");
  await expect(page.getByText("No cases match these filters.", { exact: true })).toBeVisible();
  await expect(footer).toHaveText(`0 of ${all} on this page match`);
});

test("refreshing the dashboard keeps the keyboard where it is", async ({ page }) => {
  await page.goto("/");
  const refresh = page.getByRole("button", { name: "Refresh data", exact: true });
  await expect(allRecords(page).section).toBeVisible();
  await refresh.focus();
  const loaded = page.waitForResponse(/\/api\/v1\/journeys\?offset=/); // The menu reads the cases too, but without an offset.
  await page.keyboard.press("Enter");
  await loaded;
  await expect(page.locator('main > [aria-busy="true"]')).toHaveCount(0);
  await expect(refresh).toBeFocused();
});

test("the two fonts of the design load, and the app itself serves them", async ({ page }) => {
  const servers = new Set<string>();
  page.on("request", (request) => { if (request.resourceType() === "font") servers.add(new URL(request.url()).origin); });
  await page.goto("/", { waitUntil: "networkidle" });
  const fonts = await page.evaluate(async () => {
    const plain = (name: string) => name.replaceAll('"', "").trim(), loaded = [...await document.fonts.ready].filter(({ status }) => status === "loaded").map(({ family }) => plain(family));
    return ["h1", "main p"].map((part) => plain(getComputedStyle(document.querySelector(part)!).fontFamily.split(",")[0])).filter((name) => loaded.includes(name));
  });
  expect(new Set(fonts).size).toBe(2);
  expect([...servers]).toEqual(["http://127.0.0.1:3000"]);
});

test("every page names itself in the browser tab, and a wrong address leads back to Today", async ({ page }) => {
  // The heading of Today is its news, so it changes with the records.
  const today = /things? needs? you today\.$|^Nothing needs you\. Go get a coffee\.$/;
  for (const [path, name, heading = name] of [["/", "Today", today], ["/journeys", "Customer cases", "Everyone, and where they stand."], ["/leasing", "Leasing", "Find them a home they'll say yes to."], ["/maintenance", "Maintenance", "What needs fixing?"],
    ["/context", "Connections", "Every case is a line. Follow it."], ["/activity", "AI activity", /^The AI /], ["/evaluations", "AI performance"]] as [string, string, (string | RegExp)?][]) {
    await page.goto(path);
    await expect(page).toHaveTitle(`${name} | JourneyOS`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
  }
  expect((await page.goto("/no-such-page"))?.status()).toBe(404);
  await expect(page).toHaveTitle("Page not found | JourneyOS");
  await page.getByRole("link", { name: "Go to Today" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(today);
  // The address of a case that does not exist leads back to the cases.
  await page.goto("/journeys/no-such-case");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Case not found");
  await expect(page).toHaveTitle("Case not found | JourneyOS");
  await page.getByRole("link", { name: "All customer cases", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Everyone, and where they stand.");
});
