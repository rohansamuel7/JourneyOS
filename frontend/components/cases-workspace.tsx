"use client";

import { useEffect, useRef, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { CaseBoard } from "@/components/case-board";
import { JourneyExplorer } from "@/components/journey-explorer";
import { SearchField } from "@/components/ui/fields";
import { PageHeader } from "@/components/ui/page-header";
import { TryAgain } from "@/components/ui/try-again";
import { useReturn } from "@/components/ui/use-return";
import { loadCases, type CaseItem, type CaseList } from "@/lib/case-list";
import { partOfReports } from "@/lib/emergency";
import { label } from "@/lib/format";
import type { Kind } from "@/lib/today";
import "./cases.css";

const kinds: [Kind | undefined, string][] = [[undefined, "All"], ["MAINTENANCE", "Maintenance"], ["LEASING", "Leasing"]];
const emergencies = (cases: CaseItem[]) => cases.filter(({ urgency }) => urgency === "EMERGENCY").length;

/** Every case: in three columns by where it stands, and below them in a table. */
export function CasesWorkspace() {
  const [revision, setRevision] = useState(0), [state, setState] = useState<{ revision: number; data?: CaseList; failed?: boolean }>();
  // The first case is open from the start. Null means that someone closed it.
  const [opened, setOpened] = useState<string | null>(), [search, setSearch] = useState(""), [kind, setKind] = useState<Kind>();
  const everyone = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    loadCases(controller.signal).then((data) => {
      if (controller.signal.aborted) return;
      setState({ revision, data });
      setOpened((current) => current === undefined ? data.cases[0]?.id : current);
    }).catch(() => { if (!controller.signal.aborted) setState((before) => ({ revision, data: before?.data, failed: true })); });
    return () => controller.abort();
  }, [revision]);

  const busy = state?.revision !== revision, data = state?.data, failed = !busy && state?.failed, wanted = search.trim().toLowerCase(), filtered = !!wanted || !!kind;
  const matches = (item: CaseItem) => (!kind || item.kind === kind) && [item.who, item.status.text, item.issue, item.repair, label(item.kind), item.urgency && label(item.urgency)].join(" ").toLowerCase().includes(wanted);
  const cases = data?.cases.filter(matches) ?? [], hidden = emergencies(data?.cases ?? []) - emergencies(cases), reload = () => setRevision((value) => value + 1);
  useReturn(reload);
  return <>
    <PageHeader title="Everyone, and where they stand.">
      <SearchField label="Search customers or status" placeholder="Search customers or status" value={search} onChange={setSearch} />
      <div className="segments" role="group" aria-label="Show">{kinds.map(([value, name]) =>
        <button key={name} ref={value ? undefined : everyone} type="button" aria-pressed={kind === value} onClick={() => setKind(value)}>{name}</button>)}</div>
    </PageHeader>
    <div className="case-board" aria-busy={!!data && busy}>
      {failed && <div className="data-error" role="alert"><p>{data ? "The newest cases could not be loaded. These are the ones from before." : "The cases could not be loaded. Check that the application is running, then try again."}</p>
        <TryAgain onPress={reload} /></div>}
      {data?.cut && <div className="notice" data-tone="warning" role="alert"><TriangleAlert size={20} aria-hidden="true" /><p>{partOfReports}</p></div>}
      {hidden > 0 && <div className="notice" data-tone="danger" role="status"><TriangleAlert size={20} aria-hidden="true" /><p>{hidden === 1 ? "An open emergency is" : `${hidden} open emergencies are`} not in these columns.{" "}
        {/* It goes away with the note, and the keyboard goes to the filter it has changed. */}
        <button type="button" className="text-link" onClick={() => { setSearch(""); setKind(undefined); everyone.current?.focus(); }}>Show everyone</button></p></div>}
      {data ? <CaseBoard cases={cases} opened={opened ?? undefined} revision={revision} more={data.more} filtered={filtered} onOpen={(id) => setOpened(id ?? null)} />
        : busy && <p className="data-loading" role="status">Loading everyone…</p>}
      {data?.more && <p>Only the first 1,000 cases are in these columns. The table below has every case.</p>}
      <p className="sr-only" aria-live="polite">{data && filtered && `${cases.length} of ${data.cases.length} cases match`}</p>
    </div>
    {/* Loaded with the columns but shown after them. Otherwise it would move away from under the mouse. */}
    <JourneyExplorer hidden={!state} revision={revision} onRefresh={reload} />
  </>;
}
