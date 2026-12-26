"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { CaseProgress, CaseRecords, SavedRun } from "@/components/case-panels";
import { CaseTimeline } from "@/components/case-timeline";
import { ConnectionLine } from "@/components/connection-line";
import { AddressNotFound } from "@/components/not-found";
import { SafetyGuidance } from "@/components/safety-guidance";
import { Facts } from "@/components/ui/facts";
import { RawRecord } from "@/components/ui/raw-record";
import { RefreshButton } from "@/components/ui/refresh-button";
import { StatusLabel } from "@/components/ui/status-label";
import { TryAgain } from "@/components/ui/try-again";
import { useReturn } from "@/components/ui/use-return";
import { getJson, isGone } from "@/lib/api";
import { caseIssue, caseStatus } from "@/lib/case-list";
import { nextAction, progressSteps, safetyNotice } from "@/lib/case-status";
import { savedRecord } from "@/lib/connections";
import { easternTime, label, propertyName } from "@/lib/format";
import { loadJourneyDetail, loadJourneyHistory, loadJourneyProjection, type JourneyDetailData,
  type JourneyHistoryData, type JourneyProjection } from "@/lib/journey-api";
import { object } from "@/lib/records";
import { fit } from "@/lib/utils";
import "./today.css";
import "./case.css";

type DetailState = { id: string; offset: number; revision: number; detail?: JourneyDetailData; history?: JourneyHistoryData;
  context?: JourneyProjection; order?: Record<string, unknown>; loadedAt?: number; error?: string;
  /** What the last load could not read. What was read before stays on the page. */
  missing?: { context: boolean; order: boolean };
  /** No case has this address. */
  unknown?: boolean };

/** What the work order says beyond the case itself: its reports, and why it is urgent or how it was resolved. */
async function loadOrder(id: string, signal: AbortSignal): Promise<Record<string, unknown>> {
  const order = await getJson(`/api/v1/work-orders/${encodeURIComponent(id)}`, signal);
  if (!object(order) || !(order.resolution_details === null || typeof order.resolution_details === "string")
    || !(order.escalation_reason === null || typeof order.escalation_reason === "string") || !Array.isArray(order.feedback)) throw new Error("Work-order detail could not be verified.");
  return order;
}

export function JourneyDetail({ id }: { id: string }) {
  const [requestedOffset, setRequestedOffset] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [state, setState] = useState<DetailState>();
  // Counted, so that asking for the same action again leads there again and repeats a load that failed.
  const [run, setRun] = useState<{ id: string; asked: number }>();
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([loadJourneyDetail(id, controller.signal), loadJourneyHistory(id, controller.signal, requestedOffset)]).then(async ([detail, history]) => {
      // The case and its safety notice never wait for these two in vain. Without one of them, only its own place says so.
      const [context, order] = await Promise.all([loadJourneyProjection(detail, controller.signal).catch(() => undefined),
        detail.work_order ? loadOrder(detail.work_order.id, controller.signal).catch(() => undefined) : undefined]);
      if (!controller.signal.aborted) setState((previous) => {
        const before = previous?.id === id ? previous : undefined;
        if (requestedOffset > 0 && before?.history) {
          history.interactions.items = [...new Map([...before.history.interactions.items, ...history.interactions.items].map((item) => [item.id, item])).values()];
          history.events.items = [...new Map([...before.history.events.items, ...history.events.items].map((item) => [item.id, item])).values()];
        }
        return { id, offset: requestedOffset, revision: refresh, detail, history, context: context ?? before?.context, order: order ?? before?.order,
          missing: { context: !context, order: !!detail.work_order && !order }, loadedAt: Date.now() };
      });
    }).catch((error) => {
      if (!controller.signal.aborted) setState((previous) => ({ ...(previous?.id === id ? previous : { id, offset: 0, revision: refresh }),
        error: error instanceof Error ? error.message : "Journey detail could not be loaded.", unknown: isGone(error) }));
    });
    return () => controller.abort();
  }, [id, requestedOffset, refresh]);

  const current = state?.id === id ? state : undefined;
  // The case stays until newer records arrive, so the page does not collapse and jump.
  const loading = !!current && !current.error && (current.offset !== requestedOffset || current.revision !== refresh);
  /** More of the history was asked for, and not the whole case again. */
  const forMore = !!current && requestedOffset > current.offset;
  const detail = current?.detail, history = current?.history, now = current?.loadedAt ?? 0, context = current?.context, missing = current?.missing;
  const names = (recordId: string) => propertyName(context?.nodes.find((node) => node.id === recordId)?.label ?? "") || undefined;
  const events = history?.events.items ?? [], safety = detail && safetyNotice(detail, events, current?.order), issue = detail && caseIssue(detail, events, current?.order);
  const status = detail && caseStatus(detail.journey.state, detail.offers_truncated ? undefined : detail.offers, now);
  // The step it is at now says the same as the label, also after an offer has run out. A repair can be marked urgent without ever having that status.
  const steps = detail && progressSteps(detail, events.some((event) => event.to_state === "ESCALATED")).map((step) => step.status === "current" ? { ...step, name: status!.text } : step);
  const customer = detail?.subject.display_name ?? "Customer case";
  const home = detail && names(detail.work_order?.apartment_id ?? detail.subject.apartment_id ?? ""), property = detail && names(detail.journey.property_id);
  function reload() {
    setState((previous) => previous && { ...previous, error: undefined });
    setRefresh((value) => value + 1);
  }
  useReturn(reload);
  // Several cases can be open in tabs beside each other, and only the browser knows which one this is.
  const title = current?.unknown ? "Case not found" : [customer, issue].filter(Boolean).join(": ");
  useEffect(() => { document.title = `${title} | JourneyOS`; }, [title]);
  function loadMore() {
    if (current?.error) reload();
    else setRequestedOffset((current?.offset ?? 0) + 25);
  }
  if (current?.unknown) return <AddressNotFound title="Case not found" text="No case has this address. Check it for a typing mistake, or choose a case from the list." href="/journeys" action="All customer cases" />;
  return <>
    <section className="case-head" aria-label="Summary" aria-busy={loading && !forMore}>
      <SafetyGuidance notice={safety} />
      <div className="color-block case-top" data-kind={detail?.journey.workflow}>
        <div className="card-head"><Link className="back-link" href="/journeys"><ChevronLeft size={18} aria-hidden="true" />All customer cases</Link>
          <RefreshButton records="case" onClick={() => { setRequestedOffset(0); reload(); }} /></div>
        <div className="page-title"><h1 style={fit(customer)}>{customer}</h1>{status && <StatusLabel value={status.value}>{status.text}</StatusLabel>}</div>
        {detail && <p><strong>{label(detail.journey.workflow)} case{issue && `: ${issue}`}</strong>{property && <><br />{[home, property].filter(Boolean).join(", ")}</>}</p>}
        {steps && <CaseProgress steps={steps} />}
      </div>
    </section>
    {current?.error && !forMore && <p className="data-error" role="alert">{current.error}</p>}
    {!detail && !current?.error && <p className="data-loading" role="status">Loading case details…</p>}
    {detail && history && <>
      <div className="case-columns">
        <CaseTimeline detail={detail} history={history} next={nextAction(detail, now, easternTime)} names={names}
          loading={loading} error={forMore ? current?.error : undefined} onMore={loadMore} onRun={(runId) => setRun((before) => ({ id: runId, asked: (before?.asked ?? 0) + 1 }))} />
        <div className="stack">
          <section className="color-block" data-color="yellow" aria-label="Case summary"><h2>Case details</h2>
            <div className="block-card"><Facts rows={[["Customer", detail.subject.display_name], ["Role", label(detail.subject.kind)],
              ["Home", home], ["Property", property], ["Opened", easternTime(detail.journey.created_at)]]} />
              <details><summary>Technical details</summary><p>Journey: {detail.journey.id}</p><p>Property: {detail.journey.property_id}</p>
                {context && <RawRecord value={savedRecord(context, detail.journey.id)} />}</details></div>
          </section>
          <CaseRecords detail={detail} issue={issue} order={current?.order} orderMissing={!!missing?.order} names={names} now={now} notice={safety?.heading} />
        </div>
      </div>
      {run && <SavedRun key={run.asked} id={run.id} revision={refresh} />}
      {missing?.context && <div className="data-error" role="alert"><p>{context ? "The newest connections could not be loaded. These are the ones from before." : "The connections of this case could not be loaded."}</p>
        <TryAgain onPress={reload} /></div>}
      {context && <ConnectionLine key={detail.journey.id} context={context} issue={issue} title="Connections" />}
    </>}
  </>;
}
