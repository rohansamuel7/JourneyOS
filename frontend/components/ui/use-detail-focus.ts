import { useCallback, useEffect, useRef } from "react";

/**
 * Moves the keyboard, and the page if needed, to the details of a record someone chose. With `shownId` this happens
 * whenever the details of another record appear. `focus` is for choosing the same one again.
 */
export function useDetailFocus(shownId?: string | null) {
  const ref = useRef<HTMLDivElement>(null);
  const focus = useCallback(() => {
    const details = ref.current;
    if (!details) return;
    details.focus({ preventScroll: true });
    // Beside the list the details are already on screen, so the page stays where it is. Below it they may only just show.
    const { top, left } = details.getBoundingClientRect(), beside = left > details.parentElement!.getBoundingClientRect().left + 1;
    if (top >= 0 && top < window.innerHeight * (beside ? 0.75 : 0.5)) return;
    details.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, []);
  useEffect(() => { if (shownId) focus(); }, [shownId, focus]);
  return { ref, focus };
}
