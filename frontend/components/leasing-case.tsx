"use client";

import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { ContextGraph } from "@/components/context-graph";
import { LeasingConcern } from "@/components/leasing-concern";
import { LeasingEvidence } from "@/components/leasing-evidence";
import { LeasingHistoryBlock } from "@/components/leasing-history";
import { LeasingMatches } from "@/components/leasing-matches";
import { LeasingOffers } from "@/components/leasing-offers";
import { LeasingPanel, LeasingPanelLoading } from "@/components/leasing-panel";
import { ActionOutcome, unclear } from "@/components/ui/action-outcome";
import { Button } from "@/components/ui/button";
import { caseLink, type ShortMessage } from "@/components/ui/use-message";
import { useStep } from "@/components/ui/use-step";
import { createOffer, loadLeasingBundle, mutateLeasing } from "@/lib/leasing-api";
import { messageRequest, newOfferRequests, offerRequest } from "@/lib/leasing-requests";
import type { LeasingBundle, MutationResult, NewOffer, PendingMutation } from "@/lib/leasing-types";
import { canOffer, type Person } from "@/lib/leads";
import "./leasing.css";

/** Where a step was started. What came of it is shown in the same place. */
type Place = "panel" | "concern" | "matches" | "offers";
/** `told` is the short message once the step is saved, and `words` are what someone wrote for it. */
type Operation = (PendingMutation | NewOffer) & { told: string; words?: string };

/**
 * One customer: the panel at the top, and below it everything that is saved about their search. A new `revision` reads the
 * records again, and `onChange` asks for one. `onShown` runs after every change on screen. `children` is the list of all
 * customers, which shares the first row.
 */
export function LeasingCase({ person, revision, panel, children, onChange, onTell, onShown }: {
  person: Person; revision: number; panel: Ref<HTMLDivElement>; children: ReactNode; onChange: () => void; onTell: (message?: ShortMessage) => void; onShown: () => void;
}) {
  const { id } = person, [offset, setOffset] = useState(0), key = `${revision}:${offset}`;
  const [state, setState] = useState<{ key: string; data?: LeasingBundle; failed?: boolean }>();
  // `home` is the one a new offer was asked for, so that a failed try can be repeated for it.
  const [last, setLast] = useState<{ place: Place; home?: string }>();
  const concern = useRef<HTMLTextAreaElement>(null);
  useEffect(onShown);
  useEffect(() => {
    const controller = new AbortController();
    loadLeasingBundle(id, controller.signal, offset).then((data) => { if (!controller.signal.aborted) setState({ key, data }); })
      .catch(() => { if (!controller.signal.aborted) setState((before) => ({ key, data: before?.data, failed: true })); });
    return () => controller.abort();
  }, [id, key, offset]);

  // The details stay until newer ones arrive, so the page does not jump, and what was typed in them is not lost. Until then nothing can be saved from them.
  const data = state?.data, loading = state?.key !== key, failed = !loading && !!state?.failed, old = loading || failed, name = data?.detail.subject.display_name ?? person.name;
  const action = useStep<Operation, MutationResult>({ look: "Open their case", onChange, onClosed: (text) => onTell({ text: `${name}: ${text}`, go: caseLink(id) }),
    send: (operation) => "create" in operation ? createOffer(operation) : mutateLeasing(operation),
    onSaved: (saved, { told }) => { if (!unclear(saved)) onTell({ text: `${told}: ${name}` }); setOffset(0); } });

  function run(place: Place, operation: Operation, home?: string) {
    setLast({ place, home });
    // The message about the step before says nothing about this one.
    onTell();
    void action.execute(operation);
  }
  const prepare = (place: Place, home: string) => { if (data && !old) run(place, { told: "Offer created", ...newOfferRequests(data, home) }, home); };
  // A refused offer can be tried again as a new request, made from the newest records, unless these show that no offer is needed any more.
  // One that may have been saved is only checked.
  const place = last?.place, home = last?.home, needed = !!data && canOffer(data.detail.journey.state, data.offers.items);
  const again = place && home && needed && action.error && !action.blocked ? () => prepare(place, home) : undefined;
  const answer = <ActionOutcome result={action.result && unclear(action.result) ? action.result : undefined} error={action.error}
    retryName={action.retry ? "Retry same request" : "Try again"} blocked={!action.retry && old} onRetry={action.retry ?? again} />;
  /** For each part of the page: what came of the last step, if it was started there, and whether it is being saved. */
  const part = (name: Place) => ({ outcome: place === name && answer, saving: place === name && action.busy, blocked: action.blocked || old });

  return <>
    <div ref={panel} tabIndex={-1} role="group" aria-label="Selected customer details" className="lead" aria-busy={!!data && loading}>
      {/* The card above has the name. A case that was linked to can be missing among the cards, and then its name is shown here. */}
      <h2 className={person.state ? "sr-only" : "lead-name"}>{name}</h2>
      {failed && <div className="lead-failed data-error" role="alert"><p>{data ? "The newest details could not be loaded, so nothing can be saved here for now." : "Customer details could not be loaded."}{" "}
        Check that the application is running, then try again.</p><Button variant="outline" onClick={onChange}>Try again</Button></div>}
      {data ? <LeasingPanel customer={name} data={data} {...part("panel")} onPrepare={(home) => prepare("panel", home)}
        onDecide={(offer, type) => run("panel", { told: type === "ACCEPT_OFFER" ? "Acceptance recorded" : "Decline recorded", ...offerRequest(data.detail, offer, type) })}
        onConcern={() => { concern.current?.focus({ preventScroll: true }); concern.current?.scrollIntoView({ block: "center" }); }} />
        : loading && <LeasingPanelLoading view={person.view} />}</div>
    <div className="lead-records">
      <div className="lead-row">{children}{data ? <LeasingConcern data={data} field={concern} {...part("concern")}
        onSave={(words) => run("concern", { told: "Offer created", words, ...messageRequest(data.detail, words) })} />
        : loading && <div className="color-block lead-slim" data-color="yellow" />}</div>
      {data && <>
        <div className="lead-row"><LeasingMatches data={data} {...part("matches")} onOffer={(home) => prepare("matches", home)} />
          <LeasingOffers data={data} {...part("offers")} onExpire={(offer) => run("offers", { told: "Old offer marked expired", ...offerRequest(data.detail, offer, "EXPIRE_OFFER") })} /></div>
        <LeasingHistoryBlock history={data.history} offset={offset} busy={loading} onPage={setOffset} />
        <details key={state?.key} className="lead-technical"><summary>Technical details</summary><ContextGraph context={data.context} /><LeasingEvidence history={data.history} /></details></>}
    </div>
  </>;
}
