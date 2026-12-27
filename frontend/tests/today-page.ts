import { expect, test as base, type APIRequestContext, type Page as BrowserPage } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import type { Triage } from "../lib/maintenance-types";

const api = "http://127.0.0.1:8000/api/v1";

/** For every test that prepares answers. At its end it waits for those that are still on their way, because one that is cut off would fail it by chance. */
export const test = base.extend({ page: async ({ page }, run, info) => {
  await run(page);
  if (info.status === "passed") await page.unrouteAll({ behavior: "wait" });
} });

export async function read(request: APIRequestContext, path: string) {
  const response = await request.get(`${api}/${path}`);
  expect(response.ok(), path).toBeTruthy();
  return response.json();
}
export async function save(request: APIRequestContext, path: string, body: object) {
  const response = await request.post(`${api}/${path}`, { headers: { Origin: "http://127.0.0.1:3000" }, data: { event_id: `today:${randomUUID()}`, ...body } });
  expect(response.ok(), path).toBeTruthy();
  return response.json();
}
/** Saves a resident's report. The demo's own rules decide how urgent it is, and whether it gets a work order at once. */
export async function report(request: APIRequestContext, message: string): Promise<{ journey_id: string; request_id: string; work_order_id: string | null; run_id: string; outcome: string }> {
  const { items: [resident] } = await read(request, "customers?kind=RESIDENT");
  return save(request, "events", { workflow: "MAINTENANCE", customer: { kind: "RESIDENT", id: resident.id }, message });
}
/** Records one step of a repair without the page, as someone else would. */
export async function command(request: APIRequestContext, id: string | null, type: string, details?: string) {
  const { work_order: order, journey } = await read(request, `work-orders/${id}`);
  await save(request, `work-orders/${id}/commands`, { expected_work_order_version: order.version, expected_journey_version: journey.version, command: { type, details } });
}
/** What the API finds in a report about a burst pipe. It has no kind of repair for that. */
export const flooding: Triage = { severity: "EMERGENCY", priority: "URGENT", category: "OTHER", location: "LIVING_AREA", asset: "general", reason: "Reported uncontrolled water or flooding.",
  safety_guidance: "If there is immediate danger, contact your local emergency services now.", confident: false, same_issue: false, separate_incident: false, matched_rule_ids: ["IMMEDIATE_FLOODING"], policy_version: "maintenance-v1" };
/** What the API finds in these reports. This asks its own rules, so nothing is saved. */
export function checksInApi(messages: string[]): Triage[] {
  const ask = "import json, sys; from app.services.maintenance_triage import classify_maintenance as read; print(json.dumps([read(each) for each in json.load(sys.stdin)]))";
  return JSON.parse(execFileSync(path.resolve("../.venv/Scripts/python.exe"), ["-X", "utf8", "-c", ask], { cwd: path.resolve("../backend"), input: JSON.stringify(messages), encoding: "utf8" }));
}
/** Changes one record in the test database, for what the app has no step for. */
function change(sql: string, ...values: string[]) {
  const write = "import sqlite3, sys; database = sqlite3.connect(sys.argv[1]); changed = database.execute(sys.argv[2], sys.argv[3:]); assert changed.rowcount == 1; database.commit()";
  execFileSync(path.resolve("../.venv/Scripts/python.exe"), ["-c", write, process.env.JOURNEYOS_TEST_DATABASE!, sql, ...values]);
}
export const setRent = (apartment: string, dollars: number) => change("UPDATE apartments SET monthly_rent_cents = ?, version = version + 1 WHERE unit_label = ?", String(dollars * 100), apartment);
/** Lets the customer who has accepted one apartment have accepted another one instead. */
export const moveAcceptance = (from: string, to: string) => change("UPDATE leasing_offers SET apartment_id = (SELECT id FROM apartments WHERE unit_label = ?) WHERE status = 'ACCEPTED' AND apartment_id = (SELECT id FROM apartments WHERE unit_label = ?)", to, from);
/** Moves a repair on until it is closed, so later tests can report the same problem as something new. */
export async function finish(request: APIRequestContext, id: string | null) {
  const { work_order: { status } } = await read(request, `work-orders/${id}`);
  if (status === "OPEN") await command(request, id, "START_WORK");
  await command(request, id, "RESOLVE_WORK", "Repaired and tested.");
  await command(request, id, "CLOSE_WORK");
}
/** A started repair with only this report. Earlier tests can have left one open in the same place, and the report would join it. */
export async function started(request: APIRequestContext, message: string) {
  let saved = await report(request, message);
  if (saved.outcome === "DUPLICATE_PREVENTED") { await finish(request, saved.work_order_id); saved = await report(request, message); }
  await command(request, saved.work_order_id, "START_WORK");
  return saved;
}
/** Every change that the page asks the API to save. */
export function saves(page: BrowserPage) {
  const sent: Record<string, unknown>[] = [];
  page.on("request", (request) => { if (request.method() === "POST") sent.push(request.postDataJSON()); });
  return sent;
}

/** Opens Today with its whole list, and names its parts. How long the list is depends on what earlier tests have saved. */
export async function openToday(page: BrowserPage) {
  await page.goto("/", { waitUntil: "networkidle" });
  const all = page.getByRole("button", { name: /^Show all \d+$/ });
  // Without a mouse, because a tablet has none. The browser keeps one where it was last, and what scrolls under it would then count as touched by it.
  if (await all.isVisible()) {
    await all.press("Enter");
    // As a short list opens: at the top, with the keyboard nowhere yet.
    await page.evaluate(() => { (document.activeElement as HTMLElement).blur(); scrollTo(0, 0); });
  }
  const list = page.getByRole("region", { name: "Needs you", exact: true }), rows = list.locator(".task"), panel = page.getByRole("group", { name: "Selected case", exact: true });
  return { list, rows, panel, sky: page.getByRole("region", { name: "Summary", exact: true }), message: page.locator(".toast"),
    cards: page.getByRole("region", { name: "Primary metrics", exact: true }).getByRole("button"),
    row: (title: string) => rows.filter({ hasText: title }).first(), press: (name: string) => panel.getByRole("button", { name, exact: true }).click() };
}

/** Answers a list with these records, one page at a time as the API does. `make` gets the first ones that are really saved. */
export async function answerWith<T>(page: BrowserPage, list: RegExp, make: (saved: T[]) => T[]) {
  let all: T[] | undefined;
  await page.route(list, async (route) => {
    const { origin, pathname, searchParams: query } = new URL(route.request().url()), limit = Number(query.get("limit") ?? 25), offset = Number(query.get("offset") ?? 0);
    // Without the filters, because the menu asks only for urgent repairs, and there can be none to start from.
    const response = await route.fetch({ url: origin + pathname }), answer = await response.json();
    all ??= make(answer.items);
    await route.fulfill({ response, json: { items: all.slice(offset, offset + limit), total: all.length, limit, offset, has_more: offset + limit < all.length } });
  });
}

/** The section below Today's work that holds every record, and the button that opens it. */
export function allRecords(page: BrowserPage) {
  const section = page.getByRole("region", { name: "All records", exact: true });
  return { section, toggle: section.getByRole("button", { name: "All records", exact: true }), tabs: section.getByRole("group", { name: "Record type", exact: true }).getByRole("button") };
}
/** Opens that section, which starts closed, and one of its tables. */
export async function openRecords(page: BrowserPage, table: "Apartments" | "People" | "Work orders" | "Customer cases" = "Apartments") {
  const { section, toggle, tabs } = allRecords(page);
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await tabs.filter({ hasText: table }).click();
  return { section, rows: section.getByRole("table", { name: table, exact: true }).locator("tbody tr") };
}
/** Keeps the answers to these reads back until the function it returns is called. */
export async function hold(page: BrowserPage, url: RegExp): Promise<() => void> {
  let release = () => {};
  const released = new Promise<void>((resolve) => { release = resolve; });
  await page.route(url, async (route) => { await released; await route.continue(); });
  return () => release();
}
/** Waits until nothing on the page says that it is still being read. A save from a test could be refused if it ran into such a read. */
export const allRead = (page: BrowserPage) => expect(page.getByText(/^(Loading|Connecting)/)).toHaveCount(0);
/** Waits until the page has asked the API for nothing for half a second. For a page that reads its records again without saying so. */
export async function quiet(page: BrowserPage) {
  let last = Date.now();
  const asked = () => { last = Date.now(); };
  for (const event of ["request", "requestfinished", "requestfailed"] as const) page.on(event as "request", asked);
  await expect.poll(() => Date.now() - last, { intervals: [100] }).toBeGreaterThan(500);
  for (const event of ["request", "requestfinished", "requestfailed"] as const) page.off(event as "request", asked);
}
/** Someone comes back to the tab after more than a minute. The page needs `page.clock.install()` before it is opened. */
export async function comeBack(page: BrowserPage) {
  await page.clock.fastForward("01:01");
  await page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); });
  await quiet(page);
}
/** What the browser made of these styles, on the first element that fits. */
export const look = (page: BrowserPage, selector: string, ...styles: string[]) => page.locator(selector).first()
  .evaluate((element, wanted) => wanted.map((name) => getComputedStyle(element).getPropertyValue(name)), styles);
