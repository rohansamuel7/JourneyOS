"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { announceRecords } from "@/lib/api";
import { howTheyRan } from "@/lib/ai-actions";
import { finishedOf, finishedSentence, loadPerformance, whereToLook, type Performance } from "@/lib/ai-performance";
import "./performance.css";

const arc = "M20 112a90 90 0 0 1 180 0";
/** The whole arc is every action, and the dark part is what was finished. The mark is only there when that is all of them. */
const Gauge = ({ share }: { share: number }) => <svg width="220" height="128" viewBox="0 0 220 128" fill="none" strokeWidth="26" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  {share < 1 && <path d={arc} stroke="var(--yellow-shade)" />}
  {share > 0 && <path d={arc} stroke="var(--block-text)" pathLength={1} strokeDasharray={share < 1 ? `${share} 1` : undefined} />}
  {share === 1 && <path d="m78 88 22 22 42-46" stroke="var(--coral-strong)" strokeWidth="16" />}</svg>;

const figure = (value: number) => value.toLocaleString("en-US");

/** What the AI finished, and what still needs someone. Both are counted from the saved actions. */
export function PerformanceNumbers({ revision, onRetry }: { revision: number; onRetry: () => void }) {
  const [state, setState] = useState<{ revision: number; data?: Performance; failed?: boolean }>();
  useEffect(() => {
    const controller = new AbortController();
    loadPerformance(controller.signal).then((data) => { if (!controller.signal.aborted) setState({ revision, data }); })
      .catch(() => { if (!controller.signal.aborted) setState((before) => ({ revision, data: before?.data, failed: true })); });
    return () => controller.abort();
  }, [revision]);

  const busy = state?.revision !== revision, data = state?.data, failed = !busy && !!state?.failed;
  const runs = data?.runs.items ?? [], finished = finishedOf(runs), waiting = data?.waiting, count = waiting?.items.length ?? 0, ran = howTheyRan(runs);
  const retry = <Button variant="outline" onClick={() => { announceRecords(); onRetry(); }}>Try again</Button>;
  return <section className="numbers" aria-label="Summary" aria-busy={!!data && busy}>
    <div className="number-block" data-color="yellow" role="group" aria-label="Finished actions">
      <div className="number-words"><h2>Actions finished</h2>
        <p className="number" data-long={runs.length > 99 || undefined}>{data ? `${figure(finished)} of ${figure(runs.length)}` : "\u00a0"}</p>
        {!data ? failed ? <div role="alert"><p>The saved actions could not be loaded. Check that the application is running, then try again.</p>{retry}</div> : <p role="status">Counting the saved actions…</p> : <>
          <p>{finishedSentence(runs)}</p>
          {ran && <p>{ran}</p>}
          {data.runs.has_more && <p>Counted from the latest {figure(runs.length)} actions.</p>}
          {failed && <div role="alert"><p>The newest actions could not be loaded. These numbers are from before.</p>{retry}</div>}</>}</div>
      <Gauge share={runs.length ? finished / runs.length : 0} />
    </div>
    <div className="number-block" data-color="pink" role="group" aria-label="Actions that need a person">
      <div><h2>{count === 1 ? "Still needs a person" : "Still need a person"}</h2>
        <p className="number">{waiting ? `${figure(count)}${waiting.more ? "+" : ""}` : "\u00a0"}</p>
        {data && !waiting && <div role="alert"><p>This could not be counted, because the cases could not be loaded.</p>{retry}</div>}
        {waiting && !count && <p>{runs.length ? "No action is waiting for you now." : "Nothing is waiting for you."}</p>}</div>
      {waiting && <Button asChild><Link href={count ? whereToLook(waiting.items, runs) : "/activity"}>{count ? `See which ${count === 1 ? "one" : "ones"}` : "Open AI activity"}</Link></Button>}
    </div>
  </section>;
}
