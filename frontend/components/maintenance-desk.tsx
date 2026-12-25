"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { ExampleMessages, ResidentPicker } from "@/components/maintenance-choices";
import { FloorPlan } from "@/components/maintenance-plan";
import { ReportForm } from "@/components/maintenance-report";
import { useNewReport } from "@/components/new-report";
import type { Message } from "@/components/today-message";
import type { MaintenanceOverview, MaintenanceResult } from "@/lib/maintenance-types";
import type { ApartmentRecord, CustomerRecord } from "@/lib/records";
import { ELSEWHERE, type Repair } from "@/lib/repairs";
import { exampleDraft, inNoRoom, inRoom, isUntouched } from "@/lib/report-draft";
import { roomsIn } from "@/lib/rooms";
import "./maintenance.css";

/**
 * The new report: the floor plan with the form, and further down who it is from and the examples. `children` stands
 * between the two. It belongs to the page, so writing a report does not draw it again. `work` is what is open in every
 * apartment, `onShow` lists the open work of one place, and `onShown` runs after every change on screen.
 */
export function ReportDesk({ data, work, resident, home, children, onPick, onShow, onSaved, onTell, onShown }: {
  data: MaintenanceOverview; work: Repair[]; resident?: CustomerRecord; home?: ApartmentRecord; children: ReactNode; onPick: (resident: string) => void;
  onShow: (place: string) => void; onSaved: (result: MaintenanceResult) => void; onTell: (message?: Message) => void; onShown: () => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null), picker = useRef<HTMLSelectElement>(null);
  // The message about the report before says nothing about the next one.
  const report = useNewReport(resident, field, onTell, onSaved), { draft, blocked, write } = report, { items: residents } = data.residents;
  useEffect(onShown);
  function example(message: string) {
    if (isUntouched(draft)) write(exampleDraft(message));
    else onTell({ text: "Your own words were kept. Clear the field to use an example." });
    const form = field.current?.closest<HTMLElement>(".report-form");
    form?.focus({ preventScroll: true });
    form?.scrollIntoView({ block: "center" });
  }
  return <>
    <div className="repair-row">
      <FloorPlan unit={home?.unit_label} work={work.filter(({ apartmentId }) => apartmentId === home?.id)} room={roomsIn(draft.text)[0]} elsewhere={!!draft.elsewhere}
        onRoom={(room) => { write(inRoom(draft, room)); onShow(room.place); }} onElsewhere={() => { write(inNoRoom(draft)); onShow(ELSEWHERE); }} />
      <ReportForm report={report} resident={resident} field={field} onOther={residents.length > 1 ? () => picker.current?.focus() : undefined} /></div>
    {children}
    <div className="repair-row">
      <ResidentPicker ref={picker} residents={residents} chosen={resident} unit={home?.unit_label} blocked={blocked} onChoose={onPick}
        reports={data.requests.items.filter((item) => item.resident_id === resident?.id).length} />
      <ExampleMessages blocked={blocked} onChoose={example} /></div>
  </>;
}
