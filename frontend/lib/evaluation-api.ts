import { getJson, HealthError, postJson } from "@/lib/api";
import { label } from "@/lib/format";
import { object, type Page } from "@/lib/records";

export type EvaluationSummary = { id: string; event_id: string; scenario: string; mode: string; status: string;
  fixture_version: string; policy_version: string; started_at: string; ended_at: string | null; passed: number; total: number;
  comparison?: "WORKFLOWS" | "AI_OFFLINE" };
export type EvaluationDetail = EvaluationSummary & { inputs: { scenario: string; message: string }[];
  results: { id: string; assertion_id: string; passed: boolean; expected_json: Record<string, unknown>;
    actual_json: Record<string, unknown>; evidence_refs_json: string[]; error_code: string | null }[] };
export type EvaluationInput = { event_id: string; scenario: "A" | "B" | "C" | "SUITE"; mode: "MOCK";
  comparison?: "AI_OFFLINE" };

export const scenarioNames: Record<string, string> = { A: "Leasing offer", B: "Urgent water leak", C: "Duplicate report", SUITE: "All sample cases" };
export const runName = (run: EvaluationSummary) => run.comparison === "AI_OFFLINE" ? "Advanced comparison" : scenarioNames[run.scenario] ?? label(run.scenario);
/** A run of every sample case. The comparison is saved with the same name, but it checks something else. */
const isFullRun = (run: EvaluationSummary) => run.scenario === "SUITE" && run.comparison !== "AI_OFFLINE";
/** A run with no completed checks has not passed. */
export const checksPassed = (run: EvaluationSummary) => run.total > 0 && run.passed === run.total;

const string = (x: unknown): x is string => typeof x === "string";
const date = (x: unknown) => string(x) && Number.isFinite(Date.parse(x));
const count = (x: unknown) => typeof x === "number" && Number.isInteger(x) && x >= 0;
const invalid = () => new HealthError("error", "Evaluation response could not be verified.");
function summary(x: unknown): x is EvaluationSummary {
  return object(x) && [x.id, x.event_id, x.scenario, x.mode, x.status, x.fixture_version, x.policy_version].every(string)
    && date(x.started_at) && (x.ended_at === null || date(x.ended_at)) && count(x.passed) && count(x.total)
    && (x.comparison === undefined || x.comparison === "WORKFLOWS" || x.comparison === "AI_OFFLINE");
}
function detail(x: unknown): EvaluationDetail {
  if (!object(x) || !Array.isArray(x.inputs) || !x.inputs.every((input) => object(input)
    && string(input.scenario) && string(input.message)) || !Array.isArray(x.results) || !x.results.every((result) => object(result)
      && string(result.id) && string(result.assertion_id) && typeof result.passed === "boolean"
      && object(result.expected_json) && object(result.actual_json) && Array.isArray(result.evidence_refs_json)
      && result.evidence_refs_json.every(string) && (result.error_code === null || string(result.error_code))) || !summary(x)) throw invalid();
  return x as EvaluationDetail;
}
export async function loadEvaluations(signal: AbortSignal, offset: number): Promise<Page<EvaluationSummary>> {
  const data = await getJson("/api/v1/evaluations", signal, new URLSearchParams({ limit: "25", offset: String(offset) }));
  if (!object(data) || !Array.isArray(data.items) || !data.items.every(summary)
    || ![data.total, data.limit, data.offset].every(count) || typeof data.has_more !== "boolean") throw invalid();
  return data as Page<EvaluationSummary>;
}
export async function loadEvaluation(id: string, signal: AbortSignal): Promise<EvaluationDetail> {
  return detail(await getJson(`/api/v1/evaluations/${encodeURIComponent(id)}`, signal));
}
/** The newest full run, if there is one. `first` is the first page of the list, which has the runs that were saved last. A run that was cut off is saved again when
    someone opens it, so the first one in the list is not always the newest. */
export async function loadLatestFullRun(first: Page<EvaluationSummary>, signal: AbortSignal): Promise<EvaluationDetail | undefined> {
  for (let page = first; ; page = await loadEvaluations(signal, page.offset + page.items.length)) {
    const [found] = page.items.filter(isFullRun).sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));
    if (found) return loadEvaluation(found.id, signal);
    if (!page.has_more || !page.items.length) return undefined;
  }
}
export class UncertainEvaluation extends Error {}
export async function runEvaluation(input: EvaluationInput): Promise<EvaluationDetail> {
  let response: Response;
  try {
    response = await postJson("/api/v1/evaluations", input);
  } catch { throw new UncertainEvaluation("Delivery is uncertain. Retry the same evaluation to retrieve its saved outcome."); }
  if (!response.ok) {
    if (response.status >= 500 || response.status === 408) throw new UncertainEvaluation("Evaluation delivery could not be confirmed. Retry the same event.");
    throw new HealthError("error", `Evaluation returned HTTP ${response.status}.`);
  }
  try { return detail(await response.json()); }
  catch { throw new UncertainEvaluation("The evaluation reply could not be verified. Retry the same event."); }
}
