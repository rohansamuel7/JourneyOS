"use client";

import { useEffect, useState } from "react";
import { ContextGraph } from "@/components/context-graph";
import { Button } from "@/components/ui/button";
import { FactGrid } from "@/components/ui/facts";
import { StatusLabel } from "@/components/ui/status-label";
import { label } from "@/lib/format";
import { loadSavedLeasingRun } from "@/lib/leasing-api";
import type { LeasingHistory } from "@/lib/leasing-types";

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
  const current = state?.id === selected ? state : undefined, data = current?.data;
  return <section className="part" aria-label="Saved leasing evidence"><h3>AI action records</h3>
    <div className="actions">{runs.map((id, index) => <Button variant="outline" key={id} aria-pressed={selected === id}
      onClick={() => setSelected(id)}>View saved action {index + 1}</Button>)}</div>
    {selected && (!current ? <p className="hint" aria-live="polite">Loading saved evidence...</p>
      : current.error ? <p className="data-error" role="alert">{current.error}</p> : data && <>
        <div><StatusLabel value={data.status} /></div>
        <ContextGraph context={data.context} saved />
        {data.modelRequest && <details><summary>Technical details</summary>
          <FactGrid facts={Object.entries(data.modelRequest).map(([key, value]) => [label(key), String(value)])} /></details>}
      </>)}
  </section>;
}
