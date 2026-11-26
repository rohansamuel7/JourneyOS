"use client";

import { useSyncExternalStore } from "react";
import { Compass, Moon, Sun } from "lucide-react";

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
  return <button type="button" className="brand-mark theme-toggle" aria-label={`Switch to ${next} theme`}
    aria-pressed={theme === "dark"} title={`${theme === "dark" ? "Dark" : "Light"} theme · Switch to ${next}`}
    onClick={() => {
      try { localStorage.setItem(preferenceKey, next); } catch { /* Retain the selected theme in the current document. */ }
      document.documentElement.dataset.theme = next;
      window.dispatchEvent(new Event(themeEvent));
    }}>
    <Compass aria-hidden="true" />
    <span className="theme-toggle-state" aria-hidden="true">{theme === "dark" ? <Moon /> : <Sun />}</span>
  </button>;
}
