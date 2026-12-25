import { getJson, HealthError, postJson } from "@/lib/api";
import { propertyName } from "@/lib/format";
import { apartmentRecord, auditRecord, customerRecord, interactionRecord, journeyRecord, object, propertyRecord,
  workOrderRecord, type Page, type PropertyRecord } from "@/lib/records";
import { sharedNames } from "@/lib/today";
import type { MaintenanceBundle, MaintenanceContext, MaintenanceJourney, MaintenanceOperation,
  MaintenanceOrder, MaintenanceOrderDetail, MaintenanceOverview, MaintenanceRequest, MaintenanceResult, Triage } from "@/lib/maintenance-types";

const string = (x: unknown): x is string => typeof x === "string";
const nullableString = (x: unknown) => x === null || string(x);
const number = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const date = (x: unknown) => string(x) && Number.isFinite(Date.parse(x));
const nullableDate = (x: unknown) => x === null || date(x);
const invalid = () => new HealthError("error", "Maintenance response could not be verified.");

function page<T>(data: unknown, valid: (x: unknown) => x is T): Page<T> {
  if (!object(data) || !Array.isArray(data.items) || !data.items.every(valid)
    || ![data.total, data.limit, data.offset].every((x) => number(x) && Number.isInteger(x) && x >= 0)
    || typeof data.has_more !== "boolean") throw invalid();
  return data as Page<T>;
}

function triage(x: unknown): x is Triage {
  return object(x) && string(x.severity) && ["EMERGENCY", "HIGH", "NORMAL", "LOW"].includes(x.severity)
    && (x.priority === "URGENT" || x.priority === "NORMAL")
    && [x.category, x.location, x.asset, x.reason, x.policy_version].every(string)
    && nullableString(x.safety_guidance) && typeof x.confident === "boolean" && typeof x.same_issue === "boolean"
    && typeof x.separate_incident === "boolean" && Array.isArray(x.matched_rule_ids) && x.matched_rule_ids.every(string);
}

const request = (x: unknown): x is MaintenanceRequest => object(x)
  && [x.id, x.resident_id, x.apartment_id, x.journey_id, x.category, x.location, x.urgency, x.outcome].every(string)
  && nullableString(x.work_order_id) && nullableString(x.message) && date(x.received_at) && (x.triage === null || triage(x.triage));
const journey = (x: unknown): x is MaintenanceJourney => object(x) && Number.isInteger(x.version) && journeyRecord(x);
const order = (x: unknown): x is MaintenanceOrder => object(x) && Number.isInteger(x.version)
  && date(x.created_at) && nullableDate(x.escalated_at) && nullableDate(x.resolved_at) && nullableDate(x.closed_at) && workOrderRecord(x);

function context(x: unknown): x is MaintenanceContext {
  return object(x) && string(x.resident_id) && nullableString(x.journey_id) && date(x.retrieved_at)
    && Array.isArray(x.roots) && x.roots.every(string) && typeof x.truncated === "boolean"
    && object(x.omitted_counts) && Object.values(x.omitted_counts).every((count) => number(count) && count >= 0)
    && Array.isArray(x.nodes) && x.nodes.length <= 50 && x.nodes.every((node) => object(node)
      && [node.id, node.kind, node.label].every(string) && (node.version === null || number(node.version)) && object(node.fields))
    && Array.isArray(x.edges) && x.edges.length <= 100 && x.edges.every((edge) => object(edge)
      && [edge.source, edge.target, edge.kind].every(string));
}

function detail(x: unknown): x is MaintenanceOrderDetail {
  if (!object(x) || !order(x.work_order) || !journey(x.journey) || !customerRecord(x.resident)
    || !nullableString(x.escalation_reason) || !nullableString(x.resolution_details) || !Array.isArray(x.feedback)
    || !x.feedback.every((item) => object(item) && string(item.resident_id) && string(item.comment)
      && (item.rating === null || (number(item.rating) && Number.isInteger(item.rating) && item.rating >= 1 && item.rating <= 5))
      && date(item.occurred_at))) return false;
  page(x.requests, request);
  return true;
}

export async function loadWorkOrder(id: string, signal: AbortSignal): Promise<MaintenanceOrderDetail> {
  const record = await getJson(`/api/v1/work-orders/${encodeURIComponent(id)}`, signal);
  if (!detail(record)) throw invalid();
  return record;
}

/** The most records that are read of one list. */
export const mostRecords = 1000;

/**
 * A whole list, up to 1,000 records. The API gives 100 at a time and not by date, so an emergency could be on any page.
 * With more than that `has_more` stays true, and the page says so.
 */
export async function everyRecord<T extends { id: string }>(path: string, valid: (x: unknown) => x is T, signal: AbortSignal, query: Record<string, string> = {}): Promise<Page<T>> {
  const read = async (offset: number) => page(await getJson(path, signal, new URLSearchParams({ ...query, limit: "100", offset: String(offset) })), valid);
  const list = await read(0), known = new Set(list.items.map(({ id }) => id));
  for (let offset = list.items.length; list.has_more && offset < mostRecords;) {
    const next = await read(offset), found = next.items.filter(({ id }) => !known.has(id));
    if (!found.length) break;
    // A record that is saved in the meantime moves the others on, so one of them can come twice.
    found.forEach((item) => { known.add(item.id); list.items.push(item); });
    list.has_more = next.has_more;
    offset += next.items.length;
  }
  return list;
}

/** Every property in the order of the names, as the pages call them. */
export async function loadProperties(signal: AbortSignal): Promise<Page<PropertyRecord>> {
  const list = await everyRecord("/api/v1/properties", propertyRecord, signal);
  return { ...list, items: list.items.map((item) => ({ ...item, name: propertyName(item.name) })).sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true })) };
}

/** Reports of one property, or of every property. */
export const loadReports = (property: string, signal: AbortSignal): Promise<Page<MaintenanceRequest>> =>
  everyRecord("/api/v1/maintenance-requests", request, signal, property ? { property_id: property } : {});

export async function loadMaintenanceOverview(signal: AbortSignal): Promise<MaintenanceOverview> {
  const [properties, residents, apartments, requests, orders] = await Promise.all([loadProperties(signal),
    everyRecord("/api/v1/customers", customerRecord, signal, { kind: "RESIDENT" }), everyRecord("/api/v1/apartments", apartmentRecord, signal),
    loadReports("", signal), everyRecord("/api/v1/work-orders", workOrderRecord, signal),
  ]);
  // With homes of more than one property, every number is followed by the name of its property.
  const names = sharedNames({ apartments, properties });
  const homes = apartments.items.map((home) => ({ ...home, unit_label: [home.unit_label, names.get(home.property_id)].filter(Boolean).join(", ") }));
  return { residents, apartments: { ...apartments, items: homes }, requests, orders };
}

/** These steps are about every report of a repair, and not only about its work. */
const aboutReports = new Set(["REVIEW_WORK", "RESOLVE_WORK"]);

/**
 * Saves the next step of a repair. `seen` is how many of its reports were on screen. A review or a finished repair has to
 * wait for one that was not. The API refuses every step from before the last change, also from before a new report, but
 * only says that the case has changed. The answer here names the report. With `again` the step was sent before and may
 * have been saved, so nothing here may say that it was not.
 */
export async function saveStep(operation: MaintenanceOperation, again: boolean, { order, seen }: { order?: string; seen?: number }): Promise<MaintenanceResult> {
  const { command } = operation.body;
  if (order && object(command) && aboutReports.has(String(command.type))) {
    const { requests } = await loadWorkOrder(order, new AbortController().signal).catch((failure: unknown) => { throw again ? new UncertainMaintenanceMutation(unconfirmed) : failure; });
    if (requests.total > (seen ?? 0)) throw again
      ? new UncertainMaintenanceMutation("We could not confirm the last try, and somebody has reported this problem again. Refresh, read the new report, then retry.")
      : new HealthError("error", "Not saved. Somebody has reported this problem again since you opened it. Read the new report first.");
  }
  return mutateMaintenance(operation);
}

type ReportLinks = Pick<MaintenanceRequest, "journey_id" | "resident_id" | "work_order_id">;
export async function loadMaintenanceBundle(selected: ReportLinks, signal: AbortSignal, offset = 0): Promise<MaintenanceBundle> {
  const path = `/api/v1/journeys/${encodeURIComponent(selected.journey_id)}`;
  const [record, projection, history] = await Promise.all([
    getJson(selected.work_order_id ? `/api/v1/work-orders/${encodeURIComponent(selected.work_order_id)}` : path, signal),
    getJson(`/api/v1/residents/${encodeURIComponent(selected.resident_id)}/context`, signal,
      new URLSearchParams({ journey_id: selected.journey_id })),
    getJson(`${path}/timeline`, signal, new URLSearchParams({ limit: "100", offset: String(offset) })),
  ]);
  if (!context(projection) || !object(history) || !object(record)) throw invalid();
  if (selected.work_order_id ? !detail(record) : !journey(record.journey)) throw invalid();
  return { detail: selected.work_order_id ? record as MaintenanceOrderDetail : null,
    journey: record.journey as MaintenanceJourney, context: projection,
    history: { interactions: page(history.interactions, interactionRecord), events: page(history.events, auditRecord) } };
}

export class UncertainMaintenanceMutation extends Error {}
const unconfirmed = "We could not confirm that this was saved. Retry to check it. Nothing is saved twice.";

export async function mutateMaintenance(operation: MaintenanceOperation): Promise<MaintenanceResult> {
  let response: Response;
  try {
    response = await postJson(operation.path, operation.body);
  } catch { throw new UncertainMaintenanceMutation(unconfirmed); }
  if (!response.ok) {
    let message = `Maintenance request returned HTTP ${response.status}.`;
    try { const error: unknown = await response.json(); if (object(error) && string(error.detail)) message = error.detail; } catch { /* Keep the known HTTP status. */ }
    if (response.status >= 500 || response.status === 408) throw new UncertainMaintenanceMutation(`${message} Retry to check it. Nothing is saved twice.`);
    throw new HealthError("error", message);
  }
  let result: unknown;
  try { result = await response.json(); } catch { throw new UncertainMaintenanceMutation("The reply could not be read. Retry to check it. Nothing is saved twice."); }
  if (!object(result) || ![result.event_id, result.journey_id, result.run_status, result.outcome, result.reply].every(string)
    || typeof result.needs_review !== "boolean" || typeof result.partial_effects !== "boolean"
    || !nullableString(result.request_id) || !nullableString(result.work_order_id)
    || !(result.triage === null || triage(result.triage))) throw new UncertainMaintenanceMutation("The saved result could not be verified. Retry to check it. Nothing is saved twice.");
  return result as MaintenanceResult;
}
