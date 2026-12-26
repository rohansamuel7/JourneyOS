import type { ApartmentRecord, CustomerRecord, JourneyRecord, Page, WorkOrderRecord } from "@/lib/records";
import type { LeasingContext, LeasingHistory, PendingMutation } from "@/lib/leasing-types";

export type Triage = { severity: "EMERGENCY" | "HIGH" | "NORMAL" | "LOW"; priority: "URGENT" | "NORMAL";
  category: string; location: string; asset: string; reason: string; safety_guidance: string | null;
  confident: boolean; same_issue: boolean; separate_incident: boolean; matched_rule_ids: string[]; policy_version: string };
export type MaintenanceRequest = { id: string; resident_id: string; apartment_id: string; journey_id: string;
  work_order_id: string | null; category: string; location: string; urgency: string; outcome: string;
  triage: Triage | null; message: string | null; received_at: string };
export type MaintenanceContext = Omit<LeasingContext, "alternatives" | "prospect_id" | "journey_id"> & {
  resident_id: string; journey_id: string | null };
export type MaintenanceJourney = JourneyRecord & { version: number };
export type MaintenanceOrder = WorkOrderRecord & { version: number; created_at: string;
  escalated_at: string | null; resolved_at: string | null; closed_at: string | null };
export type ResidentFeedback = { resident_id: string; comment: string; rating: number | null; occurred_at: string };
export type MaintenanceOrderDetail = { work_order: MaintenanceOrder; journey: MaintenanceJourney; resident: CustomerRecord;
  requests: Page<MaintenanceRequest>; escalation_reason: string | null; resolution_details: string | null; feedback: ResidentFeedback[] };
export type MaintenanceOverview = { residents: Page<CustomerRecord>; apartments: Page<ApartmentRecord>;
  requests: Page<MaintenanceRequest>; orders: Page<WorkOrderRecord> };
export type MaintenanceBundle = { detail: MaintenanceOrderDetail | null; journey: MaintenanceJourney;
  context: MaintenanceContext; history: LeasingHistory };
export type MaintenanceResult = { event_id: string; journey_id: string; run_status: string; outcome: string; reply: string;
  needs_review: boolean; partial_effects: boolean; request_id: string | null; work_order_id: string | null; triage: Triage | null };
export type MaintenanceCommand = "START_WORK" | "RESOLVE_WORK" | "CLOSE_WORK" | "ESCALATE_WORK" | "REVIEW_WORK" | "UNREVIEW_WORK";
export type MaintenanceOperation = PendingMutation;
