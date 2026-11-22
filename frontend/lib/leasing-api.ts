import { apiUrl, getJson, HealthError } from "@/lib/api";
import { apartmentRecord, auditRecord, customerRecord, interactionRecord, journeyRecord, object, type Page } from "@/lib/records";
import type { Alternatives, LeasingBundle, LeasingContext, LeasingDetail, LeasingJourney, LeasingOffer,
  LeasingOverview, MutationResult, PendingMutation } from "@/lib/leasing-types";

const string = (x: unknown): x is string => typeof x === "string";
const date = (x: unknown) => string(x) && Number.isFinite(Date.parse(x));
const number = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const strings = (x: unknown): x is string[] => Array.isArray(x) && x.every(string);
const counts = (x: unknown) => object(x) && Object.values(x).every((item) => number(item) && item >= 0);
const invalid = () => new HealthError("error", "Leasing response could not be verified.");

function page<T>(value: unknown, valid: (x: unknown) => x is T): Page<T> {
  if (!object(value) || !Array.isArray(value.items) || !value.items.every(valid)
    || !number(value.total) || !number(value.limit) || !number(value.offset) || typeof value.has_more !== "boolean") throw invalid();
  return value as Page<T>;
}

const journey = (x: unknown): x is LeasingJourney => object(x) && Number.isInteger(x.version) && journeyRecord(x);
const offer = (x: unknown): x is LeasingOffer => object(x)
  && [x.id, x.journey_id, x.prospect_id, x.apartment_id, x.status].every(string)
  && (x.message === null || string(x.message))
  && string(x.effective_status) && ["OFFERED", "EXPIRED", "ACCEPTED", "REJECTED"].includes(x.effective_status)
  && number(x.quoted_rent_cents) && strings(x.matching_rationale) && date(x.created_at) && date(x.expires_at)
  && (x.accepted_at === null || date(x.accepted_at));

function alternatives(x: unknown): x is Alternatives {
  return object(x) && Array.isArray(x.items) && x.items.every((item) => object(item)
    && apartmentRecord(item.apartment) && number(item.score) && strings(item.rationale))
    && number(x.total) && typeof x.has_more === "boolean" && counts(x.exclusions) && string(x.policy_version);
}

function context(x: unknown): x is LeasingContext {
  if (!object(x) || !string(x.journey_id) || !string(x.prospect_id) || !date(x.retrieved_at)
    || !strings(x.roots) || !Array.isArray(x.nodes) || x.nodes.length > 50 || !Array.isArray(x.edges)
    || x.edges.length > 100 || typeof x.truncated !== "boolean" || !counts(x.omitted_counts)
    || !alternatives(x.alternatives)) return false;
  return x.nodes.every((node) => object(node) && [node.id, node.kind, node.label].every(string)
    && (node.version === null || number(node.version)) && object(node.fields))
    && x.edges.every((edge) => object(edge) && [edge.source, edge.target, edge.kind].every(string));
}

export async function loadLeasingOverview(signal: AbortSignal): Promise<LeasingOverview> {
  const [journeys, prospects, interactions] = await Promise.all([
    getJson("/api/v1/journeys", signal, new URLSearchParams({ workflow: "LEASING", limit: "100" })),
    getJson("/api/v1/customers", signal, new URLSearchParams({ kind: "PROSPECT", limit: "100" })),
    getJson("/api/v1/interactions", signal, new URLSearchParams({ limit: "100" })),
  ]);
  return { journeys: page(journeys, journey), prospects: page(prospects, customerRecord),
    interactions: page(interactions, (x): x is LeasingOverview["interactions"]["items"][number] =>
      object(x) && (x.journey_id === null || string(x.journey_id)) && interactionRecord(x)) };
}

export async function loadLeasingBundle(id: string, signal: AbortSignal, offset = 0): Promise<LeasingBundle> {
  const path = `/api/v1/journeys/${encodeURIComponent(id)}`;
  const [detail, projection, offers, history] = await Promise.all([
    getJson(path, signal), getJson(`${path}/context`, signal),
    getJson(`${path}/offers`, signal, new URLSearchParams({ limit: "100" })),
    getJson(`${path}/timeline`, signal, new URLSearchParams({ limit: "100", offset: String(offset) })),
  ]);
  if (!object(detail) || !journey(detail.journey)
    || !object(detail.subject) || !number(detail.subject.required_bedrooms) || typeof detail.subject.pets_required !== "boolean"
    || !customerRecord(detail.subject)
    || !context(projection) || !object(history)) throw invalid();
  return { detail: detail as LeasingDetail, context: projection, offers: page(offers, offer),
    history: { interactions: page(history.interactions, interactionRecord), events: page(history.events, auditRecord) } };
}

export class UncertainMutation extends Error {}

export async function loadSavedLeasingRun(id: string, signal: AbortSignal): Promise<{
  status: string; context: LeasingContext; modelRequest: Record<string, unknown> | null;
}> {
  const data = await getJson(`/api/v1/agent-runs/${encodeURIComponent(id)}`, signal);
  if (!object(data) || !string(data.status) || !Array.isArray(data.evidence_json)) throw invalid();
  const snapshot = data.evidence_json.find((item) => object(item) && context(item.context));
  const payload = data.evidence_json.find((item) => object(item) && object(item.model_request));
  if (!object(snapshot) || !context(snapshot.context)) throw invalid();
  return { status: data.status, context: snapshot.context,
    modelRequest: object(payload) && object(payload.model_request) ? payload.model_request : null };
}

export async function mutateLeasing(pending: PendingMutation, signal: AbortSignal): Promise<MutationResult> {
  let response: Response;
  try {
    response = await fetch(apiUrl(pending.path), { method: "POST", cache: "no-store",
      signal: AbortSignal.any([signal, AbortSignal.timeout(65000)]),
      headers: { Accept: "application/json", "Content-Type": "application/json" }, body: JSON.stringify(pending.body) });
  } catch {
    throw new UncertainMutation("Delivery could not be confirmed. Retry the same request to retrieve its saved result.");
  }
  if (!response.ok) {
    let message = `Leasing request returned HTTP ${response.status}.`;
    try { const error: unknown = await response.json(); if (object(error) && string(error.detail)) message = error.detail; } catch { /* HTTP status remains available. */ }
    if (response.status >= 500 || response.status === 408) throw new UncertainMutation(`${message} Retry the same request to check the saved result.`);
    throw new HealthError("error", message);
  }
  let result: unknown;
  try { result = await response.json(); } catch { throw new UncertainMutation("The reply could not be read. Retry the same request to retrieve its saved result."); }
  if (!object(result) || ![result.event_id, result.journey_id, result.outcome, result.reply, result.run_status].every(string)
    || typeof result.needs_review !== "boolean" || typeof result.partial_effects !== "boolean"
    || !(result.offer_id === null || string(result.offer_id))) throw new UncertainMutation("The saved result could not be verified. Retry the same request.");
  return result as MutationResult;
}
