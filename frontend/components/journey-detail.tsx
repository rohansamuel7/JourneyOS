"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { InteractiveJourneyGraph } from "@/components/graph-explorer";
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
  return <section className="panel" aria-label="Saved journey run evidence"><h3>Saved execution evidence</h3>
    <p>This replay reads saved evidence. It does not run a model, execute a tool, or change the journey.</p>
    {state.error ? <p className="data-error" role="alert">{state.error}</p> : !state.data
      ? <p className="data-loading" role="status">Loading saved execution...</p> : <>
        <p>Status: {label(String(state.data.status))}{state.data.error_code ? ` · Error: ${String(state.data.error_code)}` : ""}</p>
        <p><Link href={`/activity?run=${encodeURIComponent(id)}`}>Open full agent activity</Link></p>
        {typeof state.data.reply_text === "string" && <p>{state.data.reply_text}</p>}
        <details open><summary>Decision summary</summary><pre>{JSON.stringify(state.data.decision_summary_json, null, 2)}</pre></details>
        <details><summary>Saved context and input</summary><pre>{JSON.stringify(state.data.evidence_json, null, 2)}</pre></details>
        <details><summary>Available usage and execution limits</summary><pre>{JSON.stringify({ usage: state.data.usage_json, limits: state.data.limits_json }, null, 2)}</pre></details>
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
    title: item.message || label(item.event_type), kind: "Interaction", result: null, sequence: 0 })),
    ...history.events.items.map((item) => ({ id: item.id, at: item.occurred_at, title: item.to_state
      ? `${item.from_state ? label(item.from_state) + " to " : ""}${label(item.to_state)}` : label(item.kind),
    kind: `${label(item.actor_kind)} · ${label(item.kind)}`, result: item.result_json, sequence: item.sequence }))]
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.sequence - b.sequence) : [];
  const runs = history ? [...new Set(history.events.items.map((item) => item.run_id).filter((value): value is string => !!value))] : [];
  return <>
    <header className="page-header"><div><p className="eyebrow">Journey detail</p><h1>{detail?.subject.display_name ?? "Customer journey"}</h1>
      <p>Chronological records, decisions, and recorded outcomes.</p></div><div className="page-actions"><Link href="/journeys">All customer journeys</Link>
        <Button variant="outline" onClick={() => { setState(undefined); setRequestedOffset(0); setRunId(null); setRefresh((value) => value + 1); }}>Refresh journey</Button></div></header>
    {current?.error && <p className="data-error" role="alert">{current.error}</p>}
    {!detail && !current?.error && <p className="data-loading" role="status">Loading journey details...</p>}
    {detail && <>
      <section className="panel" aria-label="Journey summary"><div className="page-actions"><h2>{label(detail.journey.workflow)}</h2>
        <span className="status-pill">{label(detail.journey.state)}</span><Link href={detail.journey.workflow === "LEASING" ? "/leasing" : "/maintenance"}>Open workflow workspace</Link></div>
        <dl className="service-details"><div><dt>Journey ID</dt><dd className="record-id">{detail.journey.id}</dd></div>
          <div><dt>Customer</dt><dd>{detail.subject.display_name} · {label(detail.subject.kind)}</dd></div>
          <div><dt>Created</dt><dd>{utcTime(detail.journey.created_at)}</dd></div>
          <div><dt>Property ID</dt><dd className="record-id">{detail.journey.property_id}</dd></div></dl>
      </section>
      <section className="panel" aria-label="Journey offers and work orders"><h2>{detail.journey.workflow === "LEASING" ? "Recorded offers" : "Canonical work order"}</h2>
        {detail.offers.map((offer) => <article key={offer.id}><h3>{rent(offer.quoted_rent_cents)} · {label(offer.status)}</h3>
          <p>Apartment {offer.apartment_id}</p><p>Created {utcTime(offer.created_at)} · Expires {utcTime(offer.expires_at)}</p>
          {offer.accepted_at && <p>Accepted {utcTime(offer.accepted_at)}</p>}
          {offer.status === "OFFERED" && <p>Stored status; an offer is valid only before its expiry. Offers do not reserve inventory.</p>}</article>)}
        {detail.offers_truncated && <p>Only the first 100 saved offers are included in this detail response.</p>}
        {detail.work_order && <><dl className="service-details"><div><dt>Order ID</dt><dd className="record-id">{detail.work_order.id}</dd></div>
          <div><dt>Issue</dt><dd>{label(detail.work_order.category)} · {label(detail.work_order.location)}</dd></div>
          <div><dt>Priority</dt><dd>{label(detail.work_order.priority)}</dd></div><div><dt>Order status</dt><dd>{label(detail.work_order.status)}</dd></div></dl>
          {typeof current?.order?.escalation_reason === "string" && <p>Internal escalation: {current.order.escalation_reason}</p>}
          {typeof current?.order?.resolution_details === "string" && <p>Resolution: {current.order.resolution_details}</p>}
          {Array.isArray(current?.order?.feedback) && current.order.feedback.length > 0 && <details><summary>Resident feedback</summary><pre>{JSON.stringify(current.order.feedback, null, 2)}</pre></details>}</>}
        {!detail.offers.length && !detail.work_order && <p>No offer or work order is recorded for this journey.</p>}
      </section>
      <section className="panel" aria-label="Chronological journey timeline"><h2>Journey timeline</h2>
        <p>Interactions and audit decisions are shown in UTC order. Replay is read-only.</p>
        <ol className="timeline-list">{timeline.map((item) => <li key={item.id}><time dateTime={item.at}>{utcTime(item.at)}</time>
          <small>{item.kind}</small><p>{item.title}</p>{item.result && Object.keys(item.result).length > 0
            && <details><summary>Recorded decision and results</summary><pre>{JSON.stringify(item.result, null, 2)}</pre></details>}</li>)}</ol>
        {!timeline.length && <p>No interactions or audit events have been recorded.</p>}
        {history && <p>Loaded {history.interactions.items.length} of {history.interactions.total} interactions and {history.events.items.length} of {history.events.total} audit events.</p>}
        {(history?.interactions.has_more || history?.events.has_more) && <Button variant="outline" disabled={!current?.error && current?.offset !== requestedOffset}
          onClick={() => {
            if (current?.error) {
              setState((previous) => previous && { ...previous, error: undefined });
              setRefresh((value) => value + 1);
            } else setRequestedOffset((current?.offset ?? 0) + 25);
          }}>Load more journey history</Button>}
        {!current?.error && current?.offset !== requestedOffset && <p role="status">Loading more history...</p>}
        {!!runs.length && <><h3>Saved agent executions</h3><div className="page-actions">{runs.map((run, index) =>
          <Button key={run} variant="outline" onClick={() => setRunId(run)}>Inspect saved run {index + 1}</Button>)}</div></>}
      </section>
      {runId && <SavedRun key={runId} id={runId} />}
      {current?.context && <section className="panel" aria-label="Journey context"><h2>Current context</h2>
        <p>This fresh projection is separate from the evidence saved during an earlier execution.</p>
        <InteractiveJourneyGraph key={detail.journey.id} context={current.context} workflow={detail.journey.workflow} /></section>}
    </>}
  </>;
}
