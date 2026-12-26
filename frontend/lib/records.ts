export type PropertyRecord = { id: string; name: string };
export type ApartmentRecord = { id: string; property_id: string; unit_label: string;
  monthly_rent_cents: number; bedrooms: number; pets_allowed: boolean; availability: string };
export type CustomerRecord = { id: string; kind: "PROSPECT" | "RESIDENT"; display_name: string;
  apartment_id: string | null; budget_cents: number | null; required_bedrooms?: number | null; pets_required?: boolean | null };
export type JourneyRecord = { id: string; property_id: string; workflow: string; state: string;
  prospect_id: string | null; resident_id: string | null; created_at: string; version?: number };
/** `reviewed_at` is when someone last looked at the repair. News about it clears that again. */
export type WorkOrderRecord = { id: string; journey_id: string; apartment_id: string;
  category: string; location: string; status: string; priority: string; reviewed_at?: string | null };
export type InteractionRecord = { id: string; message: string | null; event_type: string; received_at: string };
export type AuditRecord = { id: string; sequence: number; kind: string; actor_kind: string; from_state: string | null;
  to_state: string | null; occurred_at: string; run_id?: string | null; result_json?: Record<string, unknown> };
export type Page<T> = { items: T[]; total: number; limit: number; offset: number; has_more: boolean };
export type Metric = { value: number | null; unit: string; numerator: number;
  denominator: number | null; applicable_states: string[]; no_data_reason: string | null };
export const metricNames = ["active_journeys", "leasing_recovery_rate",
  "average_maintenance_resolution_time", "duplicate_maintenance_work_orders_prevented"] as const;
export type MetricName = typeof metricNames[number];
export type MetricsResponse = { start: string; end: string; as_of: string; computed_at: string;
  scope: { dataset_kind: "DEMO"; property_ids: string[] }; metrics: Record<MetricName, Metric> };
export type DashboardData = { properties: Page<PropertyRecord>; apartments: Page<ApartmentRecord>;
  prospects: Page<CustomerRecord>; residents: Page<CustomerRecord>; journeys: Page<JourneyRecord>;
  workOrders: Page<WorkOrderRecord>; metrics: MetricsResponse };

export function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
const nullableString = (value: unknown) => value === null || typeof value === "string";
const timestamp = (value: unknown) => typeof value === "string" && Number.isFinite(Date.parse(value));
const nonnegativeInteger = (value: unknown) => typeof value === "number" && Number.isInteger(value) && value >= 0;
const missing = (value: unknown) => value === undefined || value === null;
export const propertyRecord = (x: unknown): x is PropertyRecord =>
  object(x) && typeof x.id === "string" && typeof x.name === "string";
export const apartmentRecord = (x: unknown): x is ApartmentRecord =>
  object(x) && typeof x.id === "string" && typeof x.property_id === "string" && typeof x.unit_label === "string"
  && nonnegativeInteger(x.monthly_rent_cents) && nonnegativeInteger(x.bedrooms)
  && typeof x.pets_allowed === "boolean" && typeof x.availability === "string";
export const customerRecord = (x: unknown): x is CustomerRecord =>
  object(x) && typeof x.id === "string" && typeof x.display_name === "string"
  && (x.kind === "PROSPECT" || x.kind === "RESIDENT") && nullableString(x.apartment_id)
  && (x.budget_cents === null || nonnegativeInteger(x.budget_cents))
  && (missing(x.required_bedrooms) || nonnegativeInteger(x.required_bedrooms)) && (missing(x.pets_required) || typeof x.pets_required === "boolean");
export const journeyRecord = (x: unknown): x is JourneyRecord =>
  object(x) && typeof x.id === "string" && typeof x.property_id === "string" && typeof x.workflow === "string"
  && typeof x.state === "string" && nullableString(x.prospect_id) && nullableString(x.resident_id)
  && timestamp(x.created_at) && (x.version === undefined || nonnegativeInteger(x.version));
export const workOrderRecord = (x: unknown): x is WorkOrderRecord =>
  object(x) && typeof x.id === "string" && typeof x.journey_id === "string" && typeof x.apartment_id === "string"
  && typeof x.category === "string" && typeof x.location === "string"
  && typeof x.status === "string" && typeof x.priority === "string" && (missing(x.reviewed_at) || timestamp(x.reviewed_at));
export const interactionRecord = (x: unknown): x is InteractionRecord =>
  object(x) && typeof x.id === "string" && typeof x.event_type === "string"
  && nullableString(x.message) && timestamp(x.received_at);
export const auditRecord = (x: unknown): x is AuditRecord =>
  object(x) && typeof x.id === "string" && nonnegativeInteger(x.sequence) && typeof x.kind === "string"
  && typeof x.actor_kind === "string"
  && nullableString(x.from_state) && nullableString(x.to_state) && timestamp(x.occurred_at)
  && (x.run_id === undefined || nullableString(x.run_id)) && (x.result_json === undefined || object(x.result_json));
