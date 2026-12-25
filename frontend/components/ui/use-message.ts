import { useCallback, useState } from "react";
import { useHere } from "@/components/ui/use-here";

/** A short message for the bottom of the window. `go` is a page that can be opened from it. */
export type ShortMessage = { text: string; go?: { name: string; href: string } };

export const caseLink = (id: string) => ({ name: "View case", href: `/journeys/${id}` });

/** Sent on the window with a message that came after its page was left. The frame around the pages shows it. */
export const messageLeft = "journeyos-message-left";
export const passOn = (detail: ShortMessage) => { window.dispatchEvent(new CustomEvent(messageLeft, { detail })); };

/** The message of one page. `tell` also works after the page was left, and then the next page shows the message. */
export function useMessage<Message extends ShortMessage>() {
  const [message, setMessage] = useState<Message>(), here = useHere();
  const tell = useCallback((next?: Message) => { if (here.current) setMessage(next); else if (next) passOn(next); }, [here]);
  return { message, setMessage, tell };
}
