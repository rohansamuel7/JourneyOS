"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { RunEvidence } from "@/components/run-evidence";
import { loadActivity, type RunSummary } from "@/lib/activity-api";
import type { Page } from "@/lib/records";
import { label, utcTime } from "@/lib/format";

export function AgentActivity({ selectedRun }: { selectedRun?: string }) {
  const [filter, setFilter] = useState({ status: "", offset: 0, revision: 0 });
  const [state, setState] = useState<{ key: string; data?: Page<RunSummary>; error?: string }>();
  const key = JSON.stringify(filter);
  useEffect(() => {
    const controller = new AbortController();
    loadActivity(controller.signal, filter.status, filter.offset).then((data) => {
      if (!controller.signal.aborted) setState({ key, data });
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted) setState({ key, error: failure instanceof Error ? failure.message : "Activity could not be loaded." });
    });
    return () => controller.abort();
  }, [key, filter.status, filter.offset]);
  const current = state?.key === key ? state : undefined;
  return <><section className="panel" aria-label="Agent activity records"><div className="page-actions">
    <label>Status<select value={filter.status} onChange={(event) => setFilter({ ...filter, status: event.target.value, offset: 0 })}>
      <option value="">All statuses</option>{["RUNNING", "SUCCEEDED", "PARTIAL", "FAILED", "TIMED_OUT"].map((value) => <option key={value}>{value}</option>)}</select></label>
    <Button variant="outline" onClick={() => setFilter({ ...filter, revision: filter.revision + 1 })}>Refresh activity</Button></div>
    {!current ? <p className="data-loading" aria-live="polite">Loading saved agent activity...</p> : current.error
      ? <p role="alert" className="data-error">{current.error}</p> : current.data && <>
        <div className="table-scroll"><table className="data-table" aria-label="Agent executions"><thead><tr>
          {["Started", "Workflow", "Status", "Outcome", "Elapsed", "Review"].map((title) => <th key={title}>{title}</th>)}</tr></thead>
          <tbody>{current.data.items.map((run) => <tr key={run.id}><td><Link className="table-link" href={`/activity?run=${run.id}`}>{utcTime(run.started_at)}</Link></td>
            <td>{label(run.workflow)}</td><td><span className="state-label">{label(run.status)}</span></td><td>{label(run.outcome || "Pending")}</td>
            <td>{run.latency_ms === null ? "Not available" : `${run.latency_ms} ms`}</td><td>{run.error_code || (run.needs_review ? "Required" : "None")}</td></tr>)}</tbody></table></div>
        {!current.data.items.length && <p className="empty-row">No agent executions match these filters. Run a leasing or maintenance action to record one.</p>}
        <div className="page-actions"><p>{current.data.total} saved executions</p><Button variant="outline" disabled={filter.offset === 0}
          onClick={() => setFilter({ ...filter, offset: Math.max(0, filter.offset - 25) })}>Previous runs</Button>
          <Button variant="outline" disabled={!current.data.has_more} onClick={() => setFilter({ ...filter, offset: filter.offset + 25 })}>Next runs</Button></div>
      </>}
    <p className="reporting-note">Operational demo runs only. Evaluation executions stay in their separate datasets.</p>
    </section>{selectedRun && <RunEvidence key={selectedRun} id={selectedRun} />}</>;
}
