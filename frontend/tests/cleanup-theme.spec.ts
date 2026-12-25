import { expect, test } from "@playwright/test";
import { displayMessage } from "../lib/presentation";
import { allRead, openRecords } from "./today-page";

test("internal fixture markers become factual labels and customer messages stay intact", () => {
  expect(displayMessage("Synthetic fixture: offer:2")).toBe("Offer recorded");
  expect(displayMessage("Synthetic fixture: a04d69ed-51af-430b-b353-3777c30a3599:CLOSED")).toBe("Case closed");
  expect(displayMessage("Synthetic fixture: unknown", "MESSAGE")).toBe("Message");
  expect(displayMessage("Synthetic fixture: id:AT_RISK")).toBe("Journey at risk");
  expect(displayMessage("THE KITCHEN OUTLET IS SPARKING")).toBe("THE KITCHEN OUTLET IS SPARKING");
  expect(displayMessage("My request ID is 47NY, please help.")).toBe("My request ID is 47NY, please help.");
});

test("brand icon toggles both themes with keyboard and remembers the choice", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/");
  const toggle = page.getByRole("button", { name: "Switch to night" });
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("button", { name: "Switch to day" })).toHaveAttribute("aria-pressed", "true");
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
