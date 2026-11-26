"use client";
import type { LeasingContext } from "@/lib/leasing-types";
import { useEffect, useRef, useState } from "react";
import { Building2, CircleDot, Home, MessageSquare, Route, Users, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { label } from "@/lib/format";
import "./graph-journeys.css";
type Projection = Pick<LeasingContext, "nodes" | "edges" | "roots" | "retrieved_at" | "truncated" | "omitted_counts">;
type Node = Projection["nodes"][number];
export function contextLabel(value: string) {
  const terms: Record<string, string> = {
    Journey: "Case", Prospect: "Prospective resident", Interaction: "Message", AuditEvent: "Recorded action",
    LeasingOffer: "Leasing offer", WorkOrder: "Work order", MaintenanceRequest: "Reported issue",
    HAS_JOURNEY: "Customer case", HAS_INTERACTION: "Conversation", HAS_WORK_ORDER: "Related work order",
    HAS_AUDIT_EVENT: "Recorded action", BELONGS_TO: "Property connection", RESIDES_IN: "Resident's apartment",
    CONCERNS_APARTMENT: "Related apartment", FOR_APARTMENT: "Related apartment", REPORTED_BY: "Reported by",
    REPORTED_ISSUE: "Reported issue", INTERESTED_IN: "Apartment of interest", OFFERED_ALTERNATIVE: "Apartment offer",
  };
  return terms[value] ?? label(value.replace(/([a-z])([A-Z])/g, "$1 $2"));
}
export function contextNodeTitle(node: Node) {
  if (node.kind === "Journey") return `${contextLabel(String(node.fields.workflow ?? "Customer"))} case`;
  if (node.kind === "AuditEvent" && node.fields.to_state) return label(String(node.fields.to_state));
  return /^[A-Z_]+$/.test(node.label) ? label(node.label) : node.label;
}
function NodeIcon({ kind }: { kind: string }) {
  const Icon = kind === "Journey" ? Route : ["Prospect", "Resident"].includes(kind) ? Users : kind === "Property" ? Building2
    : kind === "Apartment" ? Home : kind === "Interaction" ? MessageSquare : kind === "WorkOrder" ? Wrench : CircleDot;
  return <Icon size={18} aria-hidden="true" />;
}
export function ContextGraph({ context, saved = false, subject = "leasing", onSelectNode, selectedNodeId }: {
  context: Projection; saved?: boolean; subject?: "leasing" | "maintenance";
  onSelectNode?: (id: string) => void; selectedNodeId?: string;
}) {
  const initial = context.nodes.find((node) => node.kind === "Journey" && context.roots.includes(node.id))?.id
    ?? context.nodes.find((node) => node.kind === "Journey")?.id ?? context.roots[0] ?? context.nodes[0]?.id;
  const [focusId, setFocusId] = useState(initial);
  const focusCard = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef(false);
  const [history, setHistory] = useState<string[]>([]);
  const [page, setPage] = useState(0);
  const [includeActions, setIncludeActions] = useState(false);
  const FocusElement = onSelectNode ? "button" : "div";
  const focus = context.nodes.find((node) => node.id === focusId) ?? context.nodes[0];
  const connectedIds = new Set(context.edges.filter((edge) => edge.source === focus?.id || edge.target === focus?.id)
    .map((edge) => edge.source === focus?.id ? edge.target : edge.source));
  const priority = ["Prospect", "Resident", "Property", "Apartment", "WorkOrder", "LeasingOffer", "Interaction", "AuditEvent"];
  const neighbors = context.nodes.filter((node) => node.id !== focus?.id && connectedIds.has(node.id)
    && (includeActions || node.kind !== "AuditEvent"))
    .sort((a, b) => priority.indexOf(a.kind) - priority.indexOf(b.kind));
  const visible = neighbors.slice(page * 6, page * 6 + 6);
  useEffect(() => {
    if (!restoreFocus.current) return;
    restoreFocus.current = false;
    const target = focusCard.current?.querySelector<HTMLButtonElement>("button") ?? focusCard.current;
    target?.focus();
  }, [focusId]);
  function explore(id: string) {
    if (id !== focusId) { restoreFocus.current = true; setHistory((previous) => [...previous, focusId!]); setFocusId(id); setPage(0); }
    onSelectNode?.(id);
  }
  return <section className="context-neighborhood" data-focus-id={focus?.id} aria-label={`${saved ? "Saved" : "Current"} ${subject} connections`}>
    <div className="neighborhood-heading"><h3>Connections</h3><div className="neighborhood-actions">
      <label className="graph-actions-toggle"><input type="checkbox" checked={includeActions} onChange={(event) => { setIncludeActions(event.target.checked); setPage(0); }} />Include recorded actions</label>
      <Button variant="outline" disabled={!history.length} onClick={() => {
        const previous = history.at(-1)!; restoreFocus.current = true; setFocusId(previous); setHistory(history.slice(0, -1)); setPage(0); onSelectNode?.(previous);
      }}>Back</Button><Button variant="outline" disabled={focus?.id === initial} onClick={() => explore(initial!)}>Back to case</Button>
    </div></div>
    {!focus ? <p className="journey-empty">No customer connections are available.</p> : <>
      <div className="neighborhood-canvas">
        <div className="neighborhood-focus" ref={focusCard} tabIndex={-1}><span className="neighborhood-caption">Selected item</span>
          <FocusElement className="context-node context-node-root" data-node-id={focus.id} aria-label={onSelectNode ? `View ${contextLabel(focus.kind)}: ${contextNodeTitle(focus)}` : undefined}
            aria-pressed={onSelectNode ? selectedNodeId === focus.id : undefined} onClick={onSelectNode ? () => onSelectNode(focus.id) : undefined}>
            <span className="context-node-icon"><NodeIcon kind={focus.kind} /></span><span><small>{contextLabel(focus.kind)}</small>
              <strong>{contextNodeTitle(focus)}</strong>{focus.fields.state ? <em>{label(String(focus.fields.state))}</em> : null}</span>
          </FocusElement><p>{neighbors.length} connected {neighbors.length === 1 ? "record" : "records"}</p>
        </div>
        <div className="neighborhood-connections" aria-label="Connected context records">
          {visible.map((node) => {
            const relations = [...new Set(context.edges.filter((edge) => (edge.source === focus.id && edge.target === node.id)
              || (edge.target === focus.id && edge.source === node.id)).map((edge) => contextLabel(edge.kind)))];
            return <div className="neighborhood-branch" key={node.id}><span className="connection-label">{relations.join(" · ")}</span>
              <button className="context-node" data-node-id={node.id} aria-label={`View ${contextLabel(node.kind)}: ${contextNodeTitle(node)}`} aria-pressed={selectedNodeId === node.id}
                onClick={() => explore(node.id)}><span className="context-node-icon"><NodeIcon kind={node.kind} /></span>
                <span><small>{contextLabel(node.kind)}</small><strong>{contextNodeTitle(node)}</strong></span></button>
            </div>;
          })}
          {!visible.length && <p className="journey-empty">No connections in this view.</p>}
        </div>
      </div>
      {neighbors.length > 6 && <div className="neighborhood-pagination"><span>Connections {page * 6 + 1}–{Math.min(page * 6 + 6, neighbors.length)} of {neighbors.length}</span>
        <Button variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous connections</Button>
        <Button variant="outline" disabled={(page + 1) * 6 >= neighbors.length} onClick={() => setPage(page + 1)}>Next connections</Button></div>}
      {context.truncated && <p className="neighborhood-note">Some connections are not included in this view.</p>}
    </>}
  </section>;
}
