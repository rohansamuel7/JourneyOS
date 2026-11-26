"use client";

import { useEffect, useState } from "react";
import { Braces, Sparkles } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { loadRunActivity, type RunActivity } from "@/lib/activity-api";
import { label, utcTime } from "@/lib/format";
import { object } from "@/lib/records";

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
  const summary = current?.data?.run.decision_summary_json;
  const extraction = summary && object(summary.ai_extraction) ? summary.ai_extraction : undefined;
  const explanation = [summary?.decision_summary, summary?.summary, extraction?.decision_summary]
    .find((value): value is string => typeof value === "string" && value.trim().length > 0);
  return <section id="action-details" className="panel execution-inspector" aria-label="Saved AI action"><div className="page-actions"><h2><Braces size={18} aria-hidden="true" /> Action details</h2>
    <Button variant="outline" onClick={() => setRevision((value) => value + 1)}>Refresh details</Button></div>
    {!current ? <p className="data-loading" aria-live="polite">Loading action details...</p> : current.error
      ? <p className="data-error" role="alert">{current.error}</p> : current.data && <>
        <div className="page-actions"><span className={`state-label ${current.data.summary.status.toLowerCase()}`}>{label(current.data.summary.status)}</span>
          <Link className="table-link" href={`/journeys/${current.data.summary.journey_id}`}>View customer case</Link></div>
        <dl className="service-details"><div><dt>What happened</dt><dd>{label(current.data.summary.outcome || "Not recorded")}</dd></div>
          <div><dt>Area</dt><dd>{label(current.data.summary.workflow)}</dd></div>
          <div><dt>Your attention</dt><dd>{current.data.summary.needs_review || current.data.summary.partial_effects || current.data.summary.error_code ? "Review this case" : "No review flagged"}</dd></div></dl>
        {(current.data.summary.needs_review || current.data.summary.partial_effects || current.data.summary.error_code) && <p className="leasing-notice">Review the customer case before taking another action. Some changes may already have been saved.</p>}
        {explanation && <div className="execution-response"><h3>Why this happened</h3><p>{explanation}</p></div>}
        {current.data.run.reply_text ? <div className="execution-response"><h3>Recorded response</h3><p className="evidence-reply">{current.data.run.reply_text}</p></div>
          : <p>No response was saved. View the customer case for its recorded history.</p>}
        <details className="evidence-section"><summary>Technical details</summary>
        <p>Saved evidence only. Opening these details does not run AI or change customer records.</p>
        <p className="record-id">Run {id}</p>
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
        {!!Object.keys(current.data.run.decision_summary_json).length && <details className="decision-summary"><summary><Sparkles size={15} aria-hidden="true" /> Decision summary</summary><pre>{JSON.stringify(current.data.run.decision_summary_json, null, 2)}</pre></details>}
        <div className="trace-heading"><h3>Audited actions and tool calls</h3><span>{current.data.events.total} records</span></div><ol className="timeline-list execution-trace">{current.data.events.items.map((event) => <li key={event.id}>
          <div className="trace-meta"><time>{utcTime(event.occurred_at)}</time><span>{label(event.actor_kind)}</span></div><strong>{event.tool_name || label(event.kind)}</strong>
          <details><summary>Inspect recorded result</summary><pre>{JSON.stringify({ arguments: event.sanitized_arguments_json, result: event.result_json }, null, 2)}</pre></details>
        </li>)}</ol>
        {!current.data.events.items.length && <p>No audited actions saved for this run.</p>}
        <div className="page-actions"><Button variant="outline" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 25))}>Previous actions</Button>
          <Button variant="outline" disabled={!current.data.events.has_more} onClick={() => setOffset(offset + 25)}>Next actions</Button></div>
        <details className="evidence-section"><summary>Saved context, decisions and execution limits</summary>
          <pre>{JSON.stringify({ decisions: current.data.run.decision_summary_json, evidence: current.data.run.evidence_json,
            limits: current.data.run.limits_json, usage: current.data.run.usage_json }, null, 2)}</pre></details></details>
      </>}
  </section>;
}
