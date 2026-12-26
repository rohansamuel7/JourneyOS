import { expect, type Locator } from "@playwright/test";
import { allRead, allRecords, look, openRecords, openToday, quiet, read, report, test } from "./today-page";

const names = ["Apartments", "People", "Work orders", "Customer cases"];

test("All records starts closed, says what it holds, and asks for nothing more until it is opened", async ({ page, request }) => {
  const asked: string[] = [];
  // The chosen case reads its own history with another limit.
  page.on("request", (sent) => { if (/\/(agent-runs|health)\b|\/timeline\?offset=0&limit=25\b/.test(sent.url())) asked.push(sent.url()); });
  await openToday(page);
  const { section, toggle, tabs } = allRecords(page);
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  const [homes, leads, residents, orders, cases] = (await Promise.all(["apartments", "customers?kind=PROSPECT", "customers?kind=RESIDENT", "work-orders", "journeys"]
    .map((list) => read(request, list)))).map(({ total }) => total);
  await expect(section).toContainText(`${homes} apartments, ${leads + residents} people, ${orders} work orders, ${cases} customer cases`);
  await expect(page.getByRole("table")).toHaveCount(0);
  for (const name of ["Recent AI actions", "Recent customer activity", "Service health"]) await expect(page.getByRole("region", { name, exact: true })).toHaveCount(0);
  expect(asked).toEqual([]);
  // Leasing and maintenance have their own pages in the menu.
  await expect(page.getByRole("button", { name: /^(Open|Close) (leasing|maintenance)$/ })).toHaveCount(0);

  // The whole bar opens it, not only its name.
  await section.scrollIntoViewIfNeeded();
  const { x, y, width } = (await section.boundingBox())!;
  await page.mouse.click(x + width - 12, y + 12);
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  // The mouse is still on it. Only the inside answers to that, so the card stays in sight.
  expect(await look(page, ".records-head", "background-color")).toEqual(await look(page, "body", "background-color"));
  expect(await look(page, ".all-records", "background-color")).not.toEqual(await look(page, "body", "background-color"));
  expect(await toggle.evaluate((element) => getComputedStyle(element, "::after").backgroundColor)).toBe("rgba(0, 0, 0, 0)");
  await expect(tabs).toHaveText(names);
  await expect(tabs.first()).toHaveAttribute("aria-pressed", "true");
  for (const name of ["Recent AI actions", "Recent customer activity", "Service health"]) await expect(section.getByRole("region", { name, exact: true })).toBeVisible();
  await expect(section.getByRole("status")).toContainText("Connected");
  await allRead(page);
  expect(asked.length).toBe(2 + Math.min(cases, 25));
});

test("All records opens, changes its table and closes with the keyboard alone", async ({ page }) => {
  await openToday(page);
  const { section, toggle, tabs } = allRecords(page);
  await page.getByRole("region", { name: "Cases by type", exact: true }).getByRole("button").last().focus();
  await page.keyboard.press("Tab");
  await expect(toggle).toBeFocused();
  // The ring goes around the whole bar.
  expect(await toggle.evaluate((element) => getComputedStyle(element, "::after").outlineStyle)).toBe("solid");
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  for (const [index, name] of names.entries()) {
    await page.keyboard.press("Tab");
    await expect(tabs.nth(index)).toBeFocused();
    await page.keyboard.press(index % 2 ? "Space" : "Enter");
    await expect(section.getByRole("table")).toHaveAccessibleName(name);
    await expect(section.getByRole("table").locator("tbody tr").first()).toBeVisible();
  }
  await toggle.focus();
  await page.keyboard.press("Space");
  await expect(section.getByRole("table")).toHaveCount(0);
  await expect(toggle).toBeFocused();
  // It opens again as it was left.
  await page.keyboard.press("Enter");
  await expect(section.getByRole("table")).toHaveAccessibleName("Customer cases");
});

test("the keyboard's ring has room around the chart, both blocks, the All records bar and a history's buttons, also in a low window", async ({ page }) => {
  // This much of a screen with 1920 x 1080 pixels at 125% is left for the page.
  await page.setViewportSize({ width: 1536, height: 730 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openToday(page);
  const { section, toggle, tabs } = allRecords(page);
  /** It is 3px wide and 2px away. The chart and the bar of All records have it around more than what is focused. */
  const ring = () => page.evaluate(() => {
    const active = document.activeElement!, bar = active.closest(".records-head"), { top, bottom } = (bar ?? active.closest(".trend") ?? active).getBoundingClientRect();
    const more = bar ? getComputedStyle(active, "::after") : { top: "0", bottom: "0" };
    return { of: active.getAttribute("aria-label") ?? active.textContent, top: top + parseFloat(more.top) - 5, bottom: bottom - parseFloat(more.bottom) + 5, end: innerHeight };
  });
  async function walk(key: string, stops: Locator[]) {
    for (const stop of stops) {
      await page.keyboard.press(key);
      await expect(stop).toBeFocused();
      const { of, top, bottom, end } = await ring();
      expect(top, `the upper edge around ${of}`).toBeGreaterThanOrEqual(0);
      expect(bottom, `the lower edge around ${of}`).toBeLessThanOrEqual(end);
    }
  }
  const blocks = page.getByRole("region", { name: "Cases by type", exact: true }).getByRole("button");
  const chart = page.getByRole("slider", { name: "Point on the open cases chart", exact: true }), history = section.getByRole("region", { name: "Case history", exact: true });
  await page.locator(".task-panel :is(a, button):visible").last().focus();
  await walk("Tab", [chart, blocks.first(), blocks.last(), toggle]);
  await page.keyboard.press("Enter");
  // The first tab is right below.
  expect((await ring()).bottom).toBeLessThan((await tabs.first().boundingBox())!.y);
  // The way back starts further down. The browser only moves the page as far as it has to, so each stop is first cut off at the top.
  await tabs.last().click();
  await tabs.first().focus();
  await page.evaluate(() => scrollBy(0, document.activeElement!.getBoundingClientRect().top - 40));
  await walk("Shift+Tab", [toggle]);
  await page.evaluate(() => scrollBy(0, document.querySelector(".mix-type")!.getBoundingClientRect().bottom - 150));
  await walk("Shift+Tab", [blocks.last(), blocks.first(), chart]);
  await page.setViewportSize({ width: 1536, height: 600 });
  await section.getByRole("table").getByRole("button").first().press("Enter");
  await walk("Tab", [history.getByRole("link", { name: "View full case", exact: true }), history.getByRole("button", { name: "Close history", exact: true })]);
});

test("a type block rises under a mouse, and after a tap it stays beside its neighbor", async ({ page, browser }) => {
  const tablet = await browser.newPage({ viewport: { width: 768, height: 1024 }, hasTouch: true, isMobile: true });
  for (const [screen, moved] of [[page, "0px -6px"], [tablet, "none"]] as const) {
    await screen.emulateMedia({ reducedMotion: "no-preference" });
    await openToday(screen);
    const block = screen.locator(".mix-type").last();
    if (screen === page) await block.hover(); else await block.tap();
    // A touch screen goes on as if a finger were still there.
    await expect.poll(() => block.evaluate((element) => [element.matches(":hover"), getComputedStyle(element).translate])).toEqual([true, moved]);
  }
  await tablet.close();
});

test("All records stays open and follows when the records are read again", async ({ page, request }) => {
  await openToday(page);
  const { section, rows } = await openRecords(page, "Customer cases"), { total: before } = await read(request, "journeys"), message = "The pantry shelf is loose.";
  await allRead(page);
  const { run_id: run } = await report(request, message);
  await page.getByRole("button", { name: "Refresh data", exact: true }).click();
  // The table holds one page, and the cases of other tests may have filled it.
  const listed = Math.min(before + 1, 25);
  await expect(rows).toHaveCount(listed);
  await expect(section).toContainText(before + 1 > listed ? `Cases 1 to ${listed} of ${before + 1}` : `${before + 1} cases`);
  await expect(section).toContainText(`${before + 1} customer cases`);
  await expect(section.getByRole("region", { name: "Recent AI actions", exact: true }).locator(`a[href="/activity?run=${run}"]`)).toBeVisible();
  await expect(section.getByRole("region", { name: "Recent customer activity", exact: true })).toContainText(message);
});

test("the table says when an offer has expired, as Customer cases does", async ({ page, request }) => {
  const { items } = await read(request, "journeys?workflow=LEASING"), { id } = items.find(({ state }: { state: string }) => state === "RECOVERED");
  const { subject: { display_name: name } } = await read(request, `journeys/${id}`);
  // Offers last 15 minutes, so the answers about this one are prepared.
  const past = "2026-12-22T12:00:00Z";
  let expires = past, readable = true;
  await page.route(/\/api\/v1\/journeys(\?|\/[^/?]+$)/, async (route) => {
    const response = await route.fetch(), answer = await response.json(), own = answer.journey?.id === id;
    if (own && !readable) return route.fulfill({ status: 503, body: "Unavailable" });
    if (own) for (const offer of answer.offers) Object.assign(offer, { status: "OFFERED", expires_at: expires });
    for (const journey of [answer.journey, ...answer.items ?? []]) if (journey?.id === id) journey.state = "ALTERNATIVE_OFFERED";
    await route.fulfill({ response, json: answer });
  });
  const status = page.getByRole("table", { name: "Customer cases", exact: true }).getByRole("row").filter({ hasText: name }).first().locator('td[data-name="Status"]');
  const refresh = () => page.getByRole("button", { name: "Refresh data", exact: true }).click();
  await openToday(page);
  await page.getByRole("region", { name: "Cases by type", exact: true }).getByRole("button", { name: /^Leasing/ }).click();
  await quiet(page);
  await expect(status).toHaveText("Offer expired");
  expires = "2099-12-22T12:00:00Z";
  await refresh();
  await expect(status).toHaveText("Offer ready");
  // Without its offers nobody can say which of the two it is.
  readable = false;
  await refresh();
  await expect(status).toHaveText("Offer to check");
  await quiet(page);

  expires = past;
  readable = true;
  await page.goto("/journeys");
  await page.getByLabel("Case type", { exact: true }).selectOption("LEASING");
  await quiet(page);
  await expect(status).toHaveText("Offer expired");
});

for (const [width, height] of [[1360, 860], [375, 812]]) {
  test(`a type block brings its cases into view and takes the keyboard there at ${width}px`, async ({ page, request }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width, height });
    await openToday(page);
    const { section, toggle } = allRecords(page), types = page.getByRole("region", { name: "Cases by type", exact: true });
    for (const kind of ["Leasing", "Maintenance"]) {
      const { total } = await read(request, `journeys?workflow=${kind.toUpperCase()}`), block = types.getByRole("button", { name: new RegExp(`^${kind}`) });
      await expect(block).toContainText(new RegExp(`^${kind} ${total} cases? Needs attention \\d+ Under way \\d+ Finished \\d+ Show these cases $`));
      // Each part of the bar is as long as its count.
      const counts = (await block.locator(".mix-parts strong").allInnerTexts()).map(Number).filter((count) => count > 0);
      const bar = await block.locator(".mix-bar > span").evaluateAll((parts) => parts.map((part) => part.getBoundingClientRect().width));
      expect(bar).toHaveLength(counts.length);
      for (const [index, count] of counts.entries()) expect(bar[index] / bar[0]).toBeCloseTo(count / counts[0], 1);
      if (kind === "Leasing") { await block.focus(); await page.keyboard.press("Enter"); } else await block.click();
      await expect(section).toBeFocused();
      await expect(section.locator('td[data-name="Case type"]')).toHaveText(Array(Math.min(total, 25)).fill(kind));
      await expect(toggle).toBeInViewport({ ratio: 1 });
      await expect(section.getByRole("table").getByRole("button").first()).toBeInViewport({ ratio: 1 });
      await page.keyboard.press("Tab");
      await expect(toggle).toBeFocused();
    }
  });
}
