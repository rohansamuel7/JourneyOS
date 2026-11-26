import type { MetricName, MetricsResponse } from "@/lib/records";

const cards: { key: MetricName; title: string; help: string }[] = [
  { key: "active_journeys", title: "Open cases", help: "Cases still open at the end of the reporting period." },
  { key: "leasing_recovery_rate", title: "Leasing cases won back", help: "Share of leasing cases that first needed an alternative in this period and have an accepted offer." },
  { key: "average_maintenance_resolution_time", title: "Time to resolve issues", help: "Average time from report to resolution, for cases resolved in this period." },
  { key: "duplicate_maintenance_work_orders_prevented", title: "Duplicate orders avoided", help: "Repeated reports linked to an existing work order in this period." },
];

export function MetricCards({ response }: { response: MetricsResponse }) {
  return <section className="metric-grid" aria-label="Primary metrics">
    {cards.map(({ key, title, help }) => {
      const metric = response.metrics[key];
      const display = metric.value === null ? "Not available" : key === "leasing_recovery_rate"
        ? `${Number(metric.value.toFixed(1))}%` : key === "average_maintenance_resolution_time"
          ? `${Number(metric.value.toFixed(1))} ${metric.value === 1 ? "hour" : "hours"}` : metric.value.toLocaleString();
      const explanation = metric.value === null ? key === "leasing_recovery_rate"
        ? "No leasing cases first needed an alternative in this period." : "No maintenance cases were resolved in this period." : help;
      return <article className="metric-card" key={key} data-testid={`metric-${key}`}>
        <h2>{title}</h2><p className="metric-value">{display}</p>
        <p className="metric-help">{explanation}</p>
        {metric.denominator !== null && <p className="metric-cohort">
          {key === "leasing_recovery_rate" ? `${metric.numerator} of ${metric.denominator} cases`
            : `${metric.denominator} resolved cases`}
        </p>}
      </article>;
    })}
  </section>;
}
