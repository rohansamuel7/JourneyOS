import { useLayoutEffect, useRef } from "react";

/**
 * Whether this part of the page is still there. An answer can come after it has gone. A page is marked as gone before
 * any effect of its parts ends, so what these say at the end is already meant for the next page.
 */
export function useHere() {
  const here = useRef(true);
  useLayoutEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  return here;
}
