import { getJson, HealthError } from "@/lib/api";
import { auditRecord, customerRecord, interactionRecord, journeyRecord, object, propertyRecord,
  workOrderRecord, type AuditRecord, type CustomerRecord, type InteractionRecord, type JourneyRecord,
  type Page, type PropertyRecord, type WorkOrderRecord } from "@/lib/records";
import type { LeasingContext } from "@/lib/leasing-types";

export type JourneyProjection = Pick<LeasingContext, "nodes" | "edges" | "roots" | "retrieved_at" | "truncated" | "omitted_counts">;
export type JourneyAudit = AuditRecord & { result_json: Record<string, unknown> };
export type JourneyOffer = { id: string; apartment_id: string; quoted_rent_cents: number; status: string;
  created_at: string; expires_at: string; accepted_at: string | null };
export type JourneyDetailData = { journey: JourneyRecord; subject: CustomerRecord; offers: JourneyOffer[];
  offers_truncated: boolean; work_order: WorkOrderRecord | null };
export type JourneyHistoryData = { interactions: Page<InteractionRecord>; events: Page<JourneyAudit> };
export type JourneyFilters = { property: string; workflow: string; state: string; offset: number };
export type JourneyExplorerRow = { detail: JourneyDetailData; latest: { at: string; title: string } | null };

const invalid = () => new HealthError("error", "Journey response could not be verified.");
const text = (value: unknown): value is string => typeof value === "string";
const date = (value: unknown): value is string => text(value) && Number.isFinite(Date.parse(value));

export function checkedPage<T>(value: unknown, valid: (item: unknown) => item is T): Page<T> {
  if (!object(value) || !Array.isArray(value.items) || !value.items.every(valid)
    || ![value.total, value.offset, value.limit].every((item) => typeof item === "number" && Number.isInteger(item) && item >= 0)
    || typeof value.has_more !== "boolean") throw invalid();
  return value as Page<T>;
}

export async function loadJourneyDetail(id: string, signal: AbortSignal): Promise<JourneyDetailData> {
  const value = await getJson(`/api/v1/journeys/${encodeURIComponent(id)}`, signal);
  if (!object(value) || !journeyRecord(value.journey) || !customerRecord(value.subject)
    || !(value.work_order === null || workOrderRecord(value.work_order)) || !Array.isArray(value.offers)
    || typeof value.offers_truncated !== "boolean" || !value.offers.every((item) => object(item)
      && [item.id, item.apartment_id, item.status].every(text) && typeof item.quoted_rent_cents === "number"
      && date(item.created_at) && date(item.expires_at) && (item.accepted_at === null || date(item.accepted_at)))) throw invalid();
  return value as JourneyDetailData;
}

export async function loadJourneyHistory(id: string, signal: AbortSignal, offset = 0, limit = 25): Promise<JourneyHistoryData> {
  const value = await getJson(`/api/v1/journeys/${encodeURIComponent(id)}/timeline`, signal,
    new URLSearchParams({ offset: String(offset), limit: String(limit) }));
  if (!object(value)) throw invalid();
  return { interactions: checkedPage(value.interactions, interactionRecord),
    events: checkedPage(value.events, (item): item is JourneyAudit => object(item) && object(item.result_json) && auditRecord(item)) };
}

export async function loadJourneyProjection(detail: JourneyDetailData, signal: AbortSignal): Promise<JourneyProjection> {
  const journey = detail.journey;
  const path = journey.workflow === "LEASING" ? `/api/v1/journeys/${encodeURIComponent(journey.id)}/context`
    : `/api/v1/residents/${encodeURIComponent(detail.subject.id)}/context`;
  const value = await getJson(path, signal, journey.workflow === "MAINTENANCE"
    ? new URLSearchParams({ journey_id: journey.id }) : undefined);
  if (!object(value) || !date(value.retrieved_at) || !Array.isArray(value.roots) || !value.roots.every(text)
    || typeof value.truncated !== "boolean" || !object(value.omitted_counts)
    || !Object.values(value.omitted_counts).every((count) => typeof count === "number" && Number.isInteger(count) && count >= 0)
    || !Array.isArray(value.nodes) || value.nodes.length > 50 || !value.nodes.every((node) => object(node)
      && [node.id, node.kind, node.label].every(text) && (node.version === null || typeof node.version === "number") && object(node.fields))
    || !Array.isArray(value.edges) || value.edges.length > 100 || !value.edges.every((edge) => object(edge)
      && [edge.source, edge.target, edge.kind].every(text))) throw invalid();
  return value as JourneyProjection;
}

async function explorerRow(id: string, signal: AbortSignal): Promise<JourneyExplorerRow> {
  const [detail, first] = await Promise.all([loadJourneyDetail(id, signal), loadJourneyHistory(id, signal, 0, 100)]);
  const interactions = first.interactions.has_more
    ? (await loadJourneyHistory(id, signal, first.interactions.total - 1, 1)).interactions.items : first.interactions.items;
  const events = first.events.has_more
    ? (await loadJourneyHistory(id, signal, first.events.total - 1, 1)).events.items : first.events.items;
  const candidates = [...interactions.map((item) => ({ at: item.received_at, title: item.message || item.event_type })),
    ...events.map((item) => ({ at: item.occurred_at, title: item.to_state || item.kind }))];
  candidates.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return { detail, latest: candidates[0] ?? null };
}

export async function loadJourneyExplorer(filters: JourneyFilters, signal: AbortSignal): Promise<{
  properties: Page<PropertyRecord>; journeys: Page<JourneyRecord>; rows: JourneyExplorerRow[];
}> {
  const query = new URLSearchParams({ limit: "25", offset: String(filters.offset) });
  if (filters.property) query.set("property_id", filters.property);
  if (filters.workflow) query.set("workflow", filters.workflow);
  if (filters.state) query.set("state", filters.state);
  const [properties, data] = await Promise.all([getJson("/api/v1/properties", signal, new URLSearchParams({ limit: "100" })),
    getJson("/api/v1/journeys", signal, query)]);
  const journeys = checkedPage(data, journeyRecord);
  const rows: JourneyExplorerRow[] = [];
  // Keep per-row detail retrieval small instead of firing every request at once.
  for (let index = 0; index < journeys.items.length; index += 5) {
    rows.push(...await Promise.all(journeys.items.slice(index, index + 5).map((item) => explorerRow(item.id, signal))));
  }
  return { properties: checkedPage(properties, propertyRecord), journeys, rows };
}
