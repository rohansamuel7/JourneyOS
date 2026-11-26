export function utcTime(value: string): string {
  return new Date(value).toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

export function rent(cents: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD",
    minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(cents / 100);
}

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
};

export function label(value: string): string {
  if (everydayLabels[value]) return everydayLabels[value];
  const words = value.replace(/([a-z])([A-Z])/g, "$1 $2").replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1).toLowerCase();
}
