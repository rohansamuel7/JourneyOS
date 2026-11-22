import { apiUrl, getJson, HealthError } from "@/lib/api";
import { apartmentRecord, auditRecord, customerRecord, interactionRecord, journeyRecord, object,
  workOrderRecord, type Page } from "@/lib/records";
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

export async function loadMaintenanceOverview(signal: AbortSignal): Promise<MaintenanceOverview> {
  const list = new URLSearchParams({ limit: "100" });
  const [residents, apartments, requests, orders] = await Promise.all([
    getJson("/api/v1/customers", signal, new URLSearchParams({ kind: "RESIDENT", limit: "100" })),
    getJson("/api/v1/apartments", signal, list), getJson("/api/v1/maintenance-requests", signal, list),
    getJson("/api/v1/work-orders", signal, list),
  ]);
  return { residents: page(residents, customerRecord), apartments: page(apartments, apartmentRecord),
    requests: page(requests, request), orders: page(orders, workOrderRecord) };
}

export async function loadMaintenanceBundle(selected: MaintenanceRequest, signal: AbortSignal, offset = 0): Promise<MaintenanceBundle> {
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

export async function mutateMaintenance(operation: MaintenanceOperation, signal: AbortSignal): Promise<MaintenanceResult> {
  let response: Response;
  try {
    response = await fetch(apiUrl(operation.path), { method: "POST", cache: "no-store",
      signal: AbortSignal.any([signal, AbortSignal.timeout(65000)]),
      headers: { Accept: "application/json", "Content-Type": "application/json" }, body: JSON.stringify(operation.body) });
  } catch { throw new UncertainMaintenanceMutation("Delivery is uncertain. Retry the same request to retrieve its saved result."); }
  if (!response.ok) {
    let message = `Maintenance request returned HTTP ${response.status}.`;
    try { const error: unknown = await response.json(); if (object(error) && string(error.detail)) message = error.detail; } catch { /* Keep the known HTTP status. */ }
    if (response.status >= 500 || response.status === 408) throw new UncertainMaintenanceMutation(`${message} Retry the same request to inspect saved state.`);
    throw new HealthError("error", message);
  }
  let result: unknown;
  try { result = await response.json(); } catch { throw new UncertainMaintenanceMutation("The reply could not be read. Retry the same request."); }
  if (!object(result) || ![result.event_id, result.journey_id, result.run_status, result.outcome, result.reply].every(string)
    || typeof result.needs_review !== "boolean" || typeof result.partial_effects !== "boolean"
    || !nullableString(result.request_id) || !nullableString(result.work_order_id)
    || !(result.triage === null || triage(result.triage))) throw new UncertainMaintenanceMutation("The saved result could not be verified. Retry the same request.");
  return result as MaintenanceResult;
}
