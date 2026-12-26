import { expect } from "@playwright/test";
import { answerWith, command, hold, openRecords, openToday, quiet, read, started, test } from "./today-page";

test("Try again keeps the keyboard in its part of the page, on every page", async ({ page }) => {
  for (const path of ["/", "/leasing", "/maintenance", "/journeys", "/context", "/activity", "/evaluations"]) {
    await page.route("**/api/v1/**", (route) => route.abort());
    await page.goto(path);
    const again = page.getByRole("button", { name: "Try again", exact: true });
    await expect(again.first()).toBeVisible();
    await page.unroute("**/api/v1/**");
    await again.first().press("Enter");
    await expect(again).toHaveCount(0);
    expect(await page.evaluate(() => document.activeElement!.matches("main, main section")), path).toBe(true);
  }
});

test("a button that waits, or that has nothing more to show, keeps the keyboard", async ({ page }) => {
  const run = (index: number) => ({ id: `run-${index}`, event_id: `event-${index}`, scenario: "A", mode: "MOCK", status: "SUCCEEDED", fixture_version: "1", policy_version: "1",
    started_at: "2026-12-22T12:00:00Z", ended_at: "2026-12-22T12:00:01Z", passed: 1, total: 1 });
  await answerWith(page, /\/api\/v1\/evaluations\?/, () => Array.from({ length: 30 }, (_, index) => run(index)));
  // The API refuses, so nothing is saved.
  await page.route(/\/api\/v1\/evaluations$/, (route) => route.fulfill({ status: 503, json: {} }));
  await page.goto("/evaluations");
  const checks = page.getByRole("button", { name: /^Run(ning)? checks…?$/ }), next = page.getByRole("button", { name: "Next checks", exact: true }), saved = page.getByRole("region", { name: "Saved checks", exact: true });
  await expect(saved).toContainText("Saved checks 1 to 25 of 30");
  await checks.press("Enter");
  await expect(page.getByRole("button", { name: "Retry last action", exact: true })).toBeVisible();
  await expect(checks).toBeFocused();
  await next.press("Enter");
  await expect(saved).toContainText("Saved checks 26 to 30 of 30");
  await expect(next).toBeFocused();
  await expect(next).toHaveAttribute("aria-disabled", "true");
  await next.press("Enter");
  await expect(saved).toContainText("Saved checks 26 to 30 of 30");

  await openToday(page);
  await openRecords(page);
  const connection = page.getByRole("button", { name: "Check connection", exact: true }), release = await hold(page, /\/api\/v1\/health$/);
  await connection.press("Enter");
  await expect(page.locator(".connection-status")).toHaveText("Connecting…");
  release();
  await expect(page.locator(".connection-status")).toHaveText("Connected");
  await expect(connection).toBeFocused();
});

test("once a step is saved, nothing says any more that its words are missing", async ({ page, request }) => {
  const { work_order_id: id } = await started(request, "The bathroom outlet is sparking."), { row, panel, press } = await openToday(page), missing = panel.locator(".task-missing");
  await row("Electrical sparks, bathroom").click();
  await press("Finish the repair");
  await press("Mark resolved");
  await expect(missing).toHaveText("Describe the repair first.");
  await panel.getByRole("textbox").fill("Replaced the outlet.");
  await quiet(page);
  // The step is saved, and the page has not read the cases again yet.
  const release = await hold(page, /\/api\/v1\/journeys/);
  await press("Mark resolved");
  await expect(page.locator(".toast")).toContainText("Repair resolved: Electrical sparks, bathroom");
  await expect(missing).toHaveCount(0);
  release();
  await expect(row("Electrical sparks, bathroom")).toHaveCount(0);
  await quiet(page);
  expect((await read(request, `work-orders/${id}`)).work_order.status).toBe("RESOLVED");
  await command(request, id, "CLOSE_WORK");
});

test("with letters twice as large nothing is squeezed to a few of them, and nothing sticks out", async ({ page, request }) => {
  const { items: [repair] } = await read(request, "journeys?workflow=MAINTENANCE&limit=1"), { items: [search] } = await read(request, "journeys?workflow=LEASING&limit=1");
  // As with the text size in the settings of the browser, which a style on the page is not the same as.
  await (await page.context().newCDPSession(page)).send("Page.setFontSizes", { fontSizes: { standard: 32 } });
  for (const path of [`/maintenance?case=${repair.id}`, "/context", `/journeys/${repair.id}`, `/journeys/${search.id}`, "/activity"]) {
    await page.goto(path, { waitUntil: "networkidle" });
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe("32px");
    const narrow = await page.locator("main :is(dd, .log-text)").filter({ visible: true }).evaluateAll((values) => values.filter((value) => value.getBoundingClientRect().width < 128).map((value) => value.textContent));
    expect(narrow, path).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path).toBe(true);
  }
});
