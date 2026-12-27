import { expect, type Page } from "@playwright/test";
import path from "node:path";
import { setRent, test } from "./today-page";

const api = "http://127.0.0.1:8000/api/v1";

/** The chosen customer is at the top. Everything that is saved about them stands in the blocks below. */
const parts = (page: Page) => ({ work: page.getByRole("region", { name: "Leasing workspace", exact: true }), top: page.getByRole("group", { name: "Selected customer details", exact: true }),
  state: page.getByTestId("leasing-current-state"), offers: page.locator(".leasing-offer") });

/**
 * Shows a customer's case the way `scene` says at that moment. Offers last 15 minutes, so one that runs out is prepared
 * here, because the API would rightly refuse to end it early. `offers` gets the saved ones and answers with the shown ones.
 */
async function show(page: Page, id: string, scene: { state: string; version: number; offers: (saved: object[]) => object[] }) {
  const change = (pattern: RegExp, edit: (answer: never) => void) => page.route(pattern, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const response = await route.fetch(), answer = await response.json();
    edit(answer as never);
    await route.fulfill({ response, json: answer });
  });
  const now = () => ({ state: scene.state, version: scene.version });
  await change(/\/api\/v1\/journeys\?/, ({ items }: { items: { id: string }[] }) => items.filter((item) => item.id === id).forEach((item) => Object.assign(item, now())));
  await change(new RegExp(`/journeys/${id}$`), ({ journey }: { journey: object }) => { Object.assign(journey, now()); });
  await change(new RegExp(`/journeys/${id}/offers\\?`), (answer: { items: object[] }) => { answer.items = scene.offers(answer.items); });
}

test("the budget slider only explores, and reaches the same amounts however often it is moved", async ({ page }) => {
  const writes: string[] = [];
  page.on("request", (sent) => { if (!["GET", "OPTIONS"].includes(sent.method())) writes.push(sent.url()); });
  await page.goto("/leasing");
  await page.getByTestId("leasing-journey-ACTIVE").click();
  const { top } = parts(page), slider = top.getByRole("slider", { name: "Monthly budget", exact: true }), shown = top.locator(".budget-now");
  await expect(shown).toHaveText("$1,750Fits, with $50 to spare");
  for (const [key, budget, words] of [["Home", "1400", "$1,400$300 short for apartment 102"], ["End", "2000", "$2,000Fits, with $300 to spare"], ["Home", "1400", "$1,400$300 short for apartment 102"],
    ["ArrowRight", "1425", "$1,425$275 short for apartment 102"]]) {
    await slider.press(key);
    await expect(slider).toHaveValue(budget);
    await expect(shown).toHaveText(words);
  }
  await expect(top).toContainText("The saved budget is $1,750.");
  expect(writes).toEqual([]);
  await page.reload();
  await page.getByTestId("leasing-journey-ACTIVE").click();
  await expect(shown).toHaveText("$1,750Fits, with $50 to spare");
});

test("runs pricing rejection through an actual offer and explicit recovery", async ({ page, request }) => {
  await page.goto("/leasing");
  await page.getByTestId("leasing-journey-ACTIVE").click();
  const { work, top, state, offers } = parts(page);
  await expect(state).toHaveText("No offer yet");
  await expect(work.getByRole("region", { name: "Matching apartments", exact: true }).getByRole("heading", { name: "Apartment 102", exact: true })).toBeVisible();
  await expect(top.getByRole("heading", { name: "Apartment 102", exact: true })).toBeVisible();
  await work.getByLabel("Customer concern").fill("At $1,900 this is over my saved budget. Do you have a pet-friendly one-bedroom?");
  await work.getByRole("button", { name: "Create an offer", exact: true }).click();
  await expect(state).toHaveText("Offer ready");
  await expect(offers).toHaveCount(1);
  await expect(offers).toContainText("$1,700");
  // Left there, the same words could be saved twice, and the new offer would count as declined.
  await expect(work.getByLabel("Customer concern")).toHaveValue("");
  await expect(top.getByRole("button", { name: "They accepted", exact: true })).toBeEnabled();
  await top.getByRole("button", { name: "They accepted", exact: true }).click();
  await expect(top).toContainText("This saves their decision and cannot be undone. Nobody else can accept this apartment after that.");
  await top.getByRole("button", { name: "Yes, they accepted", exact: true }).click();
  await expect(state).toHaveText("Offer accepted");
  await expect(top.getByRole("heading", { name: "They said yes.", exact: true })).toBeVisible();
  await expect(offers).toContainText("Nobody else can accept this apartment now. No lease has been created.");
  // The list shows the newest activity. The answer has no message of its own, so it must not leave the older one standing.
  await expect(page.locator(".leasing-journey[aria-pressed=true]")).toContainText("Customer decision: accept offer");
  const response = await request.get(`${api}/metrics`);
  const metrics = (await response.json()).metrics;
  expect(metrics.leasing_recovery_rate.numerator).toBe(2);
  expect(metrics.leasing_recovery_rate.denominator).toBe(3);
  expect(metrics.leasing_recovery_rate.value).toBeCloseTo(200 / 3);
  await work.locator("summary").filter({ hasText: /^Technical details$/ }).first().click();
  await expect(work.getByRole("region", { name: "Current leasing connections", exact: true })).toBeVisible();
  const graph = work.getByRole("region", { name: "Current leasing connections", exact: true });
  await expect(graph.getByRole("button", { name: /^View Leasing offer:/ })).toBeVisible();
  await expect(graph).toContainText("Status: offer accepted.");
  await work.getByRole("button", { name: "View saved action 1", exact: true }).click();
  await expect(work.getByRole("region", { name: "Saved leasing connections", exact: true })).toContainText(/Status at the time: (active|needs attention)\./);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: path.resolve("../.cache/m3-desktop.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: path.resolve("../.cache/m3-mobile.png"), fullPage: true });
  await page.goto("/");
  await expect(page.locator(".metric-value").nth(1)).toHaveText("2 of 3");
});

test("a second yes for the same apartment is refused, and another one can be offered at once", async ({ page }) => {
  // The customer of the test before has accepted apartment 102, and somebody else still has an offer for it.
  setRent("103", 1740);
  await page.goto("/leasing");
  await page.getByTestId("leasing-journey-ALTERNATIVE_OFFERED").click();
  const { top, state, offers } = parts(page);
  await top.getByRole("button", { name: "They accepted", exact: true }).click();
  await top.getByRole("button", { name: "Yes, they accepted", exact: true }).click();
  await expect(top.getByRole("alert")).toHaveText("Another customer has already accepted the apartment in this offer, so the answer was not saved. The offer has ended. If another apartment fits, you can offer that one.");
  await expect(state).toHaveText("Offer expired");
  // One reason is enough. Nothing says that the offer's time was over.
  await expect(page.locator(".toast")).toHaveCount(0);
  await expect(top).toContainText(/Their offer for apartment 102 at .+ ended on .+\. Now apartment 103 at .+ fits everything they saved\./);
  await top.getByRole("button", { name: "Prepare a new offer", exact: true }).click();
  await expect(state).toHaveText("Offer ready");
  await expect(offers).toHaveCount(2);
  await expect(offers.first()).toContainText("Apartment 103, $1,740 a month");
});

test("a yes in a message is not shown as a saved decision", async ({ page }) => {
  await page.goto("/leasing");
  await page.getByTestId("leasing-journey-ALTERNATIVE_OFFERED").click();
  const { work, state } = parts(page), answer = work.locator(".outcome .notice");
  await work.getByLabel("Customer concern").fill("Yes, I'll take it.");
  await work.getByRole("button", { name: "Create an offer", exact: true }).click();
  await expect(answer).toContainText("Confirmation required");
  await expect(answer).not.toHaveAttribute("data-tone", "success");
  await expect(state).toHaveText("Offer ready");
});

test("an expired offer says so, and the new one can be tried again when its own save fails", async ({ page, request }) => {
  const [{ id, version }] = (await (await request.get(`${api}/journeys?workflow=LEASING&state=ALTERNATIVE_OFFERED`)).json()).items;
  const sent: string[] = [], told = { event_id: "event", journey_id: id, run_status: "SUCCEEDED", reply: "Saved.", needs_review: false, partial_effects: false }, answers = ["refused", "lost", "saved"];
  const old = { id: "old", effective_status: "EXPIRED", expires_at: "2026-12-01T12:00:00Z" };
  const scene = { state: "ALTERNATIVE_OFFERED", version, offers: ([newest]: object[]) => [{ ...newest, ...old, status: "OFFERED" }] };
  await show(page, id, scene);
  await page.route(`**/journeys/${id}/commands`, (route) => {
    sent.push(route.request().postData()!);
    Object.assign(scene, { state: "AT_RISK", version: version + 1, offers: ([newest]: object[]) => [{ ...newest, ...old, status: "EXPIRED" }] });
    return route.fulfill({ status: 201, json: { ...told, outcome: "EXPIRED", offer_id: "old" } });
  });
  await page.route(`**/journeys/${id}/offers`, (route) => {
    sent.push(route.request().postData()!);
    const answer = answers.shift();
    if (answer === "refused") return route.fulfill({ status: 409, json: { detail: "Case changed." } });
    Object.assign(scene, { state: "ALTERNATIVE_OFFERED", version: version + 2, offers: ([newest]: object[]) => [newest, { ...newest, ...old, status: "EXPIRED" }] });
    return answer === "lost" ? route.abort("connectionreset") : route.fulfill({ status: 201, json: { ...told, outcome: "OFFER_CREATED", offer_id: "new" } });
  });
  await page.goto("/leasing");
  await page.getByTestId("leasing-journey-ALTERNATIVE_OFFERED").click();
  const { work, top, state, offers } = parts(page), alert = top.getByRole("alert");
  await expect(state).toHaveText("Offer expired");
  await expect(offers.first()).toContainText("Expired");
  await expect(work.locator(".leasing-rejection")).toContainText("Saving a concern usually counts as a no to their last offer. If they still want that apartment, prepare a new offer instead.");
  // Nobody has said what the example says, so it can't be saved as their no.
  await expect(work.getByRole("button", { name: "Create an offer", exact: true })).toHaveAttribute("aria-disabled", "true");
  await expect(top.getByRole("button", { name: "They accepted", exact: true })).toHaveCount(0);
  await top.getByRole("button", { name: "Prepare a new offer", exact: true }).click();
  await expect(alert).toContainText("The old offer is marked expired, but the new offer was not created. Case changed.");
  await expect(offers.getByRole("button", { name: "Mark offer expired", exact: true })).toHaveCount(0);
  await alert.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(alert).toContainText("We could not confirm that the new offer was created.");
  // Until it is known what became of that request, nothing else can be sent.
  await expect(top.getByRole("button", { name: "Prepare a new offer", exact: true })).toHaveAttribute("aria-disabled", "true");
  await alert.getByRole("button", { name: "Retry last action", exact: true }).click();
  await expect(state).toHaveText("Offer ready");
  await expect(page.locator(".toast")).toContainText("Offer created");
  await expect(top.getByRole("button", { name: "They accepted", exact: true })).toBeVisible();
  const bodies = sent.map((body) => JSON.parse(body));
  expect(bodies).toMatchObject([{ expected_journey_version: version, command: { type: "EXPIRE_OFFER", offer_id: "old" } }, ...Array(3).fill({ expected_journey_version: version + 1 })]);
  expect(new Set(bodies.map(({ event_id: event }) => event)).size).toBe(3);
  expect(sent[3]).toBe(sent[2]);
});

test("a question about an offer closes when that offer is replaced or runs out, and the keyboard stays in the panel", async ({ page, request }) => {
  const [{ id, version }] = (await (await request.get(`${api}/journeys?workflow=LEASING&state=ALTERNATIVE_OFFERED`)).json()).items;
  const scene = { state: "ALTERNATIVE_OFFERED", version, offers: (saved: object[]) => saved };
  await show(page, id, scene);
  await page.goto("/leasing");
  await page.getByTestId("leasing-journey-ALTERNATIVE_OFFERED").click();
  const { work, top, state } = parts(page), accepted = top.getByRole("button", { name: "They accepted", exact: true }), question = top.getByRole("group", { name: /^Did .+ accept apartment/ }), yes = question.getByRole("button", { name: "Yes, they accepted", exact: true });
  await accepted.click();
  await yes.focus();
  // Somebody else has declined that offer and made another one for the same home. The case is read again by the list, without moving the keyboard.
  const soon = new Date(Date.now() + 5000).toISOString();
  Object.assign(scene, { version: version + 2, offers: ([newest]: object[]) => [{ ...newest, id: "another", expires_at: soon }, { ...newest, status: "REJECTED", effective_status: "REJECTED" }] });
  await work.getByRole("button", { name: "Refresh customers" }).evaluate((button: HTMLButtonElement) => button.click());
  await expect(question).toHaveCount(0);
  await expect(top).toBeFocused();
  // The other one runs out while the page is open.
  await accepted.click();
  await yes.focus();
  Object.assign(scene, { offers: ([newest]: object[]) => [{ ...newest, id: "another", effective_status: "EXPIRED", expires_at: soon }] });
  await expect(page.locator(".toast")).toContainText("Offer ran out: ", { timeout: 10000 });
  await expect(state).toHaveText("Offer expired");
  await expect(question).toHaveCount(0);
  await expect(top).toBeFocused();
  // By the time a new one is asked for, somebody else has made it. Another try could only be refused, so none is offered.
  await page.route(`**/journeys/${id}/commands`, (route) => {
    Object.assign(scene, { version: version + 4, offers: ([newest]: object[]) => [{ ...newest, id: "theirs", expires_at: new Date(Date.now() + 600000).toISOString() }] });
    return route.fulfill({ status: 409, json: { detail: "Case changed." } });
  });
  await top.getByRole("button", { name: "Prepare a new offer", exact: true }).click();
  await expect(top.getByRole("alert")).toHaveText("The old offer could not be marked expired, so no new offer was created. Case changed.");
  await expect(accepted).toBeVisible();
  await expect(top.getByRole("button", { name: "Try again", exact: true })).toHaveCount(0);
});

test("retries an uncertain rejection with the same event and no repeated effect", async ({ page, request }) => {
  const payloads: string[] = [];
  let interrupted = false;
  await page.route("**/api/v1/journeys/*/commands", async (route) => {
    payloads.push(route.request().postData()!);
    if (!interrupted) {
      interrupted = true;
      const response = await route.fetch();
      expect(response.ok()).toBeTruthy();
      await route.abort("connectionreset");
    } else await route.continue();
  });
  await page.goto("/leasing");
  await page.getByTestId("leasing-journey-ALTERNATIVE_OFFERED").click();
  const { top, state, offers } = parts(page), declined = top.getByRole("button", { name: "They declined", exact: true });
  // An answer is asked about first. Going back saves nothing, and the keyboard returns to where it was.
  await declined.click();
  const question = top.getByRole("group", { name: /^Did .+ decline apartment 10[23] at \$1,7[04]0 a month\?$/ });
  await expect(question).toBeFocused();
  await expect(question).toContainText("They are only offered this apartment again if its rent drops or their needs change.");
  await page.keyboard.press("Escape");
  await expect(declined).toBeFocused();
  await declined.click();
  expect(payloads).toEqual([]);
  await top.getByRole("button", { name: "Yes, they declined", exact: true }).click();
  await expect(top.getByRole("button", { name: "Retry last action" })).toBeVisible();
  await expect(top.getByRole("alert")).toHaveText(/could not confirm that this was saved.*Retry last action$/);
  expect(JSON.parse(payloads[0]).event_id).toBeTruthy();
  const listing = await request.get(`${api}/journeys?workflow=LEASING&state=AT_RISK`);
  const id = (await listing.json()).items[0].id;
  const before = await (await request.get(`${api}/journeys/${id}/timeline?limit=100`)).json();
  await top.getByRole("button", { name: "Retry last action" }).click();
  await expect(state).toHaveText("Offer declined");
  const after = await (await request.get(`${api}/journeys/${id}/timeline?limit=100`)).json();
  expect(payloads).toHaveLength(2);
  expect(payloads[1]).toBe(payloads[0]);
  expect(after.events.total).toBe(before.events.total);
  expect(after.interactions.total).toBe(before.interactions.total);
  await expect(offers.first()).toContainText("Declined");
});

test("a step in a lower block leaves the keyboard there, and one that ends after choosing someone else is told", async ({ page }) => {
  // The only home that fits was declined in the test before. A lower rent brings it back.
  setRent("103", 1720);
  await page.goto("/leasing");
  await page.getByTestId("leasing-journey-AT_RISK").click();
  const { work, top, state } = parts(page), matches = work.getByRole("region", { name: "Matching apartments", exact: true }), toast = page.locator(".toast");
  const name = await top.getByRole("heading", { level: 2 }).innerText(), card = work.getByRole("group", { name: "Prospects", exact: true }).getByRole("button", { name });
  await expect(top).toContainText("They declined this home before, but its rent or their needs have changed since.");
  await matches.getByRole("button", { name: "Create offer for apartment 103", exact: true }).click();
  await expect(toast).toContainText(`Offer created: ${name}`);
  await toast.getByRole("button", { name: "Got it" }).click();
  await expect(matches).toBeFocused();
  let end = () => {};
  const chosen = new Promise<void>((resolve) => { end = resolve; });
  await page.route("**/api/v1/journeys/*/commands", async (route) => {
    await chosen;
    expect((await route.fetch()).ok()).toBeTruthy();
    await route.abort("connectionreset");
  });
  await top.getByRole("button", { name: "They declined", exact: true }).click();
  await top.getByRole("button", { name: "Yes, they declined", exact: true }).click();
  await page.locator(".leasing-journey[aria-pressed=false]").first().click();
  await expect(card).toHaveAttribute("aria-pressed", "false");
  end();
  await expect(toast).toContainText(`${name}: We could not confirm the last step. Open their case to see what was saved.`);
  await expect(card).toContainText("Offer declined");
  await card.click();
  await expect(state).toHaveText("Offer declined");
  await expect(top).toContainText("They have declined every available home that fits what they saved.");
  await expect(top.getByRole("button", { name: "Prepare a new offer", exact: true })).toHaveCount(0);
});

test("a failed reload keeps the details and what was typed, and nothing can be saved until it works again", async ({ page }) => {
  let failing = false;
  await page.route("**/api/v1/journeys/*/context", (route) => failing ? route.fulfill({ status: 503, body: "Unavailable" }) : route.continue());
  await page.goto("/leasing");
  const { work, top } = parts(page), concern = work.getByLabel("Customer concern"), save = work.getByRole("button", { name: "Create an offer", exact: true }), typed = "The stairs are too steep for me.";
  await concern.fill(typed);
  failing = true;
  await work.getByRole("button", { name: "Refresh customers" }).click();
  await expect(top.getByRole("alert")).toContainText("The newest details could not be loaded, so nothing can be saved here for now.");
  await expect(concern).toHaveValue(typed);
  await expect(save).toHaveAttribute("aria-disabled", "true");
  failing = false;
  await top.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(top.getByRole("alert")).toHaveCount(0);
  await expect(save).not.toHaveAttribute("aria-disabled");
  await expect(concern).toHaveValue(typed);
  await expect(top).toBeFocused();
});

test("surfaces malformed leasing context instead of rendering invented records", async ({ page }) => {
  await page.route("**/api/v1/journeys/*/context", (route) => route.fulfill({ status: 200,
    contentType: "application/json", body: JSON.stringify({ nodes: [{ id: "invalid" }], edges: [] }) }));
  await page.goto("/leasing");
  await page.locator(".leasing-journey").first().click();
  await expect(page.getByRole("alert").filter({ hasText: "Customer details could not be loaded" })).toBeVisible();
  await expect(page.locator(".leasing-rejection")).toHaveCount(0);
});
