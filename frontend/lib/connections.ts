import { caseStatus } from "./case-list";
import { dangerIn } from "./emergency";
import { easternTime, inSentence, label, propertyName, rent, within } from "./format";
import type { JourneyProjection } from "./journey-api";
import { homeLine } from "./leads";
import { actionName, customerWords, displayMessage, sourceName, teamActions } from "./presentation";
import { apartmentRecord, object } from "./records";
import { repairTitle } from "./repairs";
import { counted } from "./today";

export type ContextNode = JourneyProjection["nodes"][number];
/** A case with everything connected to it. `issue` is what the page calls its repair, from all of its reports. The API sends only the latest ones of an apartment here. */
export type Connections = JourneyProjection & { issue?: string };

const terms: Record<string, string> = {
  Journey: "Case", Prospect: "Prospective resident", Interaction: "Message", AuditEvent: "Recorded action",
  LeasingOffer: "Leasing offer", WorkOrder: "Work order", MaintenanceRequest: "Reported issue",
  HAS_JOURNEY: "Customer case", HAS_INTERACTION: "Conversation", HAS_WORK_ORDER: "Related work order",
  HAS_AUDIT_EVENT: "Recorded action", BELONGS_TO: "Property connection", RESIDES_IN: "Resident's apartment",
  CONCERNS_APARTMENT: "Related apartment", FOR_APARTMENT: "Related apartment", REPORTED_BY: "Reported by",
  REPORTED_ISSUE: "Reported issue", INTERESTED_IN: "Apartment of interest", OFFERED_ALTERNATIVE: "Apartment offer",
  unit_label: "Apartment number", event_type: "Kind", from_state: "Status before", to_state: "Status after",
};
/** The API sends no more of a message than this. */
const excerptLimit = 300;

export const contextLabel = (value: string) => terms[value] ?? label(value);
/** What a card holds. For a message or request, that is where it came from. */
export const contextNodeKind = ({ kind, fields }: ContextNode): string =>
  kind === "Interaction" && typeof fields.event_type === "string" ? sourceName(fields.event_type) : contextLabel(kind);

export function contextNodeTitle(node: ContextNode): string {
  if (node.kind === "Journey") return `${contextLabel(String(node.fields.workflow ?? "Customer"))} case`;
  if (node.kind === "Property") return propertyName(node.label);
  if (node.kind === "AuditEvent" && node.fields.to_state) return label(String(node.fields.to_state));
  const said = node.fields.message_excerpt;
  if (typeof said === "string") return displayMessage(said.length < excerptLimit ? said : `${said}…`, node.label);
  return /^[A-Z_]+$/.test(node.label) ? label(node.label) : displayMessage(node.label);
}

export type StopColor = "pink" | "yellow" | "coral" | "blue" | "sky" | "white";
/** One record on a line. `relation` says what it is there, and `detail` tells it apart from others of its kind with the same name. */
export type Stop = { node: ContextNode; relation: string; name: string; detail?: string; color: StopColor };

const text = (value: unknown) => typeof value === "string" ? value : "";
const time = (value: unknown) => text(value) && easternTime(text(value));
/** In a sentence a time stays on one line. */
const on = (value: unknown) => time(value).replaceAll(" ", "\u00a0");
const isTeam = ({ fields }: ContextNode) => teamActions.has(text(fields.event_type));
/** Left by the demo's own records, so nobody wrote it. */
const isMarker = ({ fields }: ContextNode) => fields.event_type === "MESSAGE" && !customerWords(text(fields.message_excerpt));
/** What is wrong, as the other pages say it. A work order has no check of its own, so its reports say whether it is an emergency. */
function issue({ id, kind, fields }: ContextNode, { nodes, roots, issue: known }: Connections): string {
  if (known && kind === "WorkOrder" && roots.includes(text(fields.journey_id))) return known;
  const checks = nodes.filter((node) => node.id === id || node.fields.work_order_id === id).map((node) => object(node.fields.triage) ? node.fields.triage : undefined);
  return repairTitle(text(fields.category), text(fields.location), dangerIn(checks));
}
const named = (home?: ContextNode) => home && within(home.label);
/** The records on the other side of this one's connections, with the kind of each connection. */
function linksOf({ nodes, edges }: JourneyProjection, id: string): Map<string, string[]> {
  const found = new Map<string, string[]>(), record = nodes.find((node) => node.id === id);
  const add = (from: string, wanted: (other: string, kind: string) => boolean = () => true) => {
    for (const { source, target, kind } of edges) if ((source === from) !== (target === from)) {
      const other = source === from ? target : source;
      if (wanted(other, kind)) found.set(other, [...new Set([...found.get(other) ?? [], kind])]);
    }
  };
  add(id);
  // The API connects a home to the prospect who asked about it and to its offers, but not to their case, where it matters most.
  if (record?.kind === "Journey" && record.fields.workflow === "LEASING")
    for (const other of [...found.keys()]) add(other, (home, kind) => home !== id && (kind === "INTERESTED_IN" || kind === "FOR_APARTMENT"));
  return found;
}

const colors: Record<string, StopColor> = { Prospect: "pink", Resident: "pink", Apartment: "yellow", Property: "yellow", WorkOrder: "coral",
  LeasingOffer: "coral", MaintenanceRequest: "coral", AuditEvent: "sky" };
function colorOf(node: ContextNode): StopColor {
  if (node.kind === "Journey") return node.fields.workflow === "LEASING" ? "blue" : "coral";
  return node.kind === "Interaction" ? isTeam(node) ? "sky" : "white" : colors[node.kind] ?? "white";
}

/** An offer keeps its saved status after it has run out, until someone acts on it. */
const offerStatus = ({ fields }: ContextNode, now: number): string =>
  fields.status === "OFFERED" && Date.parse(text(fields.expires_at)) <= now ? "EXPIRED" : text(fields.status);

function stateOf({ fields }: ContextNode, { nodes }: JourneyProjection, now: number): string {
  const offers = nodes.filter(({ kind }) => kind === "LeasingOffer").map((offer) => ({ status: text(offer.fields.status), expires_at: text(offer.fields.expires_at) }));
  return caseStatus(text(fields.state), offers, now).text;
}

function nameOf(node: ContextNode, context: Connections, now: number): string {
  switch (node.kind) {
    case "Journey": return emergencyName(node, context) ?? stateOf(node, context, now);
    case "LeasingOffer": return label(offerStatus(node, now));
    case "MaintenanceRequest": return issue(node, context);
    case "AuditEvent": return node.fields.to_state ? label(text(node.fields.to_state)) : actionName(node.label);
    default: return contextNodeTitle(node);
  }
}

const orderOf = ({ id }: ContextNode, { nodes }: JourneyProjection) => nodes.find(({ kind, fields }) => kind === "WorkOrder" && fields.journey_id === id);
/** An emergency is named after its danger: "Gas leak, kitchen". Any other case goes by its status, and has no name here. */
function emergencyName(node: ContextNode, context: Connections): string | undefined {
  const order = node.kind === "Journey" ? orderOf(node, context) : undefined, name = order && issue(order, context);
  return order && name !== repairTitle(text(order.fields.category), text(order.fields.location)) ? name : undefined;
}
/** For a case, what its name leaves out: the repair, or the status of an emergency. */
function detailOf(node: ContextNode, context: Connections, now: number): string {
  const { kind, fields } = node, order = kind === "Journey" && orderOf(node, context);
  if (order) return emergencyName(node, context) ? stateOf(node, context, now) : issue(order, context);
  return kind === "WorkOrder" ? issue(node, context) : kind === "MaintenanceRequest" ? label(text(fields.outcome)) : time(fields.received_at ?? fields.occurred_at ?? fields.expires_at ?? fields.created_at);
}

function relationOf(node: ContextNode, links: string[]): string {
  if (links.includes("HAS_JOURNEY") && node.kind === "Prospect") return "Asked by";
  if (node.kind === "Resident" && links.some((kind) => kind === "REPORTED_BY" || kind === "REPORTED_ISSUE")) return "Reported by";
  if (node.kind === "Interaction" && isMarker(node)) return "Demo record";
  if (node.kind === "Journey") return contextNodeTitle(node);
  return node.kind === "LeasingOffer" ? "Offer" : contextNodeKind(node);
}

/** Every record connected to this one, in the order of the API. That order is not a time order. Recorded actions come after the others. */
export function stopsOn(context: Connections, id: string, now: number): Stop[] {
  const links = linksOf(context, id), found = context.nodes.filter((node) => links.has(node.id));
  const stops = [...found.filter(({ kind }) => kind !== "AuditEvent"), ...found.filter(({ kind }) => kind === "AuditEvent")]
    .map((node): Stop => ({ node, relation: relationOf(node, links.get(node.id)!), name: nameOf(node, context, now), color: colorOf(node) }));
  // Two offers can both have expired. Then every offer on the line also says when.
  const repeated = new Set(stops.filter(({ relation, name, node }) => stops.some((other) => other.node !== node && other.relation === relation && other.name === name)).map(({ relation }) => relation));
  return stops.map((stop) => repeated.has(stop.relation) || emergencyName(stop.node, context) ? { ...stop, detail: detailOf(stop.node, context, now) } : stop);
}

/** The name of a line: "Maintenance case, urgent review", "Gas leak, kitchen (urgent review)" for an emergency, or the record that is being followed. */
export function lineTitle(node: ContextNode, context: Connections, now: number): string {
  const name = nameOf(node, context, now), relation = relationOf(node, []);
  if (emergencyName(node, context)) return `${name} (${inSentence(stateOf(node, context, now))})`;
  return shared.has(node.kind) ? name : node.kind === "Interaction" ? relation : `${relation}, ${within(name)}`;
}

/** What is not on a line. The API reads only the newest messages and actions, and for a repair those of everyone in the apartment. */
export function leftOut({ truncated, omitted_counts: omitted }: JourneyProjection): string | undefined {
  if (omitted.interactions || omitted.audit_events) return "Only the newest messages and actions are read here, so some from this case can be missing. The case history has all of them.";
  return truncated ? "Some connections are not included in this view." : undefined;
}

const shared = new Set(["Resident", "Prospect", "Apartment", "Property"]);
/** The case that a record belongs to. People and places belong to several, so there it is the `open` one. Without a result nothing says which one it is. */
export function caseOf({ id, kind, fields }: ContextNode, context: JourneyProjection, open: string): string | undefined {
  if (kind === "Journey") return id;
  if (shared.has(kind)) return open;
  const order = context.nodes.find((node) => node.id === fields.work_order_id), links = linksOf(context, id);
  return text(fields.journey_id) || text(order?.fields.journey_id) || context.nodes.find((node) => node.kind === "Journey" && links.has(node.id))?.id;
}

const timeNames: Record<string, string> = { created_at: "Opened", received_at: "Saved", occurred_at: "Recorded", expires_at: "Open until", escalated_at: "Marked urgent" };
function factText(key: string, value: unknown): string {
  if (key.endsWith("_cents") && typeof value === "number") return rent(value);
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (key === "name") return propertyName(String(value));
  if (key === "kind") return actionName(String(value));
  return typeof value === "string" && /^[A-Z_]+$/.test(value) ? label(value) : displayMessage(String(value));
}
/** What is saved about a record, and how it is connected to the one whose line it is on. Ids and versions mean nothing here, and a message is already the heading, so those stay under the technical details. */
export function factsAbout(node: ContextNode, from: ContextNode, context: JourneyProjection, now: number): [string, string][] {
  const connection = (linksOf(context, from.id).get(node.id) ?? []).map(contextLabel).join(", "), status: Record<string, unknown> = node.kind === "LeasingOffer" ? { status: offerStatus(node, now) } : {};
  const saved = Object.entries({ ...node.fields, ...status }).filter(([key, value]) => value !== null && typeof value !== "object" && !/(^id$|_id$|_ids$|version|dataset|sequence|^message_excerpt$)/.test(key));
  return [...(connection ? [["Connection", connection]] as [string, string][] : []), ["Connected records", String(linksOf(context, node.id).size)],
    ...saved.map(([key, value]): [string, string] => timeNames[key] ? [timeNames[key], time(value)] : [contextLabel(key.replace(/_cents$/, "")), factText(key, value)])];
}
/** A record as it was saved, with its connections. */
export const savedRecord = ({ nodes, edges }: JourneyProjection, id: string) =>
  ({ record: nodes.find((node) => node.id === id), relationships: edges.filter(({ source, target }) => source === id || target === id) });
/** Whether a record has connections besides the one it was reached by. */
export const leadsOn = (context: JourneyProjection, id: string, from: string): boolean => [...linksOf(context, id).keys()].some((other) => other !== from);

const progress: Record<string, string> = { OPEN: "A work order exists and the repair has not started yet.", IN_PROGRESS: "The repair has started and is not finished yet.",
  RESOLVED: "The repair is finished. The case is not closed yet.", CLOSED: "The repair is finished and the case is closed." };
const checks: Record<string, string> = { URGENT: "The check found it urgent.", NORMAL: "The check found nothing urgent.", REVIEW: "The check could not tell the room or the kind of repair." };
const results: Record<string, string> = { NEW_ORDER: "A work order was created.", DUPLICATE_PREVENTED: "It was linked to a work order that already existed.", NEEDS_REVIEW: "It was left for a person to review." };
const outcomes: Record<string, string> = { ACCEPTED: "The prospect accepted it. This does not reserve the apartment.", REJECTED: "The prospect declined it.",
  SUPERSEDED: "A newer offer replaced it." };

function search({ budget_cents: budget, required_bedrooms: rooms, pets_required: pets }: Record<string, unknown>): string {
  const wishes = [typeof rooms === "number" && rooms > 0 && `${counted(rooms).toLowerCase()}-bedroom`, pets === true && "pet-friendly"].filter(Boolean).join(", ");
  return `Looking for a ${wishes && `${wishes} `}${rooms === 0 ? "studio" : "home"}${typeof budget === "number" ? ` for up to ${rent(budget)} a month` : ""}.`;
}

/** One or two sentences about a record, only from what is saved. `from` is the record whose line it is on. */
export function aboutStop({ node, relation }: Stop, from: ContextNode, context: Connections, now: number): string {
  const { kind, fields } = node, links = linksOf(context, from.id).get(node.id) ?? [], order = orderOf(node, context), find = (id: unknown) => context.nodes.find((item) => item.id === id), say = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(" ");
  switch (kind) {
    case "Resident": {
      const home = named(find(fields.apartment_id));
      return from.kind === "Apartment" ? "The resident of this home." : say(relation === "Reported by" ? "The resident who reported the problem." : "A resident.", home && `They live in ${home}.`);
    }
    case "Prospect": {
      const home = named(find(fields.interested_apartment_id));
      return say(search(fields), home && `They asked about ${home}.`);
    }
    case "Apartment": return apartmentRecord(fields) ? say(links.includes("INTERESTED_IN") && "The home they asked about.", links.includes("FOR_APARTMENT") && "The home that was offered.", `${homeLine(fields)}.`, `It is ${inSentence(fields.availability)}.`)
      : from.kind === "Journey" ? "The home this case is about." : from.kind === "Resident" ? "The home they live in." : from.kind === "Property" ? "One of the homes here." : "The home this is about.";
    case "Property": return from.kind === "Apartment" ? "The property this home is in." : from.kind === "Prospect" ? "The property they are looking in." : "The property this case belongs to.";
    case "WorkOrder": return say(`${issue(node, context)}.`, progress[text(fields.status)], fields.priority === "URGENT" && ["OPEN", "IN_PROGRESS"].includes(text(fields.status)) && "It is marked urgent.");
    case "LeasingOffer": {
      const status = offerStatus(node, now), home = named(find(fields.apartment_id));
      return say(typeof fields.quoted_rent_cents === "number" && `${rent(fields.quoted_rent_cents)} a month${home ? ` for ${home}` : ""}.`,
        status === "OFFERED" ? `It is open until ${on(fields.expires_at)}.` : status === "EXPIRED" ? `It ran out on ${on(fields.expires_at)}.` : outcomes[status]);
    }
    case "Interaction": {
      const at = `Saved on ${on(fields.received_at)}.`, person = context.nodes.some((item) => item.kind === "Prospect") ? "prospect" : "resident";
      if (isTeam(node)) return say("Someone on your team asked for this in JourneyOS.", fields.event_type === "ESCALATE_WORK" && "No responder was contacted.", at);
      // The connections do not say whether the case accepted it.
      if (fields.event_type !== "MESSAGE") return say(`Your team entered this for the ${person}. The case history says whether it went through.`, at);
      return say(isMarker(node) ? "A record that came with the demo. Nobody wrote it." : `What the ${person} wrote, in their own words.`, at);
    }
    case "AuditEvent": return say(fields.from_state && fields.to_state ? `The status went from ${inSentence(text(fields.from_state))} to ${inSentence(text(fields.to_state))}.`
      : /ESCALATE/.test(text(fields.kind)) && "Saved in JourneyOS only. No responder was contacted.", `Recorded on ${on(fields.occurred_at)}.`);
    case "MaintenanceRequest": return say("What was reported.", checks[text(fields.urgency)], results[text(fields.outcome)]);
    case "Journey": return say(fields.workflow === "LEASING" ? "A search for a home." : `${order ? detailOf(node, context, now) : "A repair"}.`, fields.created_at ? `Opened on ${on(fields.created_at)}.` : undefined);
    default: return "A saved record of this case.";
  }
}
