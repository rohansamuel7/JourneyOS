import { Circle, CircleCheck, CircleX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { When } from "@/components/ui/when";
import { announceRecords } from "@/lib/api";
import { sampleCards, type SampleCheck } from "@/lib/ai-performance";
import type { EvaluationDetail } from "@/lib/evaluation-api";
import "./performance.css";

function Check({ name, passed }: SampleCheck) {
  const Icon = passed ? CircleCheck : passed === undefined ? Circle : CircleX;
  return <li data-passed={passed}><Icon size={20} aria-hidden="true" />
    <span>{passed ? <span className="sr-only">Passed: </span> : passed === false && <strong>Failed: </strong>}{name}</span></li>;
}

/** What the latest run of every sample case found. `read` says that this is known, also when there is no such run. */
export function QualityChecks({ run, read, busy, failed, onRetry }: { run?: EvaluationDetail; read: boolean; busy: boolean; failed: boolean; onRetry: () => void }) {
  return <section className="quality" aria-label="Quality checks" aria-busy={read && busy}>
    <h2>Quality checks</h2>
    <p className="quality-mode"><strong>These checks run in demo mode and do not measure live AI.</strong> They use sample cases, without a real AI model.</p>
    {failed && <div className="data-error" role="alert"><p>{run ? "The newest checks could not be loaded. These are the ones from before." : "The latest checks could not be loaded. Check that the application is running, then try again."}</p>
      <Button variant="outline" onClick={() => { announceRecords(); onRetry(); }}>Try again</Button></div>}
    {!read ? !failed && <p className="data-loading" role="status">Loading the latest checks…</p> : <>
      <ul className="quality-cards">{sampleCards(run).map(({ id, name, color, result, failed: some, checks }) => <li key={id} className="quality-card">
        <span className="quality-tile" data-color={color} aria-hidden="true" />
        <h3>{name}</h3><p data-failed={some || undefined}>{result}</p>
        <ul>{checks.map((check) => <Check key={check.id} {...check} />)}</ul></li>)}</ul>
      <p className="quality-from">{run ? <>From the latest run of all sample cases, <When at={run.started_at} />.{run.total > 0 && ` ${run.passed} of ${run.total} checks passed.`}</>
        : "No run of all sample cases is saved yet. Choose Run checks below to fill these cards."}</p></>}
  </section>;
}
