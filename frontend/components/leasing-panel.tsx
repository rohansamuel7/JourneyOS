import type { ReactNode } from "react";
import { LeasingAnswer, type Decision } from "@/components/leasing-answer";
import { LeasingBudget } from "@/components/leasing-budget";
import { LeasingHome } from "@/components/leasing-home";
import { ActionButton } from "@/components/ui/action-button";
import { When } from "@/components/ui/when";
import { rent } from "@/lib/format";
import { canOffer, homesIn, homeToShow, leadView, openOffer, propertyIn, type LeadView, type ShownHome } from "@/lib/leads";
import type { LeasingBundle, LeasingOffer } from "@/lib/leasing-types";
import "./leasing.css";

const Key = () => <svg width="220" height="220" viewBox="0 0 220 220" aria-hidden="true"><circle cx="110" cy="110" r="104" fill="var(--yellow)" />
  <g fill="none" stroke="var(--block-text)" strokeWidth="16"><circle cx="82" cy="126" r="34" /><path d="m107 102 58-58M142 66l22 22M124 85l15 15" strokeLinecap="round" /></g></svg>;

/** A search that has ended, with the offer it ended with, if any. */
function Finished({ customer, offers, view, outcome }: { customer: string; offers: LeasingOffer[]; view: LeadView; outcome: ReactNode }) {
  const accepted = offers.find((offer) => offer.accepted_at)?.accepted_at, yes = view === "ACCEPTED";
  return <section className="lead-panel rise" data-view={view} aria-label="Offer">
    <div><h3>{yes ? "They said yes." : "Their search ended."}</h3>
      <p>{yes ? <>{customer} accepted their offer{accepted && <> on <When at={accepted} /></>}.</> : "No more offers can be made in this case."}</p>{outcome}</div>
    {yes && <Key />}</section>;
}

/** What to tell about an offer that nobody has answered yet. The home and its property are named here, because this version has no card for them. */
function waiting(last: LeasingOffer, home: (id: string) => string, shown?: ShownHome): ReactNode {
  if (last.effective_status === "OFFERED") return `Their offer for ${home(last.apartment_id)} is ready and waiting. What did they decide?`;
  const now = !shown?.fits ? "No available home fits everything they saved now."
    : shown.home.id === last.apartment_id ? "The home still fits everything they saved." : `Now ${home(shown.home.id)} fits everything they saved.`;
  // It can also have ended because somebody else accepted the apartment.
  return <>Their offer for {home(last.apartment_id)} ended on <When at={last.expires_at} />. {now}</>;
}

/**
 * The top of a customer's work. Blue is about their budget, with a home beside it. Pink waits for an answer to an offer,
 * and green is for one that was accepted. `outcome` is what the last step from here did, when that needs a look.
 */
export function LeasingPanel({ customer, data, blocked, saving, outcome, onDecide, onPrepare, onConcern }: {
  customer: string; data: LeasingBundle; blocked: boolean; saving: boolean; outcome: ReactNode;
  onDecide: (offer: LeasingOffer, decision: Decision) => void; onPrepare: (home: string) => void; onConcern: () => void;
}) {
  const { detail: { journey: { state }, subject }, offers: { items: offers }, words } = data, view = leadView(state, { offers, words });
  if (view === "ACCEPTED" || view === "ENDED") return <Finished customer={customer} offers={offers} view={view} outcome={outcome} />;
  const homes = homesIn(data.context), property = propertyIn(data.context), shown = homeToShow(data), open = openOffer(offers), ready = canOffer(state, offers);
  const name = (id: string) => { const home = homes.get(id); return home ? `apartment ${home.unit_label}` : "a home"; };
  const action = open ? <LeasingAnswer key={open.id} customer={customer} offer={`${name(open.apartment_id)} at ${rent(open.quoted_rent_cents)} a month`}
    blocked={blocked} saving={saving} onDecide={(decision) => onDecide(open, decision)} />
    : !shown?.fits ? null : ready ? <ActionButton blocked={blocked} onPress={() => onPrepare(shown.home.id)}>
      {saving ? "Preparing the offer…" : offers.length ? "Prepare a new offer" : "Prepare an offer"}</ActionButton>
      : <ActionButton onPress={onConcern}>Write down their concern</ActionButton>;
  if (view === "OFFER") return <section className="lead-panel rise" data-view={view} aria-label="Offer">
    {words && <blockquote className="lead-quote"><p>{words.text}</p></blockquote>}
    <p>{waiting(offers[0], (id) => `${name(id)} at ${property}`, shown)}</p>{outcome}{action}</section>;
  return <>
    <LeasingBudget key={shown?.home.id} customer={subject} words={words?.text} property={property} home={shown?.home} homes={[...homes.values()]} />
    <LeasingHome shown={shown} ready={ready}>{outcome}{action}</LeasingHome>
  </>;
}

/** The same shapes without words, for the moment before a customer's details arrive. Nothing is said unless it takes longer. */
export function LeasingPanelLoading({ view }: { view?: LeadView }) {
  const wait = <p className="lead-wait" aria-live="polite">Loading customer details…</p>;
  return view === "BUDGET" ? <><div className="budget-fit">{wait}</div><div className="home-card" /></> : <div className="lead-panel" data-view={view}>{wait}</div>;
}
