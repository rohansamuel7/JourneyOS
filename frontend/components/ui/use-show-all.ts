import { useRef, useState } from "react";
import { flushSync } from "react-dom";

/**
 * For a "Show all" button, which goes away once it is pressed. The keyboard then goes on with the first row that was not
 * there before. `ref` belongs to the block around the rows, and `rows` is the selector of what can be pressed in each row.
 */
export function useShowAll<Block extends HTMLElement = HTMLElement>(rows: string) {
  const ref = useRef<Block>(null), [all, setAll] = useState(false);
  function showAll() {
    const before = ref.current!.querySelectorAll(rows).length;
    flushSync(() => setAll(true));
    ref.current!.querySelectorAll<HTMLElement>(rows)[before]?.focus();
  }
  return { ref, all, showAll };
}
