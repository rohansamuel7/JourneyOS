"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { flushSync } from "react-dom";
import { ActivityList, type ActivityFilter } from "@/components/activity-list";
import { ActivitySummary } from "@/components/activity-summary";
import { AgentActivity } from "@/components/agent-activity";
import { AIStatus } from "@/components/ai-status";
import { RunEvidence } from "@/components/run-evidence";
import { useDetailFocus } from "@/components/ui/use-detail-focus";
import { useReturn } from "@/components/ui/use-return";
import { useShowAll } from "@/components/ui/use-show-all";
import { loadLatest, resultOf, type LatestActions } from "@/lib/ai-actions";
import "./activity.css";

/** What the AI did: the latest actions as blocks and as a list, the one that is chosen, and below that every action. */
export function ActivityWorkspace() {
  // The address says which action is chosen, so links from other pages work and a reload keeps it.
  const asked = useSearchParams().get("run");
  const [revision, setRevision] = useState(0), [state, setState] = useState<{ revision: number; data?: LatestActions; failed?: boolean }>();
  const [filter, setFilter] = useState<ActivityFilter>("ALL"), { ref: list, all, showAll } = useShowAll(".action-row");
  // A link to one action goes on to its details, as soon as what stands above them has its height.
  const [linked] = useState(asked), { ref: details, focus: showDetails } = useDetailFocus(state && linked);
  useEffect(() => {
    const controller = new AbortController();
    loadLatest(controller.signal).then((data) => { if (!controller.signal.aborted) setState({ revision, data }); })
      .catch(() => { if (!controller.signal.aborted) setState((before) => ({ revision, data: before?.data, failed: true })); });
    return () => controller.abort();
  }, [revision]);

  const busy = state?.revision !== revision, data = state?.data, runs = data?.page.items ?? [];
  // Without a choice it is the one that needs someone, or else the newest.
  const chosen = asked ?? (runs.find((run) => resultOf(run, data?.needed).needs) ?? runs[0])?.id;
  const choose = (id: string) => window.history.replaceState(null, "", `/activity?run=${encodeURIComponent(id)}`);
  /** From a block to its row, wherever that is in the list. */
  function find(id: string) {
    const row = () => list.current!.querySelector<HTMLElement>(`[data-run="${CSS.escape(id)}"]`);
    flushSync(() => setFilter("ALL"));
    if (!row()) showAll();
    choose(id);
    row()!.focus();
  }
  function open(id: string) {
    choose(id);
    showDetails();
  }
  const refresh = () => setRevision((value) => value + 1);
  useReturn(refresh);
  // What stands below the headline is loaded with it but shown after it. Otherwise it would move away from under the mouse.
  const waiting = !state;
  return <>
    <ActivitySummary data={data} failed={!busy && !!state?.failed} busy={busy} chosen={chosen} onFind={find} onRetry={refresh} />
    {data && runs.length > 0 && <ActivityList ref={list} data={data} filter={filter} all={all} chosen={chosen} onFilter={setFilter} onAll={showAll} onOpen={open} />}
    {chosen && <div ref={details} hidden={waiting} className="activity-chosen" tabIndex={-1} role="group" aria-label="Selected action"><RunEvidence key={chosen} id={chosen} revision={revision} /></div>}
    <AgentActivity hidden={waiting} revision={revision} chosen={chosen} onOpen={showDetails} onRefresh={refresh} />
    <AIStatus hidden={waiting} />
  </>;
}
