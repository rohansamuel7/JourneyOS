"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Activity, Building2, CircleAlert, Wrench } from "lucide-react";
import { loadActivity, type RunSummary } from "@/lib/activity-api";
import { shortTime as utcTime } from "@/lib/presentation";
import { label } from "@/lib/format";
import type { DashboardData } from "@/lib/records";

export function OperationsPulse({ data, onWorkflow }: { data: DashboardData; onWorkflow: (workflow: string) => void }) {
  const groups = ["LEASING", "MAINTENANCE"].map((workflow) => ({ name: label(workflow), workflow,
    journeys: data.journeys.items.filter((journey) => journey.workflow === workflow).length }));
  const people = new Map([...data.prospects.items, ...data.residents.items].map((person) => [person.id, person.display_name]));
  const attention = data.journeys.items.filter((journey) => ["AT_RISK", "ESCALATED", "ALTERNATIVE_OFFERED", "TRIAGED"].includes(journey.state));
  const urgent = data.workOrders.items.filter((order) => order.priority === "URGENT" && !["RESOLVED", "CLOSED"].includes(order.status));
  return <div className="pulse-grid">
    <section className="pulse-panel" aria-label="Journey distribution">
      <header><div><h2>Cases by type</h2></div><Link href="/journeys">View all cases</Link></header>
      <p className="section-help">{data.journeys.items.length} of {data.journeys.total} cases shown. Choose a type to filter.</p>
      <div className="case-type-bars">{groups.map((group) => <button key={group.workflow} onClick={() => onWorkflow(group.workflow)}>
        <span>{group.workflow === "LEASING" ? <Building2 size={18} aria-hidden="true" /> : <Wrench size={18} aria-hidden="true" />}{group.name}</span><strong>{group.journeys}</strong>
        <span className="case-type-track" aria-hidden="true"><span style={{ width: `${data.journeys.items.length ? group.journeys / data.journeys.items.length * 100 : 0}%` }} /></span>
      </button>)}</div>

    </section>
    <section className="pulse-panel" aria-label="Actionable exceptions"><header><div><h2>Needs your attention</h2></div><CircleAlert size={18} /></header>
      <div className="attention-list">{attention.length === 0 && urgent.length === 0 && <p className="pulse-empty">No alerts in the cases shown.</p>}
        {urgent.slice(0,2).map((order) => <Link className="attention-item urgent" key={order.id} href={`/journeys/${order.journey_id}`}><span className="attention-icon"><Wrench size={16} /></span><div><strong>Urgent {label(order.category).toLowerCase()}</strong><small>Review {label(order.status).toLowerCase()} work order</small></div><span className="status-pill failed">Urgent</span></Link>)}
        {attention.slice(0,3).map((journey) => <Link className="attention-item" key={journey.id} href={`/journeys/${journey.id}`}><span className="attention-icon"><Activity size={16} /></span><div><strong>{people.get(journey.prospect_id || journey.resident_id || "") || "Customer case"}</strong><small>{journey.state === "ALTERNATIVE_OFFERED" ? "Review offer and prospect response" : journey.state === "AT_RISK" ? "Review matching apartments" : "View case and decide what to do next"}</small></div><span className="state-label">{label(journey.state)}</span></Link>)}
      </div>
    </section>
  </div>;
}

export function RecentDecisions({ property }: { property: string }) {
  const [state, setState] = useState<{ items: RunSummary[]; error: string | null } | null>(null);
  useEffect(() => { const controller = new AbortController(); loadActivity(controller.signal, "", 0)
    .then((runs) => { if (!controller.signal.aborted) setState({ items: runs.items, error: null }); })
    .catch(() => { if (!controller.signal.aborted) setState({ items: [], error: "Recent executions could not be loaded." }); });
    return () => controller.abort(); }, []);
  return <section className="pulse-panel recent-decisions" aria-label="Recent AI actions"><header><div><h2>Recent AI actions</h2></div><Link href="/activity">View activity</Link></header>
    {property ? <p className="pulse-empty">AI activity covers all properties. Open AI activity to review actions.</p> : !state ? <p className="pulse-empty" aria-live="polite">Loading AI actions…</p> : state.error ? <p className="pulse-empty" role="alert">{state.error}</p> : state.items.length === 0 ? <p className="pulse-empty">No AI actions yet.</p> : <div className="decision-feed">{state.items.slice(0,4).map((run) => <Link key={run.id} href={`/activity?run=${run.id}`}><span className="decision-icon"><Activity size={16} /></span><div><strong>{label(run.outcome || run.status)}</strong><small>{label(run.workflow)} · {utcTime(run.started_at)}</small></div><span className={`state-label ${run.status.toLowerCase()}`}>{label(run.status)}</span></Link>)}</div>}
  </section>;
}
