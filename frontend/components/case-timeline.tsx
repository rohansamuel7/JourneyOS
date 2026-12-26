"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { Bot, ShieldCheck, TriangleAlert, User, Wrench } from "lucide-react";
import { ActionButton } from "@/components/ui/action-button";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { RawRecord } from "@/components/ui/raw-record";
import { StatusDot } from "@/components/ui/status-label";
import { When } from "@/components/ui/when";
import { aiLaneName, caseEntries, completeUntil, runButtons, type CaseEntry, type Lane } from "@/lib/case-history";
import type { NextAction } from "@/lib/case-status";
import type { JourneyDetailData, JourneyHistoryData } from "@/lib/journey-api";
import { easternTimeWithSeconds, label } from "@/lib/format";
import "./case.css";

const icons = { customer: User, rules: ShieldCheck, ai: Bot, team: Wrench };

function WhatIsNext({ next, place, id }: { next: NextAction; place: "leasing" | "maintenance"; id: string }) {
  const Icon = next.lane && icons[next.lane];
  return <div className="block-card case-next">{Icon && <span className="step-node" data-lane={next.lane}><Icon size={22} aria-hidden="true" /></span>}
    <div><h3>{next.title}</h3><p>{next.text}</p></div>
    <Button asChild variant={next.lane ? "default" : "outline"}><Link href={`/${place}?case=${id}`}>Open {place}</Link></Button></div>;
}

function Step({ entry, who, joined, unjoined, run, onRun }: { entry: CaseEntry; who: string; joined: boolean; unjoined: boolean;
  run?: { run: string; number: number }; onRun: (id: string) => void }) {
  const Icon = unjoined ? StatusDot : entry.problem ? TriangleAlert : icons[entry.lane];
  // Beside who and when, a long message would be a tall, thin column. It gets the full width below them instead.
  const quote = entry.quoted && `“${entry.title}”`, long = entry.title.length > 120;
  return <li className={`step${entry.problem ? " problem" : ""}${unjoined ? " unjoined" : ""}`} tabIndex={-1}>
    <span className="step-node" data-lane={entry.lane} aria-hidden="true"><Icon size={16} /></span>
    {joined && <span className="step-line" aria-hidden="true" />}
    <div className="step-what"><p className={quote && !long ? "step-title quoted" : "step-title"}>{quote ? long ? "Message" : quote : entry.title}</p>
      {entry.detail && <p className="step-note">{entry.detail}</p>}
      {run && <button type="button" className="table-link" onClick={() => onRun(run.run)}>View saved AI action {run.number}</button>}</div>
    <p className="step-who">{who}</p>
    <p className="step-when"><When at={entry.at} /></p>
    {quote && long && <p className="step-message">{quote}</p>}
  </li>;
}

function FullRecord({ entries, total }: { entries: CaseEntry[]; total: number }) {
  return <details className="case-record"><summary>{entries.length < total ? `Show ${entries.length} of ${total} recorded entries` : `Show all ${total} recorded entries`}</summary>
    <DataTable label="Recorded entries" rows={entries} empty="No entries recorded." columns={[
      { name: "Time", cell: (entry) => <time dateTime={entry.at}>{easternTimeWithSeconds(entry.at)}</time> },
      { name: "Recorded by", cell: (entry) => entry.recordedBy },
      { name: "Entry", className: "entry", cell: (entry) => <div>{entry.title}{entry.detail && <span className="step-note">{entry.detail}</span>}
        {entry.change && <span className="step-note">Status: {entry.change}</span>}
        {entry.result && <details><summary>Technical details</summary><RawRecord value={entry.result} /></details>}</div> }]} />
  </details>;
}

/** `error` says why the rest of the history could not be added. */
export function CaseTimeline({ detail, history, next, names, loading, error, onMore, onRun }: {
  detail: JourneyDetailData; history: JourneyHistoryData; next: NextAction | null; names: (id: string) => string | undefined;
  loading: boolean; error?: string; onMore: () => void; onRun: (id: string) => void;
}) {
  const entries = caseEntries(history, detail, names), steps = entries.filter((entry) => !entry.routine), buttons = runButtons(entries);
  // Messages and actions load in separate pages, so a later step can be known before the ones leading up to it.
  const until = completeUntil(history), apart = (step?: CaseEntry) => !!step && Date.parse(step.at) > until;
  const more = history.interactions.has_more || history.events.has_more, total = history.interactions.total + history.events.total;
  const leasing = detail.journey.workflow === "LEASING", list = useRef<HTMLOListElement>(null), before = useRef<CaseEntry[]>(undefined);
  // The button goes away with the last part of the history. The keyboard then goes on with the first step that was not there before.
  useEffect(() => {
    if (loading || !before.current) return;
    const known = new Set(before.current.map(({ id }) => id)), first = steps.findIndex(({ id }) => !known.has(id));
    if (document.activeElement === document.body) list.current?.querySelectorAll<HTMLElement>("li")[Math.max(0, first)]?.focus();
    before.current = undefined;
  });
  const who: Record<Lane, string> = { customer: label(detail.subject.kind), rules: leasing ? "Rules" : "Safety rules",
    ai: aiLaneName(entries), team: "Your team" };
  return <section className="color-block case-history" data-color="sky" aria-label="Case history" aria-busy={loading}>
    <div className="card-head"><h2>Case history</h2><p>{steps.length} {steps.length === 1 ? "step" : "steps"}{more ? " so far" : ""}</p></div>
    {next && <WhatIsNext next={next} place={leasing ? "leasing" : "maintenance"} id={detail.journey.id} />}
    <div className="block-card light-table case-steps">
      {steps.length > 0 && <div className="step-names" aria-hidden="true"><span>What happened</span><span>Who</span><span>When</span></div>}
      <ol ref={list}>{steps.map((entry, index) => <Step key={entry.id} entry={entry} who={entry.demo ? entry.recordedBy : who[entry.lane]} run={buttons.get(entry.id)} onRun={onRun}
        unjoined={apart(entry)} joined={index < steps.length - 1 && !apart(entry) && !apart(steps[index + 1])} />)}</ol>
      {!steps.length && <p>No messages or actions have been recorded.</p>}
      {more && <div className="case-more">{steps.some(apart) && <p>Steps with a plain dot came later. The entries between them are not loaded yet.</p>}
        <ActionButton variant="outline" blocked={loading} onPress={() => { before.current = steps; onMore(); }}>Load more case history</ActionButton>
        {loading && <p role="status">Loading case history…</p>}
        {error && <p className="data-error" role="alert">{error}</p>}</div>}
      <FullRecord entries={entries} total={total} />
    </div>
  </section>;
}
