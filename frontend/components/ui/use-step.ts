import { useEffect, useRef } from "react";
import { unclear } from "@/components/ui/action-outcome";
import { useHere } from "@/components/ui/use-here";
import { useMutation, type Saved } from "@/components/ui/use-mutation";
import { displayMessage } from "@/lib/presentation";

/**
 * Saves the steps of one open case. The case can close before an answer is there, or while a step is not confirmed yet.
 * What it can no longer show itself then goes to `onClosed`, with the `words` that were written for the step. `look`
 * says how to see what was saved, such as "Open the case", and `onChange` asks for newer records.
 */
export function useStep<Step extends { words?: string }, Result extends Saved>({ look, send, onSaved, onChange, onClosed }: {
  look: string; send: (step: Step, again: boolean) => Promise<Result>; onSaved: (result: Result, step: Step) => void; onChange: () => void; onClosed: (text: string) => void;
}) {
  const here = useHere(), leave = useRef<() => void>(undefined), unconfirmed = `We could not confirm the last step. ${look} to see what was saved.`;
  const tellLater = (text: string, { words }: Step) => onClosed(words ? `${text} You wrote: “${words}”` : text);
  const action = useMutation<Step, Result>(send, (result, step) => {
    if (!here.current && unclear(result)) onClosed(displayMessage(result.reply));
    onSaved(result, step);
    onChange();
  }, (message, uncertain, step) => {
    if (!here.current) tellLater(uncertain ? unconfirmed : message, step);
    // After a refusal the case on screen is not the saved one. An uncertain save is checked with its own button first.
    if (!uncertain || !here.current) onChange();
  });
  const { pending, retry } = action;
  // The button that checks an unconfirmed step goes away with its case, so the message says it then.
  useEffect(() => { leave.current = pending && retry ? () => { tellLater(unconfirmed, pending); onChange(); } : undefined; });
  useEffect(() => () => leave.current?.(), []);
  return action;
}
