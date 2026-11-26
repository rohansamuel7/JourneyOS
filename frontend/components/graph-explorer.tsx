"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ContextGraph, contextLabel, contextNodeTitle } from "@/components/context-graph";
import { getJson } from "@/lib/api";
import { checkedPage, loadJourneyDetail, loadJourneyProjection, type JourneyProjection } from "@/lib/journey-api";
import { journeyRecord, type JourneyRecord, type Page } from "@/lib/records";
import { label, rent } from "@/lib/format";
import { displayMessage } from "@/lib/presentation";

export function InteractiveJourneyGraph({ context, workflow }: { context: JourneyProjection; workflow: string }) {
  const initial = context.nodes.find((node) => node.kind === "Journey" && context.roots.includes(node.id))?.id
    ?? context.nodes.find((node) => node.kind === "Journey")?.id ?? context.roots[0];
  const [selectedId, setSelectedId] = useState<string | null>(initial ?? null);
  const selected = context.nodes.find((node) => node.id === selectedId);
  const fields = selected ? Object.entries(selected.fields).filter(([key, value]) => value !== null
    && !/(^id$|_id$|_ids$|version|dataset|sequence|_at$)/.test(key) && typeof value !== "object") : [];
  return <div className="graph-workbench"><div className="graph-workbench-canvas">
    <ContextGraph context={context} subject={workflow === "MAINTENANCE" ? "maintenance" : "leasing"}
      onSelectNode={setSelectedId} selectedNodeId={selected?.id} />
    </div><aside className="graph-workbench-details">
      <section className="graph-inspector" aria-label="Selected context record" aria-live="polite">
        {!selected ? <p>Select a card to view its details.</p> : <>
          <p className="neighborhood-caption">{contextLabel(selected.kind)}</p><h3>{contextNodeTitle(selected)}</h3>
          {fields.length ? <dl className="context-useful-fields">{fields.map(([key, value]) => <div key={key}>
            <dt>{contextLabel(key.replace(/_cents$/, ""))}</dt><dd>{key.endsWith("_cents") && typeof value === "number" ? rent(value)
              : typeof value === "boolean" ? value ? "Yes" : "No" : typeof value === "string" && /^[A-Z_]+$/.test(value) ? label(value) : displayMessage(String(value))}</dd>
          </div>)}</dl> : <p className="neighborhood-note">Select a connected card to find out more.</p>}
          <details><summary>Technical details</summary><pre>{JSON.stringify({ record: selected,
            relationships: context.edges.filter((edge) => edge.source === selected.id || edge.target === selected.id) }, null, 2)}</pre></details>
        </>}
      </section>
    </aside></div>;
}

export function GraphExplorer() {
  const [offset, setOffset] = useState(0);
  const [list, setList] = useState<{ offset: number; data?: Page<JourneyRecord>; error?: string }>();
  const [selected, setSelected] = useState("");
  const [state, setState] = useState<{ id: string; context?: JourneyProjection; workflow?: string; error?: string }>();
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    getJson("/api/v1/journeys", controller.signal, new URLSearchParams({ limit: "25", offset: String(offset) })).then((data) => {
      const page = checkedPage(data, journeyRecord);
      if (!controller.signal.aborted) {
        setList({ offset, data: page });
        setSelected((current) => page.items.some((item) => item.id === current) ? current : page.items[0]?.id ?? "");
      }
    }).catch((error) => { if (!controller.signal.aborted) setList({ offset, error: error instanceof Error ? error.message : "Journeys could not be loaded." }); });
    return () => controller.abort();
  }, [offset, refresh]);
  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    loadJourneyDetail(selected, controller.signal).then(async (detail) => {
      const context = await loadJourneyProjection(detail, controller.signal);
      if (!controller.signal.aborted) setState({ id: selected, context, workflow: detail.journey.workflow });
    }).catch((error) => { if (!controller.signal.aborted) setState({ id: selected, error: error instanceof Error ? error.message : "Context could not be loaded." }); });
    return () => controller.abort();
  }, [selected, refresh]);
  const currentList = list?.offset === offset ? list : undefined;
  const current = state?.id === selected ? state : undefined;
  return <>
    <header className="page-header"><div><h1>Customer connections</h1><p>Choose a case to see the people, apartments, and conversations connected to it. Select any card for details.</p></div>
      <Button variant="outline" onClick={() => { setState(undefined); setList(undefined); setRefresh((value) => value + 1); }}>Refresh connections</Button></header>
    <section className="panel" aria-label="Context graph explorer">
      {!currentList ? <p className="data-loading" role="status">Loading cases...</p> : currentList.error
        ? <p className="data-error" role="alert">{currentList.error}</p> : currentList.data && <>
          <div className="field-grid"><label>Choose a case<select value={selected} onChange={(event) => setSelected(event.target.value)}>
            {currentList.data.items.map((journey, index) => <option key={journey.id} value={journey.id}>
              Case {offset + index + 1}: {contextLabel(journey.workflow)} / {label(journey.state)}</option>)}</select></label></div>
          <div className="page-actions"><Button variant="outline" disabled={!offset} onClick={() => setOffset(Math.max(0, offset - 25))}>Previous cases</Button>
            <Button variant="outline" disabled={!currentList.data.has_more} onClick={() => setOffset(offset + 25)}>Next cases</Button>
            {selected && <Link href={`/journeys/${selected}`}>View case details</Link>}</div>
          {!currentList.data.items.length && <p>No cases are available.</p>}
        </>}
      {selected && (!current ? <p className="data-loading" role="status">Loading customer connections...</p> : current.error
        ? <p className="data-error" role="alert">{current.error}</p> : current.context && <>
          <InteractiveJourneyGraph key={selected} context={current.context} workflow={current.workflow!} />
        </>)}
    </section>
  </>;
}
