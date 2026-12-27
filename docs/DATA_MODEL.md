# Data model

## Status and conventions

M2 implements all 13 business entities below in backend/app/models. Agent and
evaluation tables were storage foundations. M3/M4 persist leasing and maintenance
AgentRuns; M5 persists EvaluationRun/Result in separate evaluation files.
SQLite is authoritative. Use SQLAlchemy models, enabled SQLite foreign keys,
CHECK constraints, unique indexes, and transactional Python services.
[PRODUCT_REQUIREMENTS.md](PRODUCT_REQUIREMENTS.md) owns policy/KPI definitions.

IDs are opaque UUIDs; scenario labels such as A-102 are fixture aliases, not keys.
Money is integer USD cents. UTC timestamps serialize as ISO 8601 with Z and are
assigned by the server. Persist dataset_kind DEMO/EVALUATION and dataset_id on
every root; related rows inherit and must match dataset and property scope.
Evaluation datasets use separate SQLite files; dashboard queries accept DEMO only.

## M5 evaluation records

No new entity or business schema change is required. Each evaluation event owns
a server-derived UUID catalog file under evaluations/<demo-dataset-id>, next to
the configured demo database. The original input is saved as internal RUN_INPUT
metadata using EvaluationResult and excluded from public assertion totals.
Scenario assertions store expected/actual JSON and actual dataset/entity evidence
IDs. A deliberate new event receives fresh isolated scenario stores; redelivery
reads the original run and cannot repeat its effects. Store identity and property
scope are validated; no evaluation record is inserted into the DEMO database.

## Implemented storage lifecycle

The normal store defaults to backend/data/journeyos.sqlite3. Internal StoreInfo
records schema_version=1, dataset identity/kind, and the seed completion time.
Schema creation and identity initialization share one explicit transaction. Unknown
or incompatible schemas, wrong dataset kinds, and mixed ownership fail startup;
existing files are never reset. No migration or reset endpoint is provided.

M3 adds two optional LeasingOffer columns: message and matching_rationale_json.
Startup inspects and adds only missing columns within the existing schema/identity
transaction. This is a backward-compatible extension of the version-1 baseline:
no rows/tables are removed, identity and seed marker are preserved, and older offers
keep null content rather than fabricated historical messages. An injected failure
between the two additions rolls both back. Future incompatible schemas still fail
startup and require a separately reviewed migration.

Seeding runs once in a separate atomic transaction. It refuses to merge into a
nonempty unseeded store. Stable synthetic fixture IDs and the stored seed marker
prevent duplicate records across restarts. Seed times are relative to first startup,
then remain persisted; later startups do not refresh historical KPI windows.

Every connection enforces foreign keys and a bounded busy timeout. Python 3.11
uses explicit BEGIN; write sessions use BEGIN IMMEDIATE before reading guards.
This serializes local writers without holding locks around network calls.
Savepoint commits and schema changes remain reversible by outer rollback.
Scoped composite foreign keys and a partial unique index for active incident keys
back service validation. A state/version update and its audit event commit together.
UTC-aware application datetimes round-trip through SQLite with explicit conversion;
naive datetimes are rejected.

## Entities

M4 adds optional JSON columns MaintenanceRequest.triage_json and
WorkOrder.details_json using the same transactional, additive compatibility
extension as M3. Existing rows and seed identity remain unchanged; missing historical
triage/repair text stays absent. Triage stores severity, canonical urgency/priority,
category/location/fixture, rule IDs/version, reason, guidance, and match-confidence
flags. Order details store the most severe escalation reason, explicit repair details
and when someone last reviewed the open work. Feedback remains immutable
Interaction/AuditEvent data, not overwritten text.

| Entity | Essential fields and purpose |
| --- | --- |
| Property | id, dataset_id/kind, synthetic name; operational authorization root |
| Apartment | id, property_id, unit_label, monthly_rent_cents, bedrooms, pets_allowed, availability AVAILABLE/UNAVAILABLE, version |
| Prospect | id, property_id, synthetic display_name, budget_cents, required_bedrooms, pets_required, interested_apartment_id nullable, version |
| Resident | id, apartment_id, synthetic display_name, version; property is derived from apartment |
| Journey | id, property_id, workflow LEASING/MAINTENANCE, prospect_id or resident_id, apartment_id for maintenance, state, version, created_at, first_at_risk_at, first_reported_at, recovered_at, resolved_at, closed_at |
| Interaction | id, property_id, journey_id nullable until attached, prospect_id or resident_id, event_id, payload_hash, event_type, message nullable, received_at, processing_status, saved_result_json |
| LeasingOffer | id, journey_id, prospect_id, apartment_id, source_interaction_id, quoted_rent_cents, message nullable for historical M2 rows, matching_rationale_json nullable for historical rows, expires_at, status OFFERED/ACCEPTED/REJECTED/EXPIRED, created_at, accepted_at nullable |
| MaintenanceRequest | id, interaction_id, resident_id, apartment_id, journey_id, category, location, urgency NORMAL/URGENT/REVIEW, rule_version, matched_rule_ids, work_order_id nullable, outcome NEW_ORDER/DUPLICATE_PREVENTED/NEEDS_REVIEW, duplicate_prevented_at nullable |
| WorkOrder | id, journey_id, original_request_id, property_id, apartment_id, incident_key, category, location, status OPEN/IN_PROGRESS/RESOLVED/CLOSED, priority NORMAL/URGENT, escalated_at, started_at, resolved_at, closed_at, version |
| AgentRun | id, interaction_id unique, status RUNNING/SUCCEEDED/PARTIAL/FAILED/TIMED_OUT, started_at, deadline_at, ended_at, needs_review, partial_effects, evidence_json, decision_summary_json, reply_text, limits_json, usage_json, latency_ms, error_code nullable, policy_version |
| AuditEvent | id, property_id, journey_id nullable, interaction_id, run_id nullable, sequence, kind, actor_kind POLICY/AGENT/OPERATOR, tool_name nullable, sanitized_arguments_json, result_json, evidence_refs_json, from_state/to_state, effect_key nullable, occurred_at |
| EvaluationRun | id, dataset_id, scenario A/B/C/SUITE, fixture_version, mode MOCK/LIVE, status, started_at, ended_at, model_name nullable, policy_version |
| EvaluationResult | id, evaluation_run_id, assertion_id, passed, expected_json, actual_json, evidence_refs_json, error_code nullable |

No real names, emails, phone numbers, addresses, or credentials are seeded.
No hidden reasoning or provider debug payloads belong in JSON audit fields.
Errors retain safe codes/messages and correlation IDs, never secret values.

## Entity relationships

~~~mermaid
erDiagram
    PROPERTY ||--o{ APARTMENT : contains
    PROPERTY ||--o{ PROSPECT : scopes
    PROPERTY ||--o{ JOURNEY : scopes
    APARTMENT ||--o{ RESIDENT : houses
    PROSPECT o|--o{ JOURNEY : leasing_subject
    RESIDENT o|--o{ JOURNEY : maintenance_reporter
    JOURNEY o|--o{ INTERACTION : records
    JOURNEY ||--o{ LEASING_OFFER : offers
    APARTMENT ||--o{ LEASING_OFFER : offered_unit
    INTERACTION ||--o| MAINTENANCE_REQUEST : reports
    JOURNEY ||--o{ MAINTENANCE_REQUEST : groups
    JOURNEY ||--o| WORK_ORDER : canonical_case
    WORK_ORDER o|--o{ MAINTENANCE_REQUEST : links_reports
    INTERACTION ||--o| AGENT_RUN : executes
    JOURNEY o|--o{ AUDIT_EVENT : replays
    AGENT_RUN o|--o{ AUDIT_EVENT : traces
    EVALUATION_RUN ||--o{ EVALUATION_RESULT : asserts
~~~

An interaction may initially lack a journey while identity/duplicate routing runs.
Unmatched/rejected inputs retain a safe ingress result without a fabricated journey.
Each valid journey has exactly one subject type. A maintenance journey has one
canonical reporter, but other authorized residents of the same unit may append
duplicate requests with their own resident_id. At most one order per journey;
a review-only journey may have none. original_request_id references the founding
request, whose work_order_id can be set within the order-creation transaction.

## Integrity and idempotency

M4 retains canonical work-order priority NORMAL/URGENT and request urgency
NORMAL/URGENT/REVIEW. Explanatory severity is EMERGENCY/HIGH/NORMAL/LOW:
EMERGENCY/HIGH map to URGENT, NORMAL/LOW to NORMAL. This preserves the existing
SQLite CHECK constraints. New precise keys add a known fixture to category/location;
explicitly separate or unknown urgent/manual-review cases use request-specific keys.
The existing active-incident index and serialized writer transaction remain in force.

Resolution, feedback, escalation, and creation/association use normalized event
payload hashes and fresh scoped versions. Feedback does not resolve or close work.
New reports after resolution start a new case. A duplicate never changes the
canonical first_reported_at or fabricates a resolution. Its distinct linkage time
and outcome feed the unchanged duplicate-prevention KPI.

M3 command arguments are included in the normalized interaction payload hash,
including offer/apartment IDs and expected journey version. Failed command writes
roll back first; a separate safe rejection record reserves that event ID, so a
later changed payload cannot repurpose it. Offer status changes preserve earlier
rows. One OFFERED row per journey is enforced in serialized write transactions
with a fresh active-offer guard and journey version comparison. One ACCEPTED row per
apartment is enforced the same way. Both are checks in the code, not constraints in the
database.

Leasing runs retain the bounded graph/context snapshot and the exact smaller
model-copy request before awaiting the adapter. Saved decisions, limits,
estimated reservations, mock mode, safe error codes, and final replies are
persisted; actual provider usage is null because no provider is contacted.

- Unique (dataset_id, event_id) on Interaction and a normalized payload hash.
  Same key/same payload returns the saved result (202 if still running); different
  payload returns 409. Event replay never launches a second AgentRun.
- Unique MaintenanceRequest.interaction_id and LeasingOffer.source_interaction_id
  enforce one request/offer per input. AgentRun.interaction_id is unique.
- Require nonnegative budgets/rents/durations, valid enum values, and a subject
  CHECK consistent with workflow. Foreign keys and service checks enforce matching
  customer, apartment, property, journey, and dataset; reject mismatches.
- Every journey creation emits an initial transition with from_state null. Assign
  monotonically increasing audit sequence per journey, unique (journey_id,sequence).
  Order historical replay by occurred_at, then sequence; never infer it from UI order.
- Mutation effect_key = dataset + event + action + canonical target. Unique nonnull
  keys prevent repeat side effects. Repeated calls return the saved effect; differing
  arguments for an already-used effect key return 409.
- For a confident duplicate key: property + apartment + category + known location.
  Enforce a unique partial index on that key for orders with status OPEN/IN_PROGRESS.
  Unknown/OTHER cases use request-specific keys and cannot auto-merge.
- On a concurrent incident-key collision, roll back that attempt, reread the winning
  order, and associate the request once under its canonical journey. Never retry
  by inserting a differently named order. Record DUPLICATE_PREVENTED only once.
- A duplicate on a review-only provisional journey must be routed before creating
  that journey; normal duplicate ingestion creates no orphan journey.
- Use optimistic version checks for apartments/journeys/orders and re-read all
  guards inside the mutation transaction. A stale command returns 409 with no write.
- Mutation, transition, outcome, and audit event commit together. If audit persistence
  fails, roll back the business action. Rejected calls retain a separate safe error
  audit after rollback where storage is available; never claim successful persistence
  during a database outage.
- Never hold SQLite write transactions across model calls. No model retry may
  bypass uniqueness, scope, or transition guards.
- Resolving synchronizes Journey/WorkOrder.resolved_at; closing preserves that time.
  WorkOrder.journey_id is unique. The canonical journey is never replaced by a duplicate.

## Leasing state machine

| From | Allowed next state | Guard/event |
| --- | --- | --- |
| NEW | ACTIVE, LOST | Recorded first engagement, or explicit end-search event |
| ACTIVE | AT_RISK, LOST | Pricing rejection, or explicit end-search event |
| AT_RISK | ALTERNATIVE_OFFERED, LOST | Valid offer committed, or explicit end-search |
| ALTERNATIVE_OFFERED | RECOVERED, AT_RISK, LOST | Valid typed acceptance; rejection, processed expiry or a refused second acceptance of the apartment; explicit end-search |
| RECOVERED, LOST | None | Terminal in MVP |

A rejection received at NEW first records ACTIVE, then AT_RISK. A fresh rejection
at AT_RISK is an audited same-state event. A new rejection while an offer is active
invalidates that offer and records AT_RISK before proposing another. Replaying the
same event records nothing new. A different event after terminal state is rejected.

~~~mermaid
stateDiagram-v2
    [*] --> NEW
    NEW --> ACTIVE: first engagement
    NEW --> LOST: end search
    ACTIVE --> AT_RISK: pricing rejection
    ACTIVE --> LOST: end search
    AT_RISK --> ALTERNATIVE_OFFERED: eligible offer committed
    AT_RISK --> LOST: end search
    ALTERNATIVE_OFFERED --> RECOVERED: explicit valid acceptance
    ALTERNATIVE_OFFERED --> AT_RISK: rejection, processed expiry or apartment already accepted
    ALTERNATIVE_OFFERED --> LOST: end search
    RECOVERED --> [*]
    LOST --> [*]
~~~

Expired OFFERED rows are invalid at read/accept time even before status cleanup.
Reads label expiry without writing. An expired acceptance is rejected without
changing the offer or journey. An acceptance of an apartment that another prospect has
already accepted is refused too. A second transaction then marks that offer EXPIRED, sets
its expires_at to that moment and returns AT_RISK, so another apartment can be offered.
A separate EXPIRE_OFFER command records EXPIRED and AT_RISK at processing time; no
scheduler or backdated transition. A concern that arrives after the expiry is a no to
that offer if it is the journey's last one, so it records REJECTED, also when the offer
was already marked EXPIRED. Earlier expired offers stay as they are. An
EXPIRED offer for an apartment that another prospect has accepted stays as it is,
because it can have ended with a refused acceptance. Availability/rent changes never
rewrite the historical quote.
Acceptance requires current rent equal to quoted_rent_cents as well as eligibility;
even a changed rent still within budget requires a fresh offer and confirmation.

## Maintenance state machine

| From | Allowed next state | Guard/event |
| --- | --- | --- |
| REPORTED | TRIAGED | Validated issue/urgency classification saved |
| TRIAGED | WORK_ORDER_CREATED | New order committed; unclear nonurgent cases may remain TRIAGED |
| WORK_ORDER_CREATED | ESCALATED, IN_PROGRESS | Urgent rule/authorized escalation, or operator start |
| ESCALATED | IN_PROGRESS | Operator start; escalation flag remains |
| IN_PROGRESS | RESOLVED | Operator confirms work completed |
| RESOLVED | CLOSED | Operator confirms closure |
| CLOSED | None | Terminal; later issues start a new case |

~~~mermaid
stateDiagram-v2
    [*] --> REPORTED
    REPORTED --> TRIAGED: validate issue
    TRIAGED --> WORK_ORDER_CREATED: create canonical order
    WORK_ORDER_CREATED --> ESCALATED: urgent rule
    WORK_ORDER_CREATED --> IN_PROGRESS: operator starts
    ESCALATED --> IN_PROGRESS: operator starts
    IN_PROGRESS --> RESOLVED: operator confirms repair
    RESOLVED --> CLOSED: operator closes
    CLOSED --> [*]
    IN_PROGRESS --> IN_PROGRESS: duplicate linked or escalation recorded
~~~

Duplicate requests on an existing case append an outcome without replaying
REPORTED/TRIAGED on that journey. Normal duplicates do not change journey state.
An urgent duplicate on WORK_ORDER_CREATED moves to ESCALATED. On ESCALATED or
IN_PROGRESS it records any new escalation once without state regression.
Order status remains OPEN while journey state is WORK_ORDER_CREATED/ESCALATED.
Unknown nonurgent cases persist at TRIAGED for review; no fictional repair occurs.

## Timestamp contract and indexes

- received_at: server accepts the unique input; immutable.
- first_reported_at: original maintenance request's received_at; immutable.
- first_at_risk_at: first transition to AT_RISK; immutable across later rejections.
- recovered_at: successful explicit acceptance transaction time.
- resolved_at: operator resolution transaction time; no auto-resolution.
- duplicate_prevented_at: distinct duplicate request linkage transaction time.
- occurred_at: event append time; started_at/ended_at: actual run lifecycle.
- created_at: persisted row creation, never seeded implicitly as the current time
  in frozen-clock tests. Record fixture clock and policy version.

Index scoped property/dataset joins, workflow/state, journey audit sequence,
first_at_risk_at, resolved_at, duplicate_prevented_at, and active incident keys.
KPI queries use these persisted fields and transitions, excluding EVALUATION data.
Historical values use timestamps strictly before as_of=end; do not rewrite transition history.
