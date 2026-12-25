import type { ReactNode } from "react";

/** The approved design's own icons, one for each part of the application, and a wrench for a single repair. */
const drawings = {
  today: <><circle cx="12" cy="12" r="4.2" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" /></>,
  leasing: <><circle cx="8" cy="15" r="4.5" /><path d="m11.5 11.5 8-8M16 7l3 3" /></>,
  maintenance: <path d="M20 7.5a5 5 0 0 1-6.6 4.7L7 18.6a2 2 0 0 1-2.8-2.8l6.4-6.4A5 5 0 0 1 16.5 3.5L13.8 6.2l.7 3 3 .7z" />,
  repair: <><path d="M14.7 6.3a4 4 0 0 0 5 5L11 20a2.8 2.8 0 0 1-4-4l8.7-8.7" /><path d="M14.7 6.3a4 4 0 0 1 4.8-2.6l-2.6 2.6 1 2 2 .9 2-2.4a4 4 0 0 1-2.2 4.5" /></>,
  cases: <><circle cx="9" cy="8" r="3.6" /><path d="M3 20c0-8 12-8 12 0M16 5.2a3.2 3.2 0 0 1 0 6M18 14.5c2 .8 3 2.7 3 5.5" /></>,
  connections: <><circle cx="6" cy="12" r="3" /><circle cx="18" cy="6" r="3" /><circle cx="18" cy="18" r="3" /><path d="m8.7 10.6 6.6-3.2M8.7 13.4l6.6 3.2" /></>,
  activity: <path d="M3 12h4l3-8 4 16 3-8h4" />,
  performance: <path d="M5 20v-7M12 20V4M19 20v-11" />,
} satisfies Record<string, ReactNode>;

export type AreaIconName = keyof typeof drawings;

export function AreaIcon({ name }: { name: AreaIconName }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{drawings[name]}</svg>;
}
