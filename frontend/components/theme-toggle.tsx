"use client";

import { useSyncExternalStore } from "react";
import { NeighborhoodScene } from "@/components/neighborhood-scene";

const preferenceKey = "journeyos-theme";
const themeEvent = "journeyos-theme-change";
type Theme = "light" | "dark";

function readPreference(): Theme | null {
  try {
    const stored = localStorage.getItem(preferenceKey);
    return stored === "light" || stored === "dark" ? stored : null;
  } catch { return null; }
}

function subscribe(notify: () => void) {
  const system = window.matchMedia("(prefers-color-scheme: dark)");
  const synchronize = () => {
    document.documentElement.dataset.theme = readPreference() ?? (system.matches ? "dark" : "light");
    notify();
  };
  // Storage can be unavailable; the toggle still works for this browser session.
  const onSystemChange = () => { if (readPreference() === null) synchronize(); };
  const onStorage = (event: StorageEvent) => { if (event.key === preferenceKey || event.key === null) synchronize(); };
  synchronize();
  window.addEventListener("storage", onStorage);
  window.addEventListener(themeEvent, notify);
  system.addEventListener("change", onSystemChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(themeEvent, notify);
    system.removeEventListener("change", onSystemChange);
  };
}

const getSnapshot = (): Theme => document.documentElement.dataset.theme === "dark" ? "dark" : "light";
const getServerSnapshot = (): Theme => "light";

export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const next = theme === "dark" ? "light" : "dark";
  return <button type="button" className="theme-toggle" aria-pressed={theme === "dark"}
    onClick={() => {
      try { localStorage.setItem(preferenceKey, next); } catch { /* Retain the selected theme in the current document. */ }
      document.documentElement.dataset.theme = next;
      window.dispatchEvent(new Event(themeEvent));
    }}>
    {/* Both are here and the page's theme shows one of them, so the right one is there from the first paint. */}
    <span data-to="dark">Switch to night</span><span data-to="light">Switch to day</span>
    <span className="orb" aria-hidden="true" /><NeighborhoodScene />
  </button>;
}
