import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

/**
 * Says what is listed. The buttons appear only when there is another page to go to. While `busy` they do nothing,
 * because the rows on screen are about to change. They are not disabled then, which would lose the keyboard's place.
 */
export function Pager({ children, noun, offset, size, more, busy = false, onOffset }: {
  children?: ReactNode; noun: string; offset: number; size: number; more: boolean; busy?: boolean; onOffset: (offset: number) => void;
}) {
  const go = (to: number) => { if (!busy) onOffset(Math.max(0, to)); };
  return <div className="pager">{children && <p aria-live="polite">{children}</p>}
    {(offset > 0 || more) && <>
      <Button variant="outline" disabled={offset === 0} aria-disabled={busy} onClick={() => go(offset - size)}>Previous {noun}</Button>
      <Button variant="outline" disabled={!more} aria-disabled={busy} onClick={() => go(offset + size)}>Next {noun}</Button></>}
  </div>;
}
