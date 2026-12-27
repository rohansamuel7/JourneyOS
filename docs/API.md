# API and tool contracts

## Status and common contract

Approved versioned HTTP surface at /api/v1. M1 implements GET /health; M2 implements
the scoped record and metric reads listed below. M3 adds leasing events, context,
offers, explicit responses, and saved run evidence. M4 adds resident maintenance
events, context, typed policy operations, work-order lifecycle and feedback.
M5 implements isolated saved evaluations and paginated activity reads.
FastAPI/Pydantic schemas enforce contracts. JSON only; reject
unknown fields and invalid enums, oversized input, and unauthorized resource IDs.
No endpoint accepts arbitrary SQL, tool names, target state, role, or dataset path.

P1 local demo authority is server-owned (ARCHITECTURE.md). Derive property/dataset
and allowed actions from server context. Customer IDs select authorized seeded
synthetic subjects; they do not grant access. Apply the same rules to read endpoints,
tools, operator commands, graph, evaluations, and metrics.

IDs are UUIDs. UTC dates use ISO 8601 Z. Currency is integer USD cents.
Lists default to 25 rows, maximum 100; use offset/limit and return total/has_more.
Message maximum: 4,000 characters and 16 KiB UTF-8. event_id is 1-100 characters
without whitespace. GET /events/{event_id} cannot find one that contains a slash or is
only one or two dots. Invalid input returns
422 before business writes; a body that cannot be read at all returns 400. Never
include keys, provider debug bodies, or hidden reasoning in requests stored for audit
or responses.

## HTTP endpoints

| Method and path | Input/query | Result |
| --- | --- | --- |
| GET /health | No parameters | Process liveness and coherent configured mode; mock by default |
| GET /properties | property_id, pagination | Synthetic property choices in the demo scope |
| GET /apartments | property_id, pagination | Persisted unit label, rent, bedrooms, pet policy, availability, version |
| GET /customers | property_id, kind PROSPECT/RESIDENT, pagination | Authorized scenario/customer choices |
| GET /journeys | property_id, workflow, state, pagination | Persisted journeys, states, lifecycle times, and versions |
| GET /journeys/{id} | Authorized journey | Journey with state, lifecycle times and version; subject; offers; work order |
| GET /journeys/{id}/timeline | property_id, pagination | Ordered messages and audit events; read-only replay |
| GET /interactions | property_id, pagination | Persisted incoming events without private payload hashes |
| GET /journeys/{id}/context | Leasing journey; fixed server limits | Current bounded nodes/edges, source versions, retrieved_at, truncated |
| GET /journeys/{id}/alternatives | Leasing journey scope | Up to 20 eligible apartments, rationale, score, total/has_more, exclusion counts |
| GET /journeys/{id}/offers | property_id, pagination | Saved offers, generated message/rationale, stored and effective status |
| POST /journeys/{id}/offers | event_id, apartment_id, expected_journey_version | Freshly validated offer for an AT_RISK journey, using the configured adapter |
| GET /agent-runs | property_id, journey_id, status, pagination | Saved run status, latency, available usage |
| GET /agent-runs/{id} | Authorized run | Evidence snapshots, decision summary, reply, limits, usage, safe error; tool events are in /activity (M5) |
| GET /work-orders | property_id, status, priority, escalated, pagination | Canonical orders; linked reports are in the detail route (M4) |
| GET /metrics | property_id, start, end | Exactly four primary metric objects under PR KPI formulas |
| POST /events | event_id, customer {kind,id}, workflow, message; journey_id for LEASING, optional apartment_id for MAINTENANCE | Saved interaction/run, journey linkage, outcome, reply, committed effect IDs |
| GET /events/{event_id} | Authorized event ID | Running/saved terminal result without reexecution |
| POST /journeys/{id}/commands | event_id, expected_journey_version, offer command | Transactional recorded business event; no model call |
| POST /evaluations | event_id, scenario A/B/C/SUITE, mode MOCK, comparison WORKFLOWS/AI_OFFLINE | New isolated synthetic dataset and saved assertion results |
| GET /evaluations | pagination | Evaluation runs and mode/fixture versions |
| GET /evaluations/{id} | Authorized evaluation | Assertions, expected/actual records, evidence and failure codes |

## M2 implemented reads

Implemented: health, properties, apartments, customers, journeys, journey detail,
journey timeline, interactions, work-orders, and metrics. The remaining rows above
were added by M3-M5 and are also implemented; the sections below give their details
and further routes. These M2 reads retain their original semantics.

## M6 backend AI configuration and execution

GET /ai-status returns only backend mode/model, activation policy, shared spending
ceiling and counters. It never returns a key, environment content or arbitrary
configuration. GET /health retains its five fields; model_mode and
live_model_enabled now report the configured runtime coherently. Default mock
responses are unchanged. There is no browser endpoint to enable live mode.

Existing /events and guarded operator endpoints retain their request contracts.
Live configuration routes through Responses with strict Pydantic function tools
and final decision schemas. Python binds customer/journey IDs from accepted input;
the model cannot select a database, grant permissions, change saved preferences,
accept an offer, dispatch or resolve maintenance. Explicit offer acceptance and
operator lifecycle events remain unchanged.

The live allowlist covers scoped customer context, eligible apartment alternatives,
canonical work-order context, immutable deterministic classification and validated
offer requests. Every actual attempt shares the existing P5 counters. Model errors
use safe codes (authentication, rate limit, timeout, invalid/incomplete response,
budget or usage failures), saved effects and truthful fallback replies. Provider
exception bodies and hidden reasoning are not exposed.

AgentRun usage_json records mode/model, verified input/output tokens, per-request
reservation status and estimated USD cost. An unresolved request sets total usage
and cost to unknown; known settled subtotals remain separate and reservations stay
held. Estimates are not account-balance measurements or provider billing guarantees.

POST /evaluations adds comparison=AI_OFFLINE with scenario=SUITE and mode=MOCK.
Its eight cases compare existing mocks with scripted Responses transport in isolated
stores, persisting sixteen scored results. They cover pricing, bedroom, location,
no eligible inventory, routine repair, electrical emergency, water leak and duplicate
maintenance. Saved summaries identify the comparison; no live quality result is
claimed. Existing A/B/C evaluations and default WORKFLOWS behavior are unchanged.

See [local configuration and first later live command](AI_SETUP.md) and
[model/pricing verification](MODEL_PRICING.md). Focused live verification was
subsequently authorized and recorded in M6_VERIFICATION.md; further calls need approval.

## M5 activity and evaluation contracts

All paths are under /api/v1. Existing loopback scope, strict JSON and Origin
requirements apply. Operational reads never accept an evaluation dataset/path.

| Method/path | Input and saved result |
| --- | --- |
| GET /agent-runs | property_id, journey_id, status, limit/offset; Page of operational run summaries with journey/workflow, status/outcome, latency, errors and available usage. |
| GET /agent-runs/{id}/activity | property_id, limit/offset; run evidence, summary and Page of ordered audits, including actual tool names, saved arguments/results and evidence references. No reexecution or timeout mutation. |
| POST /evaluations | event_id, scenario A/B/C/SUITE, mode MOCK only, comparison (default WORKFLOWS; AI_OFFLINE requires SUITE); EvaluationDetail. First execution 201, completed replay 200, still running 202; conflicting input 409. LIVE and caller paths are rejected. |
| GET /evaluations | limit/offset; Page of saved summaries, isolated from operational runs. |
| GET /evaluations/{id} | Saved inputs, assertion pass/fail with expected_json, actual_json, evidence_refs_json and safe error_code. |

EvaluationSummary includes id, event_id, scenario, mode, status, fixture_version,
policy_version, started_at, ended_at, passed (integer count), total and comparison. Detail adds
inputs [{scenario,message}] and results [{id,assertion_id,passed (boolean),
expected_json,actual_json,evidence_refs_json,error_code}]. Internal input metadata
is excluded from assertion counts. An abandoned RUNNING evaluation is marked FAILED
with RUN_TIMEOUT on inspection after 60 seconds, without replaying scenario work.
No empty or failed run is reported as a successful evaluation.

## M4 maintenance contracts

All mutation routes use JSON, the configured loopback Origin, event_id, and
server-owned scope. The existing /events route now discriminates workflow:

| Method/path | Implemented behavior |
| --- | --- |
| POST /events | MAINTENANCE body: event_id, workflow, customer {kind:RESIDENT,id}, message, optional apartment_id that must match the saved resident. Caller-selected journey_id and classification/priority overrides are rejected. |
| GET /maintenance-requests | Page of reports, original message/time, reporter/unit, triage, canonical journey/order and outcome; property_id/resident_id filters. |
| GET /residents/{id}/context | Fresh bounded unit context; optional authorized maintenance journey_id; graph nodes/edges and omissions. |
| GET /work-orders/{id} | Versioned order/journey, canonical resident, up to 100 linked reports, escalation/repair details and latest ten feedback records. |
| POST /maintenance-requests/{id}/work-order | event_id, expected_journey_version, reason. Return existing association without a new duplicate outcome; manually reviewed vague cases get a unique order. |
| POST /work-orders/{id}/commands | event_id, expected_journey_version, expected_work_order_version, command {type,details?}. Types START_WORK, RESOLVE_WORK, CLOSE_WORK, ESCALATE_WORK, REVIEW_WORK, UNREVIEW_WORK; resolve/escalate require nonblank details. A review only sets reviewed_at on an open order, and undoing it clears that; status, priority and state stay. A linked report or a higher urgency also clears it. |
| POST /work-orders/{id}/feedback | event_id, resident_id, both expected versions, comment, optional rating 1-5. Resident must belong to the order's apartment; order must be resolved/closed. |

Maintenance results extend the existing event envelope with nullable request_id,
work_order_id, and triage. Intake runs safety policy and create/reuse/escalation in
one transaction before the mock reply. EMERGENCY/HIGH map to existing URGENT
priority; NORMAL/LOW map to NORMAL. Vague nonurgent reports request review. A report that
the rules do not recognize as an ordinary fault counts as an EMERGENCY, and so does one
with such a part about something that can hurt people. The rules look for danger in the
whole report, also beside an ordinary fault, but they can miss one.
The reply never claims external dispatch or repair. Failed safety persistence for
an urgent report returns 503 SAFETY_ACTION_FAILED, without claiming an escalation.

Existing GET /events/{id} and /agent-runs/{id} also expose maintenance saved results
and evidence. Replayed POSTs of a running event return 202; expired runs reconcile once, retaining
committed report/duplicate/escalation effects. Completed replays return 200 without
execution. First successful operations return 201; stale/invalid transitions return
409. Stored input cannot be repurposed under an existing event ID. Escalation never
downgrades urgency or regresses IN_PROGRESS; later higher severity is retained.

## M3 implemented leasing contracts

- POST /events accepts event_id, customer {kind:"PROSPECT",id}, workflow:"LEASING",
  journey_id, optional expected_journey_version, and a nonblank message up to 4,000
  characters/16 KiB. With a version that is no longer current it returns 409 and saves
  nothing. Unknown fields are rejected. A pricing/preference rejection retrieves
  context, chooses the first deterministic eligible alternative, and
  generates/persists an offer. Plain-text
  interest/acceptance returns CONFIRMATION_REQUIRED; it never recovers a journey.
  Unrecognized input requests review without changing saved preferences. A recognized
  concern or a clear no is also a rejection of the prospect's last offer if that is
  unanswered, even after it has expired.
- GET /journeys/{id}/context returns current prospect/journey/property, bounded
  typed nodes/edges, source fields/versions, retrieved_at, omission counts, and the
  alternative search result. GET /journeys/{id}/alternatives returns only that
  search result. Graph truncation does not narrow the inventory eligibility search.
  The search leaves out an apartment that another customer has accepted. It also leaves
  out one that this customer has declined, until its rent drops or one of their saved
  needs changes.
- GET /journeys/{id}/offers returns the normal page envelope. Items include
  id/prospect_id/journey_id/apartment_id, quote, message, matching_rationale, timestamps,
  status, and effective_status. An expired OFFERED row reads as effective EXPIRED
  without a write. Legacy M2 message is null when none was stored.
- POST /journeys/{id}/offers accepts event_id, apartment_id, and integer
  expected_journey_version. The journey must be AT_RISK, the selected apartment must
  be an eligible returned alternative, and there must be no outstanding OFFERED row.
  Generate another offer after explicit rejection or processed expiry. An apartment that
  another customer has accepted returns 409 with ACCEPTED_BY_ANOTHER_CUSTOMER. One that
  this customer has declined returns 409 with DECLINED_BY_CUSTOMER, until its rent drops
  or one of their saved needs changes.
- POST /journeys/{id}/commands accepts event_id, expected_journey_version, and
  command {type:"ACCEPT_OFFER"|"REJECT_OFFER"|"EXPIRE_OFFER",offer_id}. Acceptance
  rechecks ownership, expiry after lock acquisition, availability, saved preferences,
  and unchanged quoted rent. It returns ACCEPTED and RECOVERED once. An apartment can
  have only one accepted offer. The next acceptance returns 409
  ACCEPTED_BY_ANOTHER_CUSTOMER, marks its offer EXPIRED and returns the journey to
  AT_RISK, so another apartment can be offered at once. Rejection or
  valid processed expiry returns AT_RISK. These commands invoke no model.
- GET /events/{event_id} returns the saved execution result with 200, including
  run_status=RUNNING while work continues. A RUNNING record past
  its deadline is reconciled to TIMED_OUT once, preserving actual effects; it never
  restarts the adapter. GET /agent-runs/{id} returns the scoped saved evidence,
  summary, reply, safe error, usage/reservations, limits, and run status.

Mutation response: event_id, interaction_id, run_id (null for explicit responses),
journey_id, processing_status, run_status, needs_review, partial_effects, outcome,
reply, offer_id, committed_effect_ids, error. First accepted execution returns 201,
completed replay 200, and still-running replay 202. Failed/partial work that has
accepted input returns its saved outcome rather than claiming rollback of earlier
effects. Stale/ineligible/expired commands return 409 and a separate safe rejection
audit. Changed payload under an existing key returns 409 without another effect.

All POSTs require the configured loopback Origin and application/json (403/415
otherwise). CORS permits only GET/POST from that origin. Public reads cannot select
an evaluation file, dataset kind, role, or model. The adapter defaults to mock;
live configuration is backend-only as described in the M6 section.
M4 adds the maintenance event schema and three typed maintenance policy operations.
In mock mode both workflows use fixed service-controlled steps. Only the gated live
adapter runs a bounded model tool loop.

List responses contain items, total, limit, offset, and has_more. Customers default
to kind=PROSPECT; request kind=RESIDENT for residents. Journey detail contains journey,
subject, offers (at most 100), offers_truncated, and nullable work_order. Timeline
contains independently counted/paginated interactions and events, ordered oldest
first; the same limit/offset applies to each collection. M2 events expose persisted
transition results; M3/M4 agent runs expose the saved execution evidence.

Metrics default to the previous 24 hours ending at the server's current time.
Use timezone-aware start/end; start must precede end, and end cannot be in the future.
The UTC window is [start,end), including historical snapshot state strictly before
end. A property filter restricts all four values. Workflow filtering applies to
the journeys table, not to the four cross-workflow KPI cards.

Malformed UUIDs/enums and invalid limits return 422. Unknown query parameters return
422 on routes that define query input, /health and /ai-status; routes without query
input, such as /journeys/{id} and /work-orders/{id}, ignore them.
Server-owned property scope is applied to every query; foreign resource IDs return
404 and forbidden property filters return 403. SQLAlchemy failures return a safe
503 STORAGE_UNAVAILABLE response. See the implemented error shapes below.

Commands are ACCEPT_OFFER, REJECT_OFFER, EXPIRE_OFFER, START_WORK, RESOLVE_WORK,
CLOSE_WORK, ESCALATE_WORK, REVIEW_WORK and UNREVIEW_WORK. END_SEARCH was planned but is not implemented: no
endpoint accepts it, although the state model still defines LOST. Offer commands
require offer_id; work commands take the order ID from the path and require
expected_work_order_version. Strict schemas reject unknown fields. ACCEPT_OFFER represents explicit confirmation in the
synthetic customer control; it is never a model tool. Expiry is a guarded explicit
command, not a scheduler; it cannot expire a still-valid offer. Only a refused second
acceptance ends one early, and expires_at then becomes that moment. Reads never silently
expire offers or mutate journeys.

Commands enforce the transitions in DATA_MODEL.md, persist an Interaction event,
and append audit. Reject invalid/stale/expired acceptance without changing the case or
the offer; the refused attempt is recorded. Only a refused second acceptance of the same
apartment also ends its offer. An
expiry/rejection command can separately invalidate an offer and return AT_RISK.
Resolve requires IN_PROGRESS; close requires RESOLVED. No arbitrary PATCH-state API.

LEASING events require journey_id; validate its workflow, prospect ownership,
property/dataset scope, and nonterminal state. Never guess the latest journey if
multiple exist. MAINTENANCE events forbid caller-selected journey_id: validated
incident matching routes to the canonical case or creates a new one atomically.
The seeded demo supplies initial leasing journeys; general journey creation is
outside MVP. Missing/wrong leasing IDs fail before model execution/business writes.

## M1 health contract

GET /api/v1/health returns HTTP 200 and exactly this JSON object:

~~~json
{"status":"ok","service":"journeyos-api","version":"0.1.0","model_mode":"mock","live_model_enabled":false}
~~~

Content type is application/json; reject unknown query parameters with 422.
The response is strictly validated with no additional fields. This is process
liveness, not proof that future business workflows or external services work.
No credentials, model requests, or business writes are required.

## Event delivery and failure behavior

- event_id is the idempotency key, unique within a dataset, for every mutation.
  Store normalized payload hash. Same ID/same payload returns the original result;
  different payload returns 409 IDEMPOTENCY_CONFLICT.
- Insert and claim the event/run transactionally before model work. The first
  normal successful request returns 201; completed replays return 200; an existing
  RUNNING event returns 202 with its saved RUNNING result. Clients can then read
  GET /events/{event_id}. No second run starts for that key.
- RUNNING records past their deadline are surfaced as TIMED_OUT/needs_review by
  a bounded reconciliation step before returning status, with a single audit
  event. No background worker or automatic reexecution is introduced.
- Persist the incoming Interaction once via runtime-owned record_interaction.
  Match existing maintenance orders before creating a new journey. Triage comes from
  deterministic Python rules; a model's category is saved only as unverified evidence.
- Use per-effect transactions. The final result distinguishes SUCCEEDED, PARTIAL,
  FAILED, TIMED_OUT, needs_review, and partial_effects, with actual committed IDs.
- Expected model/budget failures after input acceptance return the saved result
  envelope, not a fabricated successful outcome. Transport/storage failures may
  return 503; callers can query/replay the same event ID to discover committed state.
- On storage failure, never promise that an audit record exists. No blind retry.
  No transaction remains open while waiting on a provider.

## Structured errors and response shape

Domain and storage errors return {"code", "detail"} with a safe message. Request
validation returns only {"detail":"Invalid request."}. Origin (403), content-type
(415) and /health or /ai-status query errors (422) also contain only detail. The
originally planned correlation_id, event_id, retryable and field_errors are not
implemented. Never echo raw exception bodies or credential-bearing input.

| HTTP | Examples |
| --- | --- |
| 403 | SCOPE_DENIED, NON_DEMO_DATASET, SUBJECT_MISMATCH for a resident/apartment mismatch |
| 404 | RESOURCE_NOT_FOUND within authorized scope; do not reveal cross-scope existence |
| 409 | IDEMPOTENCY_CONFLICT, STALE_VERSION, INVALID_TRANSITION, OFFER_EXPIRED, PRICE_CHANGED, INELIGIBLE_APARTMENT, ACCEPTED_BY_ANOTHER_CUSTOMER, DECLINED_BY_CUSTOMER, WORKFLOW_MISMATCH |
| 422 | INVALID_WINDOW, INVALID_ARGUMENT; schema and size failures have no code |
| 503 | STORAGE_UNAVAILABLE, SAFETY_ACTION_FAILED, INVALID_DATA; inspect the event before any operator-approved retry |

A stored run result includes event_id, interaction_id, run_id, journey_id when
assigned, processing_status, run_status, needs_review, partial_effects, outcome,
reply, committed_effect_ids, and safe error. Final replies must match committed
effects; uncertain delivery/status is displayed honestly.

## Typed agent tools

Two separate sets exist. Both use strict schemas, forbid extra fields, take
actor/dataset/property from server context and share the run's P5 counters. Normal
traffic uses DEMO; only the trusted evaluation harness injects isolated EVALUATION
scope. Model or browser arguments cannot select a store or scope.

Model tools are offered only by the gated live adapter. There are five, and each
workflow receives three; get_customer_context is available to both. The runtime binds
the accepted customer, journey and versions, so most tools take no arguments.

| Model tool | Workflow | Arguments | Result and authority |
| --- | --- | --- | --- |
| get_customer_context | Both | None | Leasing: saved preferences, latest message excerpt, eligible alternatives. Maintenance: unit, policy classification, recorded outcome, up to two message excerpts. Read-only |
| find_available_apartments | Leasing | None | Up to 20 eligible apartments with score, rationale, total, has_more and exclusion counts, filtered from the saved prospect. Read-only |
| request_validated_offer | Leasing | apartment_id; concern: pricing, bedroom, location or preference | Mutating. Rechecks run, version and eligibility, then saves the offer and its transitions. Never accepts an offer or recovers a journey |
| get_work_order_context | Maintenance | None | Current order ID, status, priority, escalation and details, or needs_review when no order exists. Read-only |
| classify_maintenance | Maintenance | None | The saved deterministic classification. Read-only; cannot downgrade it |

For a typed message, both leasing read tools leave out the apartment of an offer that is
still unanswered, because a concern is a no to it. GET /journeys/{id}/alternatives still
lists that apartment.

Policy operations are called by Python before any model work, in mock and live mode.
They are never offered to the model.

| Policy operation | Arguments | Result and authority |
| --- | --- | --- |
| find_existing_work_orders | resident_id, matching the accepted event | Matching open canonical order or none; deterministic key, not fuzzy text |
| create_work_order | interaction_id, matching the accepted event | New canonical order, existing association, or none when a nonurgent report needs review |
| escalate_work_order | work_order_id | Requires recorded URGENT triage; reason and severity come from that triage. The escalation time is saved once and never downgraded |

Mock leasing calls services directly and records its steps as audit events without
tool names. The approved Phase 1 design listed seven tools for a single dispatcher,
including create_leasing_offer (implemented as request_validated_offer) and
get_journey_history (not implemented; short message excerpts are in the context).

record_interaction is deliberately runtime-owned, not exposed to model argument
selection. Run, event and effect IDs are also set by the runtime. The model
cannot invent them, grant itself approval, change a budget, set rent, resolve/close
an order, mark RECOVERED, or supply arbitrary outcome/KPI values.

Repeating create_work_order for the same interaction returns its saved linkage. For
distinct duplicate requests, it records DUPLICATE_PREVENTED once and returns the
existing order; it does not create another journey or regress state.

Every maintenance report runs find and create/reuse, plus escalation when urgent, in
one database transaction before the model call. Actual handler calls/results are
audited as actor_kind POLICY; live model tool attempts are audited as AGENT. If an
urgent transaction fails, surface urgent manual intervention; never claim the issue
has been escalated.

## Decision schema and context envelope

The live model returns one strict decision per workflow:

- Leasing: intent (pricing, bedroom, location, preference, confirmation or other),
  nullable apartment_id and rent_cents, reply_text and decision_summary.
- Maintenance: category, issue_details, reply_text and decision_summary.

For an offer, apartment and rent must match the saved offer. Model prose and summaries
are saved as unverified evidence; published replies use approved openings and recorded
facts. Summaries describe observable facts, not hidden reasoning. Policy maps an
uncertain category/location to OTHER/UNKNOWN and never invents evidence to enable
deduplication.

Saved context contains the customer's preferences/budget or apartment, bounded recent
history, current journey/offer/order, source IDs/versions and omission counts. The
live model receives only the smaller context described above. Customer, history and
tool text is untrusted data. Context, tool results and limits are saved with the run.

Invalid output, refusal or provider timeout consumes its attempted call and ends the
model step with a safe error code. No corrective turn or unvalidated text parsing is
attempted, and SDK network retries remain disabled. Committed effects are kept, and
deterministic templates handle model failure honestly.

## Metrics and evaluation isolation

Metric values include value, unit, numerator/denominator where applicable,
applicable_states and no_data_reason. The response adds scope, start, end, as_of and
computed_at. Only these
keys are primary metrics: active_journeys, leasing_recovery_rate,
average_maintenance_resolution_time, duplicate_maintenance_work_orders_prevented.
No graph query or model response supplies aggregate truth.

Normal endpoints cannot address evaluation datasets by supplying an ID/path.
Evaluation routes resolve isolated stores server-side, invoke the same services,
and never reset the DEMO database. MOCK is the only initially enabled mode.
LIVE must fail closed until separately authorized/configured; no browser-submitted
flag can enable it. No application API key is ever sent to the browser.
