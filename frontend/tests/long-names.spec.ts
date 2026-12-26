import { expect, type Page } from "@playwright/test";
import { finish, read, report, test } from "./today-page";

// One of these saves a case, so they have to run after dashboard.spec.ts, which counts the records of a new database. The files run in the order of their names.

const surname = "Featherstonehaugh";

/** Shows everyone with a long name. Only this page gets it, so nothing is saved. */
async function longNames(page: Page) {
  await page.route(/\/api\/v1\//, async (route) => {
    const response = await route.fetch({ maxRetries: 3 }), text = await response.text();
    await route.fulfill({ response, body: text.replace(/"(display_name|label)":"Demo (?:resident|prospect)[^"]*"/g, `"$1":"Cholmondeley ${surname}"`) });
  });
}
/** Every word that starts on one line and goes on in the next. A word may do so after a hyphen. */
const broken = (page: Page) => page.locator("main").evaluate((main) => {
  const found = new Set<string>(), range = document.createRange(), walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (!node.parentElement!.checkVisibility()) continue;
    for (const { index, 0: word } of node.data.matchAll(/[^\s-]+/g)) {
      range.setStart(node, index); range.setEnd(node, index + word.length);
      if (new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size > 1) found.add(word);
    }
  }
  return [...found];
});

test("a long name stays in one piece on Connections and on the other pages that show it large", async ({ page, request }) => {
  test.setTimeout(60000);
  const [repair, search] = await Promise.all(["MAINTENANCE", "LEASING"].map(async (workflow) => (await read(request, `journeys?workflow=${workflow}`)).items[0].id));
  await longNames(page);
  for (const path of ["/context", `/journeys/${repair}`, `/journeys/${search}`, "/leasing", "/journeys"]) {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(path, { waitUntil: "networkidle" });
    await expect(page.locator("main").getByText(surname).filter({ visible: true }).first()).toBeVisible();
    // With the recorded actions the stops are as narrow as they get.
    const actions = page.getByRole("switch", { name: "Include recorded actions", exact: true });
    if (await actions.count()) await actions.check();
    for (const width of [375, 600, 768, 1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => broken(page), { message: `${path} at ${width}px` }).toEqual([]);
    }
  }
});

test("a name that fits keeps the size of the design", async ({ page }) => {
  await page.goto("/context", { waitUntil: "networkidle" });
  const size = (selector: string) => page.locator(selector).first().evaluate((element) => getComputedStyle(element).fontSize);
  expect(await size(".line-tile > strong")).toBe("20px");
  expect(await size(".line-name > h3")).toBe("34px");
});

test("on the narrowest screen a label goes under the words of its case instead of squeezing them", async ({ page, request }) => {
  const { work_order_id: order } = await report(request, "The living room lamp is sparking.");
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/journeys", { waitUntil: "networkidle" });
  await expect(page.locator(".board-button", { hasText: "Electrical sparks, living room" })).toContainText("Emergency");
  expect(await broken(page)).toEqual([]);
  await finish(request, order);
});
