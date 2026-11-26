import { label, rent } from "./format";

/** Translate internal seed markers for display without changing stored evidence. */
export function humanLabel(value: string): string {
  return label(value);
}

export function displayMessage(message: string | null, eventType = "Activity recorded"): string {
  if (!message) return humanLabel(eventType);
  if (!/^Synthetic fixture:/i.test(message)) return message;
  const marker = message.slice(message.lastIndexOf(":") + 1).trim();
  const states: Record<string, string> = {
    CLOSED: "Case closed", RESOLVED: "Issue resolved", IN_PROGRESS: "Work in progress",
    RECOVERED: "Offer accepted", ACTIVE: "Search active", AT_RISK: "Journey at risk",
    ALTERNATIVE_OFFERED: "Alternative offered", LOST: "Search ended",
  };
  if (states[marker]) return states[marker];
  if (/^Synthetic fixture:\s*offer:/i.test(message)) return "Offer recorded";
  return humanLabel(eventType);
}

export function shortTime(value: string): string {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(value));
}

export function readableRationale(value: string): string {
  return value.replace(/\b(\d+) USD cents\b/g, (_, cents: string) => rent(Number(cents)))
    .replaceAll("Same saved property/location", "Same property")
    .replaceAll("saved maximum budget", "budget")
    .replaceAll("saved requirements", "customer needs");
}
