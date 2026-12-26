import { loadActivity, needsAttention, type RunSummary } from "./activity-api";
import { needsSomeone } from "./attention";
import { label } from "./format";
import { loadJourneyDetail } from "./journey-api";
import { loadReports } from "./maintenance-api";
import type { Page } from "./records";
import { counted } from "./today";

/** The page starts with this many at most, one block for each. */
export const latest = 24;

/**
 * `needed` holds the ones that still need someone. It is missing when one of their cases could not be read.
 * `emergencies` holds the ones about a report that was an emergency. It is missing when the reports could not be read, and with `cut` some were not.
 */
export type AiActions = { page: Page<RunSummary>; needed?: Set<string>; emergencies?: Set<string>; cut?: boolean };

/** Asking for someone is saved for good, so an action counts only while its case waits for someone too. */
export async function stillNeeded(runs: RunSummary[], signal: AbortSignal): Promise<Set<string>> {
  const asked = runs.filter(needsAttention), cases = [...new Set(asked.map(({ journey_id }) => journey_id))], waiting = new Set<string>();
  // A few at a time, instead of one request for every case at once.
  for (let index = 0; index < cases.length; index += 5) {
    const read = await Promise.all(cases.slice(index, index + 5).map((id) => loadJourneyDetail(id, signal)));
    for (const { journey, work_order: order } of read) if (needsSomeone(journey, order)) waiting.add(journey.id);
  }
  return new Set(asked.filter(({ journey_id }) => waiting.has(journey_id)).map(({ id }) => id));
}

/** An action says nothing about its report. The two belong to the same case and were saved with the same time. */
async function aboutEmergencies(runs: RunSummary[], signal: AbortSignal): Promise<Pick<AiActions, "emergencies" | "cut">> {
  if (!runs.some(({ workflow }) => workflow === "MAINTENANCE")) return { emergencies: new Set() };
  const { items, has_more: cut } = await loadReports("", signal), key = (id: string, at: string) => `${id} ${Date.parse(at)}`;
  const reports = new Set(items.flatMap(({ triage, journey_id: id, received_at: at }) => triage?.severity === "EMERGENCY" ? [key(id, at)] : []));
  return { emergencies: new Set(runs.filter(({ journey_id: id, started_at: at }) => reports.has(key(id, at))).map(({ id }) => id)), cut };
}

export async function loadActions(signal: AbortSignal, status: string, offset: number, limit?: number): Promise<AiActions> {
  const page = await loadActivity(signal, status, offset, limit);
  const [needed, reports] = await Promise.all([stillNeeded(page.items, signal).catch(() => undefined), aboutEmergencies(page.items, signal).catch(() => undefined)]);
  return { page, needed, ...reports };
}

/** `finished` counts every action, also those before the latest ones. */
export type LatestActions = AiActions & { finished: number };
export async function loadLatest(signal: AbortSignal): Promise<LatestActions> {
  const [actions, done] = await Promise.all([loadActions(signal, "", 0, latest), loadActivity(signal, "SUCCEEDED", 0, 1)]);
  return { ...actions, finished: done.total };
}

const names: Record<string, string> = { NEEDS_REVIEW: "Asked for your review", NO_ELIGIBLE_ALTERNATIVE: "Found no home that fits", CONFIRMATION_REQUIRED: "Asked for a clear answer" };
const stopped: Record<string, string> = { RUNNING: "Still working", FAILED: "Stopped with an error", TIMED_OUT: "Ran out of time" };
/** What an action did, or why it did nothing. */
export const whatDone = ({ status, outcome }: RunSummary): string => stopped[status] ?? (outcome ? names[outcome] ?? label(outcome) : "Not recorded");

/** `value` picks the color and the icon, and `text` is what it says. */
export type ActionResult = { value: string; text: string; needs: boolean };
/** One result for each action, never two. Only one that was finished and needs nobody is called done. Without `needed` it says that it may. */
export function resultOf(run: RunSummary, needed?: Set<string>): ActionResult {
  if (needsAttention(run) && !needed) return { value: "NEEDS_REVIEW", text: "May need you", needs: true };
  if (needed?.has(run.id)) return { value: "URGENT", text: "Needs you", needs: true };
  return { value: run.status, text: resultName(run.status), needs: false };
}
export const resultName = (status: string): string => status === "SUCCEEDED" ? "Done" : label(status);

export type ActionColor = "yellow" | "sky" | "blue" | "mint";
/** Mint says done, so an action that was not finished never has it. */
export const actionColor = ({ status, workflow }: RunSummary, needs: boolean): ActionColor =>
  needs ? "yellow" : status !== "SUCCEEDED" ? "sky" : workflow === "LEASING" ? "blue" : "mint";

const inWords = (count: number) => counted(count).toLowerCase();

/** "The AI did eight things. One needs you." Without `needed` nothing is said about that. A case can need someone also when none of these actions does. */
export function headline(total: number, finished: number, shown: number, needed?: number): string {
  if (!total) return "The AI has not done anything yet.";
  const things = `${inWords(total)} ${total === 1 ? "thing" : "things"}`;
  const did = finished >= total ? `The AI did ${things}.` : finished ? `The AI finished ${inWords(finished)} of ${things}.` : `The AI started ${things} and finished none.`;
  if (needed === undefined) return did;
  if (total === 1) return `${did} It ${needed ? "needs you" : "does not need your review now"}.`;
  const those = shown < total ? `of the latest ${shown} ` : "";
  if (!needed) return `${did} None ${those || "of them "}needs your review now.`;
  return `${did} ${counted(needed)} ${those}${needed === 1 ? "needs" : "need"} you.`;
}

/** Whether a real AI model was used. An action that has not ended has not saved that yet. */
export function howTheyRan(runs: RunSummary[]): string | undefined {
  const demo = runs.filter(({ usage_json: usage }) => usage.mode === "MOCK").length, live = runs.filter(({ usage_json: usage }) => usage.mode === "LIVE").length;
  if (!demo && !live) return undefined;
  if (demo === runs.length) return `${demo === 1 ? "This" : "These all"} ran in demo mode. No real AI model was used.`;
  if (live === runs.length) return `${live === 1 ? "This" : "These all"} ran with live AI.`;
  const parts = [demo && `${inWords(demo)} in demo mode, without a real AI model`, live && `${inWords(live)} with live AI`, demo + live < runs.length && `${inWords(runs.length - demo - live)} did not save how`].filter(Boolean).join(", ");
  return `How they ran: ${parts}.`;
}
export const modeName = (usage: Record<string, unknown>): string => usage.mode === "MOCK" ? "Demo mode" : usage.mode === "LIVE" ? "Live AI" : "Not recorded";
