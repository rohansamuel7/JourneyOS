"use client";

import { useRef, useState, type Ref } from "react";
import { ChevronDown, TriangleAlert } from "lucide-react";
import { CustomerActivity } from "@/components/customer-activity";
import { HealthPanel } from "@/components/health-panel";
import { JourneyHistory } from "@/components/journey-history";
import { RecentDecisions } from "@/components/operations-pulse";
import { RecordTables, recordTabs, type RecordTab } from "@/components/record-tables";
import { ViewFilter } from "@/components/ui/fields";
import { useDetailFocus } from "@/components/ui/use-detail-focus";
import type { Filters } from "@/lib/dashboard-api";
import type { JourneyRecord, Page } from "@/lib/records";
import { oldRecords, type Loaded } from "@/lib/today-api";
import "./dashboard.css";

/** `filters` are the ones that were chosen last. The records that were read with them may still be on their way, or could not be read, and then these are `old`. `listed` are the cases in the table. */
type Shown = { loaded: Loaded; old: boolean; listed: Page<JourneyRecord>; filters: Filters; busy: boolean; tab: RecordTab; onTab: (tab: RecordTab) => void; onReload: (changes: Partial<Filters>) => void };

/** The tables, what happened lately, and the connection. */
function Records({ loaded, old, listed, filters, busy, tab, onTab, onReload }: Shown) {
  // A history closes once the table shows other cases. When the same ones are only read again, so is the history.
  const { revision, ...chosen } = filters, table = Object.values(chosen).join();
  const [selected, setSelected] = useState<{ id: string; table: string }>();
  const journey = selected?.table === table ? selected.id : undefined;
  const opener = useRef<HTMLElement>(null), { ref: historyRef, focus: focusHistory } = useDetailFocus(journey);

  function openHistory(id: string, name: HTMLElement) {
    opener.current = name;
    setSelected({ id, table });
    if (id === journey) focusHistory();
  }
  function closeHistory() {
    setSelected(undefined);
    opener.current?.focus();
  }

  return <>
    {/* The same words stand at the top of the page, where they are read out. Down here nobody would see them. */}
    {old && <div className="notice" data-tone="warning"><TriangleAlert size={20} aria-hidden="true" /><p>{oldRecords}</p></div>}
    <div className="records-tools"><div className="segments" role="group" aria-label="Record type">{recordTabs.map((value) =>
      <button key={value} type="button" aria-pressed={tab === value} onClick={() => onTab(value)}>{value}</button>)}</div>
      {tab === "Customer cases" && <ViewFilter label="Case type" value={filters.workflow}
        onChange={(event) => onReload({ workflow: event.target.value, offset: 0 })}>
        <option value="">All case types</option><option value="LEASING">Leasing</option><option value="MAINTENANCE">Maintenance</option></ViewFilter>}
    </div>
    <div><RecordTables data={loaded.data} at={loaded.at} journeys={listed} tab={tab} busy={busy} selected={journey} onJourney={openHistory} onPage={(offset) => onReload({ offset })} /></div>
    {journey && <div ref={historyRef} tabIndex={-1} className="scroll-mt-4" role="group" aria-label="Selected case history">
      <JourneyHistory key={journey} id={journey} revision={revision} onClose={closeHistory} /></div>}
    <div className="columns"><RecentDecisions loaded={loaded} /><CustomerActivity loaded={loaded} /></div>
    <HealthPanel />
  </>;
}

const some = (count: number, one: string, many: string) => `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;

/** Every record, closed until someone wants it. The records come with the page. Recent activity and service health are only read while it is open. */
export function AllRecords({ ref, open, onOpen, ...shown }: Shown & { ref: Ref<HTMLElement>; open: boolean; onOpen: (open: boolean) => void }) {
  const { apartments, prospects, residents, workOrders, cases } = shown.loaded.data;
  return <section ref={ref} tabIndex={-1} className="all-records" aria-labelledby="records-heading">
    <div className="records-head">
      <h2 id="records-heading"><button type="button" aria-expanded={open} aria-controls={open ? "all-records" : undefined} onClick={() => onOpen(!open)}>All records</button></h2>
      <p>{[some(apartments.total, "apartment", "apartments"), some(prospects.total + residents.total, "person", "people"),
        some(workOrders.total, "work order", "work orders"), some(cases.total, "customer case", "customer cases")].join(", ")}</p>
      <ChevronDown aria-hidden="true" /></div>
    {open && <div id="all-records" className="records-body light-table rise"><Records {...shown} /></div>}
  </section>;
}
