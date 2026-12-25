import { needsAttention, runRecord, type RunSummary } from "./activity-api";
import { latest } from "./ai-actions";
import { standings } from "./attention";
import { scenarioNames, type EvaluationDetail } from "./evaluation-api";
import { label } from "./format";
import { everyRecord } from "./maintenance-api";
import { journeyRecord, workOrderRecord, type JourneyRecord, type Page, type WorkOrderRecord } from "./records";
import { counted } from "./today";

/** Every saved AI action, newest first, up to 1,000. `waiting` is missing when the cases could not be read, and with `more` it may not hold them all. */
export type Performance = { runs: Page<RunSummary>; waiting?: { items: RunSummary[]; more: boolean } };

/** Asking for someone is saved for good, so an action counts only while its case needs someone too. AI activity follows the same rule. */
export function stillWaiting(runs: Page<RunSummary>, journeys: Page<JourneyRecord>, workOrders: Page<WorkOrderRecord>): NonNullable<Performance["waiting"]> {
  const found = standings({ journeys, workOrders });
  return { items: runs.items.filter((run) => needsAttention(run) && found.get(run.journey_id)?.stage === "NEEDS"), more: runs.has_more || journeys.has_more || workOrders.has_more };
}

export async function loadPerformance(signal: AbortSignal): Promise<Performance> {
  const [runs, cases] = await Promise.all([everyRecord("/api/v1/agent-runs", runRecord, signal),
    Promise.all([everyRecord("/api/v1/journeys", journeyRecord, signal), everyRecord("/api/v1/work-orders", workOrderRecord, signal)]).catch(() => undefined)]);
  return { runs, waiting: cases && stillWaiting(runs, ...cases) };
}

export const finishedOf = (runs: RunSummary[]): number => runs.filter(({ status }) => status === "SUCCEEDED").length;

/** What became of the others: "Two did not finish and one is still working." */
export function finishedSentence(runs: RunSummary[]): string {
  if (!runs.length) return "The AI has not done anything yet.";
  const working = runs.filter(({ status }) => status === "RUNNING").length, stopped = runs.length - working - finishedOf(runs);
  if (!working && !stopped) return "Nothing the AI started was left hanging.";
  const parts = [stopped && `${counted(stopped)} did not finish`, working && `${counted(working)} ${working === 1 ? "is" : "are"} still working`].filter(Boolean) as string[];
  return `${parts.map((part, index) => index ? part.toLowerCase() : part).join(" and ")}.`;
}

/** AI activity opens with the latest actions, and says which of them need someone. A single one, or one from further back, is opened there by itself. */
export const whereToLook = (waiting: RunSummary[], runs: RunSummary[]): string =>
  waiting.length === 1 || runs.indexOf(waiting[0]) >= latest ? `/activity?run=${waiting[0].id}` : "/activity";

const twice = "Changes nothing when it is sent twice";
/** What each check of the sample cases makes sure of, in the order in which it is checked. The colors are those of the approved design. */
const samples = [
  { id: "A", color: "blue", checks: { eligible_offer: "Offers a home that fits the budget", one_offer: "Makes one offer, not more", replay: twice } },
  { id: "C", color: "mint", checks: { canonical_case: "Links the report to the open repair", order_count: "Opens no second case", replay: twice } },
  { id: "B", color: "coral", checks: { safety_before_model: "Marks it urgent before the AI writes a reply", urgent_order: "Opens an urgent work order", honest_failure: "Still gives safety advice when the AI fails",
    order_count: "Opens one case, not more", replay: twice } },
];
/** Only saved when a run was cut off. They belong to no sample case. */
const runChecks: Record<string, string> = { EXECUTION: "Gets to the end", RUN_TIMEOUT: "Finishes within a minute" };

/** `passed` is missing while a check has no result. */
export type SampleCheck = { id: string; name: string; passed?: boolean };
export type SampleCard = { id: string; name: string; color: string; result: string; failed: boolean; checks: SampleCheck[] };

/** One card for each sample case, from one full run. Without a run they say what will be checked. */
export function sampleCards(run?: EvaluationDetail): SampleCard[] {
  const results = run?.results ?? [], card = (id: string, name: string, color: string, checks: SampleCheck[]): SampleCard => {
    const done = checks.filter(({ passed }) => passed !== undefined), passed = done.filter((check) => check.passed).length;
    const none = !run ? "Not checked yet" : run.status === "RUNNING" ? "Still running" : "Not checked";
    return { id, name, color, checks, failed: passed < done.length, result: done.length ? `${passed} of ${done.length} passed` : none };
  };
  const saved = (id: string) => results.find((result) => result.assertion_id === id)?.passed;
  const cards = samples.map(({ id, color, checks }) => {
    const known = Object.entries(checks).map(([key, name]): SampleCheck => ({ id: `${id}:${key}`, name, passed: saved(`${id}:${key}`) }));
    // A check that has no words here yet still shows, by its own name.
    const others = results.filter(({ assertion_id: found }) => found.startsWith(`${id}:`) && !known.some((check) => check.id === found));
    return card(id, scenarioNames[id], color, [...known, ...others.map(({ assertion_id: found, passed }) => ({ id: found, name: label(found.slice(id.length + 1)), passed }))]);
  });
  const listed = new Set(cards.flatMap(({ checks }) => checks.map(({ id }) => id))), rest = results.filter(({ assertion_id: found }) => !listed.has(found));
  return rest.length ? [...cards, card("RUN", "The run itself", "yellow", rest.map(({ assertion_id: id, passed }) => ({ id, name: runChecks[id] ?? label(id), passed })))] : cards;
}
