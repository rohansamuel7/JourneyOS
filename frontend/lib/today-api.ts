import { HealthError } from "@/lib/api";
import { attentionItems } from "@/lib/attention";
import { loadDashboard, type Filters } from "@/lib/dashboard-api";
import { loadJourneyDetail, loadLastWords, type JourneyDetailData } from "@/lib/journey-api";
import { loadMatches, loadOffers } from "@/lib/leasing-api";
import { loadReports, loadWorkOrder, mutateMaintenance } from "@/lib/maintenance-api";
import type { MaintenanceRequest } from "@/lib/maintenance-types";
import { customerWords } from "@/lib/presentation";
import type { TaskDetails } from "@/lib/task-details";
import type { Task, TodayData } from "@/lib/today";

/** What was read, when, and with which filters. Labels use these filters, so they change together with the numbers they describe. */
export type Loaded = { data: TodayData; filters: Filters; at: number };

export const oldRecords = "The newest records could not be loaded. These are the ones from before.";

/** Everything Today shows. Details that only add to the list never stop the page, but `incomplete` says when some are missing, and `cut` when there are more repairs than were read. */
export async function loadToday(filters: Filters, signal: AbortSignal): Promise<TodayData> {
  let incomplete = false;
  const extra = <T,>(read: Promise<T>) => read.catch(() => { incomplete = true; return undefined; });
  const [data, reports] = await Promise.all([loadDashboard(filters, signal), extra(loadReports(filters.property, signal))]);
  const waiting = attentionItems({ ...data, journeys: data.cases }).filter((item) => item.workflow === "LEASING");
  const leasing = new Map<string, JourneyDetailData>();
  // A few at a time, instead of one request for every case at once.
  for (let index = 0; index < waiting.length && !signal.aborted; index += 5) {
    const found = await Promise.all(waiting.slice(index, index + 5).map((item) => extra(loadJourneyDetail(item.journeyId, signal))));
    for (const detail of found) if (detail) leasing.set(detail.journey.id, detail);
  }
  return { ...data, reports: reports?.items ?? [], leasing, incomplete, cut: data.workOrders.has_more || !!reports?.has_more };
}

const newest = (reports: MaintenanceRequest[]) => reports.filter((report) => customerWords(report.message))
  .sort((a, b) => Date.parse(b.received_at) - Date.parse(a.received_at))[0]?.message ?? undefined;

/** One case as it is now, for the panel. `known` are the reports that came with the list. */
export async function loadTaskDetails(task: Task, known: MaintenanceRequest[], signal: AbortSignal): Promise<TaskDetails> {
  const { journey: { state, version, workflow }, work_order: work } = await loadJourneyDetail(task.id, signal);
  if (version === undefined) throw new HealthError("error", "Journey response could not be verified.");
  if (workflow === "LEASING") {
    const [offers, matches, words] = await Promise.all([loadOffers(task.id, signal), state === "AT_RISK" ? loadMatches(task.id, signal) : undefined, loadLastWords(task.id, signal)]);
    return { kind: "LEASING", state, version, message: words?.text, offers: offers.items, matches: matches?.items.map((item) => item.apartment) ?? [] };
  }
  if (work) {
    const { work_order: order, journey, requests } = await loadWorkOrder(work.id, signal);
    return { kind: "MAINTENANCE", state: journey.state, version: journey.version, order, reports: requests.items, total: requests.total, message: newest(requests.items) };
  }
  const own = (reports: MaintenanceRequest[]) => reports.filter((report) => report.journey_id === task.id);
  const reports = own(known).length ? own(known) : own((await loadReports("", signal)).items);
  return { kind: "MAINTENANCE", state, version, reports, total: reports.length, message: newest(reports) };
}

/**
 * Takes a review back. The work order is read first, because the review has changed its versions. After a lost answer
 * this also shows that the last try was saved, so nothing is saved twice.
 */
export async function undoReview(orderId: string): Promise<void> {
  const { work_order: order, journey } = await loadWorkOrder(orderId, new AbortController().signal);
  if (!order.reviewed_at) return;
  await mutateMaintenance({ path: `/api/v1/work-orders/${orderId}/commands`, body: { event_id: crypto.randomUUID(),
    expected_journey_version: journey.version, expected_work_order_version: order.version, command: { type: "UNREVIEW_WORK" } } });
}
