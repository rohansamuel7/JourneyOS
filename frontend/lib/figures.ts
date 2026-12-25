import { counted } from "./today";
import type { Metric, MetricName, MetricsResponse } from "./records";

/** The periods the figures can cover. The API takes any length, and these two are the ones offered. */
export const periods = [{ hours: 24, name: "Last 24 hours" }, { hours: 168, name: "Last 7 days" }];

/** Minutes under an hour. Works from the saved seconds, because the API rounds its own value to a tenth of an hour. */
export function duration(seconds: number): string {
  const minutes = Math.round(seconds / 60), hours = seconds / 3600;
  if (minutes >= 60) return `${(hours < 10 ? Number(hours.toFixed(1)) : Math.round(hours)).toLocaleString("en-US")} hr`;
  return minutes || !seconds ? `${minutes} min` : "<1 min";
}

function wonBack(won: number, all: number): string {
  if (all === 1) return won ? "The only leasing case came back" : "The only leasing case has not come back";
  return `${won ? counted(won) : "None"} of ${counted(all).toLowerCase()} leasing cases came back`;
}

/**
 * One of the four cards. `back` is what a click shows, and `more` the rest of the rule. Both are listed under
 * "How these are counted". `share` is how much of the drawing is filled in, from 0 to 1. Without it there is no drawing.
 */
export type Figure = { key: MetricName; name: string; value: string; none?: boolean; back: string; more?: string; share?: number };

export function figures({ metrics }: MetricsResponse, hours: number): Figure[] {
  const period = `the ${(periods.find((item) => item.hours === hours) ?? periods[0]).name.toLowerCase()}`;
  const { active_journeys: open, leasing_recovery_rate: leasing, average_maintenance_resolution_time: time,
    duplicate_maintenance_work_orders_prevented: repeats } = metrics;
  const cases = leasing.denominator ?? 0, repairs = time.denominator ?? 0, average = repairs ? time.numerator / repairs : 0;
  // Under an hour an hour is the better measure. A longer time would always fill that one.
  const dial = average < 3600 ? { name: "hour", seconds: 3600 } : { name: "day", seconds: 24 * 3600 };
  const count = ({ value }: Metric, share = 1) => value === null ? { value: "Not available", none: true } : { value: value.toLocaleString("en-US"), share };
  return [
    { key: "active_journeys", name: "Open cases", ...count(open), back: `Cases still open at the end of ${period}.` },
    { key: "leasing_recovery_rate", name: "Leasing won back", share: cases ? leasing.numerator / cases : 0,
      ...(cases ? { value: `${leasing.numerator} of ${cases}`, back: `${wonBack(leasing.numerator, cases)} in ${period}.` }
        : { value: "No cases", none: true, back: "No leasing cases first needed an alternative in this period." }),
      more: "A case counts when it first needed an alternative in this period. It came back once the customer accepted an offer." },
    { key: "average_maintenance_resolution_time", name: "Time to resolve", share: Math.min(1, average / dial.seconds),
      ...(repairs ? { value: duration(average), back: `Average across ${counted(repairs).toLowerCase()} resolved ${repairs === 1 ? "case" : "cases"}. The dial is one full ${dial.name}.` }
        : { value: "No cases", none: true, back: "No maintenance cases were resolved in this period." }),
      more: "The time runs from the report to the finished repair, for cases resolved in this period." },
    { key: "duplicate_maintenance_work_orders_prevented", name: "Duplicates avoided", ...count(repeats, Math.min(1, (repeats.value ?? 0) / 3)),
      back: "Reports linked to an existing work order, not a new one.", more: "Only reports from this period count." },
  ];
}
