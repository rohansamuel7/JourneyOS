"use client";

import { useEffect, useRef, useState } from "react";
import { Building2, Home, MessageSquare, Route, Users, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Pager } from "@/components/ui/pager";
import { StatusDot } from "@/components/ui/status-label";
import { contextLabel, contextNodeKind, contextNodeTitle, type ContextNode } from "@/lib/connections";
import { inSentence } from "@/lib/format";
import type { JourneyProjection } from "@/lib/journey-api";
import "./connections.css";

const kindOrder = ["Prospect", "Resident", "Property", "Apartment", "WorkOrder", "LeasingOffer", "Interaction", "AuditEvent"];
const icons: Record<string, typeof Route> = { Journey: Route, Prospect: Users, Resident: Users, Property: Building2,
  Apartment: Home, Interaction: MessageSquare, WorkOrder: Wrench };
const pageSize = 6;

function NodeCard({ node }: { node: ContextNode }) {
  const Icon = icons[node.kind] ?? StatusDot;
  return <><span className="type-icon" data-workflow={node.kind === "Journey" ? String(node.fields.workflow) : undefined}><Icon size={18} aria-hidden="true" /></span>
    <span><small>{contextNodeKind(node)}</small>{" "}<strong>{contextNodeTitle(node)}</strong></span></>;
}

export function ContextGraph({ context, saved = false, subject = "leasing" }: { context: JourneyProjection; saved?: boolean; subject?: "leasing" | "maintenance" }) {
  const initial = context.nodes.find((node) => node.kind === "Journey" && context.roots.includes(node.id))?.id
    ?? context.nodes.find((node) => node.kind === "Journey")?.id ?? context.roots[0] ?? context.nodes[0]?.id;
  const [focusId, setFocusId] = useState(initial);
  const [history, setHistory] = useState<string[]>([]);
  const [offset, setOffset] = useState(0);
  const [includeActions, setIncludeActions] = useState(false);
  const focusCard = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef(false);
  const focus = context.nodes.find((node) => node.id === focusId) ?? context.nodes[0];
  const links = context.edges.filter((edge) => edge.source === focus?.id || edge.target === focus?.id);
  const relations = (id: string) => [...new Set(links.filter((edge) => edge.source === id || edge.target === id).map((edge) => contextLabel(edge.kind)))].join(", ");
  const connectedIds = new Set(links.flatMap((edge) => [edge.source, edge.target]));
  const neighbors = context.nodes.filter((node) => node.id !== focus?.id && connectedIds.has(node.id) && (includeActions || node.kind !== "AuditEvent"))
    .sort((a, b) => kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind));
  useEffect(() => {
    if (!restoreFocus.current) return;
    restoreFocus.current = false;
    focusCard.current?.focus();
  }, [focusId]);
  function show(id: string, trail: string[]) {
    restoreFocus.current = true;
    setFocusId(id); setHistory(trail); setOffset(0);
  }
  const explore = (id: string) => show(id, [...history, focusId!]);
  return <section className="connections" data-focus-id={focus?.id} aria-label={`${saved ? "Saved" : "Current"} ${subject} connections`}>
    <div className="toolbar"><label className="check"><input type="checkbox" checked={includeActions}
      onChange={(event) => { setIncludeActions(event.target.checked); setOffset(0); }} />Include recorded actions</label>
      <span className="push" />
      {history.length > 0 && <Button variant="outline" onClick={() => show(history[history.length - 1], history.slice(0, -1))}>Back</Button>}
      {focus && focus.id !== initial && <Button variant="outline" onClick={() => explore(initial!)}>Back to case</Button>}</div>
    {!focus ? <p className="hint">No customer connections are available.</p> : <>
      <div className="connection-map">
        <div className="connection-focus" ref={focusCard} tabIndex={-1}>
          <div className="context-node context-node-root" data-node-id={focus.id}><NodeCard node={focus} /></div>
          <p>{focus.fields.state ? `${saved ? "Status at the time" : "Status"}: ${inSentence(String(focus.fields.state))}. ` : ""}{neighbors.length} connected {neighbors.length === 1 ? "record" : "records"}</p>
        </div>
        <ul className="neighborhood-connections" aria-label="Connected context records">{neighbors.slice(offset, offset + pageSize).map((node) =>
          <li key={node.id}><span className="connection-label">{relations(node.id)}</span>
            <button type="button" className="context-node" data-node-id={node.id} aria-label={`View ${contextNodeKind(node)}: ${contextNodeTitle(node)}`}
              onClick={() => explore(node.id)}><NodeCard node={node} /></button></li>)}
          {!neighbors.length && <li className="hint">No connections in this view.</li>}</ul>
      </div>
      {neighbors.length > pageSize && <Pager noun="connections" offset={offset} size={pageSize} more={offset + pageSize < neighbors.length} onOffset={setOffset}>
        Connections {offset + 1} to {Math.min(offset + pageSize, neighbors.length)} of {neighbors.length}</Pager>}
      {context.truncated && <p className="hint">Some connections are not included in this view.</p>}
    </>}
  </section>;
}
