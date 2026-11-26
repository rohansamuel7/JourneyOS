"use client";

import { useEffect, useState } from "react";
import { Activity, Search, CheckCircle2, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { RunEvidence } from "@/components/run-evidence";
import { loadActivity, type RunSummary } from "@/lib/activity-api";
import type { Page } from "@/lib/records";
import { label, utcTime } from "@/lib/format";

export function AgentActivity({ selectedRun }: { selectedRun?: string }) {
  const [filter, setFilter] = useState({ status: "", offset: 0, revision: 0 });
  const [search, setSearch] = useState("");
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
  const runs = current?.data?.items;
  const visibleRuns = runs?.filter((run) => `${run.id} ${label(run.workflow)} ${label(run.outcome || "")} ${label(run.status)} ${run.usage_json.model || "mock"}`.toLowerCase().includes(search.toLowerCase()));
  return <div className="execution-workspace"><section className="panel execution-records" aria-label="AI activity records">
    <div className="inspector-heading"><h2>Recent actions</h2><Activity size={22} aria-hidden="true" /></div>
    {runs && <div className="inspector-metrics" aria-label="Actions on this page">
      <div><Activity size={16} aria-hidden="true" /><span>Saved actions matching filters</span><strong>{current?.data?.total}</strong></div>
      <div><CheckCircle2 size={16} aria-hidden="true" /><span>Completed on this page</span><strong>{runs.filter((run) => run.status === "SUCCEEDED").length}</strong></div>
      <div><ShieldAlert size={16} aria-hidden="true" /><span>Need attention on this page</span><strong>{runs.filter((run) => run.needs_review || run.partial_effects || run.error_code).length}</strong></div>
    </div>}
    <div className="page-actions inspector-toolbar"><label className="inspector-search"><span><Search size={14} aria-hidden="true" />Search this page</span><input type="search" placeholder="Search by area or result" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
    <label>Status<select value={filter.status} onChange={(event) => setFilter({ ...filter, status: event.target.value, offset: 0 })}>
      <option value="">All results</option>{["RUNNING", "SUCCEEDED", "PARTIAL", "FAILED", "TIMED_OUT"].map((value) => <option key={value} value={value}>{label(value)}</option>)}</select></label>
    <Button variant="outline" onClick={() => setFilter({ ...filter, revision: filter.revision + 1 })}>Refresh activity</Button></div>
    {!current ? <p className="data-loading" aria-live="polite">Loading saved AI activity...</p> : current.error
      ? <p role="alert" className="data-error">{current.error}</p> : current.data && <>
        <div className="table-scroll"><table className="data-table" aria-label="AI actions"><thead><tr>
          {["When", "Area", "What happened", "Result", "Attention", "Details"].map((title) => <th key={title}>{title}</th>)}</tr></thead>
          <tbody>{visibleRuns?.map((run) => <tr key={run.id} className={selectedRun === run.id ? "selected-run" : undefined}><td>{utcTime(run.started_at)}</td>
            <td>{label(run.workflow)}</td><td>{label(run.outcome || "Not recorded")}</td><td><span className={`state-label ${run.status.toLowerCase()}`}>{label(run.status)}</span></td>
            <td>{run.needs_review || run.partial_effects || run.error_code ? "Review needed" : "No review flagged"}</td>
            <td><Link className="table-link" aria-current={selectedRun === run.id ? "true" : undefined} href={`/activity?run=${run.id}#action-details`}>View details</Link></td></tr>)}</tbody></table></div>
        {!current.data.items.length && <p className="empty-row">No saved actions match these filters. Complete a leasing or maintenance action to see it here.</p>}
        {!!current.data.items.length && !visibleRuns?.length && <p className="empty-row">No actions on this page match your search.</p>}
        <div className="page-actions"><p>{current.data.total} saved actions</p><Button variant="outline" disabled={filter.offset === 0}
          onClick={() => setFilter({ ...filter, offset: Math.max(0, filter.offset - 25) })}>Previous actions</Button>
          <Button variant="outline" disabled={!current.data.has_more} onClick={() => setFilter({ ...filter, offset: filter.offset + 25 })}>Next actions</Button></div>
      </>}

    </section>{selectedRun && <RunEvidence key={selectedRun} id={selectedRun} />}</div>;
}
