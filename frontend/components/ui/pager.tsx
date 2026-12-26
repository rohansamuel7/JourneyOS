import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

const noWay = "cursor-default opacity-50 hover:bg-surface motion-safe:hover:translate-y-0";

/**
 * Says what is listed. The buttons appear only when there is another page to go to. At the first and the last page, and
 * while `busy`, because the rows on screen are about to change, a button does nothing. It is never disabled, which
 * would lose the keyboard's place.
 */
export function Pager({ children, noun, offset, size, more, busy = false, onOffset }: {
  children?: ReactNode; noun: string; offset: number; size: number; more: boolean; busy?: boolean; onOffset: (offset: number) => void;
}) {
  const way = (possible: boolean, to: number) => ({ "aria-disabled": busy || !possible, className: possible ? undefined : noWay,
    onClick: () => { if (possible && !busy) onOffset(Math.max(0, to)); } });
  return <div className="pager">{children && <p aria-live="polite">{children}</p>}
    {(offset > 0 || more) && <>
      <Button variant="outline" {...way(offset > 0, offset - size)}>Previous {noun}</Button>
      <Button variant="outline" {...way(more, offset + size)}>Next {noun}</Button></>}
  </div>;
}
