"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ContextGraph } from "@/components/context-graph";
import { getJson } from "@/lib/api";
import { checkedPage, loadJourneyDetail, loadJourneyProjection, type JourneyProjection } from "@/lib/journey-api";
import { journeyRecord, type JourneyRecord, type Page } from "@/lib/records";
import { label, utcTime } from "@/lib/format";

export function InteractiveJourneyGraph({ context, workflow }: { context: JourneyProjection; workflow: string }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = context.nodes.find((node) => node.id === selectedId);
  const labels = new Map(context.nodes.map((node) => [node.id, node.label]));
  const relationships = context.edges.filter((edge) => edge.source === selected?.id || edge.target === selected?.id);
  return <>
    <ContextGraph context={context} subject={workflow === "MAINTENANCE" ? "maintenance" : "leasing"}
      onSelectNode={setSelectedId} selectedNodeId={selected?.id} />
    <div className="field-grid"><label>Inspect context record<select value={selected?.id ?? ""} onChange={(event) => setSelectedId(event.target.value || null)}>
      <option value="">Select a record or choose a graph node</option>{context.nodes.map((node) =>
        <option key={node.id} value={node.id}>{node.kind}: {node.label}</option>)}</select></label></div>
    <section className="graph-inspector" aria-label="Selected context record" aria-live="polite">
      {!selected ? <p>Select a node to inspect its saved fields and connected relationships.</p> : <>
        <h3>{selected.kind}: {selected.label}</h3><p className="record-id">{selected.id}</p>
        <dl className="service-details"><div><dt>Version</dt><dd>{selected.version ?? "Not versioned"}</dd></div>
          {Object.entries(selected.fields).map(([key, value]) => <div key={key}><dt>{label(key)}</dt>
            <dd>{value === null ? "Not recorded" : typeof value === "object" ? JSON.stringify(value) : String(value)}</dd></div>)}</dl>
        <h4>Connected relationships</h4>{relationships.length ? <ul>{relationships.map((edge, index) => <li key={index}>
          {labels.get(edge.source) || edge.source} · {label(edge.kind)} · {labels.get(edge.target) || edge.target}</li>)}</ul>
          : <p>No connected relationship is included in this bounded view.</p>}
      </>}
    </section>
  </>;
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
    <header className="page-header"><div><p className="eyebrow">Relationships</p><h1>Context graph</h1>
      <p>Explore the records behind a journey. Current projections come from SQLite and do not execute actions.</p></div>
      <Button variant="outline" onClick={() => { setState(undefined); setList(undefined); setRefresh((value) => value + 1); }}>Refresh context</Button></header>
    <section className="panel" aria-label="Context graph explorer">
      {!currentList ? <p className="data-loading" role="status">Loading journey choices...</p> : currentList.error
        ? <p className="data-error" role="alert">{currentList.error}</p> : currentList.data && <>
          <div className="field-grid"><label>Context journey<select value={selected} onChange={(event) => setSelected(event.target.value)}>
            {currentList.data.items.map((journey) => <option key={journey.id} value={journey.id}>
              {label(journey.workflow)} · {label(journey.state)} · {journey.id.slice(0, 8)}</option>)}</select></label></div>
          <div className="page-actions"><Button variant="outline" disabled={!offset} onClick={() => setOffset(Math.max(0, offset - 25))}>Previous graph journeys</Button>
            <Button variant="outline" disabled={!currentList.data.has_more} onClick={() => setOffset(offset + 25)}>Next graph journeys</Button>
            {selected && <Link href={`/journeys/${selected}`}>Open selected journey</Link>}</div>
          {!currentList.data.items.length && <p>No journeys are available.</p>}
        </>}
      {selected && (!current ? <p className="data-loading" role="status">Loading current context...</p> : current.error
        ? <p className="data-error" role="alert">{current.error}</p> : current.context && <>
          <p>Retrieved {utcTime(current.context.retrieved_at)} · {current.context.nodes.length} records · {current.context.edges.length} relationships</p>
          <InteractiveJourneyGraph key={selected} context={current.context} workflow={current.workflow!} />
        </>)}
    </section>
  </>;
}
