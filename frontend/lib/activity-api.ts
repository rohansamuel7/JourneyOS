import { getJson, HealthError } from "@/lib/api";
import { object, auditRecord, type AuditRecord, type Page } from "@/lib/records";

export type RunSummary = { id: string; journey_id: string; workflow: string; status: string;
  started_at: string; ended_at: string | null; latency_ms: number | null; needs_review: boolean;
  partial_effects: boolean; outcome: string | null; error_code: string | null; usage_json: Record<string, unknown> };
export type ToolEvent = AuditRecord & { tool_name: string | null; result_json: Record<string, unknown>;
  sanitized_arguments_json: Record<string, unknown>; evidence_refs_json: unknown[] };
export type RunActivity = { summary: RunSummary; events: Page<ToolEvent>;
  run: { status: string; reply_text: string | null; decision_summary_json: Record<string, unknown>;
    evidence_json: unknown[]; limits_json: Record<string, unknown>; usage_json: Record<string, unknown> } };

/** Asked for review, saved only part of its work, or ended in an error. */
export const needsAttention = (run: RunSummary) => run.needs_review || run.partial_effects || !!run.error_code;

const nullableString = (x: unknown) => x === null || typeof x === "string";
const date = (x: unknown) => typeof x === "string" && Number.isFinite(Date.parse(x));
const invalid = () => new HealthError("error", "Activity response could not be verified.");
export function runRecord(x: unknown): x is RunSummary {
  return object(x) && [x.id, x.journey_id, x.workflow, x.status].every((v) => typeof v === "string")
    && date(x.started_at) && (x.ended_at === null || date(x.ended_at))
    && (x.latency_ms === null || (typeof x.latency_ms === "number" && Number.isFinite(x.latency_ms) && x.latency_ms >= 0))
    && typeof x.needs_review === "boolean" && typeof x.partial_effects === "boolean"
    && nullableString(x.outcome) && nullableString(x.error_code) && object(x.usage_json);
}
function page<T>(x: unknown, valid: (x: unknown) => x is T): Page<T> {
  if (!object(x) || !Array.isArray(x.items) || !x.items.every(valid)
    || ![x.total, x.limit, x.offset].every((v) => typeof v === "number" && Number.isInteger(v) && v >= 0)
    || typeof x.has_more !== "boolean") throw invalid();
  return x as Page<T>;
}
export async function loadActivity(signal: AbortSignal, status: string, offset: number, limit = 25, property = ""): Promise<Page<RunSummary>> {
  const query = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  if (status) query.set("status", status);
  if (property) query.set("property_id", property);
  return page(await getJson("/api/v1/agent-runs", signal, query), runRecord);
}
export async function loadRunActivity(id: string, signal: AbortSignal, offset = 0): Promise<RunActivity> {
  const x = await getJson(`/api/v1/agent-runs/${encodeURIComponent(id)}/activity`, signal,
    new URLSearchParams({ limit: "25", offset: String(offset) }));
  if (!object(x) || !runRecord(x.summary) || !object(x.run) || typeof x.run.status !== "string"
    || !nullableString(x.run.reply_text) || !object(x.run.decision_summary_json) || !Array.isArray(x.run.evidence_json)
    || !object(x.run.limits_json) || !object(x.run.usage_json)) throw invalid();
  page(x.events, (v): v is ToolEvent => object(v) && nullableString(v.tool_name)
    && object(v.result_json) && object(v.sanitized_arguments_json) && Array.isArray(v.evidence_refs_json) && auditRecord(v));
  return x as RunActivity;
}
