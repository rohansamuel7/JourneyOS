"use client";

import { useEffect, useState } from "react";
import { Toast } from "@/components/ui/toast";
import { messageLeft, type ShortMessage } from "@/components/ui/use-message";

/** Messages that came after their page was left. Each one stays until it is closed, and then the next one is shown. */
export function LeftMessages() {
  const [waiting, setWaiting] = useState<ShortMessage[]>([]);
  useEffect(() => {
    const add = (event: Event) => { const { detail } = event as CustomEvent<ShortMessage>; setWaiting((before) => [...before, detail]); };
    window.addEventListener(messageLeft, add);
    return () => window.removeEventListener(messageLeft, add);
  }, []);
  return <Toast {...waiting[0]} onClose={(before) => { setWaiting((list) => list.slice(1)); before?.focus({ preventScroll: true }); }} />;
}
