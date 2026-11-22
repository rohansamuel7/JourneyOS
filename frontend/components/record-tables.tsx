import { Button } from "@/components/ui/button";
import { label, rent, utcTime } from "@/lib/format";
import type { DashboardData } from "@/lib/records";

export type RecordTab = "Journeys" | "Apartments" | "People" | "Work orders";

export function RecordTables({ data, tab, onJourney, onPage }: {
  data: DashboardData; tab: RecordTab; onJourney: (id: string) => void; onPage: (offset: number) => void;
}) {
  const people = [...data.prospects.items, ...data.residents.items];
  const names = new Map(people.map((person) => [person.id, person.display_name]));
  const apartments = new Map(data.apartments.items.map((apartment) => [apartment.id, apartment.unit_label]));
  const rows = tab === "Journeys" ? data.journeys.items : tab === "Apartments" ? data.apartments.items
    : tab === "People" ? people : data.workOrders.items;
  return <>
    <div className="table-scroll"><table aria-label={tab}>
      <thead><tr>{(tab === "Journeys" ? ["Customer", "Workflow", "State", "Created"]
        : tab === "Apartments" ? ["Apartment", "Monthly rent", "Bedrooms", "Availability"]
          : tab === "People" ? ["Customer", "Type", "Budget / apartment"]
            : ["Apartment", "Issue", "Priority", "Status"]).map((title) => <th key={title}>{title}</th>)}</tr></thead>
      <tbody>
        {tab === "Journeys" && data.journeys.items.map((journey) => <tr key={journey.id}>
          <td><button className="table-link" onClick={() => onJourney(journey.id)}>
            {names.get(journey.prospect_id || journey.resident_id || "") || "Customer " + journey.id.slice(0, 8)}
          </button></td><td>{label(journey.workflow)}</td>
          <td><span className={`state-label ${journey.state.toLowerCase()}`}>{label(journey.state)}</span></td>
          <td>{utcTime(journey.created_at)}</td></tr>)}
        {tab === "Apartments" && data.apartments.items.map((apartment) => <tr key={apartment.id}>
          <td>Apartment {apartment.unit_label}</td><td>{rent(apartment.monthly_rent_cents)}</td>
          <td>{apartment.bedrooms}</td><td>{label(apartment.availability)}</td></tr>)}
        {tab === "People" && people.map((person) => <tr key={person.id}><td>{person.display_name}</td>
          <td>{label(person.kind)}</td><td>{person.budget_cents !== null ? rent(person.budget_cents)
            : "Apartment " + (apartments.get(person.apartment_id || "") || "not listed")}</td></tr>)}
        {tab === "Work orders" && data.workOrders.items.map((order) => <tr key={order.id}>
          <td>Apartment {apartments.get(order.apartment_id) || order.apartment_id.slice(0, 8)}</td>
          <td>{label(order.category)} / {label(order.location)}</td><td>{order.priority}</td>
          <td><span className={`state-label ${order.status.toLowerCase()}`}>{label(order.status)}</span></td></tr>)}
        {!rows.length && <tr><td colSpan={4} className="empty-row">No records match these filters.</td></tr>}
      </tbody>
    </table></div>
    {tab === "Journeys" && <div className="records-footer">
      <p>Showing {data.journeys.items.length} of {data.journeys.total} journeys</p>
      <div><Button variant="outline" disabled={data.journeys.offset === 0}
        onClick={() => onPage(Math.max(0, data.journeys.offset - data.journeys.limit))}>Previous</Button>
      <Button variant="outline" disabled={!data.journeys.has_more}
        onClick={() => onPage(data.journeys.offset + data.journeys.limit)}>Next</Button></div>
    </div>}
    {tab !== "Journeys" && <p className="records-caption">Showing {rows.length} persisted records.
      {(tab === "Apartments" && data.apartments.has_more) || (tab === "People" && (data.prospects.has_more || data.residents.has_more))
        || (tab === "Work orders" && data.workOrders.has_more) ? " More records are available through the paginated API." : ""}</p>}
  </>;
}
