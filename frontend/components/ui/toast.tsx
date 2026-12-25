"use client";

import { useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { X } from "lucide-react";
import type { ShortMessage } from "@/components/ui/use-message";

const never = () => () => {}, placeId = "messages";

/**
 * Where every short message is drawn, above each other when there are two. It is outside the page's column, because an
 * older browser would put them at the end of that column instead, and it is there from the start, since a screen reader
 * may skip a message that arrives together with the box around it.
 */
export const ToastPlace = () => <div id={placeId} className="toast-place" aria-live="polite" />;

/**
 * A short message at the bottom of the window, which stays until it is closed. With an `action`, such as Undo, or a page
 * to `go` to, it also has a small cross, so it can be closed without doing that. `onClose` gets the control that had the
 * keyboard before the message did.
 */
export function Toast({ text, action, go, onClose }: Partial<ShortMessage> & { action?: { name: string; busy?: boolean; onPress: () => void }; onClose: (before: HTMLElement | null) => void }) {
  const place = useSyncExternalStore(never, () => document.getElementById(placeId), () => null), before = useRef<HTMLElement>(null), close = () => onClose(before.current);
  return place && text ? createPortal(<div className="toast rise" onFocus={({ currentTarget, relatedTarget }) => {
    if (!currentTarget.contains(relatedTarget)) before.current = relatedTarget instanceof HTMLElement ? relatedTarget : null;
  }}><span>{text}</span>
    {action ? <button type="button" aria-disabled={action.busy || undefined} onClick={action.onPress}>{action.name}</button>
      : go ? <Link href={go.href} onClick={close}>{go.name}</Link> : <button type="button" onClick={close}>Got it</button>}
    {(action || go) && <button type="button" className="toast-close" aria-label="Close message" onClick={close}><X size={18} aria-hidden="true" /></button>}</div>, place) : null;
}
