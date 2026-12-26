import type { Page } from "./records";

const clock: Intl.DateTimeFormatOptions = { timeZone: "America/New_York", month: "short", day: "numeric",
  hour: "numeric", minute: "2-digit", timeZoneName: "short" };
const thisYear = new Intl.DateTimeFormat("en-US", clock);
const otherYear = new Intl.DateTimeFormat("en-US", { ...clock, year: "numeric" });
const withSeconds = new Intl.DateTimeFormat("en-US", { ...clock, second: "2-digit" });
const easternYear = new Intl.DateTimeFormat("en-US", { timeZone: clock.timeZone, year: "numeric" });

/** The one time format on screen: "Dec 22, 2:13 PM EST", or EDT in summer. Records stay in UTC, as the API saves them. */
export function easternTime(value: string): string {
  const time = new Date(value);
  return (easternYear.format(time) === easternYear.format(new Date()) ? thisYear : otherYear).format(time);
}

const wholeDay = new Intl.DateTimeFormat("en-US", { timeZone: clock.timeZone, weekday: "long", month: "long", day: "numeric" });
/** "Wednesday, December 23", in the same time zone as every other time. */
export const easternDay = (at: number): string => wholeDay.format(at);

/** For the full record, where several entries can share a minute. */
export function easternTimeWithSeconds(value: string): string {
  return withSeconds.format(new Date(value));
}

export function rent(cents: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD",
    minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
}

/** "Juniper Court". The saved name ends in "(synthetic)", which only the raw records show. */
export const propertyName = (saved: string): string => saved.replace(/ \(synthetic\)$/, "");

/** What a table shows: "54 cases", or "Cases 26 to 50 of 54" when it has more than one page. `noun` is the word for several of them. */
export function shownOf(noun: string, { items, offset, total }: Pick<Page<unknown>, "items" | "offset" | "total">): string {
  if (items.length && items.length < total) return `${label(noun)} ${offset + 1} to ${offset + items.length} of ${total}`;
  return `${total} ${total === 1 ? noun.slice(0, -1) : noun}`;
}

/** "1 bedroom", "2 bedrooms" or "studio". */
export const bedrooms = (count: number): string => count ? `${count} ${count === 1 ? "bedroom" : "bedrooms"}` : "studio";

const everydayLabels: Record<string, string> = {
  NEW: "New", ACTIVE: "Active", AT_RISK: "Needs attention", ALTERNATIVE_OFFERED: "Offer ready",
  RECOVERED: "Offer accepted", LOST: "Search ended", REPORTED: "Issue reported", TRIAGED: "Urgency checked",
  WORK_ORDER_CREATED: "Work order created", ESCALATED: "Urgent review", IN_PROGRESS: "In progress",
  RESOLVED: "Resolved", CLOSED: "Closed", OFFERED: "Awaiting a decision", ACCEPTED: "Accepted",
  REJECTED: "Declined", EXPIRED: "Expired", SUCCEEDED: "Completed", FAILED: "Failed",
  PARTIAL: "Partly completed", TIMED_OUT: "Timed out", RUNNING: "In progress",
  DUPLICATE_PREVENTED: "Duplicate avoided", NEW_ORDER: "Work order created", NEEDS_REVIEW: "Needs review",
  MOCK: "Demo", LIVE: "Live", SUITE: "All scenarios", PROSPECT: "Prospect", RESIDENT: "Resident",
  LEASING: "Leasing", MAINTENANCE: "Maintenance", URGENT: "Urgent", NORMAL: "Normal",
  HVAC: "HVAC", PLUMBING_OTHER: "Plumbing", LEASED: "Leased", AVAILABLE: "Available", LIVING_AREA: "Living room",
  STATE_TRANSITION: "Status changed", LEASING_RUN_STARTED: "AI action started",
  LEASING_RUN_FINISHED: "AI action finished", MAINTENANCE_RUN_FINISHED: "AI action finished",
  LEASING_RUN_TIMED_OUT: "AI action timed out", MAINTENANCE_RUN_TIMED_OUT: "AI action timed out",
  POLICY: "Rules", AGENT: "AI", OPERATOR: "Your team", REVIEW: "Not set yet",
  // What someone asks for, in the words of its button.
  RESOLVE_WORK: "Mark resolved", CLOSE_WORK: "Close case", ESCALATE_WORK: "Flag for urgent review", REVIEW_WORK: "Mark as reviewed", UNREVIEW_WORK: "Undo review",
  REJECT_OFFER: "Decline offer",
};

export function label(value: string): string {
  if (everydayLabels[value]) return everydayLabels[value];
  const words = value.replace(/([a-z])([A-Z])/g, "$1 $2").replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1).toLowerCase();
}

/** A finished name inside a sentence: "water leak, kitchen", but still "HVAC, bedroom". */
export const within = (words: string): string => /^[A-Z]{2}/.test(words) ? words : words.charAt(0).toLowerCase() + words.slice(1);
/** The same for a saved code: "electrical", but still "HVAC". */
export const inSentence = (value: string): string => within(label(value));

const places: Record<string, string> = { UNKNOWN: "no location", OTHER: "other area" };
export const placeName = (location: string): string => places[location] ?? inSentence(location);

/** What is wrong and where, as a list says it: "Electrical, kitchen", or "Gas leak, kitchen" for an emergency, which is named after its `danger`. */
export function issueName(category: string, location: string, danger?: string): string {
  return `${danger ?? label(category)}, ${placeName(location)}`;
}
