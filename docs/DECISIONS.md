# Decision record

## Status and precedence

P1-P5 and the MVP architecture were approved on 2026-11-21 in the user's
architecture-refinement and M1 request. The refinements below are part of that
approval. M1-M5 are approved, committed, and pushed. The M6 request authorizes
Responses integration and offline readiness, with a USD 1 initial application
budget. Initial implementation was offline; subsequent explicit requests authorized
the focused live checks and final M6 commit/push recorded in M6_VERIFICATION.md.
The selected supported model/pricing is recorded in MODEL_PRICING.md; explicit
backend configuration and separate live-test approval remain required.

## Agreed requirements

| ID | Decision supplied by the user | Consequence |
| --- | --- | --- |
| A1 | Residential property-management orchestration; synthetic data only | No real people, imports, addresses, or operational integrations |
| A2 | Leasing recovery and maintenance resolution; three mandatory scenarios | Offers do not imply recovery; duplicate handling does not imply resolution |
| A3 | Modular monolith, one AI agent, typed tools, deterministic Python rules | Separate service boundaries without new services or orchestration frameworks |
| A4 | SQLite authoritative; NetworkX context neighborhoods | Graph is rebuilt from scoped persisted rows and never owns business state |
| A5 | Agreed frontend/backend/testing stack in TECH_STACK.md | Select compatible versions during implementation, not this phase |
| A6 | Exactly four primary KPIs and seven dashboard sections | Persisted metrics, replay evidence, context graph, activity, orders, evaluations |
| A7 | Native Windows, PowerShell, VS Code; no WSL/Docker | Verify future setup on installed native tools |
| A8 | GitHub Actions/Gitleaks and explicit approval for commits/pushes | Existing controls remain; only the architecture checkpoint commit/push is authorized |
| A9 | No Redis/Kafka/Kubernetes/vector or dedicated graph DB/microservices | Keep infrastructure and resource use small |
| A10 | No hidden chain-of-thought; prompt-injection defense and bounded calls | Store concise decisions, evidence and tool outcomes only |

## Approved decisions (P1-P5)

### P1 - Local demo authority and dataset isolation

Use a loopback-only local demo with a server-owned demo_operator, explicit allowed
properties/actions, strict origin/host validation, synthetic-only records, and
separate evaluation SQLite files. Normal metrics exclude evaluation data.
No production login, resident-facing access, or public deployment.

Reason: demonstrates scoped tools without adding a production identity project.
Tradeoff: loopback/origin controls are not production authentication.
Approval: accepted by the user on 2026-11-21. Public deployment or real-data use requires a separate later decision.

### P2 - Leasing eligibility and recovery semantics

USD cents, same property, saved bedroom/pet requirements, rent <= budget, AVAILABLE
inventory, deterministic ranking, and a 15-minute nonreserving offer. Only an
explicit typed acceptance of a still-eligible offer at unchanged quoted rent
recovers the journey. Price changes require a fresh offer and confirmation.
No alternate recovery event, discounting, fees, lease execution, or reservations.

Reason: makes pricing recovery demonstrable and prevents unsupported success claims.
Tradeoff: an accepted offer does not secure inventory, and listed rent is not total
cost. Approval: accepted by the user on 2026-11-21.

### P3 - Maintenance safety, duplicate key, and completion

Versioned synthetic safety rules, urgent create/reuse+escalation before the model,
and exact active key (property, apartment, category, known location). Unknown/OTHER
cases do not merge. Duplicate reports attach to the canonical case without closure.
Operator start -> resolve -> close; no reopening. Escalation is an internal queue
flag, not external delivery. Safety rules need review before any real-world use.

Reason: prevents duplicate records and lets urgent handling survive model failure.
Tradeoff: a coarse exact key can merge distinct incidents in one location; incomplete
classification can miss duplicates. Approval: accepted by the user on 2026-11-21.

M4 implementation refinement under P3: a known fixture supplements category/location
keys to avoid merging sink/ceiling or heating/cooling incidents. Explicit separate
reports use request-specific keys. Legacy coarse keys require explicit same-case
evidence. Explanatory EMERGENCY/HIGH/NORMAL/LOW labels retain the approved canonical
URGENT/NORMAL database priorities. No fuzzy matching or external dispatch is added.

### P4 - KPI cohorts and reporting window

Adopt PRODUCT_REQUIREMENTS.md formulas: active snapshot immediately before end; at-risk leasing
cohort recovery before end; mean duration of cases resolved in-window; distinct linked
duplicate reports in-window. UTC [start,end), no future end, null empty denominators,
historical transitions for past snapshots, and DEMO-only scope.

Reason: keeps metrics reproducible from persisted facts.
Tradeoff: recovery changes as cohorts mature; resolved-case averages omit backlog.
Approval: accepted by the user on 2026-11-21.

### P5 - Agent bounds and failure policy

3 model requests, 8 tool attempts, 3 mutating attempts, 60 seconds/run,
min(20 seconds, remaining overall deadline)/request, 20 KiB context, 1,000 output tokens/request, and 12,000 total
reserved tokens/run. Include system/tool overhead; disable SDK network retries.
No automatic reexecution of failed events; persist actual effects and truthful
partial/manual-review outcomes. Live mode stays disabled until separate approval.

Reason: bounds API usage and repeated side effects without adding queue services.
Tradeoff: conservative byte-based input reservations can stop a run early; complex
messages may require operator review. Approval: accepted by the user on 2026-11-21. Model selection, verified pricing, and final live call limits remain deferred.

## Approval refinements

- P1: loopback-only; public deployment requires a separate later decision.
- P3: preserve original reports and policy versions when linking duplicates.
- P4: UTC windows are [start,end); as_of=end means the state immediately before
  end. Include events exactly at start; exclude events exactly at end from window
  totals and snapshot state. Historical state/creation/recovery use timestamp < as_of.
- P5: SQLite busy timeout starts at 5 seconds, reduced to the remaining operation
  deadline when shorter; skip the write if no time remains.
- All typed tool dispatches, including deterministic policy preflight and invalid
  attempts, share the run's 8-attempt/3-mutating-attempt limits.
- Future live execution also requires an aggregate, persisted usage/cost budget,
  explicit call cap, verified model/pricing, and conservative application-side
  reservations before each call. Fail closed if any approval, pricing, budget,
  balance, or reservation cannot be established. Unknown usage remains reserved.
- Initial live evaluation has a proposed USD 1.00 ceiling from available API credits.
  This is not activation approval or a guarantee about provider billing. Final call
  limits/pricing must be verified before activation. Live execution remains disabled.

## Approved derived design

Thirteen persisted entities in DATA_MODEL.md, a seven-tool allowlist in API.md,
runtime-owned interaction recording/triage, optimistic versions, unique event/effect
keys, an active-incident partial index, and transactional business audit implement
P1-P5. Request-scoped NetworkX projections and simple SVG avoid a graph cache/package.
A schema-version guard rejects incompatible disposable stores rather than silently
resetting them. These choices are covered by the Phase 1 architecture approval.

## Deferred decisions and risks

- Dependency versions and installed Node compatibility: implementation M1.
- M6 selects the model and enforces the USD 1 application budget described in
  MODEL_PRICING.md. Live-test approval, account access and provider billing
  verification remain separate; no provider request is needed for offline acceptance.
- Production identity, retention, compliance, real triage policy, emergency routing,
  public hosting, real data, integrations: outside MVP; require separate design.
- SQLite write contention, audit retention growth, context truncation, model
  reliability, and desktop hardware performance: measure in M6.
- Four-to-six-day scope assumes the approved lean UI; report overruns honestly.

## Future record format

Record ID/title/date, proposed/accepted/rejected/superseded status, requirement,
options, decision and plain explanation, consequences, verification, and explicit
approval reference. Never retroactively label a proposal as approved.
