import { getJson, HealthError } from "@/lib/api";
import { auditRecord, customerRecord, interactionRecord, journeyRecord, object,
  workOrderRecord, type AuditRecord, type CustomerRecord, type InteractionRecord, type JourneyRecord,
  type Page, type PropertyRecord, type WorkOrderRecord } from "@/lib/records";
import { label } from "@/lib/format";
import { checksOf } from "@/lib/case-status";
import { dangerIn } from "@/lib/emergency";
import type { LeasingContext } from "@/lib/leasing-types";
import { loadProperties } from "@/lib/maintenance-api";
import { actionName, displayMessage, lastWords, type Words } from "@/lib/presentation";

export type JourneyProjection = Pick<LeasingContext, "nodes" | "edges" | "roots" | "retrieved_at" | "truncated" | "omitted_counts">;
export type JourneyAudit = AuditRecord & { result_json: Record<string, unknown> };
export type JourneyOffer = { id: string; apartment_id: string; quoted_rent_cents: number; status: string;
  created_at: string; expires_at: string; accepted_at: string | null };
export type JourneyDetailData = { journey: JourneyRecord; subject: CustomerRecord; offers: JourneyOffer[];
  offers_truncated: boolean; work_order: WorkOrderRecord | null };
export type JourneyHistoryData = { interactions: Page<InteractionRecord>; events: Page<JourneyAudit> };
export type JourneyFilters = { property: string; workflow: string; state: string; offset: number };
export type LatestUpdate = { at: string; title: string };
/** `danger` is what makes an open case an emergency. */
export type JourneyExplorerRow = { detail: JourneyDetailData; latest: LatestUpdate | null; danger?: string };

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

/** What the customer of a case last wrote, however long its history is. */
export async function loadLastWords(id: string, signal: AbortSignal): Promise<Words | undefined> {
  const size = 100, first = await loadJourneyHistory(id, signal, 0, size);
  // The oldest come first, so with more than one page the newest are on the last.
  const { interactions } = first.interactions.has_more ? await loadJourneyHistory(id, signal, first.interactions.total - size, size) : first;
  return lastWords(interactions.items);
}

/** What people wrote for the newest steps of a repair: what was done, why it was urgent or needed a work order, and feedback. */
export async function loadSavedWords(id: string, signal: AbortSignal): Promise<string[]> {
  const size = 100, first = await loadJourneyHistory(id, signal, 0, size);
  const { events } = first.events.has_more ? await loadJourneyHistory(id, signal, first.events.total - size, size) : first;
  return events.items.flatMap(({ result_json: { details, reason, comment } }) => [details, reason, comment].filter(text));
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

/** The newest entry of a case: something written or asked for, a new status, or another saved action. `first` is the start of its history. */
async function latestUpdate(id: string, first: JourneyHistoryData, signal: AbortSignal): Promise<LatestUpdate | null> {
  const interactions = first.interactions.has_more
    ? (await loadJourneyHistory(id, signal, first.interactions.total - 1, 1)).interactions.items : first.interactions.items;
  const events = first.events.has_more
    ? (await loadJourneyHistory(id, signal, first.events.total - 1, 1)).events.items : first.events.items;
  const candidates = [...interactions.map((item) => ({ at: item.received_at, title: displayMessage(item.message, item.event_type) })),
    ...events.map((item) => ({ at: item.occurred_at, title: item.to_state ? label(item.to_state) : actionName(item.kind) }))];
  // Entries saved in the same moment are listed in order, so the last of them is the latest.
  candidates.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return candidates[candidates.length - 1] ?? null;
}

export const loadLatestUpdate = async (id: string, signal: AbortSignal): Promise<LatestUpdate | null> =>
  latestUpdate(id, await loadJourneyHistory(id, signal, 0, 100), signal);

async function explorerRow(id: string, signal: AbortSignal): Promise<JourneyExplorerRow> {
  const [detail, history] = await Promise.all([loadJourneyDetail(id, signal), loadJourneyHistory(id, signal, 0, 100)]);
  return { detail, latest: await latestUpdate(id, history, signal),
    danger: ["RESOLVED", "CLOSED"].includes(detail.journey.state) ? undefined : dangerIn(checksOf(history.events.items)) };
}

export async function loadJourneyExplorer(filters: JourneyFilters, signal: AbortSignal): Promise<{
  properties: Page<PropertyRecord>; journeys: Page<JourneyRecord>; rows: JourneyExplorerRow[];
}> {
  const query = new URLSearchParams({ limit: "25", offset: String(filters.offset) });
  if (filters.property) query.set("property_id", filters.property);
  if (filters.workflow) query.set("workflow", filters.workflow);
  if (filters.state) query.set("state", filters.state);
  const [properties, data] = await Promise.all([loadProperties(signal), getJson("/api/v1/journeys", signal, query)]);
  const journeys = checkedPage(data, journeyRecord);
  const rows: JourneyExplorerRow[] = [];
  // Keep per-row detail retrieval small instead of firing every request at once.
  for (let index = 0; index < journeys.items.length; index += 5) {
    rows.push(...await Promise.all(journeys.items.slice(index, index + 5).map((item) => explorerRow(item.id, signal))));
  }
  return { properties, journeys, rows };
}
