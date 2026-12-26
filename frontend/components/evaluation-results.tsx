"use client";

import { useEffect, useState } from "react";
import { EvaluationDetails } from "@/components/evaluation-details";
import { EvaluationRunner } from "@/components/evaluation-runner";
import { PerformanceNumbers } from "@/components/performance-numbers";
import { QualityChecks } from "@/components/quality-checks";
import { DataTable } from "@/components/ui/data-table";
import { Meter } from "@/components/ui/facts";
import { Pager } from "@/components/ui/pager";
import { RefreshButton } from "@/components/ui/refresh-button";
import { StatusLabel } from "@/components/ui/status-label";
import { useDetailFocus } from "@/components/ui/use-detail-focus";
import { useHere } from "@/components/ui/use-here";
import { passOn } from "@/components/ui/use-message";
import { useReturn } from "@/components/ui/use-return";
import { When } from "@/components/ui/when";
import { checksPassed, loadEvaluation, loadEvaluations, loadLatestFullRun, runEvaluation, runName, UncertainEvaluation,
  type EvaluationDetail, type EvaluationInput, type EvaluationSummary } from "@/lib/evaluation-api";
import { label, shownOf } from "@/lib/format";
import type { Page } from "@/lib/records";
import "./performance.css";

const pageSize = 25;

/** AI performance: what the AI did, what the latest checks found, and every saved check with a way to run new ones. */
export function EvaluationResults() {
  const [revision, setRevision] = useState(0);
  const [offset, setOffset] = useState(0);
  const [state, setState] = useState<{ key: string; data?: Page<EvaluationSummary>; error?: string }>();
  const [full, setFull] = useState<{ revision: number; run?: EvaluationDetail; failed?: boolean }>();
  const [selected, setSelected] = useState<string>();
  const [detail, setDetail] = useState<{ id: string; data?: EvaluationDetail; error?: string }>();
  const [pending, setPending] = useState<EvaluationInput>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const { ref: detailRef, focus: focusDetails } = useDetailFocus(selected), here = useHere();
  const key = `${offset}:${revision}`;
  useEffect(() => {
    const controller = new AbortController(), page = loadEvaluations(controller.signal, offset);
    page.then((data) => {
      if (!controller.signal.aborted) setState({ key, data });
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted) setState({ key, error: failure instanceof Error ? failure.message : "Saved evaluations could not be loaded." });
    });
    // The newest runs are on the first page, which is read only once when it is also the one in the table.
    (offset ? loadEvaluations(controller.signal, 0) : page).then((first) => loadLatestFullRun(first, controller.signal)).then((run) => {
      if (!controller.signal.aborted) setFull({ revision, run });
    }).catch(() => {
      if (!controller.signal.aborted) setFull((before) => ({ revision, run: before?.run, failed: true }));
    });
    return () => controller.abort();
  }, [key, offset, revision]);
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
    try {
      const data = await runEvaluation(input);
      setPending(data.status === "RUNNING" ? input : undefined); setSelected(data.id);
      setDetail({ id: data.id, data }); setRevision((value) => value + 1);
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : "The checks could not be completed.", uncertain = failure instanceof UncertainEvaluation;
      // On another page there is no button to check it with.
      if (!here.current) passOn({ text: `Sample case checks: ${uncertain ? "We could not confirm that they were saved. Look under Saved checks." : message}`, go: { name: "Open AI performance", href: "/evaluations" } });
      setError(message);
      if (!uncertain) setPending(undefined);
    } finally { setBusy(false); }
  }
  const saved = detail?.id === selected ? detail : undefined;
  // The rows stay until newer ones arrive, so the page does not collapse and jump.
  const loading = state?.key !== key, list = state?.data, listError = loading ? undefined : state?.error;
  const refresh = () => setRevision((value) => value + 1);
  useReturn(refresh);
  return <div className="performance">
    <PerformanceNumbers revision={revision} onRetry={refresh} />
    <QualityChecks run={full?.run} read={!!full && (!full.failed || !!full.run)} busy={full?.revision !== revision} failed={full?.revision === revision && !!full.failed} onRetry={refresh} />
    <EvaluationRunner busy={busy} pending={pending} error={error} onRun={(input) => void execute(input)} />
    {selected && <div ref={detailRef} className="check-chosen" tabIndex={-1} role="group" aria-label="Selected check details">
      <EvaluationDetails data={saved?.data} error={saved?.error} /></div>}
    <section className="color-block" data-color="yellow" aria-label="Saved checks" aria-busy={loading}>
      <div className="card-head"><h2>Saved checks</h2><RefreshButton records="checks" onClick={refresh} /></div>
      {listError ? <p role="alert" className="data-error">{listError}</p>
        : !list ? <p className="data-loading" aria-live="polite">Loading saved checks…</p> : <div className="block-card light-table check-table">
          <DataTable label="Saved sample case checks" rows={list.items} selected={selected}
            empty="No saved checks yet. Choose a sample case and select Run checks." columns={[
              { name: "Sample case", cell: (run) => <button type="button" className="table-link" aria-pressed={selected === run.id}
                onClick={() => { setSelected(run.id); if (run.id === selected) focusDetails(); }}>{runName(run)}</button> },
              { name: "Result", cell: (run) => <StatusLabel value={run.status !== "SUCCEEDED" || checksPassed(run) ? run.status : "NEEDS_REVIEW"} /> },
              { name: "Checks passed", cell: (run) => run.total ? <span><Meter share={run.passed / run.total} />{run.passed} of {run.total}</span> : "No completed checks" },
              { name: "Mode", cell: (run) => label(run.mode) },
              { name: "When", cell: (run) => <When at={run.started_at} /> }]} />
          {list.total > 0 && <Pager noun="checks" offset={list.offset} size={pageSize} more={list.has_more} busy={loading} onOffset={setOffset}>
            {shownOf("saved checks", list)}</Pager>}
        </div>}
    </section>
  </div>;
}
