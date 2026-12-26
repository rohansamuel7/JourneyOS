"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Facts } from "@/components/ui/facts";
import { RawRecord } from "@/components/ui/raw-record";
import { StatusLabel, Urgency } from "@/components/ui/status-label";
import { getJson } from "@/lib/api";
import type { ProgressStep } from "@/lib/case-status";
import type { JourneyDetailData } from "@/lib/journey-api";
import { easternTime, rent } from "@/lib/format";
import { offerEnd } from "@/lib/leads";
import { displayMessage } from "@/lib/presentation";
import { object } from "@/lib/records";

export function CaseProgress({ steps }: { steps: ProgressStep[] }) {
  return <ol className="case-progress" aria-label="Case progress">{steps.map((step) =>
    <li key={step.state} className={step.status} aria-current={step.status === "current" ? "step" : undefined}>{step.name}</li>)}</ol>;
}

export function SavedRun({ id, revision }: { id: string; revision: number }) {
  const [state, setState] = useState<{ data?: Record<string, unknown>; error?: string }>({});
  const section = useRef<HTMLElement>(null);
  // The history can be taller than the screen, so take the reader to what they just opened.
  useEffect(() => section.current?.focus(), []);
  useEffect(() => {
    const controller = new AbortController();
    getJson(`/api/v1/agent-runs/${encodeURIComponent(id)}`, controller.signal).then((data) => {
      if (!object(data) || typeof data.status !== "string" || !object(data.decision_summary_json)
        || !Array.isArray(data.evidence_json) || !object(data.usage_json) || !object(data.limits_json)
        || !(data.error_code === null || typeof data.error_code === "string")
        || !(data.reply_text === null || typeof data.reply_text === "string")) throw new Error("Saved run could not be verified.");
      if (!controller.signal.aborted) setState({ data });
    }).catch((error) => { if (!controller.signal.aborted) setState({ error: error instanceof Error ? error.message : "Saved evidence is unavailable." }); });
    return () => controller.abort();
  }, [id, revision]);
  const { data, error } = state;
  return <section className="color-block" data-color="blue" aria-label="Saved AI activity" ref={section} tabIndex={-1}>
    <div className="card-head"><h2>Saved AI activity</h2>
      <Link className="text-link" href={`/activity?run=${encodeURIComponent(id)}`}>View AI activity</Link></div>
    <div className="block-card">{error ? <p className="data-error" role="alert">{error}</p> : !data
      ? <p className="data-loading" role="status">Loading saved AI activity…</p> : <>
        <div className="actions"><StatusLabel value={String(data.status)} />{data.error_code ? <span>Error: {String(data.error_code)}</span> : null}</div>
        {typeof data.reply_text === "string" && <p>{displayMessage(data.reply_text)}</p>}
        <details><summary>Technical details</summary>
          <h3>Decision summary</h3><RawRecord value={data.decision_summary_json} />
          <h3>Saved context and input</h3><RawRecord value={data.evidence_json} />
          <h3>Usage and limits</h3><RawRecord value={{ usage: data.usage_json, limits: data.limits_json }} /></details>
      </>}</div>
  </section>;
}

/** `orderMissing` means that the last load could not read what the work order says beyond the case itself. */
export function CaseRecords({ detail, issue, order, orderMissing, names, now, notice }: { detail: JourneyDetailData; issue?: string; order?: Record<string, unknown>;
  orderMissing: boolean; now: number; names: (id: string) => string | undefined; notice?: string }) {
  const { journey, offers, work_order: work } = detail, leasing = journey.workflow === "LEASING", title = leasing ? "Offers" : "Work order";
  // An offer keeps its saved status after its expiry time passes, until someone acts on it.
  const statusOf = (offer: JourneyDetailData["offers"][number]) => offer.status === "OFFERED" && Date.parse(offer.expires_at) <= now ? "EXPIRED" : offer.status;
  const text = (value: unknown) => typeof value === "string" && displayMessage(value);
  return <section className="color-block" data-color="pink" aria-label={title}>
    <h2>{title}{offers.length > 1 && <>{" "}<span className="count">{offers.length}{detail.offers_truncated && "+"}</span></>}</h2>
    {work && <div className="block-card"><Facts rows={[["Issue", issue], ["Status", <StatusLabel key="status" value={work.status} />],
      ["Priority", <Urgency key="priority" value={work.priority} />],
      ["Reports", object(order?.requests) && typeof order.requests.total === "number" && String(order.requests.total)],
      ["Urgent follow-up", !notice?.includes(String(order?.escalation_reason)) && text(order?.escalation_reason)],
      ["Resolution", text(order?.resolution_details)]]} />
      {orderMissing && <p className="data-error" role="alert">The {order ? "newest " : ""}reports, resolution and feedback could not be loaded. Refresh the case to try again.</p>}
      {Array.isArray(order?.feedback) && order.feedback.length > 0 && <details><summary>Resident feedback</summary><RawRecord value={order.feedback} /></details>}</div>}
    {offers.map((offer) => <article key={offer.id} className="block-card"><div className="card-head"><h3>{rent(offer.quoted_rent_cents)} a month</h3>
      <StatusLabel value={statusOf(offer)} /></div>
      <Facts rows={[["Apartment", names(offer.apartment_id)], ["Created", easternTime(offer.created_at)],
        [offerEnd[statusOf(offer)], easternTime(offer.expires_at)], ["Accepted", offer.accepted_at && easternTime(offer.accepted_at)]]} />
      {statusOf(offer) === "OFFERED" && <p className="hint">Check the expiry date before accepting. This offer does not reserve the apartment.</p>}
      <details><summary>Technical details</summary><p>Apartment: {offer.apartment_id}</p></details></article>)}
    {detail.offers_truncated && <p>Only the first 100 saved offers are included.</p>}
    {!offers.length && !work && <p className="block-card">No {leasing ? "offer" : "work order"} has been recorded for this case.</p>}
  </section>;
}
