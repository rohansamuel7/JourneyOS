import { EvaluationResults } from "@/components/evaluation-results";

export default function EvaluationsPage() {
  return <><div className="page-header"><p className="eyebrow">ISOLATED VERIFICATION</p><h1>Evaluation results</h1>
    <p>Inspect saved scenario inputs, pass/fail assertions and evidence from separate synthetic datasets.</p></div>
    <EvaluationResults /></>;
}
