"use client";

import { humanLabel } from "@/lib/presentation";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { loadSavedLeasingRun } from "@/lib/leasing-api";
import type { LeasingHistory } from "@/lib/leasing-types";
import { ContextGraph } from "@/components/context-graph";

export function LeasingEvidence({ history }: { history: LeasingHistory }) {
  const runs = [...new Set(history.events.items.map((item) => item.run_id).filter((id): id is string => !!id))];
  const [selected, setSelected] = useState<string | null>(null);
  const [state, setState] = useState<{ id: string; data?: Awaited<ReturnType<typeof loadSavedLeasingRun>>; error?: string }>();
  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    loadSavedLeasingRun(selected, controller.signal).then((data) => {
      if (!controller.signal.aborted) setState({ id: selected, data });
    }).catch(() => {
      if (!controller.signal.aborted) setState({ id: selected, error: "Saved evidence is unavailable for this action." });
    });
    return () => controller.abort();
  }, [selected]);
  if (!runs.length) return null;
  const current = state?.id === selected ? state : undefined;
  return <section className="leasing-block" aria-label="Saved leasing evidence"><h3>AI action records</h3>
    <div className="leasing-actions">{runs.map((id, index) => <Button variant="outline" key={id}
      onClick={() => setSelected(id)}>View saved action {index + 1}</Button>)}</div>
    {selected && (!current ? <p aria-live="polite">Loading saved evidence...</p> : current.error
      ? <p role="alert">{current.error}</p> : current.data && <>
        <ContextGraph context={current.data.context} saved />
        <p className="leasing-muted">{humanLabel(current.data.status)}</p>
        {current.data.modelRequest && <details><summary>Technical details</summary><dl className="service-details">{Object.entries(current.data.modelRequest).map(([key, value]) =>
          <div key={key}><dt>{key.replaceAll("_", " ")}</dt><dd>{String(value)}</dd></div>)}</dl></details>}
      </>)}
  </section>;
}
