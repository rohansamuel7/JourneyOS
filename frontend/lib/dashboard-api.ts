import { getJson, HealthError } from "@/lib/api";
import { type AuditRecord, type DashboardData, type InteractionRecord, type MetricsResponse,
  type Page, apartmentRecord, auditRecord, customerRecord, journeyRecord,
  metricNames, object, propertyRecord, workOrderRecord, interactionRecord } from "@/lib/records";

export type Filters = { property: string; workflow: string; hours: number; offset: number; revision: number };

async function page<T>(path: string, query: URLSearchParams, check: (x: unknown) => x is T,
  signal: AbortSignal): Promise<Page<T>> {
  const data = await getJson(path, signal, query);
  if (!object(data) || !Array.isArray(data.items) || !data.items.every(check)
    || !Number.isInteger(data.total) || !Number.isInteger(data.limit) || !Number.isInteger(data.offset)
    || typeof data.has_more !== "boolean") throw new HealthError("error", "Record response could not be verified.");
  return data as Page<T>;
}

function verifiedMetrics(data: unknown): MetricsResponse {
  if (!object(data) || !object(data.metrics) || !object(data.scope) || data.scope.dataset_kind !== "DEMO"
    || ![data.start, data.end, data.as_of, data.computed_at].every((date) => typeof date === "string" && Number.isFinite(Date.parse(date)))
    || Object.keys(data.metrics).length !== 4) throw new HealthError("error", "Metric response could not be verified.");
  for (const name of metricNames) {
    const metric = data.metrics[name];
    if (!object(metric) || (metric.value !== null && (typeof metric.value !== "number" || !Number.isFinite(metric.value)))
      || typeof metric.unit !== "string" || typeof metric.numerator !== "number"
      || (metric.denominator !== null && typeof metric.denominator !== "number")
      || !Array.isArray(metric.applicable_states)
      || (metric.no_data_reason !== null && typeof metric.no_data_reason !== "string")) {
      throw new HealthError("error", "Metric response could not be verified.");
    }
  }
  return data as MetricsResponse;
}

export async function loadDashboard(filters: Filters, signal: AbortSignal): Promise<DashboardData> {
  const scope = new URLSearchParams();
  if (filters.property) scope.set("property_id", filters.property);
  const list = new URLSearchParams(scope); list.set("limit", "100");
  const journeys = new URLSearchParams(scope); journeys.set("offset", String(filters.offset));
  if (filters.workflow) journeys.set("workflow", filters.workflow);
  const metrics = new URLSearchParams(scope);
  metrics.set("start", new Date(Date.now() - filters.hours * 3600000).toISOString());
  const prospects = new URLSearchParams(list); prospects.set("kind", "PROSPECT");
  const residents = new URLSearchParams(list); residents.set("kind", "RESIDENT");
  const [properties, apartments, prospectRows, residentRows, journeyRows, workOrders, totals] = await Promise.all([
    page("/api/v1/properties", new URLSearchParams(), propertyRecord, signal),
    page("/api/v1/apartments", list, apartmentRecord, signal),
    page("/api/v1/customers", prospects, customerRecord, signal),
    page("/api/v1/customers", residents, customerRecord, signal),
    page("/api/v1/journeys", journeys, journeyRecord, signal),
    page("/api/v1/work-orders", list, workOrderRecord, signal),
    getJson("/api/v1/metrics", signal, metrics),
  ]);
  return { properties, apartments, prospects: prospectRows, residents: residentRows,
    journeys: journeyRows, workOrders, metrics: verifiedMetrics(totals) };
}

export async function loadTimeline(journeyId: string, signal: AbortSignal): Promise<{
  interactions: Page<InteractionRecord>; events: Page<AuditRecord>;
}> {
  const data = await getJson(`/api/v1/journeys/${encodeURIComponent(journeyId)}/timeline`, signal);
  if (!object(data) || !object(data.interactions) || !object(data.events)
    || !Array.isArray(data.interactions.items) || !data.interactions.items.every(interactionRecord)
    || !Array.isArray(data.events.items) || !data.events.items.every(auditRecord)) {
    throw new HealthError("error", "Journey history could not be verified.");
  }
  return data as { interactions: Page<InteractionRecord>; events: Page<AuditRecord> };
}
