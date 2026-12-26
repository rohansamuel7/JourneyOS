"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { flushSync } from "react-dom";
import { SafetyGuidance } from "@/components/safety-guidance";
import { Button } from "@/components/ui/button";
import { When } from "@/components/ui/when";
import type { Stage } from "@/lib/attention";
import { aboutCase, type CaseItem } from "@/lib/case-list";
import { inSentence, label } from "@/lib/format";
import { loadLatestUpdate, type LatestUpdate } from "@/lib/journey-api";
import "./today.css";
import "./cases.css";

const columns: [Stage, string, string][] = [["NEEDS", "Needs you", "pink"], ["UNDER_WAY", "Under way", "sky"], ["DONE", "Done", "mint"]];
const few = 8;

/** The opened part of a card. Its newest entry is read when it opens, and again when the cases were. */
function CaseMore({ item: { id, kind, safety }, revision }: { item: CaseItem; revision: number }) {
  const [latest, setLatest] = useState<LatestUpdate | "NONE" | "FAILED">(), [attempt, setAttempt] = useState(0), where = kind === "LEASING" ? "leasing" : "maintenance";
  useEffect(() => {
    const controller = new AbortController();
    loadLatestUpdate(id, controller.signal).then((found) => { if (!controller.signal.aborted) setLatest(found ?? "NONE"); })
      .catch(() => { if (!controller.signal.aborted) setLatest("FAILED"); });
    return () => controller.abort();
  }, [id, revision, attempt]);
  return <div className="rise">
    <SafetyGuidance notice={safety} />
    <div className="board-more" tabIndex={-1}>
      <div className="board-latest" aria-live="polite">{!latest ? <p className="task-loading">Loading the latest update…</p>
        : latest === "NONE" ? <p>No updates recorded.</p>
        : latest === "FAILED" ? <p>The latest update could not be loaded. <button type="button" className="text-link" onClick={({ currentTarget }) => {
          // The button goes away, and the keyboard stays in the card.
          currentTarget.closest<HTMLElement>(".board-more")!.focus({ preventScroll: true });
          setLatest(undefined); setAttempt((value) => value + 1); }}>Try again</button></p>
        : <><p>Latest update: {latest.title}</p><p className="board-time"><When at={latest.at} /></p></>}</div>
      <div className="actions"><Button asChild className="board-go"><Link href={`/${where}?case=${id}`}>Open in {where}</Link></Button>
        <Link className="text-link" href={`/journeys/${id}`}>View full case</Link></div></div>
  </div>;
}

/** One column. `more` means that not every case was read, and `filtered` that some are left out on purpose. */
function Column({ name, color, cases, opened, revision, more, filtered, onOpen }: { name: string; color: string; cases: CaseItem[]; opened?: string;
  revision: number; more: boolean; filtered: boolean; onOpen: (id?: string) => void }) {
  const [limit, setLimit] = useState(few), list = useRef<HTMLUListElement>(null);
  // An emergency is never one of those behind "Show more".
  const shown = cases.slice(0, Math.max(limit, cases.filter(({ urgency }) => urgency === "EMERGENCY").length));
  function showMore() {
    flushSync(() => setLimit(shown.length + few));
    // The keyboard goes on with the first case that was not there before.
    list.current?.children[shown.length]?.querySelector("button")?.focus();
  }
  return <section className="color-block board-column" data-color={color} aria-label={name}>
    <h2>{name} <span className="count">{cases.length}{more && "+"}</span></h2>
    {shown.length ? <ul className="block-cards" ref={list}>{shown.map((item) => {
      const { id, kind, who, status, urgency } = item, open = id === opened;
      // A card says first where its case stands, but an emergency says what the danger is.
      const [title, about] = urgency === "EMERGENCY" ? [aboutCase(item), inSentence(status.text)] : [status.text, aboutCase(item)];
      return <li key={id} className="board-card">
      <button type="button" className="board-button" aria-expanded={open} onClick={() => onOpen(open ? undefined : id)}>
        <span className="board-strip" data-kind={kind} />
        <span className="task-words"><strong>{title} </strong><span>{who}, {item.issue && <span className="sr-only">{label(kind)}, </span>}{about} </span></span>
        {urgency && <span className="task-chip" data-urgency={urgency}>{urgency === "EMERGENCY" ? "Emergency" : "Urgent"}</span>}</button>
      {open && <CaseMore item={item} revision={revision} />}</li>; })}</ul>
      : <p className="board-none">{filtered ? "No matches here." : "No cases here."}</p>}
    {cases.length > shown.length && <Button variant="outline" onClick={showMore}>Show more<span className="sr-only"> of {name}</span></Button>}
  </section>;
}

/** Everyone in three columns. One card is open at a time. */
export function CaseBoard({ cases, ...rest }: { cases: CaseItem[]; opened?: string; revision: number; more: boolean; filtered: boolean; onOpen: (id?: string) => void }) {
  return <div className="board-columns">{columns.map(([stage, name, color]) =>
    <Column key={stage} name={name} color={color} cases={cases.filter((item) => item.stage === stage)} {...rest} />)}</div>;
}
