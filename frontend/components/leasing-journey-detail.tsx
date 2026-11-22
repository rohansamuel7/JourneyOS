"use client";

import { useEffect, useRef, useState } from "react";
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
      if (!controller.signal.aborted) setState({ key, error: "Journey details could not be loaded. Refresh to try again." });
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
    <div className="records-heading"><h2>Journey details</h2>
      <Button variant="outline" disabled={busy} onClick={() => setRevision((value) => value + 1)}>Refresh journey</Button></div>
    <div className="leasing-detail-body">
      {result && <div className="leasing-result" aria-live="polite"><strong>{label(result.outcome)}</strong><p>{result.reply}</p>
        {(result.needs_review || result.partial_effects) && <p>Review the persisted result before continuing.</p>}</div>}
      {error && <p role="alert" className="data-error">{error}</p>}
      {pending && !busy && <div className="leasing-actions"><Button onClick={() => void execute(pending)}>Retry same request</Button>
        <p className="leasing-muted">The same event ID is retained. Inspect saved state before starting a different action.</p></div>}
      {!current ? <p className="data-loading" aria-live="polite">Loading context, offers, and history...</p>
        : current.error ? <p role="alert" className="data-error">{current.error}</p> : data && <>
          <div className="leasing-profile"><div><p className="eyebrow">SYNTHETIC PROSPECT</p><h3>{data.detail.subject.display_name}</h3>
            <span className={`state-label ${data.detail.journey.state.toLowerCase()}`} data-testid="leasing-current-state">{label(data.detail.journey.state)}</span></div>
            <dl><div><dt>Maximum monthly rent</dt><dd>{rent(data.detail.subject.budget_cents!)}</dd></div>
              <div><dt>Required bedrooms</dt><dd>{data.detail.subject.required_bedrooms}</dd></div>
              <div><dt>Pets required</dt><dd>{data.detail.subject.pets_required ? "Yes" : "No"}</dd></div>
              <div><dt>Property preference</dt><dd>Same saved property</dd></div></dl></div>
          <form className="leasing-rejection" onSubmit={(event) => {
            event.preventDefault(); void execute({ path: "/api/v1/events", body: { event_id: crypto.randomUUID(),
              customer: { kind: "PROSPECT", id: data.detail.subject.id }, workflow: "LEASING", journey_id: id, message } });
          }}><label htmlFor={`leasing-message-${id}`}>Prospect rejection message</label>
            <textarea id={`leasing-message-${id}`} value={message} onChange={(event) => setMessage(event.target.value)}
              rows={3} maxLength={4000} required disabled={terminal || busy || !!pending} />
            <p className="leasing-muted">Matching uses saved budget, bedroom and pet requirements. Message text cannot change them or accept an offer.</p>
            <Button type="submit" disabled={terminal || busy || !!pending || !message.trim()}>
              {busy ? "Saving leasing action..." : "Submit rejection and generate offer"}</Button>
            {terminal && <p className="leasing-muted">This journey is complete. Select another active synthetic journey to run the scenario.</p>}
          </form>
          <section className="leasing-block" aria-label="Eligible apartment alternatives"><h3>Eligible alternatives</h3>
            <p className="leasing-muted">Same property and saved requirements; ranked by monthly rent, then apartment ID. Listed rent excludes other costs.</p>
            {!data.context.alternatives.items.length && <p>No eligible alternative is currently available. No offer will be invented.</p>}
            <div className="leasing-alternatives">{data.context.alternatives.items.map((candidate) => <article key={candidate.apartment.id}>
              <div><h4>Apartment {candidate.apartment.unit_label}</h4><strong>{rent(candidate.apartment.monthly_rent_cents)} / month</strong></div>
              <p>{candidate.rationale.join(" ")}</p>
              <Button variant="outline" disabled={busy || !!pending || data.detail.journey.state !== "AT_RISK"}
                onClick={() => void execute({ path: `/api/v1/journeys/${id}/offers`, body: { event_id: crypto.randomUUID(),
                  apartment_id: candidate.apartment.id, expected_journey_version: data.detail.journey.version } })}>
                Create offer for apartment {candidate.apartment.unit_label}</Button>
            </article>)}</div>
            {data.context.alternatives.has_more && <p className="leasing-muted">More eligible inventory exists; this view is limited to 20 candidates.</p>}
            <details><summary>Matching exclusions</summary><ul>{Object.entries(data.context.alternatives.exclusions).map(([reason, count]) =>
              <li key={reason}>{label(reason)}: {count}</li>)}</ul></details>
          </section>
          <LeasingOffers offers={data.offers.items} busy={busy || !!pending} terminal={terminal} onCommand={command} />
          {data.offers.has_more && <p className="leasing-muted">Showing 100 offers; older pages remain available through the API.</p>}
          <ContextGraph context={data.context} />
          <LeasingEvidence history={data.history} />
          <LeasingTimeline history={data.history} offset={offset} onPage={setOffset} />
        </>}
    </div>
  </section>;
}
