import type { ComponentProps } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { announceRecords } from "@/lib/api";

/**
 * The one way to load newer records, and with them the counts in the menu. `records` tells a screen reader which ones,
 * because a page can have several of these. `compact` leaves only the icon, for a narrow place.
 */
export function RefreshButton({ records, compact = false, onClick, ...props }: { records: string; compact?: boolean } & ComponentProps<typeof Button>) {
  const name = `Refresh ${records}`;
  return <Button variant="outline" aria-label={name} title={compact ? name : undefined} {...props}
    onClick={(event) => { announceRecords(); onClick?.(event); }}><RefreshCw aria-hidden="true" />{!compact && "Refresh"}</Button>;
}
