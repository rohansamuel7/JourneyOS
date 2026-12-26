"use client";

import Link from "next/link";
import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/components/ui/button";
import { FactGrid } from "@/components/ui/facts";
import { RawRecord } from "@/components/ui/raw-record";
import { aboutStop, caseOf, factsAbout, leadsOn, leftOut, lineTitle, savedRecord, stopsOn, type Connections, type ContextNode, type Stop } from "@/lib/connections";
import type { JourneyProjection } from "@/lib/journey-api";
import { fit, longestWord } from "@/lib/utils";
import "./connection-line.css";

/** Three rows on a wide screen. The rest waits behind a button. */
const few = 21;

/** The stop someone chose: what it is, in one or two sentences, and where to go on. */
function ChosenRecord({ stop, about, missing, belongsTo, onFollow }: { stop: Stop; about: string; missing?: string; belongsTo: { place: string; id?: string }; onFollow?: () => void }) {
  const { place, id } = belongsTo;
  return <section className="line-record" aria-label="Selected record" aria-live="polite">
    <div className="line-name" data-color={stop.color === "white" ? "sky" : stop.color}><p>{stop.relation}</p><h3 data-long={stop.name.length > 60 || undefined} style={fit(stop.name)}>{stop.name}</h3></div>
    <div className="line-about"><p>{about}</p>
      <div className="actions"><Button asChild><Link href={`/${place}${id ? `?case=${id}` : ""}`}>Open {place}</Link></Button>
        {onFollow && <Button variant="outline" onClick={onFollow}>Show its connections</Button>}</div>
      {missing && <p className="line-missing">{missing}</p>}</div>
  </section>;
}

function RecordDetails({ node, from, context, now }: { node: ContextNode; from: ContextNode; context: JourneyProjection; now: number }) {
  return <section className="color-block" data-color="sky" aria-label="Record details"><h2>Record details</h2>
    <div className="block-card line-facts"><FactGrid facts={factsAbout(node, from, context, now)} />
      <details><summary>Technical details</summary><RawRecord value={savedRecord(context, node.id)} /></details></div>
  </section>;
}

/**
 * A case as a line, with a stop for every record connected to it. The one that is chosen is described below it, and can
 * be followed to a line of its own. `issue` is what the page calls its repair, `title` is for a page that has already named the case, and `children` for a block beside the details.
 */
export function ConnectionLine({ context: read, issue, title, children }: { context: JourneyProjection; issue?: string; title?: string; children?: ReactNode }) {
  // The records that were followed since the case. The last of them is the one whose line this is.
  const [trail, setTrail] = useState<string[]>([]), [chosen, setChosen] = useState<string>(), [actions, setActions] = useState(false), [all, setAll] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null), list = useRef<HTMLUListElement>(null), below = useRef<HTMLDivElement>(null);
  const context: Connections = { ...read, issue }, { nodes, roots } = context, now = Date.parse(context.retrieved_at), start = nodes.find(({ id, kind }) => kind === "Journey" && roots.includes(id)) ?? nodes.find(({ kind }) => kind === "Journey") ?? nodes[0];
  if (!start) return <p className="color-block" data-color="mint">No customer connections are available.</p>;

  const from = nodes.find(({ id }) => id === trail[trail.length - 1]) ?? start, found = stopsOn(context, from.id, now);
  const stops = actions ? found : found.filter(({ node }) => node.kind !== "AuditEvent"), stop = stops.find(({ node }) => node.id === chosen) ?? stops[0];
  // The chosen stop is always on the line, also when someone comes back to one that stood far down.
  const shown = all || stops.indexOf(stop) >= few ? stops : stops.slice(0, few), place = start.fields.workflow === "LEASING" ? "leasing" : "maintenance";
  // Every stop gets room for the longest word of a name. What someone wrote can hold a longer one, such as a web address.
  const longest = longestWord(shown.filter(({ node }) => node.kind !== "Interaction").map(({ name }) => name).join(" "));

  function move(next: string[], choice?: string) {
    flushSync(() => { setTrail(next); setChosen(choice); setAll(false); });
    heading.current?.focus();
  }
  /** A record that was already followed is not followed twice. Its line is where it was before. */
  const follow = (id: string) => move(id === start.id ? [] : [...trail.slice(0, trail.includes(id) ? trail.indexOf(id) : undefined), id]);
  function choose(id: string) {
    flushSync(() => setChosen(id));
    // On a phone the description can be below the screen. It then comes up just far enough to be read.
    const { top } = below.current!.getBoundingClientRect();
    if (top > window.innerHeight * 0.75) below.current!.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
  function showAll() {
    flushSync(() => setAll(true));
    list.current?.children[few]?.querySelector("button")?.focus();
  }
  return <>
    <section className="color-block line" data-color="mint" aria-label="Connected records">
      <div className="card-head"><h2 ref={heading} tabIndex={-1}>{from === start && title || lineTitle(from, context, now)}</h2>
        {trail.length > 1 && <Button variant="outline" onClick={() => move(trail.slice(0, -1), trail[trail.length - 1])}>Back</Button>}
        {trail.length > 0 && <Button variant="outline" onClick={() => move([], trail[0])}>Back to case</Button>}
        {/* Only cases have recorded actions. */}
        {from.kind === "Journey" && <label className="line-switch">Include recorded actions<input type="checkbox" role="switch" checked={actions} onChange={(event) => setActions(event.target.checked)} /></label>}</div>
      {shown.length ? <ul className="line-stops" ref={list} style={{ "--longest": longest } as CSSProperties}>{shown.map((item) => <li key={item.node.id}>
        <button type="button" className="line-stop" data-node-id={item.node.id} aria-pressed={item === stop} onClick={() => choose(item.node.id)}>
          <span className="line-track" aria-hidden="true" />
          <span className="line-tile" data-color={item.color}><span>{item.relation} </span><strong style={fit(item.name)}>{item.name}</strong>{item.detail && <span> {item.detail}</span>}</span></button></li>)}</ul>
        : <p>No connections in this view.</p>}
      {stops.length > shown.length && <Button variant="outline" onClick={showAll}>Show all {stops.length} stops</Button>}
      {from.kind === "Journey" && actions && !stops.some(({ node }) => node.kind === "AuditEvent") && <p>No recorded actions are included in this view.</p>}
    </section>
    {stop && <div ref={below}><ChosenRecord stop={stop} about={aboutStop(stop, from, context, now)} missing={leftOut(context)} belongsTo={{ place, id: caseOf(stop.node, context, start.id) }}
      onFollow={leadsOn(context, stop.node.id, from.id) ? () => follow(stop.node.id) : undefined} /></div>}
    <div className={children ? "columns" : "stack"}>{stop && <RecordDetails node={stop.node} from={from} context={context} now={now} />}{children}</div>
  </>;
}
