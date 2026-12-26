import { expect, test, type Page } from "@playwright/test";
import { comeBack, command, finish, openRecords, openToday, quiet, read, report } from "./today-page";

const place = (page: Page) => page.evaluate(() => Math.round(scrollY));
const repairPanel = (page: Page) => page.getByRole("group", { name: "Selected maintenance details", exact: true });

test("a page that is read again leaves open what someone opened, and stays where it is", async ({ page, request }) => {
  const { items: [repair] } = await read(request, "journeys?workflow=MAINTENANCE&limit=1"), { items: [search] } = await read(request, "journeys?workflow=LEASING&limit=1");
  await page.clock.install();
  for (const path of [`/maintenance?case=${repair.id}`, `/leasing?case=${search.id}`]) {
    await page.goto(path, { waitUntil: "networkidle" });
    const details = page.locator("main details").filter({ has: page.locator("summary", { hasText: /^Technical details$/ }) }).first(), summary = details.locator("summary").first();
    await summary.press("Enter");
    await expect(details).toHaveAttribute("open", "");
    const before = await place(page);
    await comeBack(page);
    await expect(details).toHaveAttribute("open", "");
    await expect(summary).toBeFocused();
    expect(await place(page)).toBe(before);
  }

  // A history on Today is read again with the rest of the page.
  const { journey_id: journey, work_order_id: id } = await report(request, "The bathroom outlet is sparking.");
  await openToday(page);
  await openRecords(page, "Customer cases");
  await page.getByRole("table", { name: "Customer cases", exact: true }).getByRole("button").first().click();
  const history = page.getByRole("region", { name: "Case history", exact: true });
  await expect(history.getByRole("link", { name: "View full case", exact: true })).toHaveAttribute("href", `/journeys/${journey}`);
  await expect(history).toContainText("Messages received");
  await expect(history).not.toContainText("In progress");
  await quiet(page);
  await command(request, id, "START_WORK");
  await comeBack(page);
  await expect(history).toContainText("In progress");
  // Another table can be without this case, so then its history closes.
  await page.getByLabel("Case type", { exact: true }).selectOption("LEASING");
  await expect(history).toHaveCount(0);
  await quiet(page);
  await finish(request, id);
});

test("closing a message leaves the page where it is, and Undo shows the case again", async ({ page, request }) => {
  const { journey_id: journey, work_order_id: id } = await report(request, "The bathroom outlet is sparking.");
  await page.goto(`/maintenance?case=${journey}`, { waitUntil: "networkidle" });
  const panel = repairPanel(page), message = page.locator(".toast"), press = (name: string) => panel.getByRole("button", { name, exact: true }).click();
  // Not to the very end, because the page has more room there for as long as the message is open.
  const goDown = async () => { await quiet(page); await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight - innerHeight - 200)); return place(page); };
  await press("Start work");
  await expect(message).toContainText("Work started: Electrical sparks, bathroom");
  const down = await goDown();
  await expect(panel).not.toBeInViewport();
  await message.getByRole("button", { name: "Got it", exact: true }).click();
  await expect(message).toHaveCount(0);
  await expect(panel).toBeFocused();
  expect(await place(page)).toBe(down);

  await press("Mark as reviewed");
  await expect(message).toContainText("Electrical sparks case reviewed");
  await goDown();
  await message.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(panel).toBeFocused();
  await expect(panel).toBeInViewport();
  await quiet(page);
  await finish(request, id);
});
