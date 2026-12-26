"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowDown, Check } from "lucide-react";
import { TypeIcon } from "@/components/ui/status-label";
import { When } from "@/components/ui/when";
import { loadActivity, type RunSummary } from "@/lib/activity-api";
import { whatDone } from "@/lib/ai-actions";
import { caseMix } from "@/lib/attention";
import { label } from "@/lib/format";
import { mostRecords } from "@/lib/maintenance-api";
import type { TodayData } from "@/lib/today";
import type { Loaded } from "@/lib/today-api";
import "./dashboard.css";

const parts = [["attention", "Needs attention"], ["underWay", "Under way"], ["finished", "Finished"]] as const;

/** How many cases there are of each kind, and how far they have got, whatever the list below is showing. Choosing a kind shows its cases in that list. `shown` is the kind that is in it now. */
export function CasesByType({ data: { cases, workOrders }, shown, onShow }: { data: Pick<TodayData, "cases" | "workOrders">; shown: string; onShow: (workflow: string) => void }) {
  return <section className="mix" aria-label="Cases by type"><h2 className="sr-only">Cases by type</h2>
    {caseMix({ journeys: cases, workOrders }).map(({ workflow, total, ...group }) =>
      <button key={workflow} type="button" className="mix-type" data-kind={workflow} onClick={() => onShow(workflow)}>
        <span className="mix-name"><TypeIcon workflow={workflow} /><span>{label(workflow)} </span></span>
        <span className="mix-total"><strong>{total} </strong><span>{cases.has_more ? `of the latest ${mostRecords.toLocaleString("en-US")} cases` : total === 1 ? "case" : "cases"} </span></span>
        <span className="mix-bar" aria-hidden="true">{parts.map(([key]) => group[key] > 0 && <span key={key} data-part={key} style={{ flexGrow: group[key] }} />)}</span>
        <span className="mix-parts">{parts.map(([key, name]) => <span key={key}><span data-part={key} aria-hidden="true" />{name} <strong>{group[key]} </strong></span>)}</span>
        <span className="mix-show">{workflow === shown ? <>Shown below <Check size={18} aria-hidden="true" /></> : <>Show these cases <ArrowDown size={18} aria-hidden="true" /></>}</span>
      </button>)}
  </section>;
}

/** The newest AI actions for the property on the page. They are read again whenever its records are. */
export function RecentDecisions({ loaded }: { loaded: Loaded }) {
  const [state, setState] = useState<{ items: RunSummary[]; error?: string }>();
  useEffect(() => {
    const controller = new AbortController();
    loadActivity(controller.signal, "", 0, 25, loaded.filters.property).then((runs) => {
      if (!controller.signal.aborted) setState({ items: runs.items });
    }).catch(() => {
      if (!controller.signal.aborted) setState({ items: [], error: "Recent executions could not be loaded." });
    });
    return () => controller.abort();
  }, [loaded]);
  return <section aria-label="Recent AI actions">
    <div className="recent-head"><h3>Recent AI actions</h3><Link className="text-link" href="/activity">View activity</Link></div>
    {!state ? <p className="recent-empty" aria-live="polite">Loading AI actions…</p>
      : state.error ? <p className="recent-empty" role="alert">{state.error}</p>
        : !state.items.length ? <p className="recent-empty">No AI actions yet.</p>
          : <ul className="rows">{state.items.slice(0, 4).map((run) => <li key={run.id}>
            <Link className="row" href={`/activity?run=${run.id}`}><TypeIcon workflow={run.workflow} />
              <div><strong>{whatDone(run)}</strong><p>{label(run.workflow)}, {label(run.status).toLowerCase()}</p></div>
              <When at={run.started_at} /></Link></li>)}</ul>}
  </section>;
}
