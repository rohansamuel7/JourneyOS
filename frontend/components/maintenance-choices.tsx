import type { Ref } from "react";
import { FactGrid } from "@/components/ui/facts";
import { Select } from "@/components/ui/fields";
import type { CustomerRecord } from "@/lib/records";
import { examples } from "@/lib/report-draft";
import "./maintenance.css";

/** Whose apartment the floor plan shows, and who the new report is from. */
export function ResidentPicker({ ref, residents, chosen, unit, reports, blocked, onChoose }: {
  ref: Ref<HTMLSelectElement>; residents: CustomerRecord[]; chosen?: CustomerRecord; unit?: string; reports: number; blocked: boolean; onChoose: (id: string) => void;
}) {
  return <section className="color-block repair-slim" data-color="pink" aria-label="Resident">
    <h2><label htmlFor="maintenance-resident">Resident</label></h2>
    <Select ref={ref} id="maintenance-resident" value={chosen?.id ?? ""} disabled={blocked} onChange={(event) => onChoose(event.target.value)}>
      {residents.map(({ id, display_name: name }) => <option key={id} value={id}>{name}</option>)}</Select>
    <p>The floor plan and the new report are about this resident.</p>
    <FactGrid facts={[["Apartment", unit ?? "None"], ["Reports so far", reports]]} />
  </section>;
}

export function ExampleMessages({ blocked, onChoose }: { blocked: boolean; onChoose: (message: string) => void }) {
  return <section className="color-block repair-wide" data-color="yellow" aria-label="Example messages">
    <h2>Example messages</h2><p>Choose one to try the form. Nothing is saved until you save the report.</p>
    <div className="block-cards repair-examples">{examples.map(({ name, message }) => <button key={name} type="button" className="block-card repair-example" aria-disabled={blocked || undefined}
      onClick={() => { if (!blocked) onChoose(message); }}><strong>{name}</strong> <span>“{message}”</span></button>)}</div>
  </section>;
}
