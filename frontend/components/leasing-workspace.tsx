"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { LeasingCase } from "@/components/leasing-case";
import { LeasingCustomers } from "@/components/leasing-customers";
import { LeasingProspects } from "@/components/leasing-prospects";
import { Toast } from "@/components/ui/toast";
import { TryAgain } from "@/components/ui/try-again";
import { useDetailFocus } from "@/components/ui/use-detail-focus";
import { useKeptFocus } from "@/components/ui/use-kept-focus";
import { useMessage } from "@/components/ui/use-message";
import { useReturn } from "@/components/ui/use-return";
import { whatToDo } from "@/lib/api";
import { loadLeasingOverview } from "@/lib/leasing-api";
import type { LeasingOverview } from "@/lib/leasing-types";
import { justRanOut, leadStatus, openOffer, people, type Person } from "@/lib/leads";
import { rememberCase } from "@/lib/utils";
import "./leasing.css";

/** When the next open offer runs out. */
const nextEnd = ({ leads }: LeasingOverview) =>
  Math.min(...[...leads.values()].flatMap(({ offers }) => { const open = openOffer(offers); return open ? [Date.parse(open.expires_at)] : []; }));

/** A case that was linked to and is not among the first 100. Its own details have the name. */
const unlisted = (id: string): Person => ({ id, name: "Customer", state: "", status: leadStatus(""), latest: "" });

/** Everyone who is looking for a home. The address can name the case to open first. */
export function LeasingWorkspace() {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{ revision: number; data?: LeasingOverview; error?: string }>();
  // Everyone keeps their place while someone is working here. New customers come after the others.
  const [order, setOrder] = useState<string[]>([]);
  const asked = useSearchParams().get("case") ?? undefined, [picked, setPicked] = useState(asked);
  const [search, setSearch] = useState("");
  const { message, tell } = useMessage();
  const list = useRef<HTMLElement>(null), shown = useRef<LeasingOverview>(undefined);
  useEffect(() => {
    const controller = new AbortController();
    loadLeasingOverview(controller.signal).then((data) => {
      if (controller.signal.aborted) return;
      const over = justRanOut(shown.current, data);
      shown.current = data;
      if (over.length) tell({ text: `Offer ran out: ${over.join(", ")}` });
      setState({ revision, data });
      setOrder((before) => [...new Set([...before, ...people(data).map(({ id }) => id)])]);
    }).catch(() => {
      if (!controller.signal.aborted) setState((previous) => ({ revision, data: previous?.data, error: `Customer cases could not be loaded. ${whatToDo()}` }));
    });
    return () => controller.abort();
  }, [revision, tell]);

  const current = state?.revision === revision ? state : undefined, data = state?.data;
  const reload = useCallback(() => setRevision((value) => value + 1), []);
  useReturn(reload);
  // An offer that runs out while the page is open changes what can be done, so the records are read again at that moment.
  useEffect(() => {
    if (!state?.data || state.error) return;
    const left = nextEnd(state.data) - Date.now();
    if (left === Infinity) return;
    // The clock here can be ahead of the one that decides. An end that has just passed is then asked about again a little later.
    const timer = setTimeout(reload, left > 0 ? left + 1000 : 15000);
    return () => clearTimeout(timer);
  }, [state, reload]);

  // The cards come first. Waiting for them means the details no longer move once the keyboard is there.
  const { ref: panel, focus: showPanel } = useDetailFocus(data && picked);
  const { handlers, keep, back } = useKeptFocus(".lead, .color-block[tabindex]", panel);
  const found = new Map(data && people(data).map((person) => [person.id, person])), everyone = order.flatMap((id) => found.get(id) ?? []);
  const person = picked ? found.get(picked) ?? unlisted(picked) : everyone[0];
  function choose(id: string) {
    if (id === picked) return showPanel();
    setPicked(id);
    rememberCase(id);
  }
  const customers = data && <LeasingCustomers ref={list} people={everyone} more={data.journeys.has_more} selected={person?.id} search={search} busy={!current}
    onSearch={setSearch} onChoose={choose} onRefresh={reload} />;

  return <section className="leasing" aria-label="Leasing workspace" {...handlers}>
    {current?.error && <div className="data-error" role="alert"><p>{current.error}</p><TryAgain onPress={reload} /></div>}
    {!data && !current && <p className="data-loading" aria-live="polite">Loading customers…</p>}
    {data && person ? <>
      <LeasingProspects people={everyone} selected={person.id} onChoose={choose} onFind={() => list.current?.querySelector("input")?.focus()} />
      <LeasingCase key={person.id} person={person} revision={revision} panel={panel} onChange={reload} onTell={tell} onShown={keep}>{customers}</LeasingCase></> : customers}
    <Toast {...message} onClose={() => { tell(); back(); }} />
  </section>;
}
