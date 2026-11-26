"use client";

import { displayMessage, humanLabel } from "@/lib/presentation";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { InteractiveJourneyGraph } from "@/components/graph-explorer";
import { JourneyProgress } from "@/components/journey-explorer";
import { getJson } from "@/lib/api";
import { loadJourneyDetail, loadJourneyHistory, loadJourneyProjection, type JourneyDetailData,
  type JourneyHistoryData, type JourneyProjection } from "@/lib/journey-api";
import { object } from "@/lib/records";
import { label, rent, utcTime } from "@/lib/format";

type DetailState = { id: string; offset: number; detail?: JourneyDetailData; history?: JourneyHistoryData;
  context?: JourneyProjection; order?: Record<string, unknown>; error?: string };

function SavedRun({ id }: { id: string }) {
  const [state, setState] = useState<{ data?: Record<string, unknown>; error?: string }>({});
  useEffect(() => {
    const controller = new AbortController();
    getJson(`/api/v1/agent-runs/${encodeURIComponent(id)}`, controller.signal).then((data) => {
      if (!object(data) || typeof data.status !== "string" || !object(data.decision_summary_json)
        || !Array.isArray(data.evidence_json) || !object(data.usage_json) || !object(data.limits_json)
        || !(data.error_code === null || typeof data.error_code === "string")
        || !(data.reply_text === null || typeof data.reply_text === "string")) throw new Error("Saved run could not be verified.");
      if (!controller.signal.aborted) setState({ data });
    }).catch((error) => { if (!controller.signal.aborted) setState({ error: error instanceof Error ? error.message : "Saved evidence is unavailable." }); });
    return () => controller.abort();
  }, [id]);
  return <section className="panel" aria-label="Saved journey run evidence"><h3>Saved AI activity</h3>
    {state.error ? <p className="data-error" role="alert">{state.error}</p> : !state.data
      ? <p className="data-loading" role="status">Loading saved AI activity...</p> : <>
        <p>Status: {label(String(state.data.status))}{state.data.error_code ? ` · Error: ${String(state.data.error_code)}` : ""}</p>
        <p><Link href={`/activity?run=${encodeURIComponent(id)}`}>View AI activity</Link></p>
        {typeof state.data.reply_text === "string" && <p>{displayMessage(state.data.reply_text)}</p>}
        <details><summary>Technical details</summary><h4>Decision summary</h4><pre>{JSON.stringify(state.data.decision_summary_json, null, 2)}</pre><h4>Saved context and input</h4><pre>{JSON.stringify(state.data.evidence_json, null, 2)}</pre><h4>Usage and limits</h4><pre>{JSON.stringify({ usage: state.data.usage_json, limits: state.data.limits_json }, null, 2)}</pre></details>
      </>}
  </section>;
}

export function JourneyDetail({ id }: { id: string }) {
  const [requestedOffset, setRequestedOffset] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [state, setState] = useState<DetailState>();
  const [runId, setRunId] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([loadJourneyDetail(id, controller.signal), loadJourneyHistory(id, controller.signal, requestedOffset)]).then(async ([detail, history]) => {
      const [context, order] = await Promise.all([loadJourneyProjection(detail, controller.signal),
        detail.work_order ? getJson(`/api/v1/work-orders/${encodeURIComponent(detail.work_order.id)}`, controller.signal) : Promise.resolve(null)]);
      if (order !== null && (!object(order) || !(order.resolution_details === null || typeof order.resolution_details === "string")
        || !(order.escalation_reason === null || typeof order.escalation_reason === "string") || !Array.isArray(order.feedback))) throw new Error("Work-order detail could not be verified.");
      if (!controller.signal.aborted) setState((previous) => {
        if (requestedOffset > 0 && previous?.id === id && previous.history) {
          history.interactions.items = [...new Map([...previous.history.interactions.items, ...history.interactions.items].map((item) => [item.id, item])).values()];
          history.events.items = [...new Map([...previous.history.events.items, ...history.events.items].map((item) => [item.id, item])).values()];
        }
        return { id, offset: requestedOffset, detail, history, context, order: object(order) ? order : undefined };
      });
    }).catch((error) => {
      if (!controller.signal.aborted) setState((previous) => ({ ...(previous?.id === id ? previous : {}), id,
        offset: previous?.id === id ? previous.offset : 0,
        error: error instanceof Error ? error.message : "Journey detail could not be loaded." }));
    });
    return () => controller.abort();
  }, [id, requestedOffset, refresh]);
  const current = state?.id === id ? state : undefined;
  const detail = current?.detail, history = current?.history;
  const timeline = history ? [...history.interactions.items.map((item) => ({ id: item.id, at: item.received_at,
    title: displayMessage(item.message, item.event_type), kind: "Message", result: null, sequence: 0 })),
    ...history.events.items.map((item) => ({ id: item.id, at: item.occurred_at, title: item.to_state
      ? `${item.from_state ? label(item.from_state) + " to " : ""}${label(item.to_state)}` : humanLabel(item.kind),
    kind: `${humanLabel(item.actor_kind)} · ${humanLabel(item.kind)}`, result: item.result_json, sequence: item.sequence }))]
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.sequence - b.sequence) : [];
  const runs = history ? [...new Set(history.events.items.map((item) => item.run_id).filter((value): value is string => !!value))] : [];
  return <>
    <header className="page-header"><div><h1>{detail?.subject.display_name ?? "Customer case"}</h1></div><div className="page-actions"><Link href="/journeys">All customer cases</Link>
        <Button variant="outline" onClick={() => { setState(undefined); setRequestedOffset(0); setRunId(null); setRefresh((value) => value + 1); }}>Refresh case</Button></div></header>
    {current?.error && <p className="data-error" role="alert">{current.error}</p>}
    {!detail && !current?.error && <p className="data-loading" role="status">Loading case details...</p>}
    {detail && <>
      <section className="panel" aria-label="Case summary"><div className="page-actions"><h2>{humanLabel(detail.journey.workflow)}</h2>
        <span className={`status-pill ${detail.journey.state.toLowerCase()}`}>{label(detail.journey.state)}</span><Link href={detail.journey.workflow === "LEASING" ? "/leasing" : "/maintenance"}>{detail.journey.workflow === "LEASING" ? "Open leasing" : "Open maintenance"}</Link></div>
        <JourneyProgress workflow={detail.journey.workflow} state={detail.journey.state} />
        <dl className="service-details">
          <div><dt>Customer</dt><dd>{detail.subject.display_name} · {humanLabel(detail.subject.kind)}</dd></div>
          <div><dt>Created</dt><dd>{utcTime(detail.journey.created_at)}</dd></div></dl>
        <details><summary>Technical details</summary><p>Journey: {detail.journey.id}</p><p>Property: {detail.journey.property_id}</p></details>
      </section>
      <section className="panel" aria-label="Journey offers and work orders"><h2>{detail.journey.workflow === "LEASING" ? "Offers" : "Work order"}</h2>
        {detail.offers.map((offer) => <article key={offer.id}><h3>{rent(offer.quoted_rent_cents)} · {label(offer.status)}</h3>
          <p>Created {utcTime(offer.created_at)} · Expires {utcTime(offer.expires_at)}</p>
          <details><summary>Technical details</summary><p>Apartment: {offer.apartment_id}</p></details>
          {offer.accepted_at && <p>Accepted {utcTime(offer.accepted_at)}</p>}
          {offer.status === "OFFERED" && <p>Check the expiry date before accepting. This offer does not reserve the apartment.</p>}</article>)}
        {detail.offers_truncated && <p>Only the first 100 saved offers are included in this detail response.</p>}
        {detail.work_order && <><dl className="service-details">
          <div><dt>Issue</dt><dd>{label(detail.work_order.category)} · {label(detail.work_order.location)}</dd></div>
          <div><dt>Priority</dt><dd>{label(detail.work_order.priority)}</dd></div><div><dt>Order status</dt><dd>{label(detail.work_order.status)}</dd></div></dl>
          {typeof current?.order?.escalation_reason === "string" && <p>Urgent follow-up: {displayMessage(current.order.escalation_reason)}</p>}
          {typeof current?.order?.resolution_details === "string" && <p>Resolution: {displayMessage(current.order.resolution_details)}</p>}
          {Array.isArray(current?.order?.feedback) && current.order.feedback.length > 0 && <details><summary>Resident feedback</summary><pre>{JSON.stringify(current.order.feedback, null, 2)}</pre></details>}</>}
        {!detail.offers.length && !detail.work_order && <p>No offer or work order has been recorded for this case.</p>}
      </section>
      <section className="panel" aria-label="Chronological journey timeline"><h2>Case history</h2>
        <p>Conversation and decision history · UTC</p>
        <ol className="timeline-list journey-timeline">{timeline.map((item) => <li key={item.id}><time dateTime={item.at}>{utcTime(item.at)}</time>
          <small>{item.kind}</small><p>{item.title}</p>{item.result && Object.keys(item.result).length > 0
            && <details><summary>Technical details</summary><pre>{JSON.stringify(item.result, null, 2)}</pre></details>}</li>)}</ol>
        {!timeline.length && <p>No messages or actions have been recorded.</p>}
        {(history?.interactions.has_more || history?.events.has_more) && <Button variant="outline" disabled={!current?.error && current?.offset !== requestedOffset}
          onClick={() => {
            if (current?.error) {
              setState((previous) => previous && { ...previous, error: undefined });
              setRefresh((value) => value + 1);
            } else setRequestedOffset((current?.offset ?? 0) + 25);
          }}>Load more case history</Button>}
        {!current?.error && current?.offset !== requestedOffset && <p role="status">Loading more history...</p>}
        {!!runs.length && <><h3>Saved AI activity</h3><div className="page-actions">{runs.map((run, index) =>
          <Button key={run} variant="outline" onClick={() => setRunId(run)}>View saved AI action {index + 1}</Button>)}</div></>}
      </section>
      {runId && <SavedRun key={runId} id={runId} />}
      {current?.context && <section className="panel" aria-label="Journey context"><h2>Customer connections</h2>
        <InteractiveJourneyGraph key={detail.journey.id} context={current.context} workflow={detail.journey.workflow} /></section>}
    </>}
  </>;
}
