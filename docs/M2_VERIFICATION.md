# M2 verification

## Result and scope

M2 persistence, synthetic data, lifecycle records, four KPIs, read APIs, and
dashboard integration are implemented locally for review. M1 remains available.
Changes are uncommitted. No dependencies were installed or changed. No live model
calls, deployment, infrastructure, remote writes, commits, or pushes occurred.

## Acceptance evidence

| Acceptance | Implementation and observed evidence |
| --- | --- |
| SQLAlchemy entities and relationships | All 13 DATA_MODEL business entities plus internal StoreInfo; scoped composite foreign keys, enum/money checks, event/effect uniqueness, canonical-order and active-incident indexes. Relationship and invalid-insert tests pass. |
| Persistent synthetic seeds | One property, five apartments, three prospects, one resident, six journeys, and related interactions/offers/orders/audits. Fixed synthetic IDs and a transactional seed marker; restart test verifies the same dataset and no reseeding. |
| Atomic lifecycle | Guarded transitions, explicit acceptance/operator evidence, chronological checks, optimistic journey versions, immutable first-risk/report times, and audit in the same transaction. Invalid transitions, stale versions, replay, and injected audit failure are tested. |
| Canonical maintenance persistence | Concurrent already-classified normal reports share one journey/order and record one distinct duplicate. Unknown classification requires review without inventing an order. Full safety/model orchestration remains M4. |
| Four persisted KPIs | Historical UTC [start,end) queries, state strictly before end, explicit cohort denominators and null reasons. Tests cover boundaries, timezone offsets, unchanged replay values, and recomputation after a persisted outcome changes. |
| Scoped read APIs | Properties, apartments, prospects/residents, journeys/detail/timeline, interactions, work orders, and metrics. Pagination/filter/validation/scope tests pass; read calls do not change history. |
| Real-data dashboard | Four API-derived cards, property/window/workflow filters, record tabs, journey pagination/history, refresh, loading/error/empty states. Actual backend/browser oracle agrees; malformed responses fail visibly. |
| Evaluation isolation | Separate SQLite files and dataset-kind checks. Tests populate an evaluation store and verify DEMO metrics are unchanged; reopening EVALUATION as DEMO is rejected. Browser tests also use separate per-run files. |
| Preserve M1 | Existing contracts, mock-only adapter, graph infrastructure, loopback restrictions, health endpoint/UI, and explicit Python 3.11 transaction behavior remain verified. |

## Known expected values

Frozen fixture anchor: 2030-01-15T11:00:00Z. Window:
2030-01-15T09:00:00Z to 2030-01-15T11:00:00Z.

| KPI | Expected and observed |
| --- | --- |
| Active journeys | 3 |
| Leasing recovery rate | 50%; 1 recovered / 2 first-at-risk journeys |
| Average maintenance resolution time | 1.0 hour; (1,800 + 5,400) seconds / 2 resolved cases |
| Duplicate maintenance work orders prevented | 2 distinct linked duplicate reports |

The normal first-start seed uses a relative clock and persists that clock. It
produces these values initially; rolling windows naturally change later.
No KPI value is hardcoded in the API or frontend.

## Commands and outcomes

Commands ran sequentially where resource intensive, using existing dependencies
and native PowerShell. Backend tests block real HTTP transports; all model checks
use mocks. Browser application traffic is local loopback only.

- Backend final verification covers all 86 collected tests across focused runs:
  persistence/read API, 31 passed; database/health/metrics, 28 passed;
  contracts/graph/model, 27 passed. This includes the new startup-interruption
  regression after the atomic initialization correction.
- Ruff check passed; formatting check passed for 45 Python files.
- Frontend ESLint and TypeScript checks passed. Production build passed with one
  worker after tightening record-response validation.
- Browser suite: 8 passed initially; three selectors were corrected to distinguish
  the dashboard alert from Next.js's route announcer. All three affected tests then
  passed. All 11 distinct tests pass. A focused dashboard pass also passed and
  supplied desktop/mobile screenshots for visual inspection; no page overflow at
  1280px or 390px. Tables scroll within their own container on narrow screens.
- Gitleaks source snapshot and full history: no leaks, built-in rules preserved,
  redaction enabled. Dependency/virtual-environment/build/database files remain
  ignored. Dependency manifests and lockfiles are unchanged.
- Git whitespace check passed. Index remains empty and HEAD remains the approved
  M1 commit, 283963a828a422a4bd601ae0a6c700f3b2baa1d9.
- Test-owned application servers stopped; no remaining listeners on 3000/8000.

## Review and corrections

Independent read-only review covered persistence and the dashboard. Corrections:

1. Removed a duplicate work-order update during a journey transition. A regression
   verifies one version increment and no changes from a stale command.
2. Made schema creation and StoreInfo initialization one transaction. An injected
   startup interruption rolls back all tables; a clean retry succeeds.
3. Isolated browser-test databases from the normal demo file.
4. Validated every declared rendered record field and timestamps before display;
   a malformed work-order browser test confirms a visible error.
5. Corrected browser error assertions to identify the intended alert explicitly.

No issue exceeded the three-correction limit. No unresolved acceptance blockers
were found. Existing M1 stack compatibility notes still apply; M2 changed no pins.

## Files and boundaries

- backend/app/models: domain records, relationships, and constraints.
- backend/app/repositories: explicit database transactions, scoped reads, store
  identity/lifecycle, sessions, and seed control.
- backend/app/services: interaction/lifecycle/duplicate persistence and KPI queries.
- backend/app/api and contracts: validated scoped record/metric reads and responses.
- backend/app/seed.py and seed_ids.py: synthetic fixture and stable aliases.
- backend/tests: persistence, API, KPI, isolation, and M1 regression coverage.
- frontend/components and lib: real-data dashboard, typed client validation,
  metric cards, record tables, and read-only history.
- frontend/tests and playwright.config.ts: real-server/browser checks and isolated
  stores. Existing startup scripts and security controls are reused unchanged.
- AGENTS, README, API, DATA_MODEL, ARCHITECTURE, DEVELOPMENT, TECH_STACK, and
  IMPLEMENTATION_PLAN document the implemented M2 boundary.

M3 graph/lease tools, M4 safety/agent orchestration, M5 full operational sections
and evaluation runner, and M6 performance/full-scenario acceptance remain pending.
There are no public business write routes yet. The current UI shows the first 100
non-journey records with an explicit truncation notice; their APIs are paginated.
Future schema evolution requires a reviewed migration; no reset is automatic.
Stop for human review before committing or starting another milestone.
