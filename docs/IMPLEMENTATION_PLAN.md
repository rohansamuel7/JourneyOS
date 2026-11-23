# Implementation plan

## Status, duration, and gate

Phase 1 and P1-P5 are approved. M1-M5 are approved, committed, and pushed.
M6 Responses integration and final offline readiness are authorized by the user's
M6 request. Initial implementation was offline. Later explicit requests authorized
the focused live checks and final commit/push after successful full leasing verification.
Target a lean MVP in four to six focused development days, with six days as the
baseline (roughly 32-40 focused hours for one experienced developer). Four days is
a stretch requiring settled policies and no compatibility delays, not reduced
tests. Record actual effort and report schedule risk instead of skipping gates.

The final M6 commit/push is authorized by the current completion request.
Reuse existing dependencies. Additional live calls, paid infrastructure, deployment,
destructive changes and work beyond M6 require separate authorization.

## Milestones and independently testable acceptance

| Milestone | Timing / dependency | Deliverable and acceptance gate |
| --- | --- | --- |
| M1 - Contracts and compatible scaffold | Day 1; Phase 1/P1-P5 approved; 3-4h | Inspect tools, select compatible stack versions, add minimal manifests/locks and frontend/backend structure. Native-Windows imports, backend health, frontend build/typecheck, strict contract validation, and mock adapter run without a key. No live call. |
| M2 - Persistence, seeds, lifecycle, metrics | Days 1-2; M1; 5-6h | All DATA_MODEL entities/integrity rules, isolated seeded stores, scoped repositories, event/effect uniqueness, transition guards, audit transactions, and four KPI queries. Tests verify valid/invalid transitions, rollback, replay, duplicate index races, historical windows/nulls, and the explicit KPI oracle. |
| M3 - Leasing and scoped graph | Days 2-3; M2; 5-6h | NetworkX neighborhood projection and saved evidence; leasing service/tools, availability/budget guards, offer expiry/acceptance. Scenario A passes, remains ALTERNATIVE_OFFERED before acceptance, rejects stale inventory and cross-scope access, and recovers once only on valid explicit acceptance. |
| M4 - Maintenance and bounded agent | Days 3-4; M2/M3; 6-7h | Deterministic safety preflight, conservative deduplication, canonical-case routing, operator lifecycle, typed dispatcher, model mocks and SDK adapter disabled by default. B/C plus failure cases pass: urgent model failure preserves escalation; duplicates create no extra order/journey; counters/deadlines and injection controls enforced. |
| M5 - Operational UI and scenario runner | Days 4-5; M3/M4 APIs stable; 8-10h | Seven sections, four persisted KPI cards, filters, journey replay, SVG context graph/list, work-order controls, saved evaluations, isolated A/B/C runner. Check backend/UI agreement, keyboard access, light-theme contrast, 1280px/small-screen layouts, and loading/error/empty/partial states. Replay makes no mutation/model call. |
| M6 - Full verification and handoff | Day 6; M1-M5; 5-7h | Complete deterministic suite F01-F25, frontend build/typecheck, resource/performance measurements, secret scan, independent review, docs/setup updates, and reproducible mock demo. Resolve defects within the three-attempt rule; list any blockers and stop before publishing/committing. |

The low end totals 32 hours and the high end 40 hours. Day boundaries can move;
respect milestone dependencies and acceptance rather than committing to a demo
date without evidence. UI shells can use contract fixtures during M3/M4 only after
M1 contracts stabilize; those fixtures must never masquerade as final KPI sources.

## M1 runtime acceptance

1. Project-local Python 3.11 dependencies install and import on Windows.
2. GET /api/v1/health matches the API.md contract in a real server.
3. Strict request/response schemas accept valid and reject invalid inputs.
4. SQLite commit, rollback, foreign keys, and bounded busy timeout are verified.
5. A small scoped NetworkX projection passes its smoke test.
6. The mock adapter runs without credentials; the real adapter stays disabled.
7. Pytest collection and implemented tests pass.
8. Frontend dependencies install against the inspected Node version.
9. Frontend lint/typecheck and production build pass sequentially.
10. The actual shell displays live backend health, loading, disconnected, and errors.
11. Exact dependencies, safe defaults, and PowerShell startup/check commands are documented.
12. Gitleaks passes; no live OpenAI calls occur; owned servers are stopped.

Use the user's 16-item M1 acceptance list as the completion gate. Keep RAM use
small on the 8 GB laptop and never run resource-intensive builds concurrently.

## Dependency map

~~~mermaid
flowchart LR
    Approval["Approve Phase 1 and P1-P5"] --> M1
    M1 --> M2
    M2 --> M3
    M2 --> M4
    M3 --> M4
    M3 --> M5
    M4 --> M5
    M5 --> M6
~~~

| Requirements | Milestones | Evidence |
| --- | --- | --- |
| PR-01/05/07/11 | M1/M2/M4 | Strict input/scope tests, idempotency and audit tests |
| PR-02/04 | M3 | Scenario A, graph/evidence bounds, acceptance/staleness tests |
| PR-03 | M4 | Scenarios B/C and urgent/duplicate variants |
| PR-06 | M2/M3/M4/M5 | Persisted run/tool/transition replay and honest failures |
| PR-08 | M5 | Seven sections, scenario isolation, read-only replay |
| PR-09 | M2/M5 | KPI oracle and UI-to-database values |
| PR-10 | M3/M4/M6 | Scenario assertions and F01-F25 results |

## Working loop for each milestone

1. Plan a small task, its acceptance criteria, ownership, and relevant checks.
2. Implement the smallest coherent change with most files below 250 lines.
3. Run meaningful tests after each change; inspect failures before correction.
4. Review behavior, security, scope, and resource use independently when beneficial.
5. Correct root causes, at most three automatic attempts per issue; stop/report an
   unresolved issue after the limit. Never weaken tests or fabricate results.
6. Validate the milestone evidence before starting dependent work.

Parallel work is optional, only when useful, with separate file ownership.
A reviewer is read-only unless explicitly assigned an isolated fix.
No commit/push is implied by completing a milestone.

## Mandatory MVP and optional deferrals

Mandatory: both workflows, deterministic guards and audit, SQLite/NetworkX context,
one bounded typed-tool agent, all seven UI sections, three-scenario runner,
four precise persisted KPIs, isolated evaluations, and meaningful failure tests.

Optional future work: live evaluations, production identity/deployment, real
integrations, external notifications, more scenarios, richer graph layout, and
report export. Do not add them during these milestones or use them to justify
new infrastructure/frameworks. SDK integration is mandatory; live network execution
is not required for deterministic MVP acceptance.

## Schedule and approval risks

The critical path is schema/transaction correctness, urgent safety handling,
idempotency, bounded execution, and UI integration. If capacity is constrained,
simplify visual polish and chart variety within the agreed seven sections.
Do not remove business guards, audit, scenario assertions, accessibility basics,
or any of the four primary KPIs.

If policy questions or required compatibility work exceed the six-day target,
report the measured blocker and revised estimate. Do not silently broaden scope.
A milestone is complete only when its evidence passes, not when its timebox ends.
