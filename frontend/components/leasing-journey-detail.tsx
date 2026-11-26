"use client";

import { displayMessage, readableRationale } from "@/lib/presentation";

import { useEffect, useRef, useState } from "react";
import { Building2, CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ContextGraph } from "@/components/context-graph";
import { LeasingOffers } from "@/components/leasing-offers";
import { LeasingTimeline } from "@/components/leasing-timeline";
import { LeasingEvidence } from "@/components/leasing-evidence";
import { loadLeasingBundle, mutateLeasing, UncertainMutation } from "@/lib/leasing-api";
import { label, rent } from "@/lib/format";
import type { LeasingBundle, LeasingCommand, LeasingOffer, MutationResult, PendingMutation } from "@/lib/leasing-types";

export function LeasingJourneyDetail({ id, onChange }: { id: string; onChange: () => void }) {
  const [revision, setRevision] = useState(0);
  const [offset, setOffset] = useState(0);
  const [state, setState] = useState<{ key: string; data?: LeasingBundle; error?: string }>();
  const [message, setMessage] = useState("The apartment is too expensive. Do you have an alternative within my saved budget?");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<PendingMutation | null>(null);
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<MutationResult>();
  const mutationController = useRef<AbortController | null>(null);
  const key = `${revision}:${offset}`;
  useEffect(() => {
    const controller = new AbortController();
    loadLeasingBundle(id, controller.signal, offset).then((data) => {
      if (!controller.signal.aborted) setState({ key, data });
    }).catch(() => {
      if (!controller.signal.aborted) setState({ key, error: "Customer details could not be loaded. Choose Refresh details to try again." });
    });
    return () => controller.abort();
  }, [id, key, offset]);
  useEffect(() => () => mutationController.current?.abort(), []);

  const current = state?.key === key ? state : undefined;
  const data = current?.data;
  const terminal = data ? ["RECOVERED", "LOST"].includes(data.detail.journey.state) : true;
  async function execute(operation: PendingMutation) {
    setPending(operation); setBusy(true); setError(undefined); setResult(undefined);
    const controller = new AbortController(); mutationController.current = controller;
    try {
      const saved = await mutateLeasing(operation, controller.signal);
      if (!controller.signal.aborted) {
        setResult(saved);
        setPending(saved.run_status === "RUNNING" ? operation : null);
        setRevision((value) => value + 1); setOffset(0); onChange();
      }
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(failure instanceof Error ? failure.message : "The leasing action could not be completed.");
        if (!(failure instanceof UncertainMutation)) setPending(null);
      }
    } finally { if (!controller.signal.aborted) setBusy(false); }
  }
  function command(offer: LeasingOffer, type: LeasingCommand) {
    if (!data) return;
    void execute({ path: `/api/v1/journeys/${id}/commands`, body: { event_id: crypto.randomUUID(),
      expected_journey_version: data.detail.journey.version, command: { type, offer_id: offer.id } } });
  }

  return <section className="leasing-detail records-panel" aria-label="Leasing journey detail">
    <div className="records-heading"><h2>Customer details</h2>
      <Button variant="outline" disabled={busy} onClick={() => setRevision((value) => value + 1)}>Refresh details</Button></div>
    <div className="leasing-detail-body">
      {result && <div className="leasing-result" aria-live="polite"><strong>{label(result.outcome)}</strong><p>{displayMessage(result.reply)}</p>
        {(result.needs_review || result.partial_effects) && <p>Review this result before continuing.</p>}</div>}
      {error && <p role="alert" className="data-error">{error}</p>}
      {pending && !busy && <div className="leasing-actions"><Button onClick={() => void execute(pending)}>Retry same request</Button>
        <p className="leasing-muted">We could not confirm the last action. Retry safely to check it before starting another.</p></div>}
      {!current ? <p className="data-loading" aria-live="polite">Loading customer details...</p>
        : current.error ? <p role="alert" className="data-error">{current.error}</p> : data && <>
          <div className="leasing-profile"><div><h3>{data.detail.subject.display_name}</h3>
            <span className={`state-label ${data.detail.journey.state.toLowerCase()}`} data-testid="leasing-current-state">{label(data.detail.journey.state)}</span></div>
            <dl><div><dt>Maximum monthly rent</dt><dd>{rent(data.detail.subject.budget_cents!)}</dd></div>
              <div><dt>Required bedrooms</dt><dd>{data.detail.subject.required_bedrooms}</dd></div>
              <div><dt>Needs a pet-friendly home</dt><dd>{data.detail.subject.pets_required ? "Yes" : "No"}</dd></div>
              <div><dt>Location</dt><dd>Current property only</dd></div></dl></div>
          <details className="offer-preparation" open={["NEW", "ACTIVE", "AT_RISK"].includes(data.detail.journey.state)}><summary>{terminal ? "View earlier apartment matches" : "Prepare an offer"}</summary>
          <form className="leasing-rejection" onSubmit={(event) => {
            event.preventDefault(); void execute({ path: "/api/v1/events", body: { event_id: crypto.randomUUID(),
              customer: { kind: "PROSPECT", id: data.detail.subject.id }, workflow: "LEASING", journey_id: id, message } });
          }}><label htmlFor={`leasing-message-${id}`}>Customer concern</label>
            <p className="leasing-muted">Describe why the current apartment does not meet their needs. Creating an offer saves this message and an available match.</p>
            <textarea id={`leasing-message-${id}`} value={message} onChange={(event) => setMessage(event.target.value)}
              rows={3} maxLength={4000} required disabled={terminal || busy || !!pending} />
            <Button type="submit" disabled={terminal || busy || !!pending || !message.trim()}>
              {busy ? "Saving offer..." : "Create an offer"}</Button>
            {terminal && <p className="leasing-muted">This case is complete. Choose another customer to create an offer.</p>}
          </form>
          <section className="leasing-block leasing-matches" aria-label="Matching apartments"><h3><Building2 size={16} aria-hidden="true" /> Matching apartments <span className="workflow-count">{data.context.alternatives.items.length}</span></h3>
            {!data.context.alternatives.items.length && <p>No available apartment meets this customer&apos;s saved needs.</p>}
            <div className="leasing-alternatives">{data.context.alternatives.items.map((candidate) => <article key={candidate.apartment.id}>
              <div><h4>Apartment {candidate.apartment.unit_label}</h4><strong>{rent(candidate.apartment.monthly_rent_cents)} / month</strong></div>
              <p>{candidate.rationale.map(readableRationale).join(" ")}</p>
              <Button variant="outline" disabled={busy || !!pending || data.detail.journey.state !== "AT_RISK"}
                onClick={() => void execute({ path: `/api/v1/journeys/${id}/offers`, body: { event_id: crypto.randomUUID(),
                  apartment_id: candidate.apartment.id, expected_journey_version: data.detail.journey.version } })}>
                Create offer for apartment {candidate.apartment.unit_label}</Button>
            </article>)}</div>
            {data.context.alternatives.has_more && <p className="leasing-muted">Showing the first 20 matching apartments.</p>}
            <details><summary>Why other apartments did not match</summary><ul>{Object.entries(data.context.alternatives.exclusions).map(([reason, count]) =>
              <li key={reason}>{label(reason)}: {count}</li>)}</ul></details>
          </section></details>
          <LeasingOffers offers={data.offers.items} busy={busy || !!pending} terminal={terminal} onCommand={command} />
          {data.detail.journey.state === "RECOVERED" && <div className="workflow-completion" role="status"><CheckCheck size={20} aria-hidden="true" /><div><strong>Offer accepted</strong><p>The customer&apos;s acceptance has been saved.</p></div></div>}
          {data.offers.has_more && <p className="leasing-muted">Showing the first 100 offers.</p>}
          <LeasingTimeline history={data.history} offset={offset} onPage={setOffset} />
          <details><summary>Technical details</summary><ContextGraph context={data.context} /><LeasingEvidence history={data.history} /></details>
        </>}
    </div>
  </section>;
}
