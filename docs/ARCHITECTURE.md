# Architecture

## Status and scope

Approved MVP design. [DECISIONS.md](DECISIONS.md) records P1-P5 approval and
refinements. M1-M5 are approved, committed, and pushed. M6 real-adapter preparation
and offline readiness are complete, with subsequent explicitly authorized live
maintenance and full leasing verification recorded in M6_VERIFICATION.md.
One modular monolith serves a
local synthetic demo; it is not a production property-management deployment.

## M6 model boundary

The existing mock path stays default. Explicit backend live configuration selects
the official SDK Responses adapter. It sends bounded task context, strict function
schemas and structured final outputs with store=False, standard tier, no reasoning
and zero SDK retries. Tools wrap existing scoped Python services; no database,
shell, browser, hosted paid tool or arbitrary path is exposed to the model.

Natural-language intent and recommendations can request validated offers; Python
still owns saved preferences, matching, versions, offer creation and explicit
acceptance. Maintenance safety persistence runs before the first model request;
the model may refine a response but cannot downgrade safety, dispatch, or complete
a repair. Saved trace distinguishes actual tool execution, fallbacks and failures.

Shared P5 counters cover full serialized requests (including tool schemas and
results), all tool attempts and mutations. A separate atomic SQLite ledger at
backend/data/ai-spending.sqlite3 caps aggregate reserved/settled estimates at USD 1
and 20 provider requests across datasets and restarts. Unknown usage retains its
reservation and is displayed as unknown, not zero. Verified pricing expires after
seven days; unpriced/expired models fail closed. See MODEL_PRICING.md and AI_SETUP.md.

The browser reads configured mode, model and usage; it cannot enable live calls.
Initial offline implementation did not access credentials. Later authorized live
checks loaded the ignored local environment without modifying or exposing it.
Focused model access/function calling is verified; broad quality and production
readiness remain unproven. Further live calls require separate authorization.

## M5 operational interface and isolated evaluation

Next.js shares one navigation shell across Today, Leasing, Maintenance, Customer
cases, Connections, AI activity, and AI performance. Individual
journey URLs show merged chronological interactions/audits and saved outcomes.
Existing workflow components and policy services are reused. Connections draws the
current graph as a line whose stops support keyboard selection and record inspection;
saved execution evidence is labelled separately. History, connection and activity
views do not execute business actions.

The activity read API provides paginated run summaries and actual audited tool
events; it does not estimate provider usage when none exists. Today retains
the existing four KPI queries and DEMO scope. No metric formula changes in M5.

The evaluation API controls store locations under the demo database's parent,
evaluations/<demo-dataset-id>. Each event has a separate EVALUATION catalog file;
each selected A/B/C scenario gets its own freshly seeded EVALUATION store. Existing
EvaluationRun/Result entities save inputs, expected/actual assertions and evidence
references. The caller selects a scenario and event ID, never a path or dataset.
The same event returns saved results; changed input conflicts. Interrupted runs
are failed after their deadline and are never automatically restarted. A compatible
store interrupted before its run claim is not listed as a started evaluation.

Evaluation execution is serial, mock-only, at most three scenario model attempts,
60 seconds overall and zero retries, while each workflow retains its existing P5
limits. No background queue, new dependencies, deployment or live API is added.

## System architecture

~~~mermaid
flowchart LR
    UI["Next.js dashboard and scenario runner"] --> HTTP["FastAPI routes and Pydantic contracts"]
    HTTP --> Services["Leasing / Maintenance / Journey / Metrics services"]
    HTTP --> Runner["Bounded single-agent runner"]
    Runner --> Context["Scoped context projection: NetworkX"]
    Context --> Repo["SQLAlchemy repositories"]
    Runner --> Model["Model adapter: deterministic mock or approved SDK"]
    Runner --> Tools["Typed tool dispatcher and permission checks"]
    Tools --> Services
    Services --> Repo
    Repo --> DB[("SQLite authoritative store")]
    HTTP --> Eval["Evaluation harness: isolated synthetic stores"]
    Eval --> Runner
    Services --> Audit["Audit append within business transaction"]
    Audit --> Repo
~~~

The frontend contains presentation and API calls, not business policy or secrets.
Routes validate HTTP input and establish the server-owned actor/property scope.
Services own state machines and policies; repositories own database access.
The runner owns budgets and model I/O; the tool dispatcher calls the same services
as operator routes. Metrics read records; the evaluation harness checks real effects.

Current layout: frontend/ for UI, backend/app/api, services, repositories, models,
agent, context, and contracts, plus backend/tests. Leasing context and the fixed
mock leasing workflow are implemented. M4 adds typed maintenance policy tools,
safety execution and operator lifecycle. M5 adds the unified UI, activity reads
and isolated saved evaluation runner. Keep modules cohesive and mostly <250 lines.

## Authoritative data and transaction boundaries

M4 accepts a resident event with a server-derived apartment and canonical case.
Versioned deterministic rules classify category, location, fixture, severity, and
urgency. In one short write transaction, policy tools find existing work, create or
associate the report, and escalate urgent cases before any model call. Unknown
urgent cases use report-specific incident keys. Unknown nonurgent cases remain
TRIAGED for operator review; creating a reviewed order requires an explicit reason.

Matching uses the same authorized apartment, category, known location and fixture.
Explicitly separate incidents get unique keys. Legacy M2 category/location keys are
reused only for explicit same-case reports, after preferring exact fixture matches.
A co-resident may report the same unit's case while preserving their own reporter
identity. Resolved/closed orders never match new intake.

Maintenance context is a fresh bounded NetworkX projection from SQLite. Exact
evidence and the smaller validated reply input are saved before the mock await.
The mock may phrase a factual reply but cannot classify, downgrade urgency, choose
tools, dispatch responders, resolve, close, or supply KPI values. Actual policy tool
calls/results are audited as POLICY; invalid attempts consume the shared budget.

Explicit operator actions enforce work-order and journey versions together.
Resolution requires IN_PROGRESS and written repair details; feedback is a separate
resident-associated event after resolution. Closure requires RESOLVED and preserves
the original resolved_at. Escalation preserves IN_PROGRESS and records its first
timestamp once. Higher severity updates the saved reason without a second escalation.
Interrupted maintenance results retain duplicate/linkage effects even without a
state transition. No background worker, scheduler, or outbound integration is added.

M3 receives a scoped leasing event, claims one Interaction/AgentRun, and records
rejection transitions before retrieving context. A fresh SQLite read builds the
NetworkX neighborhood and deterministic alternatives. The selected apartment's
validated details go to the mock copy adapter outside any transaction. A short
write transaction rechecks versions, eligibility, and active offers before saving
the quote, generated message, rationale, transition, and audit together.

Only explicit offer commands can recover a journey. Acceptance uses processing
time after acquiring the writer lock and rechecks the current listed rent against the
quote. Under the same lock it checks that no other offer for this apartment has been
accepted, so the first acceptance wins. It does not change the apartment's own record.
Rejection/processed expiry returns AT_RISK.
Event delivery reuses saved results, including failed responses; no automatic
write or model retry occurs. Interrupted runs reconcile once on status inspection,
retaining actual committed offer IDs and partial effects.

The fixed M3 path makes at most one mock request, two context/matching attempts,
and one offer mutation attempt. Shared guards enforce the approved ceilings and
60-second deadline. Mock response timeout is at most 20 seconds; validated offer
copy has a deterministic fallback with a saved error code. This is not the general
M4 model/tool loop. Read-only run evidence exposes the saved context separately
from the current graph; neither view reruns the workflow.

SQLite holds all entities, audit events, evidence snapshots, and evaluation results.
No graph-only mutations or model-owned state exist. Foreign keys, unique event/effect
keys, active-incident uniqueness, and version checks complement service guards.

Persist the input/run before model work. Each mutating action commits its business
effect, outcome, transition, and audit together. Never keep a transaction open while
waiting for a model. A failed later response cannot erase an earlier committed action;
return PARTIAL/needs_review with the true effect list. Database failure rolls back
that action and produces a safe error, never a success claim.

Urgency preflight invokes the same create/reuse and escalation handlers in one
transaction before the first model call. Trace actual handler calls as POLICY,
not fictitious agent choices. An urgent create cannot commit without its escalation.
If this transaction fails, expose an urgent manual-review failure; do not claim
dispatch, notification, or a work order that was not saved.

One backend process handles the local workload. Conflicting commands use short
transactions, a SQLite busy timeout of min(5 seconds, remaining deadline), uniqueness, and
optimistic versions. Reject operations whose deadline is already exhausted.
Surface a busy/conflict error; do not silently repeat writes or extend run budgets.
Abandoned RUNNING rows past deadline are marked TIMED_OUT on next inspection,
with saved effects exposed; never automatically restart an abandoned run.

## Context graph projection

Use request-scoped NetworkX MultiDiGraph constructed from authorized SQL rows.
Start with customer, journey, and maintenance apartment as typed roots. Retrieve
only relevant adjacent records, then build a maximum two-hop neighborhood per root:
50 nodes, 100 edges, last 10 interactions, last 10 audit events, and at most 20
inventory candidates. Include omitted counts/truncation flags; never imply an
incomplete candidate set means no inventory exists. Eligibility search uses scoped
SQL over all inventory, returning the first 20 deterministic eligible results.

No global graph build/cache is needed. Rebuild each request and revalidate writes
against fresh SQLite records. Missing context fails visibly or requests review;
a stale/deleted relationship never becomes authority for a mutation.
Persist the exact evidence supplied to each run, with entity type/id/version,
retrieval time, relation, and bounded excerpts. Replay uses that snapshot, while
Connections always shows the current projection.

~~~mermaid
flowchart LR
    Prospect -->|INTERESTED_IN| Apartment
    Resident -->|RESIDES_IN| Apartment
    Apartment -->|BELONGS_TO| Property
    Prospect -->|HAS_JOURNEY| Journey
    Resident -->|HAS_JOURNEY| Journey
    Journey -->|BELONGS_TO| Property
    Journey -->|HAS_INTERACTION| Interaction
    Journey -->|OFFERED_ALTERNATIVE| Offer["LeasingOffer"]
    Offer -->|FOR_APARTMENT| Apartment
    Resident -->|REPORTED_ISSUE| Request["MaintenanceRequest"]
    Request -->|HAS_WORK_ORDER| Order["WorkOrder"]
    Journey -->|HAS_WORK_ORDER| Order
~~~

Each edge corresponds to a stored foreign key or join in DATA_MODEL.md.
Multiple resident reports may point to the same order. Audit/model runs and
evaluation results remain inspectable SQLite records; no separate graph persistence.

## Single-agent execution

~~~mermaid
sequenceDiagram
    participant UI as Dashboard
    participant API as FastAPI
    participant DB as SQLite/services
    participant G as Context projection
    participant R as Agent runner
    participant M as Mock or approved model
    participant T as Typed dispatcher
    UI->>API: Synthetic event + event_id
    API->>DB: Validate scope, insert or deduplicate event/run
    alt Same event already exists
        DB-->>API: Saved result or running status
        API-->>UI: Same result, no reexecution
    else New event
        API->>DB: Urgency preflight; urgent create/reuse + escalate atomically
        API->>G: Retrieve bounded authorized neighborhood
        G->>DB: Scoped reads
        G-->>R: Evidence snapshot and truncation
        loop Within request/tool/token/time budgets
            R->>M: Untrusted data separated from instructions + strict schemas
            M-->>R: Structured decision or tool requests
            R->>T: Validate schema, allowlist, scope, counters
            T->>DB: Recheck rules/version; commit effect + audit
            DB-->>R: Saved result or structured rejection
        end
        R->>DB: Save summary/reply/status/usage; preserve earlier effects
        API-->>UI: Auditable result or partial/error
    end
~~~

The live model has five typed tools, three per workflow; see [API.md](API.md).
Leasing uses get_customer_context, find_available_apartments and
request_validated_offer, the only mutating one. Maintenance uses get_customer_context,
get_work_order_context and classify_maintenance, all read-only. Three separate policy
operations (find_existing_work_orders, create_work_order, escalate_work_order) run in
Python before the model and are never offered to it. Mock mode offers no model tools.
record_interaction is a runtime-owned ingress operation, not a model-controlled tool.
The runner prefetches context; read tools take no arguments and return scoped facts.
Leasing recovery and maintenance lifecycle completion are guarded explicit events,
never generic model-selected state changes.

Strict Pydantic schemas reject extra fields, wrong types, unknown enums, and
unknown tools. Structured final output is intent, apartment_id, rent_cents, reply_text
and decision_summary for leasing, and category, issue_details, reply_text and
decision_summary for maintenance. The summary is brief and unverified, not hidden
reasoning. Check apartment and rent against the saved offer;
render customer-facing confirmation only from committed effect results.
On model refusal, malformed output, timeout, or unavailable service, persist a
structured failure and show a safe deterministic outcome message/manual-review cue.

## Trust and permissions

Approved P1: bind frontend/backend to loopback; fixed server-side demo_operator
with explicit allowed property IDs and allowed actions. The UI may select only
seeded synthetic customers; it cannot supply role grants or change dataset kind.
Reject nonloopback host/origin requests, allow only the configured frontend origin,
validate Origin for mutations, and use JSON-only requests. No public port exposure.
This is a demo boundary, not a substitute for production authentication.

Treat customer text, history, graph labels, and tool output as untrusted data.
Separate them from system/tool instructions; never concatenate text into SQL,
commands, paths, URLs, or tool names. Do not provide browsing/shell/filesystem tools.
Tools obtain actor/dataset/property from server context, not model arguments.
Scope before reading, and recheck before writing. Prompt injection tests must
attempt budget overrides, cross-property access, fake acceptance, and hidden tools.

## Bounded usage and resource behavior

P5 limits are canonical in PRODUCT_REQUIREMENTS.md. Count invalid tool attempts,
including every call in a batch and policy preflight; stop dispatch when a limit
is reached. Policy calls share the same run counters, not an additional allowance. Disable
parallel tool execution and SDK automatic retries. Mutating tools execute serially.
Each call reserves remaining time and conservative input/output tokens; include
system text, schemas, context, and accumulated tool results in the input estimate.
Use UTF-8 payload bytes plus a documented overhead allowance as a conservative
reservation until an approved tokenizer exists. Store estimates and actual usage
separately; reject calls whose reservation exceeds the remaining budget.

Enforce the 60-second deadline before every tool/write and model request; cancel
late model work and refuse late mutations. A timeout with persisted effects remains
TIMED_OUT with partial_effects true and needs_review, not a false full rollback.
Request-count/token/tool exhaustion yields PARTIAL if effects exist, otherwise
FAILED, with a clear limit code. Do not restart automatically.

## Aggregate live usage budget

Since M6 the spending ledger described above caps all live use together at USD 1 and
20 requests. Live mode stays off until the model's price is verified again. Before
each live call, reserve conservative input plus maximum-output
cost atomically against the aggregate budget as well as run limits. Fail closed
if pricing, approval, remaining balance, or reservation is unavailable. Retain
reservations for unknown usage/timeouts until reconciled; never assume they cost
zero. Verify final call limits and current pricing before any activation.

## Operational boundaries and tradeoffs

The operations queue is a filtered persisted work-order view, not a new service.
Audit is append-only through application APIs, not cryptographically tamper-proof.
No outbound resident communication is sent; the UI shows the generated reply.
Local SQLite and one process favor clarity over scale; measure contention and
memory before adding concurrency. No Redis, vector database, graph service,
microservices, scheduler, or orchestration framework is needed.

See [EVALUATION.md](EVALUATION.md) for failure acceptance and
[IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) for gated delivery.
