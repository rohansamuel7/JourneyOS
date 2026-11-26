"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { mutateMaintenance, UncertainMaintenanceMutation } from "@/lib/maintenance-api";
import type { MaintenanceOperation, MaintenanceResult } from "@/lib/maintenance-types";
import { label } from "@/lib/format";
import { displayMessage } from "@/lib/presentation";

export function useMaintenanceMutation(onSaved: (result: MaintenanceResult) => void) {
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<MaintenanceOperation | null>(null);
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<MaintenanceResult>();
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  async function execute(operation: MaintenanceOperation) {
    setPending(operation); setBusy(true); setError(undefined); setResult(undefined);
    const current = new AbortController(); controller.current = current;
    try {
      const saved = await mutateMaintenance(operation, current.signal);
      if (!current.signal.aborted) {
        setResult(saved); setPending(saved.run_status === "RUNNING" ? operation : null); onSaved(saved);
      }
    } catch (failure) {
      if (!current.signal.aborted) {
        setError(failure instanceof Error ? failure.message : "Maintenance action could not be completed.");
        if (!(failure instanceof UncertainMaintenanceMutation)) setPending(null);
      }
    } finally { if (!current.signal.aborted) setBusy(false); }
  }
  return { busy, pending, error, result, execute, blocked: busy || !!pending };
}

export function MaintenanceMutationNotice({ action }: { action: ReturnType<typeof useMaintenanceMutation> }) {
  return <>
    {action.result && <div className="maintenance-result" aria-live="polite"><strong>{label(action.result.outcome)}</strong>
      <p>{displayMessage(action.result.reply)}</p>{(action.result.needs_review || action.result.partial_effects)
        && <p>This needs your attention. Review what was saved before continuing.</p>}</div>}
    {action.error && <p className="data-error" role="alert">{action.error}</p>}
    {action.pending && !action.busy && <div className="maintenance-actions">
      <Button onClick={() => void action.execute(action.pending!)}>Retry last action</Button>
      <p className="maintenance-muted">We could not confirm the last action. Retry safely to check it before starting another.</p>
    </div>}
  </>;
}
