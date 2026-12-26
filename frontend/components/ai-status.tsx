"use client";

import { useEffect, useState } from "react";
import { FactGrid } from "@/components/ui/facts";
import { Select } from "@/components/ui/fields";
import { RawRecord } from "@/components/ui/raw-record";
import { RefreshButton } from "@/components/ui/refresh-button";
import { getJson } from "@/lib/api";
import { object } from "@/lib/records";

type Status = { mode: "mock" | "live"; model: string; spending_limit_usd: string;
  max_model_requests: number; max_tool_attempts: number; max_mutating_attempts: number;
  spending: Record<string, unknown> | null };

export function AIStatus({ hidden }: { hidden: boolean }) {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{ revision: number; data?: Status; error?: string }>();
  useEffect(() => {
    const controller = new AbortController();
    getJson("/api/v1/ai-status", controller.signal).then((data) => {
      if (!object(data) || !["mock", "live"].includes(String(data.mode)) || typeof data.model !== "string"
        || typeof data.spending_limit_usd !== "string" || ![data.max_model_requests, data.max_tool_attempts, data.max_mutating_attempts].every(Number.isInteger)
        || !(data.spending === null || object(data.spending))) throw new Error("AI configuration response could not be verified.");
      if (!controller.signal.aborted) setState({ revision, data: data as Status });
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted) setState({ revision, error: failure instanceof Error ? failure.message : "AI configuration unavailable." });
    });
    return () => controller.abort();
  }, [revision]);
  // The last answer stays until the next one, so refreshing does not close what was opened.
  const busy = state?.revision !== revision, data = state?.data, error = busy ? undefined : state.error;
  return <section hidden={hidden} className="color-block" data-color="pink" aria-label="AI settings" aria-busy={busy}>
    <div className="card-head"><h2>AI settings</h2>
      <RefreshButton records="AI status" onClick={() => setRevision((value) => value + 1)} /></div>
    <div className="block-card">
      {error ? <p role="alert" className="data-error">{error}</p> : !data ? <p className="hint" aria-live="polite">Checking AI settings…</p> : <>
        <p>{data.mode === "mock" ? "Demo mode is active. No paid AI requests are made." : "Live AI is enabled by the backend configuration."}</p>
        <details><summary>Technical details</summary>
          <div className="field"><label htmlFor="execution-mode">Execution mode</label><Select id="execution-mode" value={data.mode} disabled>
            <option value="mock">Mock, no API calls</option><option value="live">Live, enabled by the backend</option></Select>
            <p className="hint">Credentials are never entered in this interface.</p></div>
          <FactGrid facts={[["Selected live model", data.model], ["Spending ceiling", `$${data.spending_limit_usd} total`],
            ["Model and tool limits per run", `${data.max_model_requests} and ${data.max_tool_attempts}`], ["Limit on saved changes", data.max_mutating_attempts]]} />
          {data.spending && <details><summary>Persisted spending and reservations</summary><RawRecord value={data.spending} /></details>}
        </details></>}
    </div>
  </section>;
}
