"use client";

import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { getJson } from "@/lib/api";
import { object } from "@/lib/records";
import { Button } from "@/components/ui/button";

type Status = { mode: "mock" | "live"; model: string; spending_limit_usd: string;
  max_model_requests: number; max_tool_attempts: number; max_mutating_attempts: number;
  spending: Record<string, unknown> | null };

export function AIStatus() {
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
  const current = state?.revision === revision ? state : undefined;
  return <section className="panel ai-configuration" aria-label="AI settings"><div className="page-actions"><h2><ShieldCheck size={18} aria-hidden="true" /> AI settings</h2>
    <Button variant="outline" onClick={() => setRevision((value) => value + 1)}>Refresh AI status</Button></div>
    {!current ? <p aria-live="polite">Checking AI settings...</p> : current.error ? <p role="alert" className="data-error">{current.error}</p>
      : current.data && <><p>{current.data.mode === "mock" ? "Demo mode is active. No paid AI requests are made." : "Live AI is enabled by the backend configuration."}</p>
        <details className="ai-settings"><summary>Technical details</summary><div className="field-grid"><label>Execution mode<select value={current.data.mode} disabled>
        <option value="mock">Mock · no API calls</option><option value="live">Live · backend enabled</option></select></label></div>
        <p className="configuration-note">Credentials are never entered in this interface.</p>
        <dl className="service-details"><div><dt>Selected live model</dt><dd>{current.data.model}</dd></div>
          <div><dt>Application spending ceiling</dt><dd>${current.data.spending_limit_usd} total</dd></div>
          <div><dt>Per-run model / tool limits</dt><dd>{current.data.max_model_requests} / {current.data.max_tool_attempts}</dd></div>
          <div><dt>Mutating attempt limit</dt><dd>{current.data.max_mutating_attempts}</dd></div></dl>
        {current.data.spending && <details><summary>Persisted spending and reservations</summary><pre>{JSON.stringify(current.data.spending, null, 2)}</pre></details>}
      </details></>}
  </section>;
}
