import { useCallback, useRef, type FocusEvent, type RefObject } from "react";

/**
 * Keeps the keyboard in the block of a page where it was. A step often removes the button that started it, and an offer
 * that runs out removes the answers to it. `keep` brings the keyboard back to its block after that, and `back` always
 * does. The page itself stays where it is, because someone may be reading another part of it. Only with `show` it moves
 * to a block that is not on screen. `blocks` is the selector of the blocks, which need a tabindex. `otherwise` is used
 * once such a block has gone too.
 */
export function useKeptFocus(blocks: string, otherwise: RefObject<HTMLElement | null>) {
  const block = useRef<HTMLElement>(null), inside = useRef(false);
  const back = useCallback((show = false) => {
    const place = block.current?.isConnected ? block.current : otherwise.current;
    place?.focus({ preventScroll: true });
    if (!show || !place) return;
    const { top, bottom } = place.getBoundingClientRect();
    if (bottom <= 0 || top >= window.innerHeight) place.scrollIntoView({ block: "start" });
  }, [otherwise]);
  const keep = useCallback(() => { if (inside.current && document.activeElement === document.body) back(); }, [back]);
  const handlers = {
    onFocus: ({ target }: FocusEvent<HTMLElement>) => {
      const found = target.closest<HTMLElement>(blocks);
      inside.current = !!found;
      block.current = found ?? block.current;
    },
    // This runs when someone leaves a control, but not when the control itself is removed. While another window is in front, the control keeps its place.
    onBlur: ({ target }: FocusEvent<HTMLElement>) => { if (document.activeElement !== target) inside.current = false; },
  };
  return { handlers, keep, back };
}
