import { Fragment } from "react";
import { TryAgain } from "@/components/ui/try-again";
import { actionColor, headline, howTheyRan, resultOf, whatDone, type AiActions, type LatestActions } from "@/lib/ai-actions";
import { partOfReports } from "@/lib/emergency";

const marks: Record<string, string> = { SUCCEEDED: "m5 12.5 4.5 4.5L19 7.5", RUNNING: "M6 12v.1M12 12v.1M18 12v.1" };
const needsYou = "M12 5v8M12 18.5v.1", unfinished = "m7 7 10 10M17 7 7 17";

/** Says when an action about an emergency can be without its label. */
export function LabelsMissing({ data: { emergencies, cut } }: { data: AiActions }) {
  return emergencies && !cut ? null : <p role="alert">{emergencies ? partOfReports : "The maintenance reports could not be loaded, so an emergency may have no label."}</p>;
}

/** The headline, and a block for each of the latest actions. A check means finished, and "!" that it still needs someone. */
export function ActivitySummary({ data, failed, busy, chosen, onFind, onRetry }: { data?: LatestActions; failed: boolean; busy: boolean; chosen?: string;
  onFind: (id: string) => void; onRetry: () => void }) {
  const runs = data?.page.items ?? [], total = data?.page.total ?? 0, needed = data?.needed, ran = howTheyRan(runs);
  const allDone = runs.every(({ status }) => status === "SUCCEEDED");
  const retry = <TryAgain onPress={onRetry} />;
  return <section className="activity-top" aria-label="Summary" aria-busy={!!data && busy}>
    <div className="activity-words">
      <h1>{data ? headline(total, data.finished, runs.length, needed?.size).split(/(?<=\.) /).map((sentence, index) => <Fragment key={sentence}>{index > 0 && " "}<span>{sentence}</span></Fragment>) : failed ? "What the AI did could not be loaded." : "Checking what the AI did…"}</h1>
      {!data ? failed ? <div role="alert"><p>Check that the application is running, then try again.</p>{retry}</div> : <p role="status">Loading the latest actions.</p>
        : !runs.length ? <p>Save a customer message or a repair report, and what the AI does with it appears here.</p> : <>
          <p>{total > runs.length ? `These blocks are its latest ${runs.length} actions.` : `Every block is one thing it ${allDone ? "finished" : "started"}.`} Tap a block to find it below.</p>
          {ran && <p className="activity-mode">{ran}</p>}
          {!needed && <div role="alert"><p>Whether any of them still needs you could not be checked.</p>{retry}</div>}
          <LabelsMissing data={data} />
          {failed && <div role="alert"><p>The newest actions could not be loaded. These are the ones from before.</p>{retry}</div>}</>}
    </div>
    {runs.length > 0 && <div className="action-blocks" role="group" aria-label="Actions" data-many={runs.length > 12 || undefined}>{runs.map((run, index) => {
      const { needs, text } = resultOf(run, needed);
      return <button key={run.id} type="button" className="action-block" data-color={actionColor(run, needs)} aria-pressed={run.id === chosen}
        aria-label={[`Action ${index + 1}`, whatDone(run), data?.emergencies?.has(run.id) && "emergency", text !== "Done" && text.toLowerCase()].filter(Boolean).join(", ")} onClick={() => onFind(run.id)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={needs ? needsYou : marks[run.status] ?? unfinished} /></svg></button>;
    })}</div>}
  </section>;
}
