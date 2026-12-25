import { useState } from "react";
import { UncertainMutation } from "@/lib/leasing-api";
import { UncertainMaintenanceMutation } from "@/lib/maintenance-api";

/** What every saved action answers with. */
export type Saved = { run_status: string; outcome: string; reply: string; needs_review: boolean; partial_effects: boolean };

/**
 * Saves one action at a time. `retry` is there while it is not certain that the last one, `pending`, was saved. It sends
 * the same event `again`, which never saves twice. `onSaved` and `onFailed` also run when the form has closed by then.
 */
export function useMutation<Operation, Result extends Saved>(send: (operation: Operation, again: boolean) => Promise<Result>,
  onSaved: (result: Result, operation: Operation) => void, onFailed?: (message: string, uncertain: boolean, operation: Operation) => void) {
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Operation | null>(null);
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<Result>();
  async function execute(operation: Operation, again = false) {
    setPending(operation); setBusy(true); setError(undefined); setResult(undefined);
    try {
      const saved = await send(operation, again);
      setResult(saved); setPending(saved.run_status === "RUNNING" ? operation : null); onSaved(saved, operation);
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : "This action could not be completed.";
      const uncertain = failure instanceof UncertainMutation || failure instanceof UncertainMaintenanceMutation;
      setError(message);
      if (!uncertain) setPending(null);
      onFailed?.(message, uncertain, operation);
    } finally { setBusy(false); }
  }
  const clear = () => { setPending(null); setError(undefined); setResult(undefined); };
  return { busy, result, error, pending, execute, clear, retry: pending && !busy ? () => void execute(pending, true) : undefined, blocked: busy || !!pending };
}
