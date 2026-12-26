import { expect, type Locator } from "@playwright/test";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import path from "node:path";
import { allRead, allRecords, openRecords, openToday, test } from "./today-page";

// The other tests share records with one property. These read the sample data for demos, which has two, from a file and a server of their own.
const python = path.resolve("../.venv/Scripts/python.exe"), backend = path.resolve("../backend");
const file = path.resolve("../.cache", `demo-${randomUUID()}.sqlite3`);
let server: ChildProcess | undefined, address = "";

test.beforeAll(async () => {
  execFileSync(python, ["-m", "app.demo_data", file], { cwd: backend });
  const started = server = spawn(python, ["-m", "uvicorn", "app.demo_data:demo_app", "--factory", "--host", "127.0.0.1", "--port", "0"], { cwd: backend,
    env: { ...process.env, DATABASE_URL: `sqlite:///${file.replaceAll("\\", "/")}`, JOURNEYOS_FRONTEND_ORIGIN: "http://127.0.0.1:3000" } });
  // Port 0 means any free one, and the server says which one it got.
  address = await new Promise<string>((found, failed) => {
    let said = "";
    started.stderr.on("data", (words) => { said += words; const url = /running on (http:\S+)/.exec(said)?.[1]; if (url) found(url); });
    started.on("exit", () => failed(new Error(`The server with the sample data stopped: ${said}`)));
  });
});
test.afterAll(async () => {
  if (server && server.exitCode === null) await new Promise((done) => { server!.once("exit", done); server!.kill(); });
  // Windows can hold on to the file for a moment longer.
  rmSync(file, { force: true, recursive: true, maxRetries: 10 });
});
test.beforeEach(({ page }) => page.route("http://127.0.0.1:8000/**", async (route) =>
  route.fulfill({ response: await route.fetch({ url: route.request().url().replace("http://127.0.0.1:8000", address) }) })));
test.afterEach(({ page }) => page.unrouteAll({ behavior: "ignoreErrors" }));

const coral = "rgb(255, 107, 69)", blue = "rgb(125, 162, 255)", yellow = "rgb(255, 216, 77)";
const actions = (section: Locator) => section.getByRole("region", { name: "Recent AI actions", exact: true }).locator("li strong");

test("with all properties each has a building with its name, and equal apartment numbers are never mixed up", async ({ page }) => {
  const { sky, rows, panel } = await openToday(page);
  await expect(sky.getByRole("heading", { level: 1 })).toHaveText("Seven things need you today.");
  await expect(sky.locator(".building-name")).toHaveText(["Juniper Court", "Larkwick Hall"]);
  const juniper = sky.getByRole("group", { name: "Apartments at Juniper Court", exact: true }), larkwick = sky.getByRole("group", { name: "Apartments at Larkwick Hall", exact: true });
  await expect(juniper).toHaveCSS("background-color", coral);
  await expect(larkwick).toHaveCSS("background-color", blue);
  await expect(juniper.getByRole("button")).toHaveText(["301", "201"]);
  await expect(larkwick.getByRole("button")).toHaveText(["301", "202", "102"]);
  for (const lit of await sky.locator("button.window").all()) await expect(lit).toHaveCSS("background-color", yellow);
  // Something needs doing in both apartments 301, and each window opens its own.
  await larkwick.getByRole("button", { name: "Apartment 301, Larkwick Hall, 1 case needs you", exact: true }).click();
  await expect(panel).toContainText("Marigold Pennyleaf, apartment 301, Larkwick Hall");
  await juniper.getByRole("button", { name: "Apartment 301, Juniper Court, 1 case needs you", exact: true }).click();
  await expect(panel).toContainText("Hollis Quillfern, apartment 301, Juniper Court");
  await expect(rows.filter({ hasText: /, (Juniper Court|Larkwick Hall)/ })).toHaveCount(7);

  const { section, rows: homes } = await openRecords(page, "Apartments");
  await expect(homes).toHaveCount(11);
  for (const name of ["Apartment 201, Juniper Court", "Apartment 201, Larkwick Hall"]) await expect(homes.getByRole("cell", { name, exact: true })).toHaveCount(1);
  await expect(actions(section)).toHaveText(["Offer created", "Work order created", "Work order created", "Asked for your review"]);
  await expect(page.locator("body")).not.toContainText("synthetic");
});

const properties = [
  { name: "Juniper Court", color: coral, title: "Three things at Juniper Court need you today.", lit: ["301", "201"], figures: ["6", "1 of 2", "18 hr", "1"],
    records: "6 apartments, 5 people, 6 work orders, 8 customer cases", ai: Array(4).fill("Work order created") },
  { name: "Larkwick Hall", color: blue, title: "Four things at Larkwick Hall need you today.", lit: ["301", "202", "102"], figures: ["4", "0 of 2", "4.3 hr", "0"],
    records: "5 apartments, 5 people, 3 work orders, 6 customer cases", ai: ["Offer created", "Work order created", "Asked for your review", "Offer created"] },
];
test("the chosen property decides the headline, the building, the cards, the list and all records", async ({ page }) => {
  const { sky, rows, cards } = await openToday(page), { section, tabs } = allRecords(page), menu = page.getByRole("navigation", { name: "Main navigation" });
  await openRecords(page);
  for (const { name, color, title, lit, figures, records, ai } of properties) {
    await sky.getByLabel("Property", { exact: true }).selectOption({ label: name });
    await expect(sky.getByRole("heading", { level: 1 })).toHaveText(title);
    // One property has the large building, in its own color and without a name.
    const building = sky.getByRole("group", { name: "Apartments", exact: true });
    await expect(building).toHaveCSS("background-color", color);
    await expect(building.locator(".window")).toHaveCount(12);
    await expect(building.getByRole("button")).toHaveText(lit);
    await expect(sky.locator(".building-name")).toHaveCount(0);
    await expect(cards.locator(".metric-value")).toHaveText(figures);
    await expect(rows).toHaveCount(name === "Juniper Court" ? 3 : 4);
    await expect(rows.filter({ hasText: /Juniper Court|Larkwick Hall/ })).toHaveCount(0);
    await expect(section).toContainText(records);
    await expect(actions(section)).toHaveText(ai);
    // The menu is on every page, so its number is still about every property.
    await expect(menu.getByRole("link", { name: "Today", exact: true })).toHaveAccessibleDescription("7 cases need you");
  }
  await cards.filter({ hasText: "Time to resolve" }).click();
  await expect(cards.filter({ hasText: "4.3 hr" })).toContainText("The dial is one full day.");

  await tabs.filter({ hasText: "Customer cases" }).click();
  await allRead(page);
  const table = section.getByRole("table", { name: "Customer cases", exact: true }), issues = table.locator('[data-name="Issue or need"]');
  await expect(issues).toHaveText(["HVAC, living room", "Repair needed, bedroom", "Plumbing, bathroom", "2 bedrooms, up to $2,500", "2 bedrooms, up to $2,450", "Electrical, bedroom"]);
  // Nothing of it is cut, whatever room the table has.
  for (const width of [1536, 1280, 1024, 375]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await issues.evaluateAll((cells) => cells.filter((cell) => cell.scrollWidth > cell.clientWidth).length), `${width}px`).toBe(0);
  }
});

test("Maintenance, Leasing and Customer cases name the property too", async ({ page }) => {
  await page.goto("/maintenance", { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: "Apartment 301, Juniper Court", exact: true })).toBeVisible();
  const latest = page.getByRole("region", { name: "Latest reports", exact: true });
  await expect(latest).toContainText("Hollis Quillfern, apartment 301, Juniper Court");
  await expect(latest).toContainText("Marigold Pennyleaf, apartment 301, Larkwick Hall");

  await page.goto("/leasing", { waitUntil: "networkidle" });
  await expect(page.getByRole("list", { name: "What they need", exact: true }).getByRole("listitem")).toHaveText(["1 bedroom", "Juniper Court only"]);
  const customers = page.locator(".prospect"), offer = page.getByRole("region", { name: "Offer", exact: true });
  await customers.filter({ hasText: "Caspian Nettleby" }).click();
  await expect(offer).toContainText("Their offer for apartment 102 at Larkwick Hall ran out on");
  await customers.filter({ hasText: "Juno Thistle" }).click();
  await expect(offer).toContainText("Their offer for apartment 102 at Larkwick Hall is ready and waiting.");
  await expect(page.getByRole("region", { name: "Matching apartments", exact: true })).toContainText("Larkwick Hall");

  await page.goto("/journeys", { waitUntil: "networkidle" });
  const cases = page.getByRole("region", { name: "All cases", exact: true }), property = cases.getByLabel("Property", { exact: true });
  await expect(property.getByRole("option")).toHaveText(["All", "Juniper Court", "Larkwick Hall"]);
  await property.selectOption({ label: "Larkwick Hall" });
  await expect(cases.locator("tbody tr")).toHaveCount(6);
});
