import Link from "next/link";
import { CaseType, StatusLabel, StatusLabels, Urgency } from "@/components/ui/status-label";
import { DataTable } from "@/components/ui/data-table";
import { Pager } from "@/components/ui/pager";
import { When } from "@/components/ui/when";
import { caseStatus } from "@/lib/case-list";
import { dangerIn } from "@/lib/emergency";
import { issueName, label, rent, shownOf } from "@/lib/format";
import type { JourneyRecord, Page } from "@/lib/records";
import { repairsIn, repairTitle } from "@/lib/repairs";
import { homeName, sharedNames, shortNeeds, type TodayData } from "@/lib/today";

export const recordTabs = ["Apartments", "People", "Work orders", "Customer cases"] as const;
export type RecordTab = typeof recordTabs[number];

const empty = "No records match these filters.", most = 100;

/** `at` is when the records were read. */
export function RecordTables({ data, at, journeys, tab, busy, selected, onJourney, onPage }: {
  data: TodayData; at: number; journeys: Page<JourneyRecord>; tab: RecordTab; busy: boolean; selected?: string; onJourney: (id: string, name: HTMLElement) => void; onPage: (offset: number) => void;
}) {
  const { apartments, prospects, residents, workOrders } = data;
  const people = [...prospects.items, ...residents.items], customers = new Map(people.map((person) => [person.id, person]));
  const customer = ({ prospect_id: prospect, resident_id: resident }: JourneyRecord) => customers.get(prospect || resident || "");
  const shared = sharedNames(data), homes = new Map(apartments.items.map((home) => [home.id, homeName(home, shared)]));
  const repairs = repairsIn({ requests: { items: data.reports }, orders: workOrders }), emergency = (caseId: string) => { const found = repairs.get(caseId); return !!found?.open && found.urgency === "EMERGENCY"; };
  const danger = (caseId: string) => dangerIn(repairs.get(caseId)?.reports.map(({ triage }) => triage) ?? []);
  /** What has to be repaired, or what the customer is looking for. The work order says it too, when its reports could not be read. */
  const about = (item: JourneyRecord) => {
    const found = customer(item), work = workOrders.items.find((order) => order.journey_id === item.id);
    if (item.workflow === "LEASING") return found && shortNeeds(found);
    return repairs.get(item.id)?.title ?? (work && repairTitle(work.category, work.location));
  };
  // The offers came with the list of what needs someone. A list of offers that was cut could miss the open one.
  const status = ({ id, state }: JourneyRecord) => { const detail = data.leasing.get(id); return caseStatus(state, detail?.offers_truncated ? undefined : detail?.offers, at); };
  const shown = (count: number, more: boolean) =>
    <div className="pager"><p>Showing {count} {count === 1 ? "record" : "records"}.{more ? " More records are available." : ""}</p></div>;
  switch (tab) {
    case "Apartments": return <>
      <DataTable label={tab} rows={apartments.items} empty={empty} columns={[
        { name: "Apartment", cell: (item) => homes.get(item.id) },
        { name: "Monthly rent", cell: (item) => rent(item.monthly_rent_cents) },
        { name: "Bedrooms", cell: (item) => item.bedrooms },
        { name: "Availability", cell: (item) => label(item.availability) }]} />
      {shown(apartments.items.length, apartments.has_more)}</>;
    case "People": return <>
      <DataTable label={tab} rows={people} empty={empty} columns={[
        { name: "Customer", cell: (item) => item.display_name },
        { name: "Type", cell: (item) => label(item.kind) },
        { name: "Budget or apartment", cell: (item) => item.budget_cents !== null ? rent(item.budget_cents)
          : homes.get(item.apartment_id || "") ?? "Apartment not listed" }]} />
      {shown(people.length, prospects.has_more || residents.has_more)}</>;
    case "Work orders": {
      // An open emergency is never one of those that do not fit in the table.
      const rows = [...workOrders.items].sort((a, b) => Number(emergency(b.journey_id)) - Number(emergency(a.journey_id))).slice(0, most);
      return <><DataTable label={tab} rows={rows} empty={empty} columns={[
        { name: "Apartment", cell: (item) => homes.get(item.apartment_id) ?? `Apartment ${item.apartment_id.slice(0, 8)}` },
        { name: "Issue", cell: (item) => issueName(item.category, item.location, danger(item.journey_id)) },
        { name: "Priority", cell: (item) => <Urgency value={emergency(item.journey_id) ? "EMERGENCY" : item.priority} /> },
        { name: "Status", cell: (item) => <StatusLabel value={item.status} /> }]} />
        {shown(rows.length, workOrders.total > rows.length)}</>;
    }
    case "Customer cases": return <>
      <DataTable label={tab} rows={journeys.items} selected={selected} empty={empty} columns={[
        { name: "Customer", cell: (item) => <button type="button" className="table-link" aria-pressed={selected === item.id}
          onClick={(event) => onJourney(item.id, event.currentTarget)}>
          {customer(item)?.display_name || "Customer"}</button> },
        { name: "Case type", className: "spare", cell: (item) => <CaseType workflow={item.workflow} /> },
        { name: "Issue or need", cell: (item) => about(item) || "Not listed" },
        { name: "Status", cell: (item) => { const { value, text } = status(item); return <StatusLabels emergency={emergency(item.id)}><StatusLabel value={value}>{text}</StatusLabel></StatusLabels>; } },
        { name: "Opened", cell: (item) => <When at={item.created_at} /> }]} />
      <div className="records-foot"><Pager noun="cases" offset={journeys.offset} size={journeys.limit} more={journeys.has_more} busy={busy} onOffset={onPage}>
        {shownOf("cases", journeys)}</Pager><Link className="text-link" href="/journeys">View all cases</Link></div></>;
  }
}
