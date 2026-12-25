import { expect, test } from "@playwright/test";
import { label } from "../lib/format";
import { allRead, openRecords, read } from "./today-page";

const api = "http://127.0.0.1:8000/api/v1";

test("overview journey distribution filters persisted records and can be reset", async ({ page, request }) => {
  const allResponse = await request.get(`${api}/journeys`);
  const leasingResponse = await request.get(`${api}/journeys?workflow=LEASING`);
  expect(allResponse.ok()).toBeTruthy();
  expect(leasingResponse.ok()).toBeTruthy();
  const all = await allResponse.json();
  const leasing = await leasingResponse.json();
  await page.goto("/");
  const table = page.getByRole("table", { name: "Customer cases", exact: true });
  await openRecords(page, "Customer cases");
  await expect(table.locator("tbody tr")).toHaveCount(all.items.length);
  await page.getByRole("region", { name: "Journey distribution" }).getByRole("button", { name: /^Leasing/ }).click();
  await expect(page.getByRole("combobox", { name: "Case type", exact: true })).toHaveValue("LEASING");
  await expect(table.locator("tbody tr")).toHaveCount(leasing.items.length);
  for (const row of await table.locator("tbody tr").all()) {
    await expect(row.getByRole("cell").nth(1)).toHaveText(label("LEASING"));
  }
  await page.getByRole("combobox", { name: "Case type", exact: true }).selectOption("");
  await expect(table.locator("tbody tr")).toHaveCount(all.items.length);
});

test("journey page search finds a real journey and handles no results", async ({ page, request }) => {
  const response = await request.get(`${api}/journeys`);
  expect(response.ok()).toBeTruthy();
  const journeys = await response.json();
  expect(journeys.items.length).toBeGreaterThan(0);
  const journey = journeys.items[0];
  await page.goto("/journeys");
  const records = page.getByRole("region", { name: "Journey explorer" });
  await expect(records.locator("tbody tr")).toHaveCount(journeys.items.length);
  const search = page.getByRole("textbox", { name: "Search cases on this page" });
  await search.fill(journey.id);
  await expect(records.locator("tbody tr")).toHaveCount(1);
  await expect(records.locator(`a[href="/journeys/${journey.id}"]`)).toBeVisible();
  await search.fill("no-matching-journey-000000000000");
  await expect(records.locator("tbody tr")).toHaveCount(0);
  await expect(records.getByText("No cases match these filters.")).toBeVisible();
  await search.clear();
  await expect(records.locator("tbody tr")).toHaveCount(journeys.items.length);
});

type Edge = { source: string; target: string; kind: string }; type Node = { id: string; kind: string };
for (const workflow of ["MAINTENANCE", "LEASING"]) {
  test(`the line of a ${workflow.toLowerCase()} case shows only what is really connected, and any record can be followed`, async ({ page, request }) => {
    const mutations: string[] = [];
    page.on("request", (incoming) => { if (incoming.method() === "POST") mutations.push(incoming.url()); });
    const { items: [{ id }] } = await read(request, `journeys?workflow=${workflow}`), { subject } = await read(request, `journeys/${id}`);
    const { nodes, edges }: { nodes: Node[]; edges: Edge[] } = await read(request, workflow === "LEASING" ? `journeys/${id}/context` : `residents/${subject.id}/context?journey_id=${id}`);
    const near = (record: string, kinds?: string[]) => edges.filter(({ kind }) => !kinds || kinds.includes(kind)).flatMap(({ source, target }) => source === record ? [target] : target === record ? [source] : []);
    await page.goto("/context");
    await page.getByRole("combobox", { name: "Choose a case", exact: true }).selectOption(id);
    const line = page.getByRole("region", { name: "Connected records", exact: true }), title = line.getByRole("heading", { level: 2 }), stops = line.locator(".line-stop");
    const ids = () => stops.evaluateAll((buttons) => buttons.map((button) => button.getAttribute("data-node-id")!));
    /** The line has every record connected to this one, in the order of the API, with the recorded actions last. */
    async function verify(record: string, actions = false) {
      // The API connects the home someone asked about to them, and an offered one to its offer, but neither to the search itself.
      const homes = record === id && workflow === "LEASING" ? near(id).flatMap((other) => near(other, ["INTERESTED_IN", "FOR_APARTMENT"])) : [];
      const all = nodes.filter((node) => [...near(record), ...homes].includes(node.id)), saved = all.filter(({ kind }) => kind === "AuditEvent");
      const expected = [...all.filter((node) => !saved.includes(node)), ...(actions ? saved : [])].map((node) => node.id), more = page.getByRole("button", { name: `Show all ${expected.length} stops`, exact: true });
      await expect(stops.first()).toBeVisible();
      if (expected.length > 21) {
        expect(await ids()).toEqual(expected.slice(0, 21));
        await more.focus(); await page.keyboard.press("Enter");
        await expect(stops.nth(21)).toBeFocused();
      }
      await expect(more).toHaveCount(0);
      expect(await ids()).toEqual(expected);
    }
    await verify(id);
    await page.getByRole("switch", { name: "Include recorded actions", exact: true }).check();
    await verify(id, true);

    // Any stop says what it is. Its saved record is one step away, and closed at first.
    await stops.last().focus(); await page.keyboard.press("Enter");
    await expect(stops.last()).toHaveAttribute("aria-pressed", "true");
    const details = page.getByRole("region", { name: "Record details", exact: true });
    await expect(details.locator("details")).not.toHaveAttribute("open", "");
    await details.getByText("Technical details", { exact: true }).click();
    await expect(details.locator("pre")).toContainText((await ids()).pop()!);

    const follow = async (record: string) => {
      await line.locator(`[data-node-id="${record}"]`).click();
      await page.getByRole("button", { name: "Show its connections", exact: true }).focus(); await page.keyboard.press("Enter");
      await expect(title).toBeFocused();
    };
    const home = (await ids()).find((record) => nodes.find((node) => node.id === record)!.kind === "Apartment")!;
    await follow(home);
    await verify(home);
    // Only a record with connections of its own can be followed.
    const next = (await ids()).find((record) => record !== id && near(record).some((other) => other !== home))!;
    await follow(next);
    await verify(next);
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(title).toBeFocused();
    await verify(home);
    await page.getByRole("button", { name: "Back to case", exact: true }).click();
    await expect(title).toBeFocused();
    await expect(line.locator(`[data-node-id="${home}"]`)).toHaveAttribute("aria-pressed", "true");
    expect(mutations).toEqual([]);
  });
}

for (const viewport of [{ width: 1440, height: 1000 }, { width: 820, height: 1180 }, { width: 760, height: 1000 }, { width: 390, height: 844 }]) {
  test(`all seven redesigned pages contain their content at ${viewport.width}px`, async ({ page }) => {
    test.setTimeout(60000);
    await page.setViewportSize(viewport);
    for (const path of ["/", "/journeys", "/context", "/activity", "/leasing", "/maintenance", "/evaluations"]) {
      await page.goto(path, { waitUntil: "networkidle" });
      await expect(page.locator("main h1")).toBeVisible();
      await expect(page.locator(".data-loading")).toHaveCount(0);
      if (path === "/") {
        await openRecords(page, "Customer cases");
        await allRead(page);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} at ${viewport.width}px`).toBe(true);
    }
  });
}
