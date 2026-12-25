"use client";

import { useId, useState, type CSSProperties } from "react";
import { rent } from "@/lib/format";
import { budgetFit, budgetRange, needs } from "@/lib/leads";
import type { Prospect } from "@/lib/leasing-types";
import type { ApartmentRecord } from "@/lib/records";
import "./leasing.css";

/** What the customer said and can pay. Moving the slider only shows what another budget would mean. It never saves one. */
export function LeasingBudget({ customer, words, property, home, homes }: { customer: Prospect; words?: string; property: string; home?: ApartmentRecord; homes: ApartmentRecord[] }) {
  const saved = customer.budget_cents, id = useId();
  // In dollars, like the slider. Until it is moved the saved budget is shown, also one between two steps.
  const [moved, setMoved] = useState<number>();
  const budget = moved === undefined ? saved : moved * 100, fit = home && budgetFit(budget, home), range = home && budgetRange(home, saved, homes);
  return <section className="budget-fit" aria-label="Budget fit">
    {words && <blockquote className="lead-quote"><p>{words}</p></blockquote>}
    <div>{home ? <label className="budget-name" htmlFor={id}>Monthly budget</label> : <span className="budget-name">Monthly budget</span>}
      <div className="budget-now"><strong>{rent(budget)}</strong>{fit && <span>{fit}</span>}</div></div>
    {home && range && <div className="budget-slide" style={{ "--at": (home.monthly_rent_cents / 100 - range.min) / (range.max - range.min) } as CSSProperties}>
      <span aria-hidden="true">{home.unit_label} rents at {rent(home.monthly_rent_cents)}</span>
      <input id={id} type="range" {...range} step={25} value={budget / 100} aria-valuetext={`${rent(budget)}. ${fit}`} onChange={(event) => setMoved(Number(event.target.value))} /></div>}
    <p>{home ? "Drag to see what happens if their budget moves. " : ""}The saved budget is {rent(saved)}.</p>
    <ul className="lead-needs" aria-label="What they need">{needs(customer, property).map((need) => <li key={need}>{need}</li>)}</ul>
  </section>;
}
