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
    minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(cents / 100);
}

/** "Juniper Court". The saved name ends in "(synthetic)", which only the raw records show. */
export const propertyName = (saved: string): string => saved.replace(/ \(synthetic\)$/, "");

/** "1 bedroom", "2 bedrooms" or "studio". */
export const bedrooms = (count: number): string => count ? `${count} ${count === 1 ? "bedroom" : "bedrooms"}` : "studio";

const everydayLabels: Record<string, string> = {
  NEW: "New", ACTIVE: "Active", AT_RISK: "Needs attention", ALTERNATIVE_OFFERED: "Offer ready",
  RECOVERED: "Offer accepted", LOST: "Search ended", REPORTED: "Issue reported", TRIAGED: "Issue reviewed",
  WORK_ORDER_CREATED: "Work order created", ESCALATED: "Urgent review", IN_PROGRESS: "In progress",
  RESOLVED: "Resolved", CLOSED: "Closed", OFFERED: "Awaiting a decision", ACCEPTED: "Accepted",
  REJECTED: "Declined", EXPIRED: "Expired", SUCCEEDED: "Completed", FAILED: "Failed",
  PARTIAL: "Partly completed", TIMED_OUT: "Timed out", RUNNING: "In progress",
  DUPLICATE_PREVENTED: "Duplicate avoided", NEW_ORDER: "Work order created", NEEDS_REVIEW: "Review needed",
  MOCK: "Demo", LIVE: "Live", SUITE: "All scenarios", PROSPECT: "Prospect", RESIDENT: "Resident",
  LEASING: "Leasing", MAINTENANCE: "Maintenance", URGENT: "Urgent", NORMAL: "Normal",
  HVAC: "HVAC", PLUMBING_OTHER: "Plumbing", LEASED: "Leased", AVAILABLE: "Available", LIVING_AREA: "Living room",
  STATE_TRANSITION: "Status changed", LEASING_RUN_STARTED: "AI action started",
  LEASING_RUN_FINISHED: "AI action finished", MAINTENANCE_RUN_FINISHED: "AI action finished",
  LEASING_RUN_TIMED_OUT: "AI action timed out", MAINTENANCE_RUN_TIMED_OUT: "AI action timed out",
  POLICY: "Rules", AGENT: "AI", OPERATOR: "Your team", REVIEW_WORK: "Mark as reviewed", UNREVIEW_WORK: "Undo review",
};

export function label(value: string): string {
  if (everydayLabels[value]) return everydayLabels[value];
  const words = value.replace(/([a-z])([A-Z])/g, "$1 $2").replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1).toLowerCase();
}

/** A label inside a sentence: "electrical", but still "HVAC". */
export function inSentence(value: string): string {
  const words = label(value);
  return /^[A-Z]{2}/.test(words) ? words : words.charAt(0).toLowerCase() + words.slice(1);
}

const places: Record<string, string> = { UNKNOWN: "no location", OTHER: "other area" };
export const placeName = (location: string): string => places[location] ?? inSentence(location);

/** What is wrong and where, as a list says it: "Electrical, kitchen", or "Gas leak, kitchen" for an emergency, which is named after its `danger`. */
export function issueName(category: string, location: string, danger?: string): string {
  return `${danger ?? label(category)}, ${placeName(location)}`;
}
