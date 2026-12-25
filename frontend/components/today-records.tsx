"use client";

import { useState } from "react";
import { flushSync } from "react-dom";
import { AllRecords } from "@/components/all-records";
import { HealthPanel } from "@/components/health-panel";
import { OpenCases, type useOpenCounts } from "@/components/open-cases";
import { CasesByType } from "@/components/operations-pulse";
import type { RecordTab } from "@/components/record-tables";
import { useDetailFocus } from "@/components/ui/use-detail-focus";
import type { Filters } from "@/lib/dashboard-api";
import { casesOfKind } from "@/lib/today";
import type { Loaded } from "@/lib/today-api";
import "./dashboard.css";

/** Below the day's work: how the cases are going, and every record. `loaded` is missing until the records have been read, and stays when newer ones `failed`. */
export function TodayRecords({ loaded, failed, counts, filters, busy, onReload }: { loaded?: Loaded; failed: boolean; counts: ReturnType<typeof useOpenCounts>;
  filters: Filters; busy: boolean; onReload: (changes: Partial<Filters>) => void }) {
  const [open, setOpen] = useState(false), [tab, setTab] = useState<RecordTab>("Apartments");
  // The block that was pressed last, and which of the reads it asked for.
  const [pressed, setPressed] = useState<{ workflow: string; revision: number }>();
  const { ref: records, focus: showRecords } = useDetailFocus();

  function showCases(workflow: string) {
    // The section has to be open before the page can move to it.
    flushSync(() => { setOpen(true); setTab("Customer cases"); setPressed({ workflow, revision: filters.revision + 1 }); onReload({ workflow, offset: 0 }); });
    showRecords();
  }

  // Without records there is nothing to open, and the connection is the first thing to check.
  if (!loaded) return failed ? <HealthPanel /> : null;
  // Until the API has answered, the table lists the block's cases from what Today has read. Otherwise it would show every kind for a moment.
  const early = busy && pressed?.revision === filters.revision ? pressed.workflow : undefined;
  return <div className="stack" aria-busy={busy}>
    <div className="pulse"><OpenCases {...counts} />
      <CasesByType data={loaded.data} shown={open && tab === "Customer cases" ? early ?? loaded.filters.workflow : ""} onShow={showCases} /></div>
    <AllRecords ref={records} loaded={loaded} old={failed} listed={early ? casesOfKind(loaded.data, early) : loaded.data.journeys} filters={filters} busy={busy} open={open} tab={tab} onOpen={setOpen} onTab={setTab} onReload={onReload} />
  </div>;
}
