"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { loadRunActivity, type RunActivity } from "@/lib/activity-api";
import { label, utcTime } from "@/lib/format";

export function RunEvidence({ id }: { id: string }) {
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{ key: string; data?: RunActivity; error?: string }>();
  const key = `${id}:${offset}:${revision}`;
  useEffect(() => {
    const controller = new AbortController();
    loadRunActivity(id, controller.signal, offset).then((data) => {
      if (!controller.signal.aborted) setState({ key, data });
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted) setState({ key, error: failure instanceof Error ? failure.message : "Saved execution could not be loaded." });
    });
    return () => controller.abort();
  }, [id, offset, key]);
  const current = state?.key === key ? state : undefined;
  return <section className="panel" aria-label="Saved agent execution"><div className="page-actions"><h2>Saved execution</h2>
    <Button variant="outline" onClick={() => setRevision((value) => value + 1)}>Refresh execution</Button></div>
    {!current ? <p className="data-loading" aria-live="polite">Loading saved execution...</p> : current.error
      ? <p className="data-error" role="alert">{current.error}</p> : current.data && <>
        <p className="record-id">Run {id}</p><div className="page-actions"><span className="state-label">{label(current.data.summary.status)}</span>
          <Link className="table-link" href={`/journeys/${current.data.summary.journey_id}`}>Open journey</Link></div>
        <dl className="service-details"><div><dt>Outcome</dt><dd>{label(current.data.summary.outcome || "Not recorded")}</dd></div>
          <div><dt>Elapsed</dt><dd>{current.data.summary.latency_ms === null ? "Not available" : `${current.data.summary.latency_ms} ms`}</dd></div>
          <div><dt>Error</dt><dd>{current.data.summary.error_code || "None recorded"}</dd></div>
          <div><dt>Usage</dt><dd>{current.data.run.usage_json.actual_usage == null
            ? current.data.run.usage_json.mode === "LIVE" ? "Unknown · reservation retained" : "Not available in mock mode"
            : JSON.stringify(current.data.run.usage_json.actual_usage)}</dd></div>
          <div><dt>Model</dt><dd>{String(current.data.run.usage_json.model || "Mock adapter")}</dd></div>
          <div><dt>Estimated API cost</dt><dd>{current.data.run.usage_json.estimated_cost_usd == null
            ? current.data.run.usage_json.mode === "LIVE" ? "Unknown · reservation retained" : "Not available"
            : `$${String(current.data.run.usage_json.estimated_cost_usd)}`}</dd></div></dl>
        {(current.data.summary.needs_review || current.data.summary.partial_effects) && <p className="leasing-notice">Review required. Inspect committed outcomes before any new action.</p>}
        {current.data.run.reply_text && <p className="evidence-reply">{current.data.run.reply_text}</p>}
        <h3>Audited actions and tool calls</h3><ol className="timeline-list">{current.data.events.items.map((event) => <li key={event.id}>
          <time>{utcTime(event.occurred_at)}</time><strong>{event.tool_name || label(event.kind)}</strong><span>{label(event.actor_kind)}</span>
          <details><summary>Inspect recorded result</summary><pre>{JSON.stringify({ arguments: event.sanitized_arguments_json, result: event.result_json }, null, 2)}</pre></details>
        </li>)}</ol>
        {!current.data.events.items.length && <p>No audited actions saved for this run.</p>}
        <div className="page-actions"><Button variant="outline" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 25))}>Previous actions</Button>
          <Button variant="outline" disabled={!current.data.events.has_more} onClick={() => setOffset(offset + 25)}>Next actions</Button></div>
        <details className="evidence-section"><summary>Saved context, decisions and execution limits</summary>
          <p>Saved evidence only. Inspecting it does not run the model or change business records.</p>
          <pre>{JSON.stringify({ decisions: current.data.run.decision_summary_json, evidence: current.data.run.evidence_json,
            limits: current.data.run.limits_json, usage: current.data.run.usage_json }, null, 2)}</pre></details>
      </>}
  </section>;
}
