"use client";

import { useEffect, useRef, type Ref } from "react";
import { SearchField } from "@/components/ui/fields";
import { RefreshButton } from "@/components/ui/refresh-button";
import { StatusLabel } from "@/components/ui/status-label";
import type { Person } from "@/lib/leads";
import "./leasing.css";

/** Everyone, with a search. `more` means that not every case was read, and `busy` that newer records are on their way. */
export function LeasingCustomers({ ref, people, more, selected, search, busy, onSearch, onChoose, onRefresh }: {
  ref: Ref<HTMLElement>; people: Person[]; more: boolean; selected?: string; search: string; busy: boolean;
  onSearch: (search: string) => void; onChoose: (id: string) => void; onRefresh: () => void;
}) {
  const list = useRef<HTMLDivElement>(null), wanted = search.trim().toLowerCase();
  const shown = people.filter(({ name, status }) => `${name} ${status.text}`.toLowerCase().includes(wanted));
  // A long list scrolls inside its block. The chosen customer is brought into view there, without moving the page.
  useEffect(() => {
    const box = list.current, row = box?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (box && row) box.scrollTop = row.offsetTop - (box.clientHeight - row.offsetHeight) / 2;
  }, [selected]);
  return <section ref={ref} className="color-block lead-wide" data-color="sky" aria-label="All customers" aria-busy={busy}>
    <h2>All customers <span className="count">{people.length}</span></h2>
    <div className="toolbar"><SearchField label="Search leasing customers" placeholder="Search customers" value={search} onChange={onSearch} />
      <RefreshButton records="customers" compact className="px-3" onClick={onRefresh} /></div>
    {shown.length ? <div className="customer-list" ref={list}>{shown.map(({ id, name, state, status, latest }) =>
      <button key={id} type="button" className="block-card leasing-journey" data-testid={`leasing-journey-${state}`} aria-pressed={id === selected} onClick={() => onChoose(id)}>
        <strong>{name}</strong><StatusLabel value={status.value}>{status.text}</StatusLabel><span>{latest}</span></button>)}</div>
      : <p className="block-card">{people.length ? "No customers match. Try a different name or status." : "No leasing customers are available."}</p>}
    <p className="sr-only" aria-live="polite">{wanted && `${shown.length} of ${people.length} customers match`}</p>
    {more && <p>Showing the first 100 customer cases.</p>}
  </section>;
}
