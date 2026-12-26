import { expect } from "@playwright/test";
import { rent, shownOf, within } from "../lib/format";
import { activityLine, displayMessage } from "../lib/presentation";
import { allRead, openRecords, test } from "./today-page";

test("internal fixture markers become factual labels and customer messages stay intact", () => {
  expect(displayMessage("Synthetic fixture: offer:2")).toBe("Offer recorded");
  expect(displayMessage("Synthetic fixture: a04d69ed-51af-430b-b353-3777c30a3599:CLOSED")).toBe("Case closed");
  expect(displayMessage("Synthetic fixture: unknown", "MESSAGE")).toBe("Message");
  expect(displayMessage("Synthetic fixture: id:AT_RISK")).toBe("Needs attention");
  expect(displayMessage("THE KITCHEN OUTLET IS SPARKING")).toBe("THE KITCHEN OUTLET IS SPARKING");
  expect(displayMessage("My request ID is 47NY, please help.")).toBe("My request ID is 47NY, please help.");
  // Nobody wrote a marker, so no list says that a customer did.
  const line = (message: string) => activityLine({ id: "saved", message, event_type: "MESSAGE", received_at: "2026-12-22T12:00:00Z" });
  expect([line("Synthetic fixture: id:AT_RISK"), line("Synthetic fixture: unknown"), line("The sink drips.")]).toEqual(["Demo record: needs attention", "Demo record", "The sink drips."]);
});

test("amounts, names inside a sentence and the size of a list are written as people write them", () => {
  expect([170000, 172550, 172505].map(rent)).toEqual(["$1,700", "$1,725.50", "$1,725.05"]);
  expect(["Water leak, kitchen", "HVAC, bedroom"].map(within)).toEqual(["water leak, kitchen", "HVAC, bedroom"]);
  const list = (listed: number, offset: number, total: number) => shownOf("cases", { items: Array(listed), offset, total });
  expect([list(1, 0, 1), list(14, 0, 14), list(25, 25, 54), list(4, 50, 54)]).toEqual(["1 case", "14 cases", "Cases 26 to 50 of 54", "Cases 51 to 54 of 54"]);
});

test("brand icon toggles both themes with keyboard and remembers the choice", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/");
  const toggle = page.getByRole("button", { name: "Switch to night" });
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  // The name says what a press does. A pressed state beside it would say the opposite.
  await expect(page.getByRole("button", { name: "Switch to day" })).not.toHaveAttribute("aria-pressed");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Customer cases", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Switch to day" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("theme follows system preference and still toggles when storage is unavailable", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", { get() { throw new DOMException("Unavailable", "SecurityError"); } });
  });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Switch to day" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: "Switch to night" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("main views omit seed identifiers and provenance clutter in both themes", async ({ page }) => {
  test.setTimeout(60000);
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  for (const theme of ["light", "dark"] as const) {
    await page.goto("/");
    if (theme === "dark") await page.getByRole("button", { name: "Switch to night" }).click();
    for (const route of ["/", "/journeys", "/context", "/leasing", "/maintenance", "/activity", "/evaluations"]) {
      await page.goto(route, { waitUntil: "networkidle" });
      await expect(page.locator(".data-loading")).toHaveCount(0);
      if (route === "/") {
        await openRecords(page, "Customer cases");
        await allRead(page);
      }
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      const visible = await page.locator("main").innerText();
      expect(visible).not.toMatch(/Synthetic fixture:|Derived from saved records|Latest within the first timeline|From loaded journeys/);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (route === "/journeys") {
        const cells = page.locator("tbody tr").first().locator("td");
        const latest = await cells.nth(3).boundingBox();
        const action = await cells.nth(4).boundingBox();
        expect(latest!.x + latest!.width).toBeLessThanOrEqual(action!.x + 1);
        await expect(cells.nth(3).locator(".event-time")).toBeVisible();
      }
    }
  }
});

test("recent customer activity includes the final timeline page", async ({ page, request }) => {
  const journeys = await (await request.get("http://127.0.0.1:8000/api/v1/journeys")).json();
  const id = journeys.items[0].id;
  const offsets: number[] = [];
  const interactions = Array.from({ length: 40 }, (_, index) => ({ id: `recent-check-${index}`,
    event_type: "MESSAGE", message: `Customer message ${index}`,
    received_at: new Date(Date.now() - (40 - index) * 1000).toISOString() }));
  await page.route(`**/api/v1/journeys/${id}/timeline?*`, async (route) => {
    const offset = Number(new URL(route.request().url()).searchParams.get("offset") || 0);
    offsets.push(offset);
    const actual = await (await route.fetch()).json();
    await route.fulfill({ json: { ...actual, interactions: { items: interactions.slice(offset, offset + 25),
      total: 40, limit: 25, offset, has_more: offset + 25 < 40 } } });
  });
  await page.goto("/");
  await openRecords(page);
  const feed = page.getByRole("region", { name: "Recent customer activity" });
  await expect(feed).toContainText("Customer message 39");
  await expect(feed).not.toContainText("Customer message 0");
  expect(offsets).toContain(15);
});
