import type { LeasingContext } from "@/lib/leasing-types";
import { label, utcTime } from "@/lib/format";

type Projection = Pick<LeasingContext, "nodes" | "edges" | "roots" | "retrieved_at" | "truncated" | "omitted_counts">;

export function ContextGraph({ context, saved = false, subject = "leasing" }: {
  context: Projection; saved?: boolean; subject?: "leasing" | "maintenance";
}) {
  const columns = Array.from(new Set(context.nodes.map((node) => node.kind)));
  const positions = new Map<string, { x: number; y: number }>();
  for (const [column, kind] of columns.entries()) {
    context.nodes.filter((node) => node.kind === kind).forEach((node, row) => {
      positions.set(node.id, { x: 90 + column * 180, y: 35 + row * 60 });
    });
  }
  const height = Math.max(110, ...Array.from(positions.values()).map(({ y }) => y + 45));
  const labels = new Map(context.nodes.map((node) => [node.id, node.label]));
  return <section className="leasing-context" aria-label={`${saved ? "Saved" : "Current"} ${subject} context graph`}>
    <h3>{saved ? "Saved context graph" : "Current context graph"}</h3>
    <p className="leasing-muted">Derived from saved records at {utcTime(context.retrieved_at)}.</p>
    <svg viewBox={`0 0 ${Math.max(360, columns.length * 180)} ${height}`} className="leasing-graph" aria-hidden="true">
      {context.edges.map((edge, index) => {
        const from = positions.get(edge.source), to = positions.get(edge.target);
        return from && to ? <line key={index} x1={from.x} y1={from.y} x2={to.x} y2={to.y} /> : null;
      })}
      {context.nodes.map((node) => {
        const point = positions.get(node.id)!;
        return <g key={node.id} transform={`translate(${point.x},${point.y})`}>
          <rect x={-77} y={-20} width={154} height={40} rx={7} className={context.roots.includes(node.id) ? "graph-root" : ""} />
          <text y={-2}>{node.kind}</text><text y={12} className="graph-label">{node.label.slice(0, 22)}</text>
        </g>;
      })}
    </svg>
    {context.truncated && <p className="leasing-notice">This is a bounded context view. Some records or relationships are omitted.</p>}
    <details><summary>Context records and relationships ({context.nodes.length} records)</summary>
      <ul className="leasing-context-list">{context.nodes.map((node) => <li key={node.id}>
        <strong>{node.kind}: {node.label}</strong><span>{node.id}{node.version !== null ? ` / version ${node.version}` : ""}</span>
      </li>)}</ul>
      <ul className="leasing-relations">{context.edges.map((edge, index) => <li key={index}>
        {labels.get(edge.source) || edge.source} / {label(edge.kind)} / {labels.get(edge.target) || edge.target}
      </li>)}</ul>
      {Object.entries(context.omitted_counts).filter(([, count]) => count > 0).map(([kind, count]) =>
        <p key={kind}>{label(kind)} omitted: {count}</p>)}
    </details>
  </section>;
}
