"use client";

import { useMemo, useState } from "react";
import { DataTable } from "@/components/ui/data-table";
import { SearchField, ViewFilter } from "@/components/ui/fields";
import { RefreshButton } from "@/components/ui/refresh-button";
import { StatusLabel, Urgency } from "@/components/ui/status-label";
import { useShowAll } from "@/components/ui/use-show-all";
import { When } from "@/components/ui/when";
import { label } from "@/lib/format";
import type { MaintenanceOverview, MaintenanceRequest } from "@/lib/maintenance-types";
import { orderState, repairTitle, reportUrgency, type Repair } from "@/lib/repairs";
import "./maintenance.css";

const many = 100;

/** Every report, also of finished repairs. `onChoose` also gets the button that was pressed, so the keyboard can come back to it. */
export function AllReports({ data, repairs, selected, busy, onChoose, onRefresh }: {
  data: MaintenanceOverview; repairs: Map<string, Repair>; selected?: string; busy: boolean; onChoose: (id: string, from: HTMLElement) => void; onRefresh: () => void;
}) {
  const [search, setSearch] = useState(""), [urgency, setUrgency] = useState("ALL"), { ref, all, showAll } = useShowAll(".table-link"), { items, total, has_more: more } = data.requests;
  const names = useMemo(() => new Map(data.residents.items.map((item) => [item.id, item.display_name])), [data]);
  const homes = useMemo(() => new Map(data.apartments.items.map((item) => [item.id, item.unit_label])), [data]);
  const found = useMemo(() => {
    const repair = (item: MaintenanceRequest) => repairs.get(item.journey_id)!, wanted = search.trim().toLowerCase();
    const urgent = (item: MaintenanceRequest) => !["NORMAL", "LOW", "REVIEW"].includes(reportUrgency(item, repair(item).order));
    const pressing = (item: MaintenanceRequest) => Number(repair(item).open && repair(item).urgency === "EMERGENCY");
    const labels = (item: MaintenanceRequest) => [reportUrgency(item, repair(item).order), repair(item).open && repair(item).urgency || ""].map(label).join(" ");
    // The name of an emergency leaves out the kind of repair, and a search for a water leak still has to find a flooding.
    return items.filter((item) => (urgency === "ALL" || urgent(item) === (urgency === "URGENT"))
      && `${names.get(item.resident_id)} ${repair(item).title} ${repairTitle(item.category, item.location)} ${labels(item)} ${item.message ?? ""}`.toLowerCase().includes(wanted))
      .sort((a, b) => pressing(b) - pressing(a) || Date.parse(b.received_at) - Date.parse(a.received_at));
  }, [items, repairs, names, search, urgency]);
  const rows = useMemo(() => all ? found : found.slice(0, many), [all, found]), order = (item: MaintenanceRequest) => repairs.get(item.journey_id)?.order;
  const home = (item: MaintenanceRequest) => homes.get(item.apartment_id) ?? "Not listed";
  return <section ref={ref} className="color-block" data-color="sky" aria-label="Resident reports" aria-busy={busy}>
    <h2>All reports <span className="count">{total}</span></h2>
    <div className="toolbar"><SearchField label="Search maintenance reports" placeholder="Search resident or issue" value={search} onChange={setSearch} />
      <ViewFilter label="Urgency" value={urgency} onChange={(event) => setUrgency(event.target.value)}>
        <option value="ALL">All reports</option><option value="URGENT">Urgent only</option><option value="NORMAL">Other reports</option></ViewFilter>
      <RefreshButton records="maintenance records" onClick={onRefresh} /></div>
    <div className="block-card light-table report-table"><DataTable label="Maintenance reports" rows={rows} selected={selected}
      empty={items.length ? "No reports match these filters." : "No maintenance reports recorded."} columns={[
        { name: "Resident", cell: (item) => <><button type="button" className="table-link" aria-pressed={selected === item.id} onClick={(event) => onChoose(item.id, event.currentTarget)}>{names.get(item.resident_id) ?? "Resident"}</button>
          <span className="report-home">Apartment {home(item)}</span></> },
        { name: "Apartment", className: "spare", cell: home },
        { name: "Issue", className: "wide", cell: (item) => repairs.get(item.journey_id)?.title },
        { name: "Urgency", cell: (item) => <Urgency value={reportUrgency(item, order(item))} /> },
        { name: "Outcome", className: "report-outcome", cell: (item) => label(item.outcome) },
        { name: "Work order", cell: (item) => <StatusLabel value={orderState(item, order(item))} /> },
        { name: "Received", cell: (item) => <When at={item.received_at} /> }]} /></div>
    {found.length > rows.length && <button type="button" className="text-link" onClick={showAll}>Show all {found.length} reports</button>}
    {more && <p>Only the first 1,000 reports are listed.</p>}
  </section>;
}
