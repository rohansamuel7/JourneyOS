"use client";

import { useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ActionButton } from "@/components/ui/action-button";
import type { LeasingCommand } from "@/lib/leasing-types";

export type Decision = Exclude<LeasingCommand, "EXPIRE_OFFER">;
const decisions = ["ACCEPT_OFFER", "REJECT_OFFER"] as const;
const words = { ACCEPT_OFFER: { said: "They accepted", did: "accept", then: "Nobody else can accept this apartment after that. It does not sign a lease." },
  REJECT_OFFER: { said: "They declined", did: "decline", then: "They are only offered this apartment again if its rent drops or their needs change." } };

/**
 * The two answers to an open offer. Each one is confirmed first, because a saved decision cannot be taken back. `offer`
 * says what it is about, such as "apartment 102 at $1,700 a month".
 */
export function LeasingAnswer({ customer, offer, blocked, saving, onDecide }: {
  customer: string; offer: string; blocked: boolean; saving: boolean; onDecide: (decision: Decision) => void;
}) {
  const [asked, setAsked] = useState<Decision>(), [last, setLast] = useState<Decision>(), id = useId();
  const question = useRef<HTMLDivElement>(null), buttons = useRef<HTMLDivElement>(null);
  function ask(decision: Decision) {
    flushSync(() => { setAsked(decision); setLast(decision); });
    question.current?.focus();
  }
  /** Back to the two answers, with the keyboard on the one that was pressed. */
  function close(decision: Decision) {
    flushSync(() => setAsked(undefined));
    buttons.current?.querySelectorAll("button")[decisions.indexOf(decision)].focus();
  }
  if (!asked) return <div className="lead-actions rise" ref={buttons}>{decisions.map((decision, index) =>
    <ActionButton key={decision} variant={index ? "outline" : "default"} blocked={blocked} onPress={() => ask(decision)}>
      {saving && decision === last ? "Saving…" : words[decision].said}</ActionButton>)}</div>;
  return <div className="lead-question rise" ref={question} tabIndex={-1} role="group" aria-labelledby={`${id}-question`} aria-describedby={`${id}-note`}
    onKeyDown={(event) => { if (event.key === "Escape") close(asked); }}>
    <p id={`${id}-question`}><strong>Did {customer} {words[asked].did} {offer}?</strong></p>
    <p id={`${id}-note`}>This saves their decision and cannot be undone. {words[asked].then}</p>
    <div className="lead-actions"><ActionButton blocked={blocked} onPress={() => { close(asked); onDecide(asked); }}>Yes, {words[asked].said.toLowerCase()}</ActionButton>
      <ActionButton variant="outline" onPress={() => close(asked)}>Go back</ActionButton></div>
  </div>;
}
