import type { ComponentProps, ReactNode } from "react";
import { CircleCheck, CircleX, Clock, CopyCheck, OctagonAlert, TriangleAlert } from "lucide-react";
import { AreaIcon } from "@/components/ui/area-icon";
import { label } from "@/lib/format";
import { statusLook } from "@/lib/status";

/** A solid dot with the space of an icon around it, so the words after either one start at the same place. */
export function StatusDot({ size }: { size: number }) {
  return <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true"><circle cx={8} cy={8} r={4} fill="currentColor" /></svg>;
}

const icons = { dot: StatusDot, alert: TriangleAlert, urgent: OctagonAlert, done: CircleCheck, stopped: CircleX, waiting: Clock, repeat: CopyCheck };

/** The only way a status is drawn. The words always carry the meaning, and the icon and color repeat it. */
export function StatusLabel({ value, children, ...props }: ComponentProps<"span"> & { value: string }) {
  const { tone, mark } = statusLook(value), Icon = icons[mark];
  return <span className={`state-label ${value.toLowerCase()}`} data-tone={tone} {...props}><Icon size={16} aria-hidden="true" />{children ?? label(value)}</span>;
}

/** Only what is above ordinary gets a label, so an urgent row stands out from the ones around it. */
export function Urgency({ value, ...props }: ComponentProps<"span"> & { value: string }) {
  return value === "NORMAL" || value === "LOW" ? <span {...props}>{label(value)}</span> : <StatusLabel value={value} {...props} />;
}

/** The status of a case in a table, and before it the word that must not be missed when the case is an open emergency. */
export function StatusLabels({ emergency, children }: { emergency: boolean; children: ReactNode }) {
  return emergency ? <span className="flex flex-wrap gap-x-4 gap-y-2"><StatusLabel value="EMERGENCY" /> {children}</span> : children;
}

export function TypeIcon({ workflow }: { workflow: string }) {
  return <span className="type-icon" data-workflow={workflow} aria-hidden="true">{workflow === "LEASING" ? <AreaIcon name="leasing" />
    : workflow === "MAINTENANCE" ? <AreaIcon name="repair" /> : <StatusDot size={18} />}</span>;
}

export function CaseType({ workflow }: { workflow: string }) {
  return <span className="case-type"><TypeIcon workflow={workflow} /><span>{label(workflow)}</span></span>;
}
