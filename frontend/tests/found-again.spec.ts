import { expect, type Page } from "@playwright/test";
import { hold, read, test } from "./today-page";

const gone = "11111111-2222-4333-8444-555555555555";
const menu = (page: Page, name: string) => page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name, exact: true });
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

test("a link to a case or an action that is not there says so, and the page stays usable", async ({ page, request }) => {
  const { items: [repair] } = await read(request, "journeys?workflow=MAINTENANCE&limit=1"), details = page.getByRole("group", { name: "Selected customer details", exact: true });
  // The sample data gets new numbers at every start, so an old tab can lead to a case that is gone. A repair never has offers.
  for (const id of [gone, repair.id]) {
    await page.goto(`/leasing?case=${id}`);
    await expect(details.getByRole("heading", { level: 2 })).toHaveText("Case not found");
    await expect(details.getByRole("alert")).toHaveText("No leasing case has this address. Choose a customer from the list.");
    await expect(details.getByRole("button")).toHaveCount(0);
  }
  await page.locator(".prospect").first().click();
  await expect(details.getByRole("alert")).toHaveCount(0);
  await expect(details.getByRole("heading", { level: 2 })).not.toHaveText("Case not found");

  const notice = page.getByRole("alert").filter({ hasText: "Case not found." });
  await page.goto(`/maintenance?case=${gone}`);
  await expect(notice).toBeVisible();
  await page.locator(".repair-list .task").first().click();
  await expect(notice).toHaveCount(0);
  await page.goto(`/context?case=${gone}`);
  await expect(notice).toBeVisible();
  await expect(region(page, "This case")).toBeVisible();
  await page.goto(`/activity?run=${gone}`);
  await expect(region(page, "Saved AI action").getByRole("heading", { level: 2 })).toHaveText("Action not found");
  await expect(region(page, "Saved AI action").getByRole("alert")).toHaveText("No AI action has this address. Choose one from the list.");

  // A case can also go while it is open. Trying again would never bring it back.
  await page.goto(`/journeys/${repair.id}`);
  await expect(region(page, "Case history")).toBeVisible();
  await page.route(`**/api/v1/journeys/${repair.id}`, (route) => route.fulfill({ status: 404, json: {} }));
  await page.getByRole("button", { name: "Refresh case", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Case not found");
  await expect(page).toHaveTitle("Case not found | JourneyOS");
});

test("the Back button and a reload lead back to the case that was chosen", async ({ page }) => {
  const again = async (check: () => Promise<void>) => {
    await menu(page, "AI performance").click();
    await expect(page).toHaveURL("/evaluations");
    await page.goBack();
    await check();
    await page.reload();
    await check();
  };
  await page.goto("/context");
  const picker = page.getByRole("combobox", { name: "Choose a case", exact: true });
  await picker.selectOption({ index: 2 });
  const chosen = await picker.inputValue();
  await again(() => expect(picker).toHaveValue(chosen));

  await page.goto("/leasing");
  const card = page.locator(".prospect").nth(1);
  await card.click();
  await again(() => expect(card).toHaveAttribute("aria-pressed", "true"));

  await page.goto("/maintenance");
  const rows = page.locator(".repair-list .task"), title = page.getByRole("group", { name: "Selected maintenance details", exact: true }).getByRole("heading", { level: 2 });
  await rows.last().click();
  const name = await title.innerText();
  await again(() => expect(title).toHaveText(name));
  // One that was closed stays closed.
  await page.getByRole("button", { name: "Close report", exact: true }).click();
  await again(async () => { await expect(rows.first()).toBeVisible(); await expect(title).toHaveCount(0); });
});

test("the tab of a case has the name of its customer", async ({ page }) => {
  await page.goto("/journeys");
  const link = region(page, "All cases").getByRole("link", { name: /^View case for / }).first(), name = (await link.innerText()).trim();
  await link.click();
  await expect(page).toHaveTitle(new RegExp(`^${name}(: .+)? \\| JourneyOS$`));
  await menu(page, "Customer cases").click();
  await expect(page).toHaveTitle("Customer cases | JourneyOS");
  await page.goBack();
  await expect(page).toHaveTitle(new RegExp(`^${name}(: .+)? \\| JourneyOS$`));
});

test("AI activity and Customer cases show their lower blocks only once nothing can push them down", async ({ page }) => {
  for (const [path, first, lower] of [["/activity", /\/api\/v1\/agent-runs\?.*limit=24/, ["All actions", "AI settings"]], ["/journeys", /\/api\/v1\/journeys\?limit=100/, ["All cases"]]] as const) {
    const release = await hold(page, first);
    await page.goto(path);
    await expect(page.locator("main").getByText(/^Loading/).first()).toBeVisible();
    for (const name of lower) await expect(region(page, name)).toHaveCount(0);
    release();
    for (const name of lower) await expect(region(page, name)).toBeVisible();
  }
});

test("refreshing the AI settings neither empties them nor closes what was opened", async ({ page }) => {
  await page.goto("/activity");
  const settings = region(page, "AI settings"), mode = settings.getByLabel("Execution mode", { exact: true });
  await settings.locator("summary").first().click();
  await expect(mode).toBeVisible();
  const release = await hold(page, /\/api\/v1\/ai-status$/);
  await settings.getByRole("button", { name: "Refresh AI status", exact: true }).click();
  await expect(settings).toHaveAttribute("aria-busy", "true");
  await expect(mode).toBeVisible();
  release();
  await expect(settings).toHaveAttribute("aria-busy", "false");
  await expect(mode).toBeVisible();
});
