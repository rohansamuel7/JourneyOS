import { expect, test } from "@playwright/test";
import { easternTime, easternTimeWithSeconds } from "../lib/format";
import { countLines, moments } from "../lib/trend";
import { allRead, openRecords } from "./today-page";

// The browser's clock, as far from Eastern time as the one the Playwright configuration gives these tests.
test.use({ timezoneId: "Asia/Tokyo" });

const year = new Date().getFullYear();

test("these tests do not run on Eastern time themselves", () => {
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe("Asia/Tokyo");
});

test("a time is written in Eastern time, with its year only when that is not this year", () => {
  expect(easternTime(`${year}-01-15T19:13:00Z`)).toBe("Jan 15, 2:13 PM EST");
  expect(easternTime(`${year}-07-04T16:05:00Z`)).toBe("Jul 4, 12:05 PM EDT");
  // Late evening in Eastern time is already the next day in UTC.
  expect(easternTime("2001-03-02T03:30:00Z")).toBe("Mar 1, 2001, 10:30 PM EST");
  expect(easternTimeWithSeconds(`${year}-01-15T19:13:07Z`)).toBe("Jan 15, 2:13:07 PM EST");
});

test("no screen shows UTC or the reader's own time zone", async ({ page, request }) => {
  test.setTimeout(60000);
  const cases = await (await request.get("http://127.0.0.1:8000/api/v1/journeys")).json();
  for (const path of ["/", "/journeys", `/journeys/${cases.items[0].id}`, "/leasing", "/maintenance", "/context", "/activity", "/evaluations"]) {
    await page.goto(path, { waitUntil: "networkidle" });
    await expect(page.locator(".data-loading")).toHaveCount(0);
    if (path === "/") {
      await openRecords(page, "Customer cases");
      await allRead(page);
    }
    expect(await page.locator("main").innerText(), path).not.toMatch(/\bUTC\b|GMT|JST|\d{2}:\d{2}:\d{2}(\.\d+)?Z/);
    const times = await page.locator("main time:visible").evaluateAll((elements) => elements.map((element) => [element.getAttribute("datetime")!, element.textContent!]));
    for (const [at, shown] of times) expect(shown, path).toBe(easternTime(at));
  }
});

test("a chart reads its period at round Eastern times, also when the clocks change", () => {
  const read = (start: string, end: string) => moments(Date.parse(start), Date.parse(end)).map(({ at, name }) => [new Date(at).toISOString().slice(5, 16), name]);
  expect(read("2026-12-21T22:00:30Z", "2026-12-22T22:00:30Z")).toEqual([["12-21T22:00", undefined], ["12-21T23:00", "6 PM"], ["12-22T02:00", undefined],
    ["12-22T05:00", "12 AM"], ["12-22T08:00", undefined], ["12-22T11:00", "6 AM"], ["12-22T14:00", undefined], ["12-22T17:00", "12 PM"],
    ["12-22T20:00", undefined], ["12-22T22:00", undefined]]);
  // On March 8, 2026 the clocks went from 2 AM to 3 AM, so 6 AM came an hour sooner in UTC.
  expect(read("2026-03-08T04:00:00Z", "2026-03-08T12:00:00Z")).toEqual([["03-08T04:00", undefined], ["03-08T05:00", "12 AM"], ["03-08T07:00", undefined],
    ["03-08T10:00", "6 AM"], ["03-08T12:00", undefined]]);
  expect(read("2026-12-15T22:00:00Z", "2026-12-22T22:00:00Z").map(([, name]) => name)).toEqual([undefined, "Wed", "Thu", "Fri", "Sat", "Sun", "Mon", "Tue", undefined]);
});

test("the lines behind a count are whole numbers that reach past the highest one", () => {
  expect([0, 1, 4, 5, 9, 23].map(countLines)).toEqual([[0, 1], [0, 1], [0, 1, 2, 3, 4], [0, 2, 4, 6], [0, 5, 10], [0, 10, 20, 30]]);
  for (const highest of [60, 180, 499, 1234, 98765]) {
    const lines = countLines(highest);
    expect(lines.length, String(highest)).toBeLessThanOrEqual(5);
    expect(lines.every(Number.isInteger), String(highest)).toBe(true);
    expect(lines[lines.length - 1], String(highest)).toBeGreaterThanOrEqual(highest);
  }
});
