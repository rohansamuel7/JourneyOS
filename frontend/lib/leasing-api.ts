import { getJson, HealthError, postJson } from "@/lib/api";
import { loadLastWords } from "@/lib/journey-api";
import { ended } from "@/lib/leads";
import type { Alternatives, Lead, LeasingBundle, LeasingContext, LeasingDetail, LeasingJourney, LeasingOffer,
  LeasingOverview, MutationResult, NewOffer, PendingMutation } from "@/lib/leasing-types";
import { lastWords } from "@/lib/presentation";
import { apartmentRecord, auditRecord, customerRecord, interactionRecord, journeyRecord, object, type Page } from "@/lib/records";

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

/** The offers of every open case, and what its customer wrote last. A case that cannot be read is left out, and its card says that the offer has to be checked. */
async function loadLeads({ journeys, interactions }: Omit<LeasingOverview, "leads">, signal: AbortSignal): Promise<Map<string, Lead>> {
  const open = journeys.items.filter((item) => !ended(item.state)), leads = new Map<string, Lead>();
  async function read(id: string) {
    const { items: offers } = await loadOffers(id, signal), recent = lastWords(interactions.items.filter((item) => item.journey_id === id));
    // An older message is not among everyone's latest activity. It only matters once there is an offer it could be an answer to.
    leads.set(id, { offers, words: recent ?? (offers.length && interactions.has_more ? await loadLastWords(id, signal) : undefined) });
  }
  // A few at a time, instead of one request for every case at once.
  for (let index = 0; index < open.length && !signal.aborted; index += 5) {
    await Promise.all(open.slice(index, index + 5).map((item) => read(item.id).catch(() => undefined)));
  }
  return leads;
}

export async function loadLeasingOverview(signal: AbortSignal): Promise<LeasingOverview> {
  const [journeys, prospects, interactions] = await Promise.all([
    getJson("/api/v1/journeys", signal, new URLSearchParams({ workflow: "LEASING", limit: "100" })),
    getJson("/api/v1/customers", signal, new URLSearchParams({ kind: "PROSPECT", limit: "100" })),
    getJson("/api/v1/interactions", signal, new URLSearchParams({ limit: "100" })),
  ]);
  const found = { journeys: page(journeys, journey), prospects: page(prospects, customerRecord),
    interactions: page(interactions, (x): x is LeasingOverview["interactions"]["items"][number] =>
      object(x) && (x.journey_id === null || string(x.journey_id)) && interactionRecord(x)) };
  return { ...found, leads: await loadLeads(found, signal) };
}

/** Every offer made in one case, newest first. */
export async function loadOffers(id: string, signal: AbortSignal): Promise<Page<LeasingOffer>> {
  return page(await getJson(`/api/v1/journeys/${encodeURIComponent(id)}/offers`, signal, new URLSearchParams({ limit: "100" })), offer);
}

/** The apartments that meet what this customer needs. */
export async function loadMatches(id: string, signal: AbortSignal): Promise<Alternatives> {
  const matches = await getJson(`/api/v1/journeys/${encodeURIComponent(id)}/alternatives`, signal);
  if (!alternatives(matches)) throw invalid();
  return matches;
}

export async function loadLeasingBundle(id: string, signal: AbortSignal, offset = 0): Promise<LeasingBundle> {
  const path = `/api/v1/journeys/${encodeURIComponent(id)}`;
  const [detail, projection, offers, history] = await Promise.all([
    getJson(path, signal), getJson(`${path}/context`, signal), loadOffers(id, signal),
    getJson(`${path}/timeline`, signal, new URLSearchParams({ limit: "100", offset: String(offset) })),
  ]);
  if (!object(detail) || !journey(detail.journey)
    || !object(detail.subject) || !number(detail.subject.budget_cents) || !number(detail.subject.required_bedrooms)
    || typeof detail.subject.pets_required !== "boolean" || !customerRecord(detail.subject)
    || !context(projection) || !object(history)) throw invalid();
  const interactions = page(history.interactions, interactionRecord), events = page(history.events, auditRecord);
  // One part of a long history may not have the newest message.
  const words = offset || interactions.has_more ? await loadLastWords(id, signal) : lastWords(interactions.items);
  return { detail: detail as LeasingDetail, context: projection, offers, history: { interactions, events }, words };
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

export async function mutateLeasing(pending: PendingMutation): Promise<MutationResult> {
  let response: Response;
  try {
    response = await postJson(pending.path, pending.body);
  } catch {
    throw new UncertainMutation("We could not confirm that this was saved. Retry to check it. Nothing is saved twice.");
  }
  if (!response.ok) {
    let message = `Leasing request returned HTTP ${response.status}.`;
    try { const error: unknown = await response.json(); if (object(error) && string(error.detail)) message = error.detail; } catch { /* HTTP status remains available. */ }
    if (response.status >= 500 || response.status === 408) throw new UncertainMutation(`${message} Retry to check it. Nothing is saved twice.`);
    throw new HealthError("error", message);
  }
  let result: unknown;
  try { result = await response.json(); } catch { throw new UncertainMutation("The reply could not be read. Retry to check it. Nothing is saved twice."); }
  if (!object(result) || ![result.event_id, result.journey_id, result.outcome, result.reply, result.run_status].every(string)
    || typeof result.needs_review !== "boolean" || typeof result.partial_effects !== "boolean"
    || !(result.offer_id === null || string(result.offer_id))) throw new UncertainMutation("The saved result could not be verified. Retry to check it. Nothing is saved twice.");
  return result as MutationResult;
}

/** Says which part of a new offer went wrong. After an unclear answer both requests can be sent again. */
function offerFailure(failure: unknown, unclear: string, refused: string): Error {
  if (failure instanceof UncertainMutation) return new UncertainMutation(`${unclear} Retry to check it. Nothing is saved twice.`);
  return new HealthError("error", failure instanceof Error ? `${refused} ${failure.message}` : refused);
}

/**
 * Saves a new offer. The API keeps one open offer for a customer, so one that has run out is marked expired first. Both
 * requests keep their event ids. When they are sent again after an unclear answer, neither of them is saved twice.
 */
export async function createOffer({ expire, create }: NewOffer): Promise<MutationResult> {
  if (expire) await mutateLeasing(expire).catch((failure: unknown) => { throw offerFailure(failure,
    "We could not confirm that the old offer was marked expired.", "The old offer could not be marked expired, so no new offer was created."); });
  const first = expire ? "The old offer is marked expired" : "";
  try {
    const result = await mutateLeasing(create);
    if (result.offer_id || result.run_status === "RUNNING") return result;
    // The API also answers when no offer came out of it.
    throw new HealthError("error", "The attempt is saved in the case history.");
  } catch (failure) {
    throw offerFailure(failure, first ? `${first}. We could not confirm that the new offer was created.` : "We could not confirm that the new offer was created.",
      first ? `${first}, but the new offer was not created.` : "The new offer was not created.");
  }
}
