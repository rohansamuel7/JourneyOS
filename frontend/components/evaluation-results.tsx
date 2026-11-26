"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCheck, FlaskConical, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { loadEvaluation, loadEvaluations, runEvaluation, UncertainEvaluation,
  type EvaluationDetail, type EvaluationInput, type EvaluationSummary } from "@/lib/evaluation-api";
import type { Page } from "@/lib/records";
import { label, utcTime } from "@/lib/format";

const scenarioNames: Record<string, string> = { A: "Leasing offer", B: "Urgent water leak", C: "Duplicate report", SUITE: "All sample cases" };
const scenarioName = (scenario: string) => scenarioNames[scenario] || label(scenario);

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
  return <div className="evaluation-workspace">
    <section className="panel evaluation-runner" aria-label="Sample case checks"><div className="inspector-heading"><div><h2>Try a sample case</h2></div><span className="offline-badge"><ShieldCheck size={14} aria-hidden="true" /> Demo only</span></div>
      <p>Check leasing, urgent maintenance, and duplicate reports without changing your customer cases. These demo checks do not measure live AI quality.</p>
      <details><summary>Technical details</summary><label>Evaluation set<select value={comparison ? "AI_OFFLINE" : "WORKFLOWS"} disabled={busy || !!pending}
        onChange={(event) => { setComparison(event.target.value === "AI_OFFLINE"); setScenario("SUITE"); }}>
        <option value="WORKFLOWS">Existing workflow scenarios</option><option value="AI_OFFLINE">AI integration · simulated Responses comparison</option>
      </select></label>
      {pending && <p className="reporting-note">The original event ID and scenario are retained until delivery is confirmed. No automatic retries.</p>}</details>
      <div className="page-actions"><label>Sample case<select value={scenario} disabled={busy || !!pending || comparison}
        onChange={(event) => setScenario(event.target.value as EvaluationInput["scenario"])}>
        <option value="SUITE">All sample cases</option><option value="A">Leasing offer</option>
        <option value="B">Urgent water leak</option><option value="C">Duplicate report</option></select></label>
        <Button disabled={busy || !!pending} onClick={() => void execute({ event_id: `evaluation:${crypto.randomUUID()}`, scenario, mode: "MOCK",
          ...(comparison ? { comparison: "AI_OFFLINE" as const } : {}) })}>
          {busy ? "Running checks..." : "Run checks"}</Button>
        {pending && !busy && <Button variant="outline" onClick={() => void execute(pending)}>Check same request again</Button>}
      </div>{comparison && <p className="leasing-notice">Advanced comparison is selected. It checks simulated AI responses without contacting a live AI service.</p>}
      {error && <p className="data-error" role="alert">{error}</p>}
      {pending && !busy && <p role="status">The result is not confirmed yet. Use “Check same request again” to check safely.</p>}
    </section>
    <section className="panel evaluation-saved" aria-label="Saved checks"><div className="page-actions"><h2><FlaskConical size={18} aria-hidden="true" /> Saved checks</h2>
      <Button variant="outline" onClick={() => setRevision((value) => value + 1)}>Refresh checks</Button></div>
      {!current ? <p className="data-loading" aria-live="polite">Loading saved checks...</p> : current.error
        ? <p role="alert" className="data-error">{current.error}</p> : current.data && <>
          <div className="table-scroll"><table className="data-table" aria-label="Saved sample case checks"><thead><tr>
            {["Sample case", "When", "Result", "Checks passed", "Attention", "Mode"].map((title) => <th key={title}>{title}</th>)}</tr></thead>
            <tbody>{current.data.items.map((run) => <tr key={run.id} className={selected === run.id ? "selected-run" : undefined}><td><button className="table-link" aria-pressed={selected === run.id} onClick={() => setSelected(run.id)}>{run.comparison === "AI_OFFLINE" ? "Advanced comparison" : scenarioName(run.scenario)}</button></td>
              <td>{utcTime(run.started_at)}</td><td><span className={`state-label ${run.status.toLowerCase()}`}>{label(run.status)}</span></td>
              <td><div className="assertion-score"><span>{run.total ? `${run.passed} of ${run.total}` : "No completed checks"}</span><meter min={0} max={Math.max(1, run.total)} value={run.passed} aria-label={`${scenarioName(run.scenario)} checks passed`} /></div></td>
              <td>{run.status === "RUNNING" ? "In progress" : run.status !== "SUCCEEDED" || run.passed < run.total ? "Review needed" : "No failed check flagged"}</td>
              <td><span className="model-label">{label(run.mode)}</span></td></tr>)}</tbody></table></div>
          {!current.data.items.length && <p className="empty-row">No saved checks yet. Choose a sample case and select Run checks.</p>}
          <div className="page-actions"><p>{current.data.total} saved checks</p><Button variant="outline" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 25))}>Previous checks</Button>
            <Button variant="outline" disabled={!current.data.has_more} onClick={() => setOffset(offset + 25)}>Next checks</Button></div>
        </>}
    </section>
    {selected && <section className="panel evaluation-detail" aria-label="Check details"><h2><CheckCheck size={18} aria-hidden="true" /> Check results</h2>
      {!saved ? <p className="data-loading" aria-live="polite">Loading check results...</p> : saved.error
        ? <p role="alert" className="data-error">{saved.error}</p> : saved.data && <>
          <p>{saved.data.comparison === "AI_OFFLINE" ? "Advanced comparison" : scenarioName(saved.data.scenario)} · {label(saved.data.status)}</p>
          <p>{saved.data.total ? `${saved.data.passed} of ${saved.data.total} checks passed.` : "No checks have completed yet."}</p>
          <p role="status">{saved.data.status === "RUNNING" ? "Checks are still in progress. Refresh checks to see the latest result."
            : saved.data.status !== "SUCCEEDED" || saved.data.passed < saved.data.total ? "Review needed. Open Technical details to see which checks need attention."
              : saved.data.total > 0 ? "All recorded checks passed. No failed check was flagged for review." : "No completed checks are available to review."}</p>
          {saved.data.comparison === "AI_OFFLINE" && <p className="leasing-notice">This comparison uses simulated responses. It does not measure live AI quality.</p>}
          <details className="evidence-section"><summary>Technical details</summary>
          {saved.data.comparison === "AI_OFFLINE" && <p>Saved offline comparison: mock versus scripted Responses transport. No real model quality was measured.</p>}
          <p className="record-id">Run {saved.data.id} · Event {saved.data.event_id}</p>
          <p>{saved.data.fixture_version} · {saved.data.policy_version} · {saved.data.mode} · {label(saved.data.status)}</p>
          <dl className="service-details evaluation-scorecard"><div><dt>Assertions passed</dt><dd>{saved.data.passed} / {saved.data.total}</dd></div>
            <div><dt>Execution duration</dt><dd>{saved.data.ended_at ? `${Math.max(0, Date.parse(saved.data.ended_at) - Date.parse(saved.data.started_at))} ms` : "In progress"}</dd></div>
            <div><dt>Token usage</dt><dd>Unavailable</dd></div><div><dt>Estimated API cost</dt><dd>Unavailable</dd></div></dl>
          <details className="evaluation-inputs"><summary>Scenario input</summary>{saved.data.inputs.map((input) => <p key={input.scenario}><strong>{input.scenario}:</strong> {input.message}</p>)}</details>
          <ul className="timeline-list assertion-list">{saved.data.results.map((assertion) => <li key={assertion.id}>
            <strong>{assertion.assertion_id}</strong><span className={`status-pill ${assertion.passed ? "passed" : "failed"}`}>{assertion.passed ? "Pass" : "Fail"}</span>
            {assertion.error_code && <p>{assertion.error_code}</p>}
            <details><summary>Expected, actual and saved evidence</summary><pre>{JSON.stringify({ expected: assertion.expected_json, actual: assertion.actual_json, evidence: assertion.evidence_refs_json }, null, 2)}</pre></details>
          </li>)}</ul>{!saved.data.results.length && <p>No assertions have completed for this run.</p>}
          </details>
        </>}
    </section>}
  </div>;
}
