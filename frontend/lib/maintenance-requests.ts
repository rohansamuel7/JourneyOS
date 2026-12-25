import { request } from "./leasing-requests";
import type { PendingMutation } from "./leasing-types";
import type { MaintenanceCommand, MaintenanceJourney, MaintenanceOrderDetail } from "./maintenance-types";

/** A new report. The API reads the room and the urgency from the message. */
export const reportRequest = (resident: string, apartment: string, message: string): PendingMutation =>
  request("/api/v1/events", { workflow: "MAINTENANCE", customer: { kind: "RESIDENT", id: resident }, apartment_id: apartment, message });

/** The versions are the ones on screen, so the API refuses a step when the case has changed since. */
const versions = ({ journey, work_order: order }: MaintenanceOrderDetail) => ({ expected_journey_version: journey.version, expected_work_order_version: order.version });

export const workRequest = (detail: MaintenanceOrderDetail, type: MaintenanceCommand, details?: string): PendingMutation =>
  request(`/api/v1/work-orders/${detail.work_order.id}/commands`, { ...versions(detail), command: { type, ...(details ? { details } : {}) } });

export const feedbackRequest = (detail: MaintenanceOrderDetail, resident: string, comment: string, rating: number | null): PendingMutation =>
  request(`/api/v1/work-orders/${detail.work_order.id}/feedback`, { ...versions(detail), resident_id: resident, comment, rating });

/** Creates the work order for a report that waits for one. For any other report it only confirms the order it already has. */
export const orderRequest = (report: string, { version }: MaintenanceJourney, reason: string): PendingMutation =>
  request(`/api/v1/maintenance-requests/${report}/work-order`, { expected_journey_version: version, reason });
