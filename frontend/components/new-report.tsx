"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { caseLink, passOn } from "@/components/ui/use-message";
import { useMutation } from "@/components/ui/use-mutation";
import { mutateMaintenance } from "@/lib/maintenance-api";
import { reportRequest } from "@/lib/maintenance-requests";
import type { MaintenanceResult } from "@/lib/maintenance-types";
import { displayMessage } from "@/lib/presentation";
import type { CustomerRecord } from "@/lib/records";
import { savedReport } from "@/lib/repairs";
import { draftProblem, exampleDraft, examples, isUntouched, type Draft } from "@/lib/report-draft";

type OnSaved = (result: MaintenanceResult) => void;
/** What a visit to Maintenance starts with, unless someone has begun a report. */
const example = exampleDraft(examples[0].message), form = { name: "Open Maintenance", href: "/maintenance" };

/** The report someone is writing, and saving it. `away` means that another page is open. */
function useReport(away: boolean) {
  const [draft, setDraft] = useState<Draft>(example), [problem, setProblem] = useState<string>(), [resident, setResident] = useState<string>();
  const page = useRef<OnSaved>(undefined);
  const { clear, execute, ...action } = useMutation(mutateMaintenance, (saved) => {
    const kept = !!saved.request_id && saved.run_status !== "RUNNING";
    // Left in the field, the words could be saved twice. Without a saved report they stay.
    if (kept) setDraft({ text: "" });
    if (page.current) page.current(saved);
    else passOn(kept ? { text: savedReport(saved), go: caseLink(saved.journey_id) } : { text: `New report: ${displayMessage(saved.reply)}`, go: form });
  }, (message) => { if (!page.current) passOn({ text: `New report: ${message}`, go: form }); });
  // A report that could not be saved yet waits until someone comes back to it. So do words that someone typed, with the resident they are about.
  const waits = action.blocked || (!!action.error && !!draft.text.trim());
  if (away && !waits) {
    if (action.result || action.error) clear();
    if (isUntouched(draft) && (draft !== example || problem || resident)) { setDraft(example); setProblem(undefined); setResident(undefined); }
  }
  /** The page is told what was saved for as long as it is open. */
  const listen = useCallback((told: OnSaved) => { page.current = told; return () => { page.current = undefined; }; }, []);
  return { report: { ...action, draft, problem, setDraft, setProblem, execute, listen }, resident, setResident };
}

const Report = createContext<ReturnType<typeof useReport>["report"] | null>(null);
/** On its own, so that writing a report does not draw the whole page again. */
const Resident = createContext<{ resident?: string; setResident: (id?: string) => void }>({ setResident: () => {} });
/** The resident who was chosen for the new report. */
export const useReportResident = () => useContext(Resident);

/** Stands around the pages, so that a report which is not saved yet is not lost when someone opens another page. */
export function NewReportKeeper({ away, children }: { away: boolean; children: ReactNode }) {
  const { report, resident, setResident } = useReport(away), chosen = useMemo(() => ({ resident, setResident }), [resident, setResident]);
  return <Report value={report}><Resident value={chosen}>{children}</Resident></Report>;
}

/** The new report for its form. Its words cannot change while a save is under way or not confirmed yet. `onStart` runs before each save. */
export function useNewReport(resident: CustomerRecord | undefined, field: RefObject<HTMLTextAreaElement | null>, onStart: () => void, onSaved: OnSaved) {
  const { setDraft, setProblem, execute, listen, ...report } = useContext(Report)!, { blocked, draft } = report;
  useEffect(() => listen(onSaved));
  function write(next: Draft) {
    if (blocked) return;
    setDraft(next);
    setProblem(undefined);
  }
  function save() {
    if (blocked || !resident?.apartment_id) return;
    const found = draftProblem(draft);
    setProblem(found);
    if (found) return field.current?.focus();
    onStart();
    void execute(reportRequest(resident.id, resident.apartment_id, draft.text));
  }
  return { ...report, write, save };
}
export type NewReport = ReturnType<typeof useNewReport>;
