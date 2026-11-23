"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { loadEvaluation, loadEvaluations, runEvaluation, UncertainEvaluation,
  type EvaluationDetail, type EvaluationInput, type EvaluationSummary } from "@/lib/evaluation-api";
import type { Page } from "@/lib/records";
import { label, utcTime } from "@/lib/format";

export function EvaluationResults() {
  const [revision, setRevision] = useState(0);
  const [offset, setOffset] = useState(0);
  const [state, setState] = useState<{ key: string; data?: Page<EvaluationSummary>; error?: string }>();
  const [selected, setSelected] = useState<string>();
  const [detail, setDetail] = useState<{ id: string; data?: EvaluationDetail; error?: string }>();
  const [scenario, setScenario] = useState<EvaluationInput["scenario"]>("SUITE");
  const [comparison, setComparison] = useState(false);
  const [pending, setPending] = useState<EvaluationInput>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const mutation = useRef<AbortController | null>(null);
  const key = `${offset}:${revision}`;
  useEffect(() => () => mutation.current?.abort(), []);
  useEffect(() => {
    const controller = new AbortController();
    loadEvaluations(controller.signal, offset).then((data) => {
      if (!controller.signal.aborted) setState({ key, data });
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted) setState({ key, error: failure instanceof Error ? failure.message : "Saved evaluations could not be loaded." });
    });
    return () => controller.abort();
  }, [key, offset]);
  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    loadEvaluation(selected, controller.signal).then((data) => {
      if (!controller.signal.aborted) setDetail({ id: selected, data });
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted) setDetail({ id: selected, error: failure instanceof Error ? failure.message : "Saved evaluation could not be loaded." });
    });
    return () => controller.abort();
  }, [selected, revision]);
  async function execute(input: EvaluationInput) {
    setPending(input); setBusy(true); setError(undefined);
    const controller = new AbortController(); mutation.current = controller;
    try {
      const data = await runEvaluation(input, controller.signal);
      if (!controller.signal.aborted) {
        setPending(data.status === "RUNNING" ? input : undefined); setSelected(data.id);
        setDetail({ id: data.id, data }); setRevision((value) => value + 1);
      }
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(failure instanceof Error ? failure.message : "Evaluation could not be completed.");
        if (!(failure instanceof UncertainEvaluation)) setPending(undefined);
      }
    } finally { if (!controller.signal.aborted) setBusy(false); }
  }
  const current = state?.key === key ? state : undefined;
  const saved = detail?.id === selected ? detail : undefined;
  return <>
    <section className="panel" aria-label="Isolated evaluation runner"><h2>Run a synthetic scenario</h2>
      <p>Each run uses fresh evaluation databases. Operational journeys and the four KPI cards stay unchanged. Mock mode only.</p>
      <div className="page-actions"><label>Evaluation set<select value={comparison ? "AI_OFFLINE" : "WORKFLOWS"} disabled={busy || !!pending}
        onChange={(event) => { setComparison(event.target.value === "AI_OFFLINE"); setScenario("SUITE"); }}>
        <option value="WORKFLOWS">Existing workflow scenarios</option><option value="AI_OFFLINE">AI integration · simulated Responses comparison</option>
      </select></label><label>Scenario<select value={scenario} disabled={busy || !!pending || comparison}
        onChange={(event) => setScenario(event.target.value as EvaluationInput["scenario"])}>
        <option value="SUITE">A + B + C suite</option><option value="A">A · Leasing offer</option>
        <option value="B">B · Urgent water leak</option><option value="C">C · Duplicate report</option></select></label>
        <Button disabled={busy || !!pending} onClick={() => void execute({ event_id: `evaluation:${crypto.randomUUID()}`, scenario, mode: "MOCK",
          ...(comparison ? { comparison: "AI_OFFLINE" as const } : {}) })}>
          {busy ? "Running evaluation..." : "Run new evaluation"}</Button>
        {pending && !busy && <Button variant="outline" onClick={() => void execute(pending)}>Retry same evaluation</Button>}
      </div>{comparison && <p className="leasing-notice">Offline comparison uses scripted Responses transport, never the live provider. It verifies integration and Python policy; real model quality is not measured.</p>}
      {error && <p className="data-error" role="alert">{error}</p>}
      {pending && <p className="reporting-note">The original event ID and scenario are retained until delivery is confirmed. No automatic retries.</p>}
    </section>
    <section className="panel" aria-label="Saved evaluation results"><div className="page-actions"><h2>Saved scenario runs</h2>
      <Button variant="outline" onClick={() => setRevision((value) => value + 1)}>Refresh evaluations</Button></div>
      {!current ? <p className="data-loading" aria-live="polite">Loading saved evaluations...</p> : current.error
        ? <p role="alert" className="data-error">{current.error}</p> : current.data && <>
          <div className="table-scroll"><table className="data-table" aria-label="Evaluation runs"><thead><tr>
            {["Scenario", "Started", "Status", "Assertions", "Mode"].map((title) => <th key={title}>{title}</th>)}</tr></thead>
            <tbody>{current.data.items.map((run) => <tr key={run.id}><td><button className="table-link" onClick={() => setSelected(run.id)}>{run.comparison === "AI_OFFLINE" ? "AI offline comparison" : run.scenario}</button></td>
              <td>{utcTime(run.started_at)}</td><td><span className={`state-label ${run.status.toLowerCase()}`}>{label(run.status)}</span></td>
              <td>{run.passed} / {run.total} passed</td><td>{run.mode}</td></tr>)}</tbody></table></div>
          {!current.data.items.length && <p className="empty-row">No saved evaluations. Run a scenario to save its actual assertions.</p>}
          <div className="page-actions"><p>{current.data.total} saved evaluations</p><Button variant="outline" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 25))}>Previous evaluations</Button>
            <Button variant="outline" disabled={!current.data.has_more} onClick={() => setOffset(offset + 25)}>Next evaluations</Button></div>
        </>}
    </section>
    {selected && <section className="panel" aria-label="Evaluation assertion details"><h2>Saved evaluation detail</h2>
      {!saved ? <p className="data-loading" aria-live="polite">Loading assertions...</p> : saved.error
        ? <p role="alert" className="data-error">{saved.error}</p> : saved.data && <>
          <p className="record-id">Run {saved.data.id} · Event {saved.data.event_id}</p>
          <p>{saved.data.fixture_version} · {saved.data.policy_version} · {saved.data.mode} · {label(saved.data.status)}</p>
          {saved.data.comparison === "AI_OFFLINE" && <p className="leasing-notice">Saved offline comparison: mock versus scripted Responses transport. No real model quality was measured.</p>}
          <h3>Scenario input</h3>{saved.data.inputs.map((input) => <p key={input.scenario}><strong>{input.scenario}:</strong> {input.message}</p>)}
          <ul className="timeline-list">{saved.data.results.map((assertion) => <li key={assertion.id}>
            <strong>{assertion.assertion_id}</strong><span className={`status-pill ${assertion.passed ? "passed" : "failed"}`}>{assertion.passed ? "Pass" : "Fail"}</span>
            {assertion.error_code && <p>{assertion.error_code}</p>}
            <details><summary>Expected, actual and saved evidence</summary><pre>{JSON.stringify({ expected: assertion.expected_json, actual: assertion.actual_json, evidence: assertion.evidence_refs_json }, null, 2)}</pre></details>
          </li>)}</ul>{!saved.data.results.length && <p>No assertions have completed for this run.</p>}
        </>}
    </section>}
  </>;
}
