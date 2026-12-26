"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LabelsMissing } from "@/components/activity-summary";
import { DataTable } from "@/components/ui/data-table";
import { SearchField, ViewFilter } from "@/components/ui/fields";
import { Pager } from "@/components/ui/pager";
import { RefreshButton } from "@/components/ui/refresh-button";
import { CaseType, StatusLabel, StatusLabels } from "@/components/ui/status-label";
import { When } from "@/components/ui/when";
import { loadActions, resultName, resultOf, whatDone, type AiActions } from "@/lib/ai-actions";
import { easternTime, label, shownOf } from "@/lib/format";

/** Every saved action in a table. A new `revision` reads the actions again, and `onRefresh` asks for one. */
export function AgentActivity({ hidden, revision, chosen, onOpen, onRefresh }: { hidden: boolean; revision: number; chosen?: string; onOpen: () => void; onRefresh: () => void }) {
  const [filter, setFilter] = useState({ status: "", offset: 0 }), [search, setSearch] = useState("");
  const [state, setState] = useState<{ key: string; data?: AiActions; error?: string }>();
  const key = `${filter.status}:${filter.offset}:${revision}`;
  useEffect(() => {
    const controller = new AbortController();
    loadActions(controller.signal, filter.status, filter.offset).then((data) => {
      if (!controller.signal.aborted) setState({ key, data });
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted) setState({ key, error: failure instanceof Error ? failure.message : "Activity could not be loaded." });
    });
    return () => controller.abort();
  }, [key, filter.status, filter.offset]);
  // The rows stay until newer ones arrive, so the page does not collapse and jump.
  const busy = state?.key !== key, page = state?.data?.page, error = busy ? undefined : state?.error;
  const rows = page?.items.map((run) => ({ id: run.id, run, what: whatDone(run), result: resultOf(run, state?.data?.needed), emergency: !!state?.data?.emergencies?.has(run.id) }))
    .filter(({ id, run, what, result, emergency }) => [id, what, label(run.workflow), label(run.outcome ?? ""), emergency && label("EMERGENCY"), result.text, label(run.status)].join(" ").toLowerCase().includes(search.toLowerCase()));
  return <section id="all-actions" hidden={hidden} className="color-block" data-color="sky" aria-label="All actions" aria-busy={busy}>
    <h2>All actions {page && <span className="count">{page.total}</span>}</h2>
    <div className="toolbar">
      <SearchField label="Search this page" placeholder="Search this page" value={search} onChange={setSearch} />
      <ViewFilter label="Status" value={filter.status} onChange={(event) => setFilter({ status: event.target.value, offset: 0 })}>
        <option value="">All results</option>{["RUNNING", "SUCCEEDED", "PARTIAL", "FAILED", "TIMED_OUT"].map((value) => <option key={value} value={value}>{value === "SUCCEEDED" ? "Finished" : resultName(value)}</option>)}</ViewFilter>
      <RefreshButton records="activity" onClick={onRefresh} />
    </div>
    {error ? <p role="alert" className="data-error">{error}</p>
      : !page || !rows ? <p className="data-loading" aria-live="polite">Loading saved AI activity…</p> : <div className="block-card light-table activity-table">
        <DataTable label="AI actions" rows={rows} selected={chosen} empty={page.items.length ? "No actions on this page match your search."
          : "No saved actions match these filters. Complete a leasing or maintenance action to see it here."} columns={[
          { name: "What happened", cell: ({ id, run, what }) => <Link className="table-link" href={`/activity?run=${id}#action-details`} onNavigate={onOpen}
            aria-current={chosen === id ? "true" : undefined} aria-label={`${what}, ${easternTime(run.started_at)}`}>{what}</Link> },
          { name: "Area", cell: ({ run }) => <CaseType workflow={run.workflow} /> },
          { name: "Result", cell: ({ result, emergency }) => <StatusLabels emergency={emergency}><StatusLabel value={result.value}>{result.text}</StatusLabel></StatusLabels> },
          { name: "When", cell: ({ run }) => <When at={run.started_at} /> }]} />
        {page.total > 0 && <Pager noun="actions" offset={page.offset} size={25} more={page.has_more} busy={busy} onOffset={(offset) => setFilter({ ...filter, offset })}>
          {search ? `${rows.length} of ${page.items.length} on this page match` : shownOf("saved actions", page)}</Pager>}
      </div>}
    {!error && state?.data && <LabelsMissing data={state.data} />}
  </section>;
}
