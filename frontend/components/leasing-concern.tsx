"use client";

import { useId, useState, type ReactNode, type Ref } from "react";
import { ActionButton } from "@/components/ui/action-button";
import { ended, openOffer } from "@/lib/leads";
import type { LeasingBundle } from "@/lib/leasing-types";
import "./leasing.css";

const example = "The apartment is too expensive. Do you have an alternative within my saved budget?";

/** What the customer said about a home. Saving it also creates an offer for the best match, in place of one that is still open. */
export function LeasingConcern({ data: { detail: { journey }, offers }, field, blocked, saving, outcome, onSave }: {
  data: LeasingBundle; field: Ref<HTMLTextAreaElement>; blocked: boolean; saving: boolean; outcome: ReactNode; onSave: (message: string) => void;
}) {
  const [message, setMessage] = useState(example), id = useId(), over = ended(journey.state);
  return <form className="color-block lead-slim leasing-rejection" data-color="yellow" tabIndex={-1} onSubmit={(event) => { event.preventDefault(); onSave(message); }}>
    <h2><label htmlFor={id}>Customer concern</label></h2>
    <p id={`${id}-hint`}>Describe why the current apartment does not meet their needs. Creating an offer saves this message and an available match.</p>
    <textarea ref={field} id={id} rows={3} maxLength={4000} required value={over ? "" : message} disabled={over} aria-describedby={`${id}-hint`} onChange={(event) => setMessage(event.target.value)} />
    {message === example && !over && <p>This is an example. Change it to what they said.</p>}
    {outcome}
    <ActionButton type="submit" blocked={blocked || over || !message.trim()}>{saving ? "Saving offer..." : "Create an offer"}</ActionButton>
    <p>{over ? "This case is complete. Choose another customer to create an offer."
      : `${openOffer(offers.items) ? "The new offer replaces the open one. " : ""}Offers expire in 15 minutes and do not reserve apartments.`}</p>
  </form>;
}
