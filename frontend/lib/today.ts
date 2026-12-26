import { attentionItems, type AttentionItem } from "./attention";
import { dangerIn, emergencyNotice, type SafetyNotice } from "./emergency";
import { bedrooms, label, placeName, rent } from "./format";
import type { JourneyDetailData } from "./journey-api";
import type { MaintenanceRequest } from "./maintenance-types";
import type { ApartmentRecord, CustomerRecord, DashboardData, JourneyRecord, Page } from "./records";

export type Kind = "MAINTENANCE" | "LEASING";
export type TodayData = DashboardData & {
  /** Cases of both kinds, whatever the table further down is showing. */
  cases: Page<JourneyRecord>;
  /** These only add details to the list. When some could not be read, `incomplete` is true and the list says so. With `cut` there are more repairs than were read. */
  reports: MaintenanceRequest[]; leasing: Map<string, JourneyDetailData>; incomplete: boolean; cut: boolean;
};

/** The first page of one kind of case, as the API lists it. Today has read the cases already, so the table can show them while the API is still answering. */
export function casesOfKind({ cases, journeys: { limit } }: TodayData, workflow: string): Page<JourneyRecord> {
  const items = cases.items.filter((item) => item.workflow === workflow);
  return { items: items.slice(0, limit), total: items.length, limit, offset: 0, has_more: cases.has_more || items.length > limit };
}

/** One case that needs someone. */
export type Task = {
  id: string; kind: Kind;
  /** What is wrong or needed, and below it who it is about. */
  title: string; meta: string;
  /** Names the case in a short message. */
  about: string;
  urgency?: "URGENT" | "EMERGENCY"; safety?: SafetyNotice;
  /** The apartment whose window this task lights. */
  apartmentId?: string;
};

const words = ["Nothing", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
/** Words up to ten, and figures above. */
export const counted = (count: number): string => words[count] ?? count.toLocaleString("en-US");
const listed = (parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(", ");
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The name of each property, but only when the page shows homes of more than one. Two of them can both have an apartment 201. */
export function sharedNames({ apartments, properties }: Pick<DashboardData, "apartments" | "properties">): Map<string, string> {
  const shown = new Set(apartments.items.map((home) => home.property_id));
  return new Map(shown.size > 1 ? properties.items.map(({ id, name }) => [id, name]) : []);
}
/** "Apartment 201", or "Apartment 201, Juniper Court" with `names`. */
export const homeName = ({ unit_label: number, property_id: property }: ApartmentRecord, names: Map<string, string>): string =>
  listed([`Apartment ${number}`, names.get(property)]);

const issues: Record<string, string> = { WATER_LEAK: "Water leak", OTHER: "Repair needed" };
/** "Electrical issue, kitchen", or "Gas leak, kitchen" for an emergency, which is named after its `danger`. A place that nobody saved is left out. */
export function issueTitle(category: string, location: string, danger?: string): string {
  const what = danger ?? issues[category] ?? `${label(category)} issue`;
  return location === "UNKNOWN" ? what : `${what}, ${placeName(location)}`;
}

/** "Budget up to $1,750, 1 bedroom, pets", from the needs saved for this customer. */
export function savedNeeds({ budget_cents: budget, required_bedrooms: rooms, pets_required: pets }: JourneyDetailData["subject"]): string {
  return listed([budget !== null && `Budget up to ${rent(budget)}`, typeof rooms === "number" && bedrooms(rooms), pets && "pets"]);
}

/** The same for a table, where there is less room: "1 bedroom, up to $1,750". */
export const shortNeeds = ({ budget_cents: budget, required_bedrooms: rooms }: CustomerRecord): string =>
  capital(listed([typeof rooms === "number" && bedrooms(rooms), budget !== null && `up to ${rent(budget)}`]));

const latestOffer = ({ offers }: JourneyDetailData) => offers[offers.length - 1];

/** What an emergency among the reports of one case changes about that case: its name, its label and its notice. */
export function asEmergency(reports: MaintenanceRequest[]): Pick<Task, "title" | "about" | "urgency" | "safety"> | undefined {
  const checks = reports.map(({ triage }) => triage), safety = emergencyNotice(checks);
  if (!safety) return undefined;
  // The API puts two reports in one case only when their kind of repair and their room are the same.
  const [{ category, location }] = reports, title = issueTitle(category, location, dangerIn(checks));
  return { title, about: title, urgency: "EMERGENCY", safety };
}

function repair({ journeyId: id, status }: AttentionItem, data: TodayData, people: Map<string, string>): Task {
  const order = data.workOrders.items.find((work) => work.journey_id === id), saved = data.cases.items.find((item) => item.id === id);
  const reports = data.reports.filter((report) => report.journey_id === id), about = order ?? reports[0];
  const apartmentId = order?.apartment_id ?? reports[0]?.apartment_id, home = data.apartments.items.find((item) => item.id === apartmentId);
  const known = about && (about.category !== "OTHER" || about.location !== "UNKNOWN"), ready = !known && status === "TRIAGED";
  const title = known ? issueTitle(about.category, about.location) : ready ? "Report ready for a work order" : "Urgent repair";
  const name = listed([people.get(saved?.resident_id ?? reports[0]?.resident_id ?? ""), home && `apartment ${home.unit_label}`]) || "maintenance case";
  // Once the work order is there, a message about it cannot say that the report is ready for one.
  return { id, kind: "MAINTENANCE", title, about: ready ? issues.OTHER : title, apartmentId, meta: capital(name),
    urgency: status === "TRIAGED" ? undefined : "URGENT", ...asEmergency(reports) };
}

function lead({ journeyId: id, status, name, reason }: AttentionItem, data: TodayData, now: number): Task {
  const detail = data.leasing.get(id), offer = detail && latestOffer(detail), waiting = status === "ALTERNATIVE_OFFERED";
  const open = offer?.status === "OFFERED" && Date.parse(offer.expires_at) > now;
  const need = !waiting ? offer ? "needs a new offer" : "needs an offer" : !detail ? "has an offer to check" : open ? "has an offer to answer" : "needs a new offer";
  return { id, kind: "LEASING", title: `${name} ${need}`, about: name, meta: detail && savedNeeds(detail.subject) || reason,
    apartmentId: waiting ? offer?.apartment_id : undefined };
}

/** Every case that needs someone. Emergencies come first, then the most pressing. `now` is when the records were read. */
export function tasks(data: TodayData, now: number): Task[] {
  const people = new Map(data.residents.items.map((person) => [person.id, person.display_name])), names = sharedNames(data);
  const property = (id: string) => names.get(data.cases.items.find((item) => item.id === id)?.property_id ?? "");
  const found = attentionItems({ ...data, journeys: data.cases }).map((item) => item.workflow === "LEASING" ? lead(item, data, now) : repair(item, data, people))
    .map((task) => ({ ...task, meta: listed([task.meta, property(task.id)]) }));
  return found.sort((a, b) => Number(b.urgency === "EMERGENCY") - Number(a.urgency === "EMERGENCY"));
}

/** How many of these cases are open emergencies. */
export const emergencies = (found: Pick<Task, "urgency">[]): number => found.filter(({ urgency }) => urgency === "EMERGENCY").length;

/** `more` means that not every case was read, so the number is only the least it can be. `place` is the one property that is shown, if only one is. */
export function headline(count: number, more: boolean, place?: string): string {
  const there = place ? ` at ${place}` : "";
  if (!count) return more ? `Nothing in the latest cases${there} needs you.` : place ? `Nothing${there} needs you.` : "Nothing needs you. Go get a coffee.";
  const rest = `${count === 1 ? "thing" : "things"}${there} ${count === 1 ? "needs" : "need"} you today.`;
  return more ? `At least ${counted(count).toLowerCase()} ${rest}` : `${counted(count)} ${rest}`;
}

/** `lit` is how many windows are lit, and `open` how many cases are open, also those that need nobody now. With a `place`, an emergency can be open in another property, so it always says that. */
export function subline(found: Task[], lit: number, open: number | null, place?: string): string {
  const urgent = found.filter((task) => task.urgency).length, there = place ? " there" : "", rest = place ? " Other properties are not shown." : "";
  if (!found.length) return (open === 0 ? `No case is open${there} right now.` : `No open case${there} needs a decision now.`) + rest;
  // The check can miss a danger, so this only says what is known.
  if (!urgent) return `Nothing is marked urgent. ${lit ? "The lit windows show where the open work is." : "Work down the list."}${rest}`;
  return `${counted(urgent)} ${urgent === 1 ? "is" : "are"} urgent. ${lit ? "Start with the lit windows, or work down the list." : "Work down the list."}${rest}`;
}

const floors = 3;
/** One window of a building. Without a number it is only decoration. `label` says in words what a lit one means. */
export type Place = { number?: string; label: string; tasks: Task[] };

/**
 * Three floors of windows, from the top left. Apartment 201 is on the second floor. Where the numbers do not say that, or
 * a floor has too many of them, the homes fill the building from the ground, and those with work come first. `property`
 * is only needed beside another building.
 */
export function windows(homes: ApartmentRecord[], found: Task[], across = 4, property?: string): Place[] {
  const work = (home: ApartmentRecord) => found.filter((task) => task.apartmentId === home.id);
  const byNumber = (a: ApartmentRecord, b: ApartmentRecord) => a.unit_label.localeCompare(b.unit_label, "en", { numeric: true });
  const chosen = [...homes].sort(byNumber).sort((a, b) => Number(work(b).length > 0) - Number(work(a).length > 0)).slice(0, floors * across).sort(byNumber);
  const levels = Array.from({ length: floors }, (_, level) => chosen.filter(({ unit_label: number }) => /^\d{3}$/.test(number) && Number(number[0]) === level + 1));
  const numbered = levels.flat().length === homes.length && levels.every((level) => level.length <= across);
  return Array.from({ length: floors * across }, (_, index) => {
    const level = floors - 1 - Math.floor(index / across), side = index % across, home = numbered ? levels[level][side] : chosen[level * across + side];
    if (!home) return { label: "", tasks: [] };
    const inside = work(home);
    return { number: home.unit_label, tasks: inside,
      label: listed([`Apartment ${home.unit_label}`, property, `${inside.length} ${inside.length === 1 ? "case needs" : "cases need"} you`]) };
  });
}

const colors = ["coral", "blue"] as const;
/** One building. It has a `name` only beside another one. */
export type Building = { name?: string; color: typeof colors[number]; places: Place[] };

/**
 * One property on the page has the large building. Two share its place, each with its name, and keep their colors. More
 * would be too small to press, and one building for all of them would mix up equal numbers, so its windows stay empty.
 */
export function buildingsIn({ apartments, properties }: Pick<DashboardData, "apartments" | "properties">, found: Task[]): Building[] {
  const shown = properties.items.map(({ id, name }, index) => ({ name, color: colors[index % 2], homes: apartments.items.filter((home) => home.property_id === id) }))
    .filter(({ homes }) => homes.length);
  if (shown.length === 2) return shown.map(({ name, color, homes }) => ({ name, color, places: windows(homes, found, 2, name) }));
  return [{ color: shown.length === 1 ? shown[0].color : "coral", places: windows(shown.length > 2 ? [] : apartments.items, found) }];
}
