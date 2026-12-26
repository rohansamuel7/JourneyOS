import { useEffect, useRef } from "react";
import { announceRecords, recordsChanged } from "@/lib/api";

const minute = 60_000;

/**
 * Reads the page again when someone comes back to its tab after a minute or more without a save or a refresh, because
 * something may have been saved elsewhere. `read` does what the Refresh button does, and the menu is read again as well.
 */
export function useReturn(read: () => void) {
  const latest = useRef(read);
  useEffect(() => { latest.current = read; });
  useEffect(() => {
    let last = Date.now();
    const onRead = () => { last = Date.now(); };
    const onReturn = () => {
      if (document.hidden || Date.now() - last < minute) return;
      announceRecords();
      latest.current();
    };
    window.addEventListener(recordsChanged, onRead);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      window.removeEventListener(recordsChanged, onRead);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, []);
}
