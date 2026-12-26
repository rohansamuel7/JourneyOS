import { expect, type Page, type Route } from "@playwright/test";
import { command, finish, openToday, quiet, report, saves, started, test } from "./today-page";

const commands = "**/api/v1/work-orders/*/commands", refused = (route: Route) => route.fulfill({ status: 409, json: { detail: "Case changed." } }), lost = (route: Route) => route.abort("connectionreset");
const menu = (page: Page, name: string) => page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name, exact: true });

/** Answers the next request of this kind only when the returned function is called. */
async function hold(page: Page, path: string, end: (route: Route) => Promise<void>): Promise<() => void> {
  let answer = () => {};
  const asked = new Promise<void>((resolve) => { answer = resolve; });
  await page.route(path, async (route) => { await asked; await end(route); }, { times: 1 });
  return answer;
}

test("a review or a finished repair waits for a report that was not on screen yet, on Today and in Maintenance", async ({ page, request }) => {
  test.setTimeout(60000);
  const told = "reported this problem again", words = "Replaced the outlet.", { journey_id: journey, work_order_id: id } = await started(request, "The bathroom outlet is sparking.");
  const { row, panel, message, press } = await openToday(page), sent = saves(page), note = panel.getByLabel("What was repaired?", { exact: true });
  await row("Electrical sparks, bathroom").click();
  await expect(panel.getByRole("button", { name: "Mark as reviewed", exact: true })).toBeVisible();
  // The page looks for it before it sends the review, so it can say what is new.
  await report(request, "The bathroom outlet is sparking again, and there is smoke.");
  await press("Mark as reviewed");
  await expect(panel.getByRole("alert")).toContainText(told);
  await expect(panel.getByRole("heading", { level: 2 })).toHaveText("Fire or smoke and electrical sparks, bathroom");
  await expect(panel.getByRole("blockquote")).toContainText("there is smoke");
  await press("Finish the repair");
  await note.fill(words);
  await quiet(page);
  await report(request, "The bathroom outlet is sparking, and now there is fire.");
  await press("Mark resolved");
  await expect(panel.getByRole("blockquote")).toContainText("now there is fire");
  await expect(panel.getByRole("alert")).toContainText(told);
  await expect(note).toHaveValue(words);

  await page.goto(`/maintenance?case=${journey}`, { waitUntil: "networkidle" });
  const detail = page.getByRole("region", { name: "Maintenance request detail", exact: true }), review = detail.getByRole("button", { name: "Mark as reviewed", exact: true });
  await expect(review).toBeEnabled();
  await quiet(page);
  await report(request, "The bathroom outlet is sparking, and the smoke is back.");
  await review.click();
  await expect(detail.getByRole("alert")).toContainText(told);
  expect(sent).toEqual([]);
  // Now it is on screen.
  await review.click();
  await expect(message).toContainText("Fire or smoke and electrical sparks case reviewed");
  expect(sent).toHaveLength(1);

  // The same when it is not certain whether the last try was saved. Only then may the same step be sent again.
  const again = detail.getByRole("button", { name: "Retry last action", exact: true }), refresh = detail.getByRole("button", { name: "Refresh maintenance details", exact: true });
  await quiet(page);
  await report(request, "The bathroom outlet is sparking again.");
  await refresh.click();
  await page.route(commands, lost, { times: 1 });
  await review.click();
  await expect(detail.getByRole("alert")).toContainText("could not confirm that this was saved");
  await quiet(page);
  await report(request, "The bathroom outlet is sparking and smoking.");
  await again.click();
  await expect(detail.getByRole("alert")).toContainText(`could not confirm the last try, and somebody has ${told}`);
  expect(sent).toHaveLength(2);
  await refresh.click();
  await quiet(page);
  // The lost try was never saved. It was chosen before the last report, so the API refuses it, and the review is chosen once more.
  await again.click();
  await expect(detail.getByRole("alert")).toContainText("This case changed in the meantime, so your step was not saved.");
  await expect(again).toHaveCount(0);
  expect(sent).toHaveLength(3);
  expect(sent[2]).toEqual(sent[1]);
  await quiet(page);
  await review.click();
  await expect(message).toContainText("Fire or smoke and electrical sparks case reviewed");
  expect(sent).toHaveLength(4);
  await quiet(page);
  await finish(request, id);
});

test("a refused step keeps its case open with the reason and the words, also once the case has left the list", async ({ page, request }) => {
  const title = "Electrical sparks, bedroom", words = "Replaced the outlet and tested the circuit.", { work_order_id: id } = await started(request, "The bedroom outlet is sparking.");
  const { rows, row, panel, press } = await openToday(page), note = panel.getByLabel("What was repaired?", { exact: true }), heading = panel.getByRole("heading", { level: 2 });
  await row(title).click();
  await press("Finish the repair");
  await note.fill(words);
  // Somebody else has looked at it in the meantime, so it needs nobody now.
  await command(request, id, "REVIEW_WORK");
  await press("Mark resolved");
  await expect(rows.filter({ hasText: title })).toHaveCount(0);
  await expect(heading).toHaveText(title);
  await expect(panel.getByRole("alert")).toContainText("This case changed in the meantime, so your step was not saved.");
  await expect(note).toHaveValue(words);
  // Somebody else has finished it as well, so these words have no place any more.
  await quiet(page);
  await command(request, id, "RESOLVE_WORK", "Repaired by an electrician.");
  await press("Mark resolved");
  await expect(panel).toContainText("Nothing is waiting");
  await expect(panel).toContainText(`Not saved: “${words}”`);
  await expect(panel.getByRole("region", { name: "Safety guidance", exact: true })).toHaveCount(0);
  await rows.first().click();
  await expect(heading).not.toHaveText(title);
  await quiet(page);
  await command(request, id, "CLOSE_WORK");
});

test("the open case stays open after its own step, and when a more pressing one comes in", async ({ page, request }) => {
  const saved = []; for (const place of ["bathroom", "bedroom"]) saved.push(await report(request, `I smell gas in the ${place}.`));
  const { rows, panel, message, press } = await openToday(page), heading = panel.getByRole("heading", { level: 2 }), title = await heading.innerText();
  // Nobody has chosen this case. It is open because it was the first.
  await expect(rows.first()).toHaveAttribute("aria-pressed", "true");
  await press("Start work");
  await expect(message).toContainText(`Work started: ${title}`);
  await expect(rows.first()).toHaveAttribute("aria-pressed", "false");
  await expect(panel.getByRole("button", { name: "Mark as reviewed", exact: true })).toBeVisible();
  await expect(heading).toHaveText(title);
  await quiet(page);
  saved.push(await report(request, "There is a fire in the kitchen."));
  await page.getByRole("button", { name: "Refresh data", exact: true }).click();
  await expect(rows.first()).toContainText("Fire or smoke, kitchen");
  await expect(heading).toHaveText(title);
  await quiet(page);
  for (const { work_order_id: id } of saved) await finish(request, id);
});

test("a refresh that fails keeps the case, its words and the way to check an unconfirmed step", async ({ page, request }) => {
  const title = "Electrical sparks, bedroom", words = "Replaced the outlet.", { journey_id: journey, work_order_id: id } = await started(request, "The bedroom outlet is sparking.");
  const { row, panel, message, press } = await openToday(page), sent = saves(page), note = panel.getByLabel("What was repaired?", { exact: true }), warning = panel.getByRole("alert"), refresh = page.getByRole("button", { name: "Refresh data", exact: true });
  await row(title).click();
  await press("Finish the repair");
  await note.fill(words);
  await page.route(`**/api/v1/journeys/${journey}`, (route) => route.fulfill({ status: 503, body: "Unavailable" }), { times: 1 });
  await refresh.click();
  await expect(warning).toContainText("The newest details could not be loaded, so nothing can be saved here for now.");
  await expect(note).toHaveValue(words);
  await expect(panel.getByRole("button", { name: "Mark resolved", exact: true })).toHaveAttribute("aria-disabled", "true");
  await press("Try again");
  await expect(warning).toHaveCount(0);
  // The answer to the step gets lost, and then nothing can be read at all.
  await page.route(commands, async (route) => { expect((await route.fetch()).ok()).toBeTruthy(); await lost(route); }, { times: 1 });
  await press("Mark resolved");
  await expect(warning).toContainText("could not confirm that this was saved");
  const cases = /\/api\/v1\/journeys\?/, old = page.getByRole("alert").filter({ hasText: "The newest records could not be loaded. These are the ones from before." });
  await page.route(cases, (route) => route.fulfill({ status: 503, body: "Unavailable" }));
  await refresh.click();
  await expect(old).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("We could not check what needs you.");
  await expect(note).toHaveValue(words);
  await page.unroute(cases);
  await press("Retry last action");
  await expect(message).toContainText(`Repair resolved: ${title}`);
  await expect(old).toHaveCount(0);
  expect(sent[1]).toEqual(sent[0]);
  await quiet(page);
  await command(request, id, "CLOSE_WORK");
});

test("an unconfirmed step is told once another case is chosen, and what was said before never stands beside a refusal", async ({ page, request }) => {
  test.setTimeout(60000);
  const title = "Electrical sparks, kitchen", first = await started(request, "The bedroom outlet is sparking."), { journey_id: journey, work_order_id: id } = await started(request, "The kitchen outlet is sparking.");
  const { rows, row, panel, message, press } = await openToday(page), warning = panel.getByRole("alert"), another = rows.filter({ hasNotText: title }).first();
  const unconfirmed = `${title}: We could not confirm the last step. Open the case to see what was saved.`;
  await row("Electrical sparks, bedroom").click();
  await press("Mark as reviewed");
  await expect(message).toContainText("Electrical sparks case reviewed");
  await row(title).click();
  await page.route(commands, refused, { times: 1 });
  await press("Mark as reviewed");
  await expect(warning).toContainText("Case changed.");
  await expect(message).toHaveCount(0);
  await page.route(commands, lost, { times: 1 });
  await press("Mark as reviewed");
  await expect(warning).toContainText("could not confirm that this was saved");
  await another.click();
  await expect(message).toContainText(unconfirmed);
  await expect(message.getByRole("link", { name: "View case", exact: true })).toHaveAttribute("href", `/journeys/${journey}`);
  await message.getByRole("button", { name: "Close message", exact: true }).click();
  // The same when another case was chosen first, and the answer gets lost after that.
  const answer = await hold(page, commands, lost);
  await row(title).click();
  await press("Mark as reviewed");
  await expect(panel.getByRole("button", { name: "Saving…", exact: true })).toBeVisible();
  await another.click();
  answer();
  await expect(message).toContainText(unconfirmed);

  // Somebody else was faster with a work order, so the reason that was written here is not in it.
  await quiet(page);
  const { journey_id: waiting, request_id: asked } = await report(request, "The coat hook came loose."), { journey: { version } } = await (await request.get(`http://127.0.0.1:8000/api/v1/journeys/${waiting}`)).json();
  await page.getByRole("button", { name: "Refresh data", exact: true }).click();
  // Earlier tests can have left other reports with this title. The newest one comes first, once the list has been read again.
  await quiet(page);
  await row("Report ready for a work order").click();
  await expect(panel.getByRole("blockquote")).toHaveText("The coat hook came loose.");
  await panel.getByLabel("Why is a new work order needed?", { exact: true }).fill("It could hurt somebody.");
  await quiet(page);
  await request.post(`http://127.0.0.1:8000/api/v1/maintenance-requests/${asked}/work-order`, { headers: { Origin: "http://127.0.0.1:3000" }, data: { event_id: `faster:${asked}`, expected_journey_version: version, reason: "It is loose." } });
  await press("Create work order");
  await expect(message).toContainText("Repair needed: This report already had a work order, so your reason was not saved.");
  await quiet(page);
  for (const order of [first.work_order_id, id]) await finish(request, order);
});

test("an answer that comes once the page was left is told on the next one, and a report that was not saved waits in its form", async ({ page, request }) => {
  const title = "Electrical sparks, kitchen", words = "Replaced the outlet.", { journey_id: journey, work_order_id: id } = await started(request, "The kitchen outlet is sparking.");
  const { row, panel, message, press } = await openToday(page), saving = page.getByRole("button", { name: /^Saving/ });
  await row(title).click();
  await press("Finish the repair");
  await panel.getByLabel("What was repaired?", { exact: true }).fill(words);
  let answer = await hold(page, commands, refused);
  await press("Mark resolved");
  await expect(saving).toBeVisible();
  await menu(page, "Customer cases").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Everyone, and where they stand.");
  answer();
  await expect(message).toContainText(`${title}: Case changed. You wrote: “${words}”`);
  await message.getByRole("link", { name: "View case", exact: true }).click();
  await expect(page).toHaveURL(`/journeys/${journey}`);
  await expect(message).toHaveCount(0);

  await menu(page, "Maintenance").click();
  const field = page.getByLabel(/^Describe it in .+ words$/), save = page.getByRole("button", { name: "Save report and check urgency", exact: true }), sent = saves(page), gas = "There is a gas smell in the bathroom.";
  await field.fill(gas);
  answer = await hold(page, "**/api/v1/events", lost);
  await save.click();
  await expect(saving).toBeVisible();
  // Loading the page again would lose the answer, so the browser asks first.
  const asked = page.waitForEvent("dialog");
  await page.evaluate(() => { setTimeout(() => location.reload()); });
  const dialog = await asked;
  expect(dialog.type()).toBe("beforeunload");
  await dialog.dismiss();
  await menu(page, "Today").click();
  await expect(page.getByRole("heading", { level: 1 })).not.toHaveText("What needs fixing?");
  answer();
  await expect(message).toContainText("New report: We could not confirm that this was saved.");
  await message.getByRole("link", { name: "Open Maintenance", exact: true }).click();
  await expect(field).toHaveValue(gas);
  await expect(field).not.toBeEditable();
  await page.getByRole("button", { name: "Retry last action", exact: true }).click();
  await expect(message).toContainText("Report saved: bathroom, emergency");
  await expect(field).toHaveValue("");
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);

  // One that was saved is told as well, with the way to its safety notice.
  await field.fill("There is a gas smell in the bedroom.");
  answer = await hold(page, "**/api/v1/events", (route) => route.continue());
  await save.click();
  await expect(saving).toBeVisible();
  await menu(page, "AI activity").click();
  answer();
  await expect(message).toContainText("Report saved: bedroom, emergency");
  await message.getByRole("link", { name: "View case", exact: true }).click();
  await expect(page.getByRole("region", { name: "Safety guidance", exact: true })).toContainText("contact your local emergency services now");
  await quiet(page);
  await finish(request, id);
});
