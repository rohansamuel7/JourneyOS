import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { announceRecords } from "@/lib/api";

/**
 * Loads records again that could not be read, and with them the counts in the menu. The button goes away with its
 * message, so the keyboard first moves to the part of the page that it stands in.
 */
export function TryAgain({ onPress, ...props }: Omit<ComponentProps<typeof Button>, "onClick"> & { onPress: () => void }) {
  return <Button variant="outline" {...props} onClick={({ currentTarget }) => {
    const part = currentTarget.closest<HTMLElement>("section, main")!;
    if (!part.hasAttribute("tabindex")) part.tabIndex = -1;
    part.focus({ preventScroll: true });
    announceRecords();
    onPress();
  }}>Try again</Button>;
}
