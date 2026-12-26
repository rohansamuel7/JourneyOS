import type { CSSProperties } from "react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...values: ClassValue[]) {
  return twMerge(clsx(values));
}

/**
 * Writes the chosen case into the address, without a new step in the browser's history. A reload and the Back button then
 * lead back to this case, and not to the one that the page starts with.
 */
export function rememberCase(id?: string) {
  window.history.replaceState(null, "", id ? `?case=${encodeURIComponent(id)}` : window.location.pathname);
}

/** About how many letters wide the longest word is. A narrow letter counts a little over half, and an "m" or a "w" one and a half. */
export const longestWord = (text: string): number => Math.max(...text.split(/\s+|(?<=-)/).map((word) =>
  word.length - 0.4 * (word.match(/[fijlrt]/g)?.length ?? 0) + 0.5 * (word.match(/[mw]/gi)?.length ?? 0)));

/** For a heading with a name: the largest size at which its longest word stays in one piece. 100cqi is the room there is, and a letter is at most 0.62 of the size. */
export const fit = (name: string) => ({ "--fit": `calc(100cqi / 0.62 / ${longestWord(name)})` }) as CSSProperties;
