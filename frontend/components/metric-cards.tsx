import type { MetricName, MetricsResponse } from "@/lib/records";

const cards: { key: MetricName; title: string; help: string }[] = [
  { key: "active_journeys", title: "Active journeys", help: "Open journeys immediately before the reporting end." },
  { key: "leasing_recovery_rate", title: "Leasing recovery rate", help: "Recovered / first at-risk in this window. Includes open and lost cases." },
  { key: "average_maintenance_resolution_time", title: "Average maintenance resolution time", help: "Completed cases only; unresolved backlog is excluded." },
  { key: "duplicate_maintenance_work_orders_prevented", title: "Duplicate maintenance work orders prevented", help: "Distinct reports linked to existing work orders. Replays count once." },
];

export function MetricCards({ response }: { response: MetricsResponse }) {
  return <section className="metric-grid" aria-label="Primary metrics">
    {cards.map(({ key, title, help }) => {
      const metric = response.metrics[key];
      const display = metric.value === null ? "No data" : key === "leasing_recovery_rate"
        ? `${Number(metric.value.toFixed(1))}%` : key === "average_maintenance_resolution_time"
          ? `${metric.value.toFixed(1)} h` : metric.value.toLocaleString();
      return <article className="metric-card" key={key} data-testid={`metric-${key}`}>
        <h2>{title}</h2><p className="metric-value">{display}</p>
        <p className="metric-help">{metric.no_data_reason || help}</p>
        {metric.denominator !== null && <p className="metric-cohort">
          {key === "leasing_recovery_rate" ? `${metric.numerator} recovered / ${metric.denominator} at-risk`
            : `${metric.denominator} resolved cases`}
        </p>}
      </article>;
    })}
  </section>;
}
