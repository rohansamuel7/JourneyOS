import { expect, type Page as BrowserPage } from "@playwright/test";
import { allRead, look, openRecords, openToday, read, test } from "./today-page";

const ink = "rgb(21, 22, 28)";

test("the reporting period and the counting rules are one slim line without a box, right under the cards", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openToday(page);
  const line = page.getByRole("region", { name: "About these figures", exact: true }), place = async (selector: string) => (await page.locator(selector).boundingBox())!;
  expect(await line.evaluate((element) => element.previousElementSibling!.className)).toBe("figures");
  const cards = await place(".figures"), notes = await place(".figure-notes"), work = await place(".today");
  expect([notes.y - cards.y - cards.height, notes.height, work.y - notes.y - notes.height].map(Math.round)).toEqual([12, 24, 12]);
  expect(await look(page, ".figure-notes", "background-color", "border-top-width", "box-shadow")).toEqual(["rgba(0, 0, 0, 0)", "0px", "none"]);
  const words = await place(".metric-period"), rules = await place(".figure-notes summary");
  expect(rules.x).toBeGreaterThan(words.x + words.width);
  // Its last letter ends with the cards.
  const end = await page.locator(".figure-notes summary").evaluate((control) => { const name = document.createRange(); name.selectNodeContents(control); return name.getBoundingClientRect().right; });
  expect(end).toBeCloseTo(cards.x + cards.width, 0);
  // Opening the rules leaves the line where it is.
  await line.getByText("How these are counted", { exact: true }).click();
  await expect(line.locator("dd")).toHaveCount(4);
  await expect(line.locator("dd").first()).toBeVisible();
  expect((await place(".metric-period")).y).toBe(words.y);
  // On a phone the words wrap, and the control follows the last of them instead of taking a row of its own.
  await line.getByText("How these are counted", { exact: true }).click();
  for (const [size, rows] of [[1440, 1], [390, 3]]) {
    await page.setViewportSize({ width: size, height: 1000 });
    expect((await place(".figure-notes")).height, `${size}px`).toBeLessThanOrEqual(rows * 24);
    await page.locator(".figure-notes summary").scrollIntoViewIfNeeded();
    // Nothing around it lies over the 44px that can be pressed.
    const { x, y, width, height } = await place(".figure-notes summary");
    expect(height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(([middle, top, bottom]) => [top, bottom].map((edge) => document.elementFromPoint(middle, edge)?.tagName), [x + width / 2, y + 1, y + height - 1]), `${size}px`).toEqual(["SUMMARY", "SUMMARY"]);
  }
});

test("with larger letters nothing covers anything else, breaks in two or sticks out", async ({ page }) => {
  await openToday(page);
  await openRecords(page, "Customer cases");
  await allRead(page);
  await page.getByText("How these are counted", { exact: true }).click();
  for (const width of [320, 375, 1360, 1536, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const size of ["100%", "125%", "150%", "200%"]) {
      const wrong = await page.evaluate((fontSize) => {
        document.documentElement.style.fontSize = fontSize;
        const ink = (element: Element) => { const words = document.createRange(); words.selectNodeContents(element); return words.getBoundingClientRect(); };
        const cross = (a: DOMRect, b: DOMRect) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
        // A block counts up to 100 cases, and an apartment can have a longer number or a name with a space. A lit window has less room.
        document.querySelectorAll(".mix-total > strong").forEach((number) => { number.textContent = "100"; });
        const windows = [...document.querySelectorAll<HTMLElement>(".window > span")], long = document.querySelector<HTMLElement>("button.window > span")!, named = windows.find((name) => name !== long)!;
        long.textContent = "1204B"; named.textContent = "Unit 201";
        const found = [["the period is covered", ".metric-period", ".figure-notes :is(dt, dd)"], ["the number is covered", ".mix-total > strong", ".mix-parts > span"]].filter(([, one, others]) =>
          [...document.querySelectorAll(one)].some((part) => [...part.closest(".figure-notes, .mix-type")!.querySelectorAll(others)].some((other) => cross(ink(part), other.getBoundingClientRect())))).map(([name]) => name);
        if (windows.some((number) => number !== named && number.offsetHeight > 1.9 * parseFloat(getComputedStyle(number).fontSize))) found.push("an apartment number breaks");
        if (windows.some((name) => (name !== long || fontSize === "100%") && name.scrollWidth > name.clientWidth)) found.push("the name of an apartment is cut");
        if ([...document.querySelectorAll(".mix-type")].some((block) => block.scrollWidth > block.clientWidth)) found.push("something sticks out of a type block");
        if (document.documentElement.scrollWidth > innerWidth) found.push("the page is wider than the window");
        return found;
      }, size);
      expect(wrong, `${width}px with letters at ${size}`).toEqual([]);
    }
  }
});

test("on a phone every filter of the list is large enough for a finger", async ({ page }) => {
  await openToday(page);
  for (const width of [320, 375, 430]) {
    await page.setViewportSize({ width, height: 812 });
    const filters = await page.locator(".task-head .segments button").evaluateAll((buttons) => buttons.map((button) => { const { width, height } = button.getBoundingClientRect(); return [button.textContent, width >= 44, height >= 44]; }));
    expect(filters, `${width}px`).toEqual([["All", true, true], ["Maintenance", true, true], ["Leasing", true, true]]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}px`).toBe(true);
  }
});

test("recent activity shows its lines whole, also where its two columns are narrow", async ({ page }) => {
  // A message of the usual length, whatever earlier tests have saved.
  const words = "The pantry light flickers when the door closes.";
  await page.route(/\/timeline\?/, async (route) => {
    const response = await route.fetch(), saved = await response.json(), { interactions } = saved;
    await route.fulfill({ response, json: { ...saved, interactions: { ...interactions, items: interactions.items.map((item: object) => ({ ...item, event_type: "MESSAGE", message: words })) } } });
  });
  await openToday(page);
  await openRecords(page, "Customer cases");
  await allRead(page);
  const lines = page.locator(".columns .row :is(strong, p)");
  await expect(lines.filter({ hasText: words })).toHaveCount(4);
  for (const width of [375, 700, 1104, 1200, 1296, 1400]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => lines.evaluateAll((all) => all.filter((line) => line.scrollWidth > line.clientWidth + 1 || line.scrollHeight > line.clientHeight + 1).map((line) => line.textContent)), { message: `${width}px` }).toEqual([]);
  }
});

test("on a screen more than 1600 pixels wide the sky is about 50px shorter, in proportion, and stays easy to read and press", async ({ page, browser }) => {
  // Windows often shows a screen with 1920 pixels at 125%. The page then has 1536 of them.
  const enlarged = await browser.newPage({ deviceScaleFactor: 1.25 });
  for (const screen of [page, enlarged]) await openToday(screen);
  const sizes = async (screen: BrowserPage, width: number) => {
    await screen.setViewportSize({ width, height: 1080 });
    return screen.evaluate(() => {
      const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect(), lit = document.querySelector<HTMLElement>("button.window")!, window = lit.getBoundingClientRect();
      const reaches = (x: number, y: number) => document.elementFromPoint(window.x + window.width / 2 + x, window.y + window.height / 2 + y)?.closest("button") === lit;
      return { sky: box(".sky").height, building: [box(".building").width, box(".building").height], work: box(".today").top,
        number: parseFloat(getComputedStyle(lit).fontSize) * window.width / lit.offsetWidth, press: [[-21.5, 0], [21.5, 0], [0, -21.5], [0, 21.5]].every(([x, y]) => reaches(x, y)) };
    });
  };
  const usual = await sizes(page, 1600);
  for (const [screen, width] of [[page, 1280], [page, 1536], [enlarged, 1280]] as const) expect((await sizes(screen, width)).sky, `${width}px`).toBe(usual.sky);
  for (const [screen, width] of [[page, 1601], [page, 1920], [page, 2560], [enlarged, 1536]] as const) {
    const wide = await sizes(screen, width);
    expect(usual.sky - wide.sky, `${width}px`).toBeGreaterThan(45);
    expect(usual.sky - wide.sky, `${width}px`).toBeLessThan(55);
    for (const [index, size] of wide.building.entries()) expect(size / usual.building[index]).toBeCloseTo(wide.sky / usual.sky, 1);
    // The room goes to the work below it.
    expect(usual.work - wide.work).toBeCloseTo(usual.sky - wide.sky, 0);
    expect(wide.number).toBeGreaterThanOrEqual(13);
    expect(wide.press, "44px to press").toBe(true);
  }
  await enlarged.close();
});

test("about 20px of sky stay empty between the filters and the letters of the headline", async ({ page }) => {
  await openToday(page);
  for (const width of [320, 375, 768, 1024, 1280, 1600, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    // Boxes say little here, because they are larger than what is drawn in them. So this looks at a picture, from the middle of the filters to the middle of the first letters.
    const area = await page.evaluate(() => {
      const { y } = document.querySelector(".sky-filters")!.getBoundingClientRect(), words = document.querySelector(".sky h1")!.getBoundingClientRect();
      return { x: words.x, y: y + 20, width: 250, height: words.y + 20 - y - 20 };
    });
    const empty = await page.evaluate(async (data) => {
      const picture = new Image(); picture.src = `data:image/png;base64,${data}`; await picture.decode();
      const pen = new OffscreenCanvas(picture.width, picture.height).getContext("2d")!; pen.drawImage(picture, 0, 0);
      return Array.from({ length: picture.height }, (_, row) => new Set(new Uint32Array(pen.getImageData(0, row, picture.width, 1).data.buffer)).size).filter((colors) => colors === 1).length;
    }, (await page.screenshot({ clip: area })).toString("base64"));
    expect(empty, `${width}px`).toBeGreaterThanOrEqual(19);
    expect(empty, `${width}px`).toBeLessThanOrEqual(22);
  }
});

test("the lower half has the solid blocks of the design in both themes, without borders", async ({ page }) => {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await openToday(page);
    await expect(page.locator("html")).toHaveAttribute("data-theme", colorScheme);
    const blocks = { ".trend": "rgb(191, 224, 255)", '.mix-type[data-kind="LEASING"]': "rgb(125, 162, 255)", '.mix-type[data-kind="MAINTENANCE"]': "rgb(255, 138, 105)" };
    for (const [block, color] of Object.entries(blocks)) {
      expect(await look(page, block, "background-color", "color", "border-top-width", "box-shadow", "background-image"), `${colorScheme} ${block}`).toEqual([color, ink, "0px", "none", "none"]);
    }
    await expect(page.locator(".plot-dot")).toBeVisible();
    expect(await look(page, ".trend polyline", "stroke", "stroke-width", "fill")).toEqual([ink, "6px", "none"]);
    expect(await look(page, ".plot-dot", "background-color")).toEqual(["rgb(255, 107, 69)"]);
    expect((await look(page, ".plot-line", "border-top-color"))[0]).toMatch(/\/ 0\.1\)$/);
    expect(parseFloat((await look(page, ".mix-total > strong", "font-size"))[0])).toBeGreaterThanOrEqual(80);
  }
});

test("a status has a plain dot, and nothing in the app looks like it is spinning", async ({ page, request }) => {
  test.setTimeout(60000);
  const { items: [journey] } = await read(request, "journeys"), { items: [search] } = await read(request, "journeys?workflow=LEASING");
  let dots = 0;
  for (const path of ["/", "/journeys", `/journeys/${journey.id}`, `/journeys/${search.id}`, "/leasing", "/maintenance", "/context", "/activity", "/evaluations"]) {
    await page.goto(path, { waitUntil: "networkidle" });
    if (path === "/") await openRecords(page, "Customer cases");
    // The connected records have a mark as well, and these ones have no sign of their own.
    if (path.startsWith("/journeys/")) {
      await page.getByLabel("Include recorded actions", { exact: true }).check();
      const action = page.getByRole("button", { name: /^Recorded action/ }).first();
      if (!await action.isVisible()) await page.getByRole("button", { name: /^Show all \d+ stops$/ }).click();
      await expect(action).toBeVisible();
    }
    // A mark is a filled dot or a drawn sign with a meaning, never only the outline of a circle or a part of one, also not around a dot.
    const marks = await page.locator(":is(.state-label, .connection-status, .task-steps, .type-icon) svg").evaluateAll((drawings) => drawings.map((drawing) => {
      const shapes = [...drawing.children], empty = shapes.some((shape) => getComputedStyle(shape).stroke !== "none");
      return shapes.some((shape) => shape.tagName !== "circle") ? "sign" : shapes.length === 1 && !empty ? "dot" : "ring";
    }));
    expect(marks, path).not.toContain("ring");
    dots += marks.filter((mark) => mark === "dot").length;
    // How far a case has got is shown with dots too. The one for now is the largest and what may follow has the smallest, so nobody needs the color.
    const steps = await page.locator(".case-progress li").evaluateAll((items) => items.map((item) => { const { borderTopWidth, width } = getComputedStyle(item, "::before"); return [item.className, borderTopWidth, width].join(" "); }));
    expect(steps.filter((step) => !["done 0px 12px", "current 0px 16px", "ahead 0px 8px"].includes(step)), path).toEqual([]);
    if (path.startsWith("/journeys/")) expect(steps).toContain("current 0px 16px");
    await expect(page.locator(".animate-spin, :is(.state-label, .connection-status) [stroke-dasharray]"), path).toHaveCount(0);
  }
  expect(dots).toBeGreaterThan(0);
});

test("the blocks, their bars and All records can be told apart in Windows high contrast", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active", colorScheme: "dark" });
  await openToday(page);
  for (const part of [".trend", ".mix-type", ".all-records"]) expect(await look(page, part, "border-top-width", "border-top-style"), part).toEqual(["1px", "solid"]);
  const [paper] = await look(page, ".mix-type", "background-color"), fills = await page.locator(".mix-type").first().locator(".mix-parts [data-part]").evaluateAll((marks) => marks.map((mark) => getComputedStyle(mark).backgroundColor));
  expect(new Set(fills).size).toBe(3);
  expect(fills.filter((fill) => fill === paper).length).toBeLessThanOrEqual(1);
  // A chosen case has a frame, and nothing is painted over it.
  await openRecords(page, "Customer cases");
  await page.getByRole("table", { name: "Customer cases", exact: true }).getByRole("button").first().click();
  expect(await look(page, ".selected-run", "border-top-width", "border-top-style")).toEqual(["1px", "solid"]);
  expect(await page.locator(".selected-run > td").first().evaluate((cell) => getComputedStyle(cell, "::before").display)).toBe("none");
});
