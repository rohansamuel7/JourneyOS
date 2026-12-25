import { expect, test, type APIRequestContext, type Page, type Request } from "@playwright/test";
import { allRecords, openRecords, read, report } from "./today-page";

const api = "http://127.0.0.1:8000/api/v1";
const saveReport = "Save report and check urgency";

/** Keeps the page waiting for these answers until the returned function is called. */
async function hold(page: Page, url: RegExp): Promise<() => void> {
  let release = () => {};
  const released = new Promise<void>((resolve) => { release = resolve; });
  await page.route(url, async (route) => { await released; await route.continue(); });
  return () => release();
}

/** Asks for a work order for a new report, beside the list on Today, while the chart's counts are still loading. */
async function orderWhileReading(page: Page, request: APIRequestContext, message: string) {
  const { journey_id: id } = await report(request, message), answer = await hold(page, /\/api\/v1\/metrics\?end=/);
  await page.goto("/");
  const waiting = page.locator(".task").filter({ hasText: "Report ready for a work order" }), panel = page.getByRole("group", { name: "Selected case", exact: true });
  await waiting.first().click();
  await expect(panel.getByRole("blockquote")).toHaveText(message);
  await panel.getByLabel("Why is a new work order needed?", { exact: true }).fill("Nobody has looked at it.");
  const order = async () => {
    const saved = page.waitForResponse((response) => response.request().method() === "POST"), saving = panel.getByRole("button", { name: "Saving…", exact: true });
    await panel.getByRole("button", { name: "Create work order", exact: true }).click();
    await expect(saving).toBeVisible();
    return { saved, saving };
  };
  return { id, answer, order };
}

test("a save waits until the page has finished reading, because the API refuses one that overlaps a read", async ({ page, request }) => {
  const reading = new Set<object>(), readsDuringSave: number[] = [];
  page.on("request", (sent) => {
    if (!sent.url().startsWith(api)) return;
    if (sent.method() === "GET") reading.add(sent); else readsDuringSave.push(reading.size);
  });
  for (const over of ["requestfinished", "requestfailed"] as const) page.on(over as "requestfinished", (sent) => reading.delete(sent));
  const { answer, order } = await orderWhileReading(page, request, "The hallway light is flickering now and then.");
  const { rows } = await openRecords(page, "Work orders"), before = await rows.count();
  await order();
  expect(reading.size, "reads under way when the step was saved").toBeGreaterThan(0);
  expect(readsDuringSave).toEqual([]);
  answer();
  await expect(page.locator(".toast")).toContainText("Work order created: Report ready for a work order");
  expect(readsDuringSave).toEqual([0]);
  // The rest of the page follows, down to its table of work orders.
  await expect(rows).toHaveCount(before + 1);
});

test("a save that is still waiting is not lost when its form closes or the page changes", async ({ page, request }) => {
  const leave = { "its form closed": () => page.locator('.task[aria-pressed="false"]').first().click(),
    "the page changed": () => page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "AI performance" }).click() };
  const sent: Request[] = [];
  page.on("request", (read) => { if (read.method() === "GET" && read.url().startsWith(api)) sent.push(read); });
  for (const [how, go] of Object.entries(leave)) {
    const { id, answer, order } = await orderWhileReading(page, request, `The hallway fan hums at night, and ${how}.`), { saved, saving } = await order();
    const reads = sent.filter((read) => !read.failure());
    await go();
    await expect(saving).toHaveCount(0);
    answer();
    expect((await saved).ok(), how).toBe(true);
    // The API stays busy with a cancelled read, and may then refuse the save.
    expect(reads.filter((read) => read.failure()).map((read) => read.url()), how).toEqual([]);
    expect((await read(request, `journeys/${id}`)).journey.state, how).toBe("WORK_ORDER_CREATED");
    // The next report is saved outside the page, which does not wait for its reads.
    await page.waitForLoadState("networkidle");
  }
});

test("records asked for during a save wait until it is answered", async ({ page }) => {
  let saving = false, answer = () => {};
  const early: string[] = [], released = new Promise<void>((resolve) => { answer = resolve; });
  page.on("request", (sent) => { if (saving && sent.method() === "GET" && sent.url().startsWith(api)) early.push(sent.url()); });
  await page.route(/\/api\/v1\/events$/, async (route) => {
    saving = true;
    await released;
    const response = await route.fetch();
    saving = false;
    await route.fulfill({ response });
  });
  await page.goto("/maintenance");
  const reports = page.getByRole("region", { name: "Resident reports", exact: true }), rows = reports.locator("tbody tr");
  await expect(rows.first()).toBeVisible();
  const before = await rows.count(), sent = page.waitForRequest((request) => request.method() === "POST");
  await page.getByLabel(/^Describe it in .+ words$/).fill("The balcony door sticks when it rains.");
  await page.getByRole("button", { name: saveReport, exact: true }).click();
  await expect(page.getByRole("button", { name: "Saving report...", exact: true })).toBeVisible();
  await sent;
  await reports.getByRole("button", { name: "Refresh maintenance records" }).click();
  await expect(reports).toHaveAttribute("aria-busy", "true");
  await page.waitForTimeout(300); // Long enough for a read that does not wait to show itself.
  expect(early).toEqual([]);
  answer();
  await expect(reports).toHaveAttribute("aria-busy", "false");
  await expect(rows).toHaveCount(before + 1);
  expect(early).toEqual([]);
});

test("details stay on screen while they load again, but nothing can be saved from them until then", async ({ page, request }) => {
  const { id } = (await (await request.get(`${api}/journeys?workflow=MAINTENANCE&state=IN_PROGRESS`)).json()).items[0];
  await page.goto(`/maintenance?case=${id}`);
  const detail = page.getByRole("region", { name: "Maintenance request detail", exact: true });
  const note = detail.getByLabel("What was repaired?"), save = detail.getByRole("button", { name: "Mark resolved" });
  await note.fill("Replaced the seal.");
  await expect(save).toBeEnabled();
  const answer = await hold(page, /\/timeline\?/);
  await detail.getByRole("button", { name: "Refresh maintenance details" }).click();
  await expect(detail).toHaveAttribute("aria-busy", "true");
  await expect(save).toBeDisabled();
  await expect(note).toHaveValue("Replaced the seal.");
  answer();
  await expect(save).toBeEnabled();
});

test("a case stays on screen while it loads again, also when that fails", async ({ page, request }) => {
  const { id } = (await (await request.get(`${api}/journeys?workflow=LEASING`)).json()).items[0];
  await page.goto(`/journeys/${id}`);
  const history = page.getByRole("region", { name: "Chronological journey timeline", exact: true }), steps = history.locator("ol > li");
  const refresh = page.getByRole("button", { name: "Refresh case", exact: true }), record = history.getByRole("table", { name: "Recorded entries", exact: true });
  await history.getByText(/^Show all \d+ recorded entries$/).click();
  const before = await steps.count();
  const answer = await hold(page, /\/timeline\?/);
  await refresh.click();
  await expect(history).toHaveAttribute("aria-busy", "true");
  await expect(steps).toHaveCount(before);
  await expect(record).toBeVisible();
  answer();
  await expect(history).toHaveAttribute("aria-busy", "false");
  await expect(record).toBeVisible();
  await page.route(/\/timeline\?/, (route) => route.fulfill({ status: 503, body: "Unavailable" }));
  await refresh.click();
  await expect(page.locator(".data-error[role=alert]")).toContainText("503");
  await expect(steps).toHaveCount(before);
  await page.unroute(/\/timeline\?/);
  await refresh.click();
  await expect(page.locator(".data-error[role=alert]")).toHaveCount(0);
  await expect(history).toHaveAttribute("aria-busy", "false");
});

test("a customer list that fails to load offers another try, and a later failure keeps its rows", async ({ page }) => {
  let failing = true;
  await page.route(/\/api\/v1\/journeys\?.*LEASING/, (route) => failing ? route.fulfill({ status: 503, body: "Unavailable" }) : route.continue());
  await page.goto("/leasing");
  const again = page.getByRole("alert").getByRole("button", { name: "Try again", exact: true }), customers = page.locator(".leasing-journey");
  await expect(again).toBeVisible();
  await expect(customers).toHaveCount(0);
  failing = false;
  const answer = await hold(page, /\/api\/v1\/interactions\?/);
  await again.click();
  await expect(page.getByText("Loading customers...", { exact: true })).toBeVisible();
  answer();
  await expect(customers.first()).toBeVisible();
  await expect(again).toHaveCount(0);
  const before = await customers.count();
  failing = true;
  await page.getByRole("button", { name: "Refresh customers" }).click();
  await expect(again).toBeVisible();
  await expect(customers).toHaveCount(before);
});

test("a list keeps its rows, unfaded, until the filtered ones arrive", async ({ page }) => {
  for (const path of ["/", "/journeys"]) {
    await page.goto(path);
    if (path === "/") await openRecords(page, "Customer cases");
    const table = page.getByRole("table", { name: "Customer cases", exact: true }), rows = table.locator("tbody tr");
    const area = page.locator("[aria-busy]").filter({ has: table });
    await expect(area).toHaveAttribute("aria-busy", "false");
    const before = await rows.count();
    const answer = await hold(page, /\/api\/v1\/journeys\?.*LEASING/);
    await page.getByRole("combobox", { name: "Case type", exact: true }).selectOption("LEASING");
    await expect(area).toHaveAttribute("aria-busy", "true");
    await expect(rows).toHaveCount(before);
    await expect(area).toHaveCSS("opacity", "1");
    answer();
    await expect(area).toHaveAttribute("aria-busy", "false");
    expect(await rows.count()).toBeLessThan(before);
    for (const type of await rows.locator('[data-name="Case type"]').all()) await expect(type).toHaveText("Leasing");
  }
});

test("a type block on Today lists its own cases at once, and no others while the API is still answering", async ({ page, request }) => {
  await page.goto("/", { waitUntil: "networkidle" });
  const { section, toggle } = allRecords(page), blocks = page.getByRole("region", { name: "Journey distribution", exact: true }), kinds = section.locator('td[data-name="Case type"]');
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  // Every kind of case that is on screen in any frame.
  await page.evaluate(() => {
    const seen = new Set<string>(), look = () => { for (const cell of document.querySelectorAll('td[data-name="Case type"]')) seen.add(cell.textContent!); requestAnimationFrame(look); };
    Object.assign(window, { seen }); look();
  });
  for (const kind of ["Leasing", "Maintenance"]) {
    const type = kind.toUpperCase(), { total } = await read(request, `journeys?workflow=${type}`), listed = Math.min(total, 25), block = blocks.getByRole("button", { name: new RegExp(`^${kind}`) });
    const answer = await hold(page, new RegExp(`/api/v1/journeys\\?.*${type}`));
    await block.click();
    // The API has not answered yet.
    await expect(kinds).toHaveText(Array(listed).fill(kind));
    await expect(section).toContainText(`Showing ${listed} of ${total} cases`);
    await expect(block).toContainText("Shown below");
    if (kind === "Leasing") expect(await page.evaluate(() => [...(window as unknown as { seen: Set<string> }).seen])).toEqual(["Leasing"]);
    const early = await section.locator("tbody tr").allInnerTexts();
    answer();
    await expect(page.locator("[aria-busy]").filter({ has: section })).toHaveAttribute("aria-busy", "false");
    expect(await section.locator("tbody tr").allInnerTexts()).toEqual(early);
  }
});

test("paging waits for the filter that was just chosen, and does not move the page on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let answer = () => {}, first: { items: object[] } | undefined;
  const asked: string[] = [], released = new Promise<void>((resolve) => { answer = resolve; });
  await page.route(/\/api\/v1\/journeys\?/, async (route) => {
    const query = new URL(route.request().url()).searchParams, offset = Number(query.get("offset"));
    // The menu and the columns above the table read the cases too, 100 at a time.
    if (query.get("limit") !== "25") return route.continue();
    asked.push(`${query.get("workflow") ?? "every type"} from ${offset}`);
    if (query.has("workflow")) await released;
    const response = await route.fetch(), list = await response.json();
    first ??= list;
    // Two short pages of equal length, with different cases as in real use. The browser can hold its place on rows that stay.
    const half = Math.floor(first!.items.length / 2), items = offset ? first!.items.slice(-half) : first!.items.slice(0, half);
    await route.fulfill({ response, json: { ...list, items, offset, total: 50, has_more: offset === 0 } });
  });
  await page.goto("/journeys");
  const next = page.getByRole("button", { name: "Next cases", exact: true });
  await expect(next).toBeVisible();
  await page.getByRole("combobox", { name: "Case type", exact: true }).selectOption("LEASING");
  await next.focus();
  await page.keyboard.press("Enter");
  await expect(next).toBeFocused();
  answer();
  await expect(page.getByRole("region", { name: "Journey explorer", exact: true })).toHaveAttribute("aria-busy", "false");
  expect([...new Set(asked)]).toEqual(["every type from 0", "LEASING from 0"]);

  const before = await page.evaluate(() => scrollY);
  expect(before).toBeGreaterThan(0);
  await next.click();
  await expect(page.getByRole("button", { name: "Previous cases", exact: true })).toBeEnabled();
  expect([...new Set(asked)]).toEqual(["every type from 0", "LEASING from 0", "LEASING from 25"]);
  // These cases may need a line more or less than the last ones, so the page may end a little sooner.
  const [after, furthest] = await page.evaluate(() => [scrollY, document.documentElement.scrollHeight - innerHeight]);
  expect(after).toBeCloseTo(Math.min(before, furthest), -1);
});
