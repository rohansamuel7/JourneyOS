const hour = 3600000;
const eastern = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", ...options });
const hourOfDay = eastern({ hour: "numeric", hourCycle: "h23" }), clock = eastern({ hour: "numeric" }), weekday = eastern({ weekday: "short" });

export type Moment = { at: number; name?: string };
const inDays = (start: number, end: number) => end - start > 36 * hour;

/** When a chart reads its period: at both ends, and at each round Eastern time between them. The name is for the axis. */
export function moments(start: number, end: number): Moment[] {
  const days = inDays(start, end), found: Moment[] = [{ at: start }];
  for (let at = (Math.floor(start / hour) + 1) * hour; at < end; at += hour) {
    const time = Number(hourOfDay.format(at));
    if (time % (days ? 24 : 3) === 0) found.push({ at, name: days ? weekday.format(at) : time % 6 === 0 ? clock.format(at) : undefined });
  }
  return [...found, { at: end }];
}

/** Said beside the chart, because it cannot show what happened between two readings. */
export const howOften = (start: number, end: number): string => inDays(start, end) ? "Counted each midnight" : "Counted every 3 hours";

/** Whole numbers for the lines behind a count, from zero to just past the highest one. Never more than five lines. */
export function countLines(highest: number): number[] {
  let step = 1;
  while (highest / step > 4) step *= String(step).startsWith("2") ? 2.5 : 2; // 1, 2, 5, 10, 20, 50
  return Array.from({ length: Math.max(1, Math.ceil(highest / step)) + 1 }, (_, index) => index * step);
}
