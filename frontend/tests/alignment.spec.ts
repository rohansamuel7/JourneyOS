import { expect, type Locator, type Page } from "@playwright/test";
import { allRead, flooding, openRecords, test } from "./today-page";

const api = "http://127.0.0.1:8000/api/v1";
const pages = ["/", "/journeys", "/leasing", "/maintenance", "/context", "/activity", "/evaluations"];
const tables = [["/", "Customer cases"], ["/", "Apartments"], ["/", "People"], ["/", "Work orders"], ["/journeys", "Customer cases"],
  ["/maintenance", "Maintenance reports"]] as const;

// People see a scrollbar, and it takes 15px from the page. Playwright hides it unless told not to.
test.use({ launchOptions: { args: ["--disable-background-networking"], ignoreDefaultArgs: ["--hide-scrollbars"] } });

async function open(page: Page, path: string, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(path, { waitUntil: "networkidle" });
  await expect(page.locator(".data-loading")).toHaveCount(0);
}

async function openTable(page: Page, [path, name]: typeof tables[number], width: number) {
  await open(page, path, width);
  if (path === "/") await openRecords(page, name);
  return page.getByRole("table", { name, exact: true });
}

/** Where the first words of each element start, and the line they stand on, whatever their size and the space around them. */
const words = (target: Locator) => target.evaluateAll((elements) => elements.map((element) => {
  const text = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, (node) => node.textContent?.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP).nextNode() as Text;
  const range = document.createRange();
  range.selectNodeContents(text);
  const { left } = range.getClientRects()[0];
  // An empty inline block stands on the line of the words beside it. The wrapper keeps the two together in a flex box.
  const wrapper = document.createElement("measured-words"), mark = document.createElement("measured-line");
  mark.style.display = "inline-block";
  text.replaceWith(wrapper);
  wrapper.append(mark, text);
  const line = mark.getBoundingClientRect().bottom;
  wrapper.replaceWith(text);
  return { left, line };
}));
const spread = (values: number[]) => Math.max(...values) - Math.min(...values);

test("the four dashboard figures share their lines, however long a name is and also without a figure", async ({ page, request }) => {
  const missing = await (await request.get(`${api}/metrics`)).json();
  Object.assign(missing.metrics.average_maintenance_resolution_time, { value: null, numerator: 0, denominator: 0 });
  await page.route(/\/api\/v1\/metrics\?/, (route) => route.fulfill({ json: missing }));
  await open(page, "/", 1440);
  await expect(page.locator(".metric-value").nth(2)).toHaveText("No cases");
  await page.getByText("How these are counted", { exact: true }).click();
  const names = page.locator(".metric-name"), figures = page.locator(".metric-value"), notes = page.locator(".figure-notes dt"), rules = page.locator(".figure-notes dd");
  for (const wrapped of [false, true]) {
    if (wrapped) await names.nth(1).evaluate((name) => { name.textContent = "A name so long that it cannot fit on one line at any of these widths"; });
    for (const [width, columns] of [[1440, 4], [1280, 4], [1024, 2], [768, 2]]) {
      await page.setViewportSize({ width, height: 900 });
      for (const part of [names, figures, notes, rules]) {
        const lines = (await words(part)).map(({ line }) => line);
        expect(lines).toHaveLength(4);
        for (let row = 0; row < 4; row += columns) expect(spread(lines.slice(row, row + columns)), `${part} at ${width}px`).toBeLessThanOrEqual(1);
      }
      const cards = await Promise.all((await page.locator(".metric-card").all()).map((card) => card.boundingBox()));
      expect(spread(cards.slice(0, columns).map((card) => card!.height)), `cards at ${width}px`).toBeLessThanOrEqual(1);
      // Each rule stands under the card it belongs to.
      for (const [index, note] of (await notes.all()).entries()) expect(Math.abs((await note.boundingBox())!.x - cards[index]!.x), `rule ${index + 1} at ${width}px`).toBeLessThanOrEqual(1);
    }
  }
});

test("the words in every table row sit on one line, and the first column starts under the panel's own words", async ({ page }) => {
  for (const each of tables) {
    const [path, name] = each, table = await openTable(page, each, 1280), rows = await table.locator("tbody tr").all();
    expect(rows.length).toBeGreaterThan(0);
    for (const [index, row] of rows.entries()) {
      expect(spread((await words(row.locator("td:visible"))).map(({ line }) => line)), `${path} ${name}, row ${index + 1}`).toBeLessThanOrEqual(1);
    }
    // All records on Today has 30px around its words, and the white cards on Maintenance and Customer cases have 16px.
    const [frame, edge] = path === "/" ? ["section[contains(@class, 'all-records')]", 30] as const : ["div[contains(@class, 'block-card')]", 16] as const;
    const panel = (await table.locator(`xpath=ancestor::${frame}[1]`).boundingBox())!;
    for (const { left } of await words(table.locator("tr > :first-child"))) expect(Math.abs(left - panel.x - edge), `${path} ${name}`).toBeLessThanOrEqual(1);
    if (path === "/") expect(Math.abs((await words(page.locator("#records-heading")))[0].left - panel.x - edge), "the section's own name").toBeLessThanOrEqual(1);
  }
});

test("the controls above a list end on the edge of its panel", async ({ page }) => {
  for (const path of pages) {
    await open(page, path, 1440);
    for (const width of [1440, 1280, 768, 375]) {
      await page.setViewportSize({ width, height: 900 });
      const gaps = await page.locator(":is(.panel-header, .color-block) > .toolbar").evaluateAll((toolbars) => toolbars.map((toolbar) => {
        const frame = toolbar.parentElement!, controls = [...toolbar.children].map((control) => control.getBoundingClientRect());
        const line = controls.filter(({ top }) => Math.abs(top - controls[0].top) < 10);
        return frame.getBoundingClientRect().right - parseFloat(getComputedStyle(frame).paddingRight) - Math.max(...line.map(({ right }) => right));
      }));
      if (["/journeys", "/maintenance", "/activity"].includes(path)) expect(gaps, path).toHaveLength(1);
      for (const gap of gaps) expect(Math.abs(gap), `${path} at ${width}px`).toBeLessThanOrEqual(1);
    }
  }
});

test("a long message gets the full width under its own line, and who and when keep their columns", async ({ page, request }) => {
  const { id } = (await (await request.get(`${api}/journeys?workflow=LEASING`)).json()).items[0];
  const history = await (await request.get(`${api}/journeys/${id}/timeline?limit=25`)).json();
  const message = "The heating has been off since Tuesday. ".repeat(20).trim();
  history.interactions.items[0].message = message;
  await page.route(`**/api/v1/journeys/${id}/timeline?*`, (route) => route.fulfill({ json: history }));
  await open(page, `/journeys/${id}`, 1280);
  const step = page.locator(".step").filter({ hasText: message }), headings = await words(page.locator(".step-names > span"));
  const parts = await words(step.locator(".step-what, .step-who, .step-when"));
  expect(parts).toHaveLength(3);
  expect(spread(parts.map(({ line }) => line))).toBeLessThanOrEqual(1);
  for (const [index, { left }] of parts.entries()) expect(Math.abs(left - headings[index].left)).toBeLessThanOrEqual(1);
  const quote = (await step.locator(".step-message").boundingBox())!;
  expect(Math.abs(quote.x - headings[0].left)).toBeLessThanOrEqual(1);
  expect(quote.x + quote.width).toBeGreaterThan(headings[2].left);
});

test("a table gives up columns before it hides any value sideways or cuts it short", async ({ page }) => {
  // The table with the most columns, holding the longest value each of them can have.
  await page.route(/\/api\/v1\/maintenance-requests\?/, async (route) => {
    const response = await route.fetch(), list = await response.json();
    const triage = { ...flooding, matched_rule_ids: ["IMMEDIATE_FIRE_SMOKE", "IMMEDIATE_GAS", "IMMEDIATE_ELECTRICAL", "IMMEDIATE_FLOODING"] };
    Object.assign(list.items[0], { journey_id: "a-case-of-its-own", category: "OTHER", location: "LIVING_AREA", urgency: "URGENT", outcome: "DUPLICATE_PREVENTED", triage, work_order_id: null, received_at: "2026-12-22T04:06:00Z" });
    await route.fulfill({ response, json: list });
  });
  // The longest name that the last update of a case can have.
  await page.route(/\/timeline\?/, async (route) => {
    const response = await route.fetch(), history = await response.json();
    Object.assign(history.events.items.at(-1), { kind: "WORK_ORDER_ASSOCIATED", to_state: null });
    await route.fulfill({ response, json: history });
  });
  for (const each of tables) {
    const [path, name] = each, table = await openTable(page, each, 1440), box = table.locator("..");
    await expect(box).toHaveAttribute("data-layout", "columns");
    if (path === "/journeys") await expect(table).toContainText("Work-order link confirmed");
    if (path === "/maintenance") await expect(table.getByRole("row").filter({ hasText: "Fire or smoke, gas leak, electrical sparks and flooding, living room" })).toContainText(/Emergency.*Duplicate avoided.*Needs review/);
    for (const width of [1366, 1280, 1240, 1200, 1024, 820, 768, 600, 375, 320, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => box.evaluate((element) => element.scrollWidth - element.clientWidth), `${path} ${name} at ${width}px`).toBe(0);
      const cut = await table.locator("td:visible").evaluateAll((cells) => cells.filter((cell) => cell.scrollWidth > cell.clientWidth).map((cell) => cell.textContent));
      expect(cut, `${path} ${name}, cut short at ${width}px`).toEqual([]);
      if (width === 1280) await expect(box).not.toHaveAttribute("data-layout", "list");
      if (width === 375) await expect(box).toHaveAttribute("data-layout", "list");
    }
    await expect(box).toHaveAttribute("data-layout", "columns");
  }
});

test("every page keeps the same left and right edges, and never needs sideways scrolling", async ({ page, request }) => {
  test.setTimeout(60000);
  const { items } = await (await request.get(`${api}/journeys`)).json();
  // 320px is also what a 1280px window leaves at 400 percent zoom.
  const widths = [1440, 1280, 1024, 768, 375, 320], edges = new Map(widths.map((width) => [width, [] as { left: number; right: number }[]]));
  for (const path of [...pages, `/journeys/${items[0].id}`]) {
    await open(page, path, widths[0]);
    if (path === "/") {
      await openRecords(page, "Customer cases");
      await allRead(page);
    }
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${path} at ${width}px`).toBeLessThanOrEqual(0);
      const [title] = await words(page.locator("main h1"));
      const blocks = await page.locator("main > :not(.page-header)").evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect())
        .filter(({ width: wide, height }) => wide > 0 && height > 0).map(({ left, right }) => ({ left, right })));
      expect(blocks.length, path).toBeGreaterThan(0);
      edges.get(width)!.push(...blocks);
      // On Today, AI activity and a case the title stands inside a block with other words, so those share an edge.
      // On the other pages of the design it stands 12px in from the cards, which have round corners there.
      const beside = path === "/" ? ".sky-top, .sky-line" : path === "/activity" ? ".activity-words > p" : path.startsWith("/journeys/") ? ".case-top > p" : undefined;
      const edge = beside ? (await words(page.locator(beside))).map(({ left }) => left) : [blocks[0].left + 12];
      expect(spread([title.left, ...edge]), `${path} title at ${width}px`).toBeLessThanOrEqual(1);
    }
  }
  for (const [width, found] of edges) {
    expect(spread(found.map(({ left }) => left)), `left edges at ${width}px`).toBeLessThanOrEqual(1);
    expect(spread(found.map(({ right }) => right)), `right edges at ${width}px`).toBeLessThanOrEqual(1);
  }
});
