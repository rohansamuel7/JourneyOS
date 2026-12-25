import type { Words } from "@/lib/presentation";
import type { ApartmentRecord, AuditRecord, CustomerRecord, InteractionRecord, JourneyRecord, Page } from "@/lib/records";

export type LeasingJourney = JourneyRecord & { version: number };
export type Prospect = CustomerRecord & { budget_cents: number; required_bedrooms: number; pets_required: boolean };
export type LeasingOffer = { id: string; journey_id: string; prospect_id: string; apartment_id: string;
  status: string; effective_status: "OFFERED" | "EXPIRED" | "ACCEPTED" | "REJECTED";
  quoted_rent_cents: number; message: string | null; matching_rationale: string[]; created_at: string;
  expires_at: string; accepted_at: string | null };
export type Alternatives = { items: { apartment: ApartmentRecord; score: number; rationale: string[] }[];
  total: number; has_more: boolean; exclusions: Record<string, number>; policy_version: string };
export type ContextNode = { id: string; kind: string; label: string; version: number | null; fields: Record<string, unknown> };
export type LeasingContext = { journey_id: string; prospect_id: string; retrieved_at: string; roots: string[];
  nodes: ContextNode[]; edges: { source: string; target: string; kind: string }[];
  truncated: boolean; omitted_counts: Record<string, number>; alternatives: Alternatives };
export type LeasingHistory = { interactions: Page<InteractionRecord>; events: Page<AuditRecord> };
export type LeasingDetail = { journey: LeasingJourney; subject: Prospect };
/** How far an open search is: every offer, newest first, and what the customer wrote last. */
export type Lead = { offers: LeasingOffer[]; words?: Words };
export type LeasingBundle = { detail: LeasingDetail; context: LeasingContext; offers: Page<LeasingOffer>; history: LeasingHistory; words?: Words };
/** `leads` has the open cases, by id. One whose offers could not be read is missing there. */
export type LeasingOverview = { journeys: Page<LeasingJourney>; prospects: Page<CustomerRecord>;
  interactions: Page<InteractionRecord & { journey_id: string | null }>; leads: Map<string, Lead> };
export type MutationResult = { event_id: string; journey_id: string; outcome: string; reply: string;
  run_status: string; needs_review: boolean; partial_effects: boolean; offer_id: string | null };
export type LeasingCommand = "ACCEPT_OFFER" | "REJECT_OFFER" | "EXPIRE_OFFER";
export type PendingMutation = { path: string; body: Record<string, unknown> };
/** A new offer, and before it the request that marks the last one expired, when that one has run out. */
export type NewOffer = { expire?: PendingMutation; create: PendingMutation };
