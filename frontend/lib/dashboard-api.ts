import { getJson, HealthError } from "@/lib/api";
import { menuCounts, type MenuCounts } from "@/lib/attention";
import { everyRecord } from "@/lib/maintenance-api";
import { type AuditRecord, type DashboardData, type InteractionRecord, type JourneyRecord, type MetricsResponse,
  type Page, apartmentRecord, auditRecord, customerRecord, journeyRecord,
  metricNames, object, propertyRecord, workOrderRecord, interactionRecord } from "@/lib/records";
import { moments, type Moment } from "@/lib/trend";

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
  if (!object(data) || !object(data.metrics) || !object(data.scope) || data.scope.dataset_kind !== "DEMO" || !Array.isArray(data.scope.property_ids)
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

/** `cases` is every kind of case, whatever type and page the filters list. Cases and work orders are read whole, because an emergency can be on any page of them. */
export async function loadDashboard(filters: Filters, signal: AbortSignal): Promise<DashboardData & { cases: Page<JourneyRecord> }> {
  const place: Record<string, string> = filters.property ? { property_id: filters.property } : {}, scope = new URLSearchParams(place);
  const list = new URLSearchParams(scope); list.set("limit", "100");
  const journeys = new URLSearchParams(scope); journeys.set("offset", String(filters.offset));
  if (filters.workflow) journeys.set("workflow", filters.workflow);
  const metrics = new URLSearchParams(scope);
  metrics.set("start", new Date(Date.now() - filters.hours * 3600000).toISOString());
  const prospects = new URLSearchParams(list); prospects.set("kind", "PROSPECT");
  const residents = new URLSearchParams(list); residents.set("kind", "RESIDENT");
  const [properties, apartments, prospectRows, residentRows, journeyRows, cases, workOrders, totals] = await Promise.all([
    page("/api/v1/properties", new URLSearchParams(), propertyRecord, signal),
    page("/api/v1/apartments", list, apartmentRecord, signal),
    page("/api/v1/customers", prospects, customerRecord, signal),
    page("/api/v1/customers", residents, customerRecord, signal),
    page("/api/v1/journeys", journeys, journeyRecord, signal),
    everyRecord("/api/v1/journeys", journeyRecord, signal, place),
    everyRecord("/api/v1/work-orders", workOrderRecord, signal, place),
    getJson("/api/v1/metrics", signal, metrics),
  ]);
  return { properties, apartments, prospects: prospectRows, residents: residentRows,
    journeys: journeyRows, cases, workOrders, metrics: verifiedMetrics(totals) };
}

/**
 * The counts in the menu. A read that fails only leaves out the counts that need it, so this never rejects. These reads
 * are never cancelled either: the API would still be busy with them, and could refuse a save that is waiting to be sent.
 */
export async function loadMenuCounts(): Promise<MenuCounts> {
  const { signal } = new AbortController();
  const [journeys, urgent] = await Promise.allSettled([
    page("/api/v1/journeys", new URLSearchParams({ limit: "100" }), journeyRecord, signal),
    page("/api/v1/work-orders", new URLSearchParams({ limit: "100", priority: "URGENT" }), workOrderRecord, signal),
  ]);
  return menuCounts(journeys.status === "fulfilled" ? journeys.value : undefined, urgent.status === "fulfilled" ? urgent.value : undefined);
}

export type OpenCount = Moment & { open: number };

/** Open cases through the reporting period. The API works out each count from the saved history, so none is estimated here. */
export async function loadOpenCounts(period: MetricsResponse, signal: AbortSignal): Promise<OpenCount[]> {
  const count = ({ metrics }: MetricsResponse) => {
    if (metrics.active_journeys.value === null) throw new HealthError("error", "Metric response could not be verified.");
    return metrics.active_journeys.value;
  };
  const times = moments(Date.parse(period.start), Date.parse(period.end)), now = times[times.length - 1];
  const past = await Promise.all(times.slice(0, -1).map(async (moment) => {
    const query = new URLSearchParams({ end: new Date(moment.at).toISOString() });
    if (period.scope.property_ids.length === 1) query.set("property_id", period.scope.property_ids[0]);
    return { ...moment, open: count(verifiedMetrics(await getJson("/api/v1/metrics", signal, query))) };
  }));
  return [...past, { ...now, open: count(period) }];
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
