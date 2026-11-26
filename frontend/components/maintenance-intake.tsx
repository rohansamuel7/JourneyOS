"use client";

import { useState } from "react";
import { ChevronDown, MessageSquarePlus, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MaintenanceMutationNotice, useMaintenanceMutation } from "@/components/maintenance-mutation";
import { MaintenanceTriage } from "@/components/maintenance-triage";
import type { MaintenanceOverview, MaintenanceResult } from "@/lib/maintenance-types";

const examples = [
  { label: "Routine sink example", message: "The kitchen sink is dripping slowly." },
  { label: "Emergency electrical example", message: "Electrical outlet sparking in the kitchen." },
  { label: "Existing leak example", message: "The bathroom sink is still dripping, same leak I reported earlier." },
];

export function MaintenanceIntake({ data, onSaved }: { data: MaintenanceOverview; onSaved: (result: MaintenanceResult) => void }) {
  const [residentId, setResidentId] = useState("");
  const [message, setMessage] = useState(examples[0].message);
  const action = useMaintenanceMutation(onSaved);
  const resident = data.residents.items.find((item) => item.id === residentId) || data.residents.items[0];
  const apartment = data.apartments.items.find((item) => item.id === resident?.apartment_id);
  return <section className="maintenance-intake records-panel" aria-label="Maintenance intake">
    <div className="records-heading"><h3><MessageSquarePlus size={17} aria-hidden="true" /> Report a resident issue</h3><span className="workflow-policy"><ShieldCheck size={14} aria-hidden="true" />Safety rules enabled</span></div>
    <div className="maintenance-body"><MaintenanceMutationNotice action={action} />
      {action.result?.triage && <MaintenanceTriage triage={action.result.triage} />}
      <form onSubmit={(event) => {
        event.preventDefault(); if (!resident?.apartment_id) return;
        void action.execute({ path: "/api/v1/events", body: { event_id: crypto.randomUUID(), workflow: "MAINTENANCE",
          customer: { kind: "RESIDENT", id: resident.id }, apartment_id: resident.apartment_id, message } });
      }}>
        <label>Resident<div className="select-wrap"><select value={resident?.id || ""} disabled={action.blocked}
          onChange={(event) => setResidentId(event.target.value)}>
          {data.residents.items.map((item) => <option value={item.id} key={item.id}>{item.display_name}</option>)}
        </select><ChevronDown aria-hidden="true" size={16} /></div></label>
        <p className="maintenance-muted">{apartment ? `Apartment ${apartment.unit_label}` : "No associated apartment is available."}</p>
        <label htmlFor="maintenance-message">Describe the issue</label>
        <textarea id="maintenance-message" rows={3} maxLength={4000} required value={message}
          disabled={action.blocked} onChange={(event) => setMessage(event.target.value)} />
        <details><summary>Example messages</summary><div className="maintenance-examples">{examples.map((item) => <Button key={item.label} variant="outline"
          type="button" disabled={action.blocked} onClick={() => setMessage(item.message)}>{item.label}</Button>)}</div></details>
        <Button type="submit" disabled={action.blocked || !resident?.apartment_id || !message.trim()}>
          {action.busy ? "Saving report..." : "Save report and check urgency"}</Button>
      </form>
    </div>
  </section>;
}
