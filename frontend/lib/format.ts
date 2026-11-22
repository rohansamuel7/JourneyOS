export function utcTime(value: string): string {
  return new Date(value).toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

export function rent(cents: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD",
    minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(cents / 100);
}

export function label(value: string): string { return value.replaceAll("_", " "); }
