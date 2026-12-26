"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { TriangleAlert } from "lucide-react";
import { ReportDesk } from "@/components/maintenance-desk";
import { LatestReports } from "@/components/maintenance-latest";
import { MaintenancePanel } from "@/components/maintenance-panel";
import { AllReports } from "@/components/maintenance-records";
import { useReportResident } from "@/components/new-report";
import { TodayMessage, type Message } from "@/components/today-message";
import { PageHeader } from "@/components/ui/page-header";
import { TryAgain } from "@/components/ui/try-again";
import { useDetailFocus } from "@/components/ui/use-detail-focus";
import { useKeptFocus } from "@/components/ui/use-kept-focus";
import { useMessage } from "@/components/ui/use-message";
import { useReturn } from "@/components/ui/use-return";
import { whatToDo } from "@/lib/api";
import { loadMaintenanceOverview } from "@/lib/maintenance-api";
import type { MaintenanceOverview, MaintenanceRequest, MaintenanceResult } from "@/lib/maintenance-types";
import { headCounts, openWork, repairsIn, savedReport, type Repair } from "@/lib/repairs";
import { rememberCase } from "@/lib/utils";
import "./maintenance.css";

/** A case's first report. It says what the case is about, and later ones about the same problem are linked to it. */
const firstReport = (data: MaintenanceOverview, caseId?: string) => repairsIn(data).get(caseId ?? "")?.reports.at(-1)?.id;

function Counts({ data }: { data: MaintenanceOverview }) {
  const { open, urgent, total, duplicates, more } = headCounts(data), least = more && "at least ";
  return <p className="repair-counts"><strong>{least}{open} open</strong> of {total} work {total === 1 ? "order" : "orders"}, <strong>{least}{urgent} urgent</strong>, {least}{duplicates} {duplicates === 1 ? "duplicate" : "duplicates"} linked</p>;
}

/** Everything that has to be repaired. The address can name the case to open first. */
export function MaintenanceWorkspace() {
  const asked = useSearchParams().get("case") ?? undefined, [linked] = useState(asked);
  const [revision, setRevision] = useState(0), [state, setState] = useState<{ revision: number; data?: MaintenanceOverview; error?: string }>();
  // The report in the panel. Null means that someone closed it. `from` is what opened it in the table below. A `quiet` one has just been saved, and the keyboard stays with the form.
  const [opened, setOpened] = useState<{ id: string; from?: HTMLElement; quiet?: boolean } | null>();
  const { resident, setResident } = useReportResident(), [filter, setFilter] = useState<string>(), { message, setMessage, tell } = useMessage<Message>();
  const list = useRef<HTMLDivElement>(null), held = useRef(false), hold = useCallback((value: boolean) => { held.current = value; }, []);
  useEffect(() => {
    const controller = new AbortController();
    loadMaintenanceOverview(controller.signal).then((data) => {
      if (controller.signal.aborted) return;
      setState({ revision, data });
      setOpened((current) => { const id = current === undefined && firstReport(data, linked); return id ? { id } : current; });
    }).catch(() => {
      if (!controller.signal.aborted) setState((previous) => ({ revision, data: previous?.data, error: `Maintenance records could not be loaded. ${whatToDo()}` }));
    });
    return () => controller.abort();
  }, [revision, linked]);

  const current = state?.revision === revision ? state : undefined, data = state?.data, busy = !current, reload = () => setRevision((value) => value + 1);
  useReturn(reload);
  const repairs = useMemo(() => data ? repairsIn(data) : new Map<string, Repair>(), [data]), work = openWork(repairs);
  // A report that was just saved can be shown only after the list has been read again.
  const report = data?.requests.items.find(({ id }) => id === opened?.id), repair = report && repairs.get(report.journey_id), shownId = opened?.quiet ? undefined : report?.id;
  const { ref: panel, focus: showPanel } = useDetailFocus(shownId), { handlers, keep, back } = useKeptFocus(".repair-panel, .repair-list, .report-form", panel);
  useEffect(keep);
  // The address follows the panel, once there was a report in it.
  const used = opened !== undefined, shownCase = report?.journey_id;
  useEffect(() => { if (used) rememberCase(shownCase); }, [used, shownCase]);

  function saved(result: MaintenanceResult) {
    const { request_id: id, run_status: status } = result;
    // A report stays open while a step of it is not confirmed or words in it are not saved. The message leads to the new one.
    if (id && !held.current) setOpened({ id, quiet: true });
    // The list shows everything again, because the report can be for another room than the one that was tapped.
    if (id && status !== "RUNNING") { tell({ text: savedReport(result), report: id }); setFilter(undefined); }
    reload();
  }
  function choose(id: string, from?: HTMLElement) {
    setOpened({ id, from });
    if (id === shownId) showPanel();
  }
  function openSaved(id: string) {
    // Without the newest list the report cannot open yet, so the message about it stays and the list is read again.
    if (data?.requests.items.some((item) => item.id === id)) tell(); else if (!busy) reload();
    choose(id);
  }
  function close() {
    // The keyboard goes back to the row in the table, or to the case in the list. When that does not have it, the list itself comes next.
    const find = (selector: string) => list.current?.querySelector<HTMLElement>(selector), { from } = opened ?? {};
    (from?.isConnected ? from : find(".task[aria-pressed=true]") ?? find(".repair-list"))?.focus();
    setOpened(null);
  }

  const people = new Map(data?.residents.items.map((item) => [item.id, item])), homes = new Map(data?.apartments.items.map((item) => [item.id, item]));
  const person = people.get(resident ?? "") ?? data?.residents.items[0], home = homes.get(person?.apartment_id ?? ""), others = work.some(({ apartmentId }) => apartmentId !== home?.id);
  // Two people in one apartment can report the same problem, so the name belongs to the report and not to its case.
  const name = (item: MaintenanceRequest) => people.get(item.resident_id)?.display_name ?? "Resident";
  const who = (item: MaintenanceRequest) => [name(item), homes.has(item.apartment_id) && `apartment ${homes.get(item.apartment_id)!.unit_label}`].filter(Boolean).join(", ");
  return <><PageHeader title="What needs fixing?">{data && <Counts data={data} />}</PageHeader>
    <section className="repairs" aria-label="Maintenance workspace" {...handlers}>
      {current?.error && <div className="data-error" role="alert"><p>{current.error}</p><TryAgain onPress={reload} /></div>}
      {!data && !current && <p className="data-loading" aria-live="polite">Loading maintenance…</p>}
      {data && linked && !used && <div className="notice" data-tone="warning" role="alert"><TriangleAlert size={20} aria-hidden="true" /><p><strong>Case not found.</strong>{" "}
        This address leads to a case that is not among the reports here. Choose a report, or look under Customer cases.</p></div>}
      {data && <>
        <ReportDesk data={data} work={work} resident={person} home={home} onShow={setFilter} onPick={(id) => { setResident(id); setFilter(undefined); }}
          onSaved={saved} onTell={tell} onShown={keep}>
          <div className="repair-row" ref={list}>
            <LatestReports work={work} home={home?.id} shown={filter ?? (others ? "ALL" : "HOME")} others={others} selected={report?.journey_id} busy={busy}
              more={data.requests.has_more || data.orders.has_more} about={others ? who : name} onShow={setFilter} onChoose={(item) => choose(item.reports[0].id)} />
            {report && repair && <div ref={panel} tabIndex={-1} role="group" aria-label="Selected maintenance details" className="repair-panel">
              <MaintenancePanel key={report.id} report={report} repair={repair} who={who(report)} revision={revision} busy={busy}
                onChange={reload} onTell={tell} onHold={hold} onShown={keep} onClose={close} /></div>}</div>
        </ReportDesk>
        <AllReports data={data} repairs={repairs} selected={report?.id} busy={busy} onChoose={choose} onRefresh={reload} /></>}
      <TodayMessage message={message} onClose={() => { tell(); back(); }} onOpen={openSaved}
        onUndone={(last) => { setMessage((now) => now === last ? undefined : now); back(true); reload(); }} />
    </section></>;
}
