import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * A button that saves something, or leads to that. While `blocked` it does nothing but stays where the keyboard is,
 * which a disabled button would lose. It also ignores the second click of a double click, because that one could reach
 * a button that has only just appeared in the same place.
 */
export function ActionButton({ blocked = false, onPress, className, ...props }: Omit<ComponentProps<typeof Button>, "onClick"> & { blocked?: boolean; onPress?: () => void }) {
  return <Button {...props} className={cn("aria-disabled:cursor-default aria-disabled:opacity-60", className)} aria-disabled={blocked || undefined}
    onClick={(event) => { if (blocked || event.detail > 1) event.preventDefault(); else onPress?.(); }} />;
}
