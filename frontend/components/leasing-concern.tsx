"use client";

import { useId, type ReactNode, type Ref } from "react";
import { ActionButton } from "@/components/ui/action-button";
import { NotSaved } from "@/components/ui/action-outcome";
import { ended, openOffer } from "@/lib/leads";
import type { LeasingBundle } from "@/lib/leasing-types";
import "./leasing.css";

export const exampleConcern = "The apartment is too expensive. Do you have an alternative within my saved budget?";

/** What the customer said about a home. Saving it also creates an offer for the best match, in place of one that is still open. */
export function LeasingConcern({ data: { detail: { journey }, offers }, message, field, blocked, saving, outcome, onWrite, onSave }: {
  data: LeasingBundle; message: string; field: Ref<HTMLTextAreaElement>; blocked: boolean; saving: boolean; outcome: ReactNode; onWrite: (message: string) => void; onSave: () => void;
}) {
  const id = useId(), over = ended(journey.state), example = message === exampleConcern;
  return <form className="color-block lead-slim leasing-rejection" data-color="yellow" tabIndex={-1} onSubmit={(event) => { event.preventDefault(); onSave(); }}>
    <h2><label htmlFor={id}>Customer concern</label></h2>
    <p id={`${id}-hint`}>Describe why the current apartment does not meet their needs. Creating an offer saves this message and an available match.</p>
    <textarea ref={field} id={id} rows={3} maxLength={4000} required value={over ? "" : message} disabled={over} aria-describedby={`${id}-hint`} onChange={(event) => onWrite(event.target.value)} />
    {example && !over && <p>This is an example. Change it to what they said.</p>}
    {outcome}
    {over && !example && message.trim() && <NotSaved words={message.trim()} />}
    <ActionButton type="submit" blocked={blocked || over || !message.trim()}>{saving ? "Saving offer…" : "Create an offer"}</ActionButton>
    <p>{over ? "This case is complete. Choose another customer to create an offer."
      : `${openOffer(offers.items) ? "The new offer replaces the open one. " : ""}Offers expire in 15 minutes and do not reserve apartments.`}</p>
  </form>;
}
