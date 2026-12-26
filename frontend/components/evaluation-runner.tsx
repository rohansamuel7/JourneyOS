import { useState } from "react";
import { ActionOutcome } from "@/components/ui/action-outcome";
import { ActionButton } from "@/components/ui/action-button";
import { Select } from "@/components/ui/fields";
import { scenarioNames, type EvaluationInput } from "@/lib/evaluation-api";

const order = ["SUITE", "A", "B", "C"] as const;

export function EvaluationRunner({ busy, pending, error, onRun }: {
  busy: boolean; pending?: EvaluationInput; error?: string; onRun: (input: EvaluationInput) => void;
}) {
  const [scenario, setScenario] = useState<EvaluationInput["scenario"]>("SUITE");
  const [comparison, setComparison] = useState(false);
  const blocked = busy || !!pending;
  return <section className="color-block" data-color="sky" aria-label="Sample case checks">
    <div className="card-head"><h2>Try a sample case</h2><p>Demo only. Your customer cases are not changed.</p></div>
    <div className="block-card check-card">
      <p>Check how the application handles sample customer cases: leasing, urgent maintenance and duplicate reports. These demo checks do not measure live AI quality.</p>
      <div className="form-line"><div className="field"><label htmlFor="sample-case">Sample case</label>
        <Select id="sample-case" value={scenario} disabled={blocked || comparison} onChange={(event) => setScenario(event.target.value as EvaluationInput["scenario"])}>
          {order.map((value) => <option key={value} value={value}>{scenarioNames[value]}</option>)}</Select></div>
        <ActionButton blocked={blocked} onPress={() => onRun({ event_id: `evaluation:${crypto.randomUUID()}`, scenario, mode: "MOCK",
          ...(comparison ? { comparison: "AI_OFFLINE" as const } : {}) })}>{busy ? "Running checks…" : "Run checks"}</ActionButton></div>
      <p className="sr-only" role="status">{busy && "Running checks…"}</p>
      {comparison && <p className="notice">Advanced comparison is selected. It checks simulated AI responses without contacting a live AI service.</p>}
      <ActionOutcome error={error} retryName="Retry last action" onRetry={pending && !busy ? () => onRun(pending) : undefined} />
      <details><summary>Technical details</summary>
        <div className="field"><label htmlFor="evaluation-set">Evaluation set</label>
          <Select id="evaluation-set" value={comparison ? "AI_OFFLINE" : "WORKFLOWS"} disabled={blocked}
            onChange={(event) => { setComparison(event.target.value === "AI_OFFLINE"); setScenario("SUITE"); }}>
            <option value="WORKFLOWS">Existing workflow scenarios</option><option value="AI_OFFLINE">Simulated AI responses</option></Select></div>
        {pending && <p className="hint">The original event ID and scenario are kept until delivery is confirmed. There are no automatic retries.</p>}</details>
    </div>
  </section>;
}
