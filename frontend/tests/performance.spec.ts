import { expect, test, type APIRequestContext, type Page as BrowserPage } from "@playwright/test";
import type { RunSummary } from "../lib/activity-api";
import { finishedSentence, sampleCards, stillWaiting, whereToLook } from "../lib/ai-performance";
import type { EvaluationDetail } from "../lib/evaluation-api";
import type { JourneyRecord, Page, WorkOrderRecord } from "../lib/records";
import { finish, read, report, save, saves } from "./today-page";

const at = "2026-12-24T15:00:00Z", list = <T,>(items: T[], more = false): Page<T> => ({ items, total: items.length, limit: 100, offset: 0, has_more: more });
const parts = (page: BrowserPage) => ({ finished: page.getByRole("group", { name: "Finished actions", exact: true }), waiting: page.getByRole("group", { name: "Actions that need a person", exact: true }),
  quality: page.getByRole("region", { name: "Quality checks", exact: true }), results: page.locator(".quality-card > p"), refresh: () => page.getByRole("button", { name: "Refresh checks", exact: true }).click() });

test("an action counts only while its case waits for someone, and the words say what became of the others", () => {
  const run = (id: string, saved: Partial<RunSummary> = {}): RunSummary => ({ id, journey_id: `case-${id}`, workflow: "MAINTENANCE", status: "SUCCEEDED", started_at: at, ended_at: at, latency_ms: 1, needs_review: false,
    partial_effects: false, outcome: "NEW_ORDER", error_code: null, usage_json: { mode: "MOCK" }, ...saved });
  const asked = { needs_review: true }, runs = list([run("waits", asked), run("answered", asked), run("stopped", { status: "FAILED", error_code: "MODEL_INVALID" }), run("fine"), run("urgent", { partial_effects: true }), run("reviewed", asked), run("unknown", asked)]);
  const cases = list([["waits", "TRIAGED"], ["answered", "CLOSED"], ["stopped", "AT_RISK"], ["fine", "ESCALATED"], ["urgent", "IN_PROGRESS"], ["reviewed", "IN_PROGRESS"]].map(([id, state]): JourneyRecord =>
    ({ id: `case-${id}`, workflow: "MAINTENANCE", state, property_id: "property", prospect_id: null, resident_id: "resident", created_at: at })));
  const orders = list([["urgent", null], ["reviewed", at]].map(([id, reviewed_at]): WorkOrderRecord => ({ id: `order-${id}`, journey_id: `case-${id}`, apartment_id: "home", category: "OTHER", location: "UNKNOWN", status: "IN_PROGRESS", priority: "URGENT", reviewed_at })));
  expect(stillWaiting(runs, cases, orders).items.map(({ id }) => id)).toEqual(["waits", "stopped", "urgent"]);
  // With more records than were read, the number is only the least it can be.
  expect([stillWaiting(runs, cases, orders), stillWaiting({ ...runs, has_more: true }, cases, orders), stillWaiting(runs, { ...cases, has_more: true }, orders), stillWaiting(runs, cases, { ...orders, has_more: true })].map(({ more }) => more)).toEqual([false, true, true, true]);

  const failed = run("a", { status: "FAILED" }), late = run("b", { status: "TIMED_OUT" }), working = run("c", { status: "RUNNING" }), done = run("d");
  expect([[], [done], [failed, done], [failed, late, working, done], [working, working]].map(finishedSentence)).toEqual(["The AI has not done anything yet.", "Nothing the AI started was left hanging.",
    "One did not finish.", "Two did not finish and one is still working.", "Two are still working."]);
  // AI activity starts with the latest 24. A single one is opened there by itself, and so is one from further back.
  const many = Array.from({ length: 30 }, (_, index) => run(`run-${index}`));
  expect([[many[3]], [many[3], many[29]], [many[24], many[29]]].map((waiting) => whereToLook(waiting, many))).toEqual(["/activity?run=run-3", "/activity", "/activity?run=run-24"]);
});

const all = Object.fromEntries(["A:eligible_offer", "A:one_offer", "A:replay", "B:honest_failure", "B:order_count", "B:replay", "B:safety_before_model", "B:urgent_order", "C:canonical_case", "C:order_count", "C:replay"].map((id) => [id, true]));
const checked = (results: Record<string, boolean>, status = "FAILED") => ({ id: "run", status, started_at: at, results: Object.entries(results).map(([id, passed]) => ({ id, assertion_id: id, passed })) }) as unknown as EvaluationDetail;

test("each sample case has a card that never calls a check passed without a result", () => {
  const seen = (run?: EvaluationDetail) => sampleCards(run).map(({ name, color, result, failed }) => [name, color, result, failed]);
  const three = (leasing: string, duplicate: string, urgent: string, failed = [false, false, false]) => [["Leasing offer", "blue", leasing, failed[0]], ["Duplicate report", "mint", duplicate, failed[1]], ["Urgent water leak", "coral", urgent, failed[2]]];
  expect(seen()).toEqual(three("Not checked yet", "Not checked yet", "Not checked yet"));
  expect(seen(checked({}, "RUNNING"))).toEqual(three("Still running", "Still running", "Still running"));
  expect(seen(checked(all, "SUCCEEDED"))).toEqual(three("3 of 3 passed", "3 of 3 passed", "5 of 5 passed"));
  expect(seen(checked({ ...all, "C:canonical_case": false }))).toEqual(three("3 of 3 passed", "2 of 3 passed", "5 of 5 passed", [false, true, false]));
  // A run that was cut off says so on a card of its own.
  expect(seen(checked({ "A:eligible_offer": true, "A:one_offer": true, "A:replay": true, EXECUTION: false }))).toEqual([...three("3 of 3 passed", "Not checked", "Not checked"), ["The run itself", "yellow", "0 of 1 passed", true]]);
  // A check that the API adds later is listed before it has words here, and it counts.
  const [leasing, , , rest] = sampleCards(checked({ ...all, "A:new_rule": false, "D:other_case": true }));
  expect([leasing.result, leasing.checks.at(-1), rest.checks]).toEqual(["3 of 4 passed", { id: "A:new_rule", name: "New rule", passed: false }, [{ id: "D:other_case", name: expect.any(String), passed: true }]]);
});

/** Everything the API has of one kind. */
async function everything<T>(request: APIRequestContext, path: string): Promise<T[]> {
  const items: T[] = [];
  for (let more = true; more;) { const found = await read(request, `${path}?limit=100&offset=${items.length}`); items.push(...found.items); more = found.has_more; }
  return items;
}
/** The same two numbers, worked out from the saved records without the code under test. */
async function savedNumbers(request: APIRequestContext) {
  const runs = await everything<RunSummary>(request, "agent-runs"), cases = await everything<JourneyRecord>(request, "journeys"), orders = await everything<WorkOrderRecord>(request, "work-orders");
  const urgent = orders.filter(({ priority, status, reviewed_at }) => priority === "URGENT" && (status === "OPEN" || status === "IN_PROGRESS" && !reviewed_at)).map((order) => order.journey_id);
  const open = cases.filter(({ id, state }) => ["ESCALATED", "AT_RISK", "TRIAGED", "ALTERNATIVE_OFFERED"].includes(state) || urgent.includes(id)).map(({ id }) => id);
  return { finished: `${runs.filter(({ status }) => status === "SUCCEEDED").length} of ${runs.length}`, waiting: runs.filter((run) => (run.needs_review || run.partial_effects || run.error_code) && open.includes(run.journey_id)).map(({ id }) => id) };
}

test("the numbers are those of the saved records, and the link leads to the action that still needs a person", async ({ page, request }) => {
  const sent = saves(page), { journey_id: id, request_id: asked, run_id: run } = await report(request, "The doorbell rings by itself."), { finished, waiting, refresh } = parts(page);
  const before = await savedNumbers(request), one = before.waiting.length === 1;
  expect(before.waiting).toContain(run);
  await page.goto("/evaluations");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("AI performance");
  await expect(finished.locator(".number")).toHaveText(before.finished);
  await expect(waiting.locator(".number")).toHaveText(String(before.waiting.length));
  await waiting.getByRole("link", { name: one ? "See which one" : "See which ones", exact: true }).click();
  await expect(page).toHaveURL(one ? `/activity?run=${run}` : "/activity");
  await expect(page.locator(`[data-run="${run}"]`)).toContainText("Needs you");

  // Someone else creates the work order. The saved action does not change, but its case needs nobody now.
  await page.goto("/evaluations");
  await expect(waiting.locator(".number")).toHaveText(String(before.waiting.length));
  const { journey } = await read(request, `journeys/${id}`), { work_order_id: order } = await save(request, `maintenance-requests/${asked}/work-order`, { expected_journey_version: journey.version, reason: "The button is stuck." });
  await refresh();
  await expect(waiting.locator(".number")).toHaveText(String(before.waiting.length - 1));
  await expect(finished.locator(".number")).toHaveText(before.finished);
  expect(sent).toEqual([]);
  await finish(request, order);
});

test("the quality checks come from the newest run of all sample cases, and say that they do not measure live AI", async ({ page, request }) => {
  test.setTimeout(60000);
  const run = (scenario: string, more = {}) => save(request, "evaluations", { scenario, mode: "MOCK", ...more }) as Promise<EvaluationDetail>;
  // The runs after the newest full one check less, or something else.
  const older = await run("SUITE"), newest = await run("SUITE"); await run("A"); await run("SUITE", { comparison: "AI_OFFLINE" });
  const words = (detail?: EvaluationDetail) => sampleCards(detail).map(({ name, checks }) => [name, ...checks.map((check) => check.name)]);
  expect(words(newest)).toEqual(words());
  // Opening a run can move it to the top of the list.
  await page.route(/\/api\/v1\/evaluations\?/, async (route) => {
    const response = await route.fetch(), saved = await response.json();
    await route.fulfill({ response, json: { ...saved, items: [older, ...saved.items.filter(({ id }: EvaluationDetail) => id !== older.id)] } });
  });
  const sent = saves(page), opened: string[] = [], { quality, results } = parts(page);
  page.on("request", (each) => { const [, id] = /evaluations\/([\w-]+)$/.exec(each.url()) ?? []; if (id) opened.push(id); });
  await page.goto("/evaluations");
  await expect(results).toHaveText(["3 of 3 passed", "3 of 3 passed", "5 of 5 passed"]);
  await expect(quality).toContainText("These checks run in demo mode and do not measure live AI. They use sample cases, without a real AI model.");
  await expect(quality).toContainText(/From the latest run of all sample cases, .+ 11 of 11 checks passed\./);
  await expect(quality.locator(".quality-card li")).toHaveCount(11);
  expect([opened, sent]).toEqual([[newest.id], []]);
});

test("a check that failed is named, and the cards fill as soon as the checks have run", async ({ page }) => {
  const { quality, results } = parts(page), lists = /\/api\/v1\/evaluations\?/, details = /\/api\/v1\/evaluations\/[\w-]+$/;
  await page.route(lists, (route) => route.fulfill({ json: list([]) }));
  await page.goto("/evaluations");
  await expect(results).toHaveText(["Not checked yet", "Not checked yet", "Not checked yet"]);
  await expect(quality).toContainText("No run of all sample cases is saved yet. Choose Run checks below to fill these cards.");
  await expect(quality).not.toContainText(/passed/i);
  await page.unroute(lists);
  await page.route(details, async (route) => {
    const response = await route.fetch(), saved: EvaluationDetail = await response.json();
    await route.fulfill({ response, json: { ...saved, status: "FAILED", passed: saved.passed - 1, results: saved.results.map((each) => each.assertion_id === "C:canonical_case" ? { ...each, passed: false } : each) } });
  });
  await page.getByRole("button", { name: "Run checks", exact: true }).click();
  await expect(results).toHaveText(["3 of 3 passed", "2 of 3 passed", "5 of 5 passed"]);
  await expect(quality.getByRole("listitem").filter({ hasText: /^Failed: / })).toHaveText(["Failed: Links the report to the open repair"]);
  await expect(quality).toContainText("10 of 11 checks passed.");
});

test("what could not be loaded says so by itself, and the rest of the page still works", async ({ page }) => {
  const { finished, waiting, quality, results, refresh } = parts(page), fail = (path: string) => page.route(new RegExp(`/api/v1/${path}\\?`), (route) => route.fulfill({ status: 503, body: "Unavailable" }));
  const again = (part: typeof finished) => part.getByRole("button", { name: "Try again", exact: true }).click();
  await fail("agent-runs");
  await page.goto("/evaluations");
  await expect(finished.getByRole("alert")).toContainText("The saved actions could not be loaded.");
  await expect(waiting.getByRole("link")).toHaveCount(0);
  for (const block of [finished, waiting]) await expect(block.locator(".number")).toHaveText(/^\s*$/);
  await expect(results.first()).toHaveText("3 of 3 passed");
  await page.unrouteAll();
  await again(finished);
  await expect(finished.locator(".number")).toHaveText(/^\d+ of \d+$/);

  // Without the cases nobody can say which actions still wait.
  await fail("journeys");
  await page.reload();
  await expect(waiting.getByRole("alert")).toContainText("This could not be counted, because the cases could not be loaded.");
  await expect(finished.locator(".number")).toHaveText(/^\d+ of \d+$/);
  await page.unrouteAll();
  await again(waiting);
  await expect(waiting.locator(".number")).toHaveText(/^\d+$/);

  // What was read before stays, and says that it is from before. The checks have to be there first, because they are read on their own.
  await expect(results.first()).toHaveText("3 of 3 passed");
  for (const path of ["evaluations", "agent-runs"]) await fail(path);
  await refresh();
  await expect(quality.getByRole("alert")).toContainText("The newest checks could not be loaded. These are the ones from before.");
  await expect(finished.getByRole("alert")).toContainText("These numbers are from before.");
  await expect(results.first()).toHaveText("3 of 3 passed");
  await page.reload();
  await expect(quality.getByRole("alert")).toContainText("The latest checks could not be loaded.");
  await expect(results).toHaveCount(0);
  await page.unrouteAll();
  await again(quality);
  await expect(results.first()).toHaveText("3 of 3 passed");
});
