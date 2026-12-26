import { CircleCheck, Info, TriangleAlert } from "lucide-react";
import { ActionButton } from "@/components/ui/action-button";
import { Button } from "@/components/ui/button";
import { label } from "@/lib/format";
import type { Saved } from "@/components/ui/use-mutation";
import { displayMessage } from "@/lib/presentation";

/** Answers that have not saved what was asked for, or not yet. They get no tick. */
const undecided = new Set(["CONFIRMATION_REQUIRED", "RUNNING"]);
/** An answer that is not a plain yes. It is shown in full, beside the case it is about. */
export const unclear = (saved: Saved) => saved.needs_review || saved.partial_effects || saved.run_status !== "SUCCEEDED" || undecided.has(saved.outcome);

/** What someone wrote for a step that is not possible any more, because the case was moved on somewhere else. `onDiscard` is for words that stay until someone takes them away. */
export function NotSaved({ words, onDiscard }: { words: string; onDiscard?: () => void }) {
  return <div className="notice" data-tone="warning"><TriangleAlert size={20} aria-hidden="true" /><p role="alert">Not saved: “{words}”</p>
    {/* The button goes away with the words, and the keyboard stays with the case. */}
    {onDiscard && <Button variant="outline" onClick={({ currentTarget }) => { currentTarget.closest<HTMLElement>("[tabindex]")?.focus({ preventScroll: true }); onDiscard(); }}>Discard note</Button>}</div>;
}

/** What the last action saved, why it failed, or a safe way to check one that was never confirmed. `blocked` is for a try that cannot start yet. */
export function ActionOutcome({ result, error, retryName, blocked, onRetry }: {
  result?: Omit<Saved, "run_status">; error?: string; retryName: string; blocked?: boolean; onRetry?: () => void;
}) {
  const review = !!result && (result.needs_review || result.partial_effects), waiting = !review && !!result && undecided.has(result.outcome);
  const Icon = review ? TriangleAlert : waiting ? Info : CircleCheck;
  return <>
    {/* Always here, because a screen reader may skip a message that arrives together with the box around it. */}
    <div className="outcome" aria-live="polite">{result && <div className="notice" data-tone={review ? "warning" : waiting ? undefined : "success"}><Icon size={20} aria-hidden="true" />
      <div><strong>{label(result.outcome)}</strong><p>{displayMessage(result.reply)}</p>
        {review && <p>This needs your attention. Review what was saved before continuing.</p>}</div></div>}</div>
    {onRetry ? <div className="notice" data-tone="warning" role="alert"><TriangleAlert size={20} aria-hidden="true" />
      <p>{error ?? "We could not confirm the last action yet. Check it before starting another."}</p>
      <ActionButton blocked={blocked} onPress={onRetry}>{retryName}</ActionButton></div> : error && <p className="data-error" role="alert">{error}</p>}
  </>;
}
