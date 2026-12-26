"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FactGrid } from "@/components/ui/facts";
import { Pager } from "@/components/ui/pager";
import { RawRecord } from "@/components/ui/raw-record";
import { RefreshButton } from "@/components/ui/refresh-button";
import { StatusLabel, StatusLabels } from "@/components/ui/status-label";
import { EventLog } from "@/components/ui/when";
import { loadRunActivity, needsAttention, type RunActivity } from "@/lib/activity-api";
import { isGone } from "@/lib/api";
import { actionColor, modeName, resultOf, stillNeeded, whatDone } from "@/lib/ai-actions";
import { easternTime, label } from "@/lib/format";
import { actionName, recordedBy } from "@/lib/presentation";

/** A live run whose use was never confirmed keeps its reservation, so it must not read as free. */
function recorded(usage: Record<string, unknown>, value: unknown, none: string, show: (value: unknown) => string): string {
  if (value != null) return show(value);
  return usage.mode === "LIVE" ? "Unknown, reservation kept" : none;
}

function TechnicalDetails({ id, data, offset, busy, onOffset }: { id: string; data: RunActivity; offset: number; busy: boolean; onOffset: (offset: number) => void }) {
  const { summary, run, events } = data, usage = run.usage_json;
  return <details className="part"><summary>Technical details</summary>
    <p className="hint">Saved evidence only. Opening these details does not run AI or change customer records.</p>
    <FactGrid facts={[["Outcome", label(summary.outcome || "Not recorded")], ["Elapsed", summary.latency_ms === null ? "Not available" : `${summary.latency_ms} ms`],
      ["Error", summary.error_code || "None recorded"], ["Model", String(usage.model || "Mock adapter")],
      ["Usage", recorded(usage, usage.actual_usage, "Not available in mock mode", JSON.stringify)],
      ["Estimated API cost", recorded(usage, usage.estimated_cost_usd, "Not available", (cost) => `$${String(cost)}`)], ["Run", <code key="run">{id}</code>]]} />
    {Object.keys(run.decision_summary_json).length > 0 && <div>
      <p>AI-generated summaries are unverified. Use audited actions to confirm saved effects.</p>
      <details className="decision-summary"><summary>Decision summary</summary><RawRecord value={run.decision_summary_json} /></details></div>}
    <section><h3>Audited actions and tool calls <span className="count">{events.total}</span></h3>
      {events.items.length ? <EventLog entries={events.items.map((event) => ({ id: event.id, at: event.occurred_at, title: event.tool_name || actionName(event.kind),
        text: <>{recordedBy(event.actor_kind)}<details><summary>Inspect recorded result</summary><RawRecord value={{ arguments: event.sanitized_arguments_json, result: event.result_json }} /></details></> }))} />
        : <p className="hint">No audited actions saved for this run.</p>}
      {(offset > 0 || events.has_more) && <Pager noun="records" offset={offset} size={25} more={events.has_more} busy={busy} onOffset={onOffset} />}</section>
    <details><summary>Saved context, decisions and execution limits</summary>
      <RawRecord value={{ decisions: run.decision_summary_json, evidence: run.evidence_json, limits: run.limits_json, usage }} /></details>
  </details>;
}

/** Everything saved about one action. It is read again with each new `revision` of the page, and with its own button. */
export function RunEvidence({ id, revision: page }: { id: string; revision: number }) {
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{ key: string; data?: RunActivity; needed?: Set<string>; emergency?: boolean; error?: string; gone?: boolean }>();
  const key = `${id}:${offset}:${page}:${revision}`;
  useEffect(() => {
    const controller = new AbortController();
    loadRunActivity(id, controller.signal, offset).then(async (data) => {
      const needed = await stillNeeded([data.summary], controller.signal).catch(() => undefined), check = data.events.items.find(({ kind }) => kind === "URGENCY_CLASSIFIED")?.result_json;
      // The check of the report is among the first records, so a later page of them keeps what the first one said.
      if (!controller.signal.aborted) setState((before) => ({ key, data, needed, emergency: check ? check.severity === "EMERGENCY" : before?.emergency }));
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted) setState(isGone(failure) ? { key, gone: true, error: "No AI action has this address. Choose one from the list." }
        : { key, error: failure instanceof Error ? failure.message : "Saved execution could not be loaded." });
    });
    return () => controller.abort();
  }, [id, offset, key]);
  // The details stay until newer ones arrive, so paging through the records does not close what was opened.
  const loading = state?.key !== key, data = state?.data, error = loading ? undefined : state?.error, summary = data?.summary;
  const result = summary && resultOf(summary, state?.needed);
  return <section id="action-details" className="color-block activity-details" data-color={summary && result ? actionColor(summary, result.needs) : "yellow"} aria-label="Saved AI action" aria-busy={loading && !!data}>
    <div className="card-head"><div className="actions"><h2>{summary ? whatDone(summary) : state?.gone ? "Action not found" : "Action details"}</h2>{result && <StatusLabels emergency={!!state?.emergency}><StatusLabel value={result.value}>{result.text}</StatusLabel></StatusLabels>}</div>
      <RefreshButton records="details" onClick={() => setRevision((value) => value + 1)} /></div>
    <div className="block-card">
      {error ? <p className="data-error" role="alert">{error}</p> : !data || !summary || !result ? <p className="data-loading" aria-live="polite">Loading action details…</p> : <>
        {result.needs && <div className="notice" data-tone="warning"><TriangleAlert size={20} aria-hidden="true" />
          <p><strong>Review this case.</strong> Look at the customer case before taking another action. Some changes may already have been saved.</p></div>}
        <FactGrid facts={[["Area", label(summary.workflow)], ["Started", easternTime(summary.started_at)], ["How it ran", modeName(summary.usage_json)],
          ["Your attention", result.needs ? "Review this case" : needsAttention(summary) ? "Its case needs nobody now" : "No review flagged"]]} />
        <div><h3>Recorded response</h3>
          <p>{data.run.reply_text || "No response was saved. View the customer case for its recorded history."}</p></div>
        <Button asChild className="justify-self-start"><Link href={`/journeys/${summary.journey_id}`}>View customer case</Link></Button>
        <TechnicalDetails id={id} data={data} offset={offset} busy={loading} onOffset={setOffset} />
      </>}
    </div>
  </section>;
}
