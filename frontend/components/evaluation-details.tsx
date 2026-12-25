import { FactGrid } from "@/components/ui/facts";
import { RawRecord } from "@/components/ui/raw-record";
import { StatusLabel } from "@/components/ui/status-label";
import { checksPassed, runName, type EvaluationDetail } from "@/lib/evaluation-api";
import { easternTime, label } from "@/lib/format";

function verdict(run: EvaluationDetail): string {
  if (run.status === "RUNNING") return "Checks are still in progress. Choose Refresh to see the latest result.";
  if (run.status !== "SUCCEEDED" || run.passed < run.total) return "Review needed. Open Technical details to see which checks need attention.";
  return checksPassed(run) ? "All recorded checks passed. No failed check was flagged for review." : "No completed checks are available to review.";
}

/** The same colors as the columns of Customer cases: someone has to look at it, it is under way, or it is done. */
const colorOf = (run?: EvaluationDetail) => !run || run.status === "RUNNING" ? "sky" : run.status === "SUCCEEDED" && checksPassed(run) ? "mint" : "pink";

function TechnicalDetails({ run }: { run: EvaluationDetail }) {
  return <details className="part"><summary>Technical details</summary>
    {run.comparison === "AI_OFFLINE" && <p>Saved offline comparison: mock versus scripted Responses transport. No real model quality was measured.</p>}
    <FactGrid facts={[["Duration", run.ended_at ? `${Math.max(0, Date.parse(run.ended_at) - Date.parse(run.started_at))} ms` : "In progress"],
      ["Token usage", "Unavailable"], ["Estimated API cost", "Unavailable"], ["Fixture version", run.fixture_version],
      ["Policy version", run.policy_version], ["Run", <code key="run">{run.id}</code>], ["Event", <code key="event">{run.event_id}</code>]]} />
    <details><summary>Scenario input</summary>{run.inputs.map((input) => <p key={input.scenario}><strong>{input.scenario}:</strong> {input.message}</p>)}</details>
    {run.results.length ? <ul className="checks">{run.results.map((check) => <li key={check.id}>
      <strong>{check.assertion_id}</strong><StatusLabel value={check.passed ? "PASS" : "FAIL"} />
      <details><summary>Expected, actual and saved evidence</summary>{check.error_code && <p>{check.error_code}</p>}
        <RawRecord value={{ expected: check.expected_json, actual: check.actual_json, evidence: check.evidence_refs_json }} /></details></li>)}</ul>
      : <p className="hint">No assertions have completed for this run.</p>}
  </details>;
}

export function EvaluationDetails({ data, error }: { data?: EvaluationDetail; error?: string }) {
  return <section className="color-block" data-color={colorOf(data)} aria-label="Check details">
    <div className="card-head"><div className="actions"><h2>{data ? runName(data) : "Check results"}</h2>{data && <StatusLabel value={data.status} />}</div></div>
    <div className="block-card check-card">
      {error ? <p role="alert" className="data-error">{error}</p> : !data ? <p className="data-loading" aria-live="polite">Loading check results...</p> : <>
        <FactGrid facts={[["Checks passed", data.total ? `${data.passed} of ${data.total}` : "None completed yet"],
          ["Mode", label(data.mode)], ["Started", easternTime(data.started_at)]]} />
        <p role="status">{verdict(data)}</p>
        {data.comparison === "AI_OFFLINE" && <p className="notice">This comparison uses simulated responses. It does not measure live AI quality.</p>}
        <TechnicalDetails run={data} />
      </>}
    </div>
  </section>;
}
