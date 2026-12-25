"use client";

import { useState } from "react";
import { Toast } from "@/components/ui/toast";
import { useHere } from "@/components/ui/use-here";
import { caseLink, passOn, type ShortMessage } from "@/components/ui/use-message";
import { undoReview } from "@/lib/today-api";

/** What was just saved. After a review it also says which case and work order the review was about, so it can be undone. `report` is a report that can be opened on the same page. */
export type Message = ShortMessage & { review?: { task: string; order: string }; report?: string };

/** The message at the bottom of Today and Maintenance. `onUndone` runs once a review has been taken back. */
export function TodayMessage({ message, onClose, onUndone, onOpen }: { message?: Message; onClose: () => void; onUndone: (message: Message) => void;
  onOpen?: (report: string) => void }) {
  // A try belongs to the message it was made from, so the next message starts without one.
  const [last, setLast] = useState<{ message?: Message; busy?: boolean; error?: string }>({});
  const { busy, error } = last.message === message ? last : {}, review = message?.review, report = message?.report, here = useHere();
  async function undo() {
    if (busy || !message || !review) return;
    setLast({ message, busy: true });
    try {
      await undoReview(review.order);
    } catch (failure) {
      // On another page there is no button to try again.
      if (!here.current) return passOn({ text: `${message.text}. The review could not be taken back. Open the case to see what was saved.`, go: caseLink(review.task) });
      return setLast({ message, error: failure instanceof Error ? failure.message : "Try again." });
    }
    onUndone(message);
  }
  return <Toast text={error ? `Undo did not finish. ${error}` : message?.text} go={message?.go} onClose={onClose}
    action={review ? { name: busy ? "Undoing…" : error ? "Try again" : "Undo", busy, onPress: () => void undo() }
      : report && onOpen ? { name: "Open report", onPress: () => onOpen(report) } : undefined} />;
}
