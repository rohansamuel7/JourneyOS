import type { Triage } from "@/lib/maintenance-types";
import { label } from "@/lib/format";

export function MaintenanceTriage({ triage }: { triage: Triage | null }) {
  if (!triage) return <p className="maintenance-muted">No detailed classification was stored for this historical request.</p>;
  return <div className={`maintenance-triage ${triage.severity.toLowerCase()}`}>
    <div><strong data-testid="maintenance-severity">{triage.severity}</strong>
      <span className="state-label">{triage.priority} priority</span></div>
    <p>{triage.reason}</p><p className="maintenance-muted">{label(triage.category)} / {label(triage.location)} / {label(triage.asset)}</p>
    {triage.safety_guidance && <p className="maintenance-guidance">{triage.safety_guidance}</p>}
    <p className="maintenance-muted">Internal records only. This demo has not contacted a responder or emergency services.</p>
  </div>;
}
