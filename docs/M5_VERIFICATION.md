# M5 verification

## Scope and acceptance plan

M1-M4 are approved and committed. M5 implements the unified local operational
dashboard using existing services. M6, live model calls, dependencies,
infrastructure, deployment, committing and pushing are outside this task.

Acceptance criteria defined before implementation:

1. Shared navigation reaches Overview, Customer journeys, Context graph,
   Agent activity, Leasing, Maintenance, and Evaluation results on distinct URLs.
2. Exactly four overview KPI cards display backend metrics with property/window
   filters, without invented values during loading or failure.
3. The unified journey explorer filters both workflows, state, and property;
   individual URLs show persisted customer details, chronological interactions,
   decisions, offers, work orders, audit history and saved execution evidence.
4. Current graph data is derived from existing APIs and is interactive, bounded,
   keyboard accessible, and accompanied by source details and truncation notices.
5. Activity shows saved run status, actual tool events, outcomes, errors, elapsed
   time, and available usage. Missing mock usage is labelled unavailable.
6. Existing M3/M4 workspaces remain functional through shared navigation.
7. Saved mock A/B/C evaluations show real assertions and pass/fail results;
   separate SQLite datasets keep their activity out of operational KPIs.
8. Loading, empty, disconnected/error, uncertain delivery and small-screen states
   are explicit. Read-only history/graph/activity inspection never reruns actions.
9. Relevant backend tests, frontend static checks, one production build, and one
   browser suite pass; correct failures and rerun only affected checks.

## Completed features

| Page | Implemented behavior |
| --- | --- |
| Overview / | Existing four API KPI cards, property/window filters and record tables. KPI cards precede optional quick workflow controls. |
| Customer journeys /journeys | Unified paginated explorer with property/workflow/state filters, actual customer names, latest recorded event and individual journey links. |
| Journey /journeys/{id} | Persisted subject, offers, canonical order, repair/feedback, chronological merged interactions/audits with load-more, saved run evidence and activity links. |
| Context graph /context | Existing bounded graph projections, clickable/keyboard-focusable nodes, accessible record selector, version/field/relationship inspector, source timestamps and omissions. |
| Agent activity /activity | Paginated operational run summaries, status filter, saved outcome/error/latency and usage. Individual run view shows actual tool names, arguments/results, decisions and saved context. |
| Leasing /leasing | Reuses the existing M3 workspace and its guarded offer/response actions. |
| Maintenance /maintenance | Reuses the existing M4 intake, safety, duplicate prevention, explicit resolution/feedback and closure. |
| Evaluation results /evaluations | Persistent A/B/C/SUITE inputs, assertion pass/fail and expected/actual/evidence, manual runner and saved history. |

One shared layout provides seven navigation destinations, active-page indication,
skip link, keyboard focus, a collapsed mobile menu, consistent navy/white/muted
blue/gold styling and table-local scrolling. Individual journeys are nested pages.
Existing overview quick controls remain available for M3/M4 compatibility.

No existing KPI formula, seed, leasing policy, maintenance policy, model adapter,
dependency version or startup script was changed. M5 adds read APIs for activity
and the previously approved evaluation API surface. SQLite remains authoritative.
Normal history/graph/activity browsing makes no mutation/model request; saved
evaluation reads may reconcile an abandoned RUNNING evaluation after its deadline.

## Evaluation persistence and bounds

EvaluationRun/Result reuse existing models without schema changes. Each event owns
a catalog SQLite file under evaluations/<demo-dataset-id> next to the configured
demo database. Each A/B/C scenario uses another separate seeded EVALUATION file.
Only server-controlled UUID locations are used. The DEMO dataset and operational
activity/metrics do not receive these records.

The original event input is internal RUN_INPUT metadata excluded from assertion
counts. The same event returns saved results; changed scenario/mode conflicts;
concurrent delivery claims once. A deliberate new event gets fresh fixtures.
An abandoned run fails visibly after its deadline and is never automatically
restarted. A compatible store interrupted before its run claim is excluded from
started-run lists and can safely resume initialization under the same event.

The suite persists eleven comparisons against actual stored effects: A verifies
an eligible offer without recovery, B verifies urgent escalation before a failing
mock with honest fallback, and C verifies canonical duplicate association without
another order/journey. Each scenario also checks replay. Failed assertions and
execution errors produce FAILED outcomes, rather than successful canned results.

Execution is serial, at most three mock attempts per suite, 60 seconds overall,
zero automatic retries. Each existing workflow retains its P5 ceilings. LIVE mode,
caller-controlled paths and unknown inputs are rejected. The frontend retains
the original event/payload across uncertain delivery and blocks a new run until
delivery is confirmed. No OpenAI network calls or API charges occur; mock provider
usage is labelled unavailable rather than estimated as actual consumption.

## Executed checks and bounded corrections

- Backend full suite ran once: **163 passed, 1 failed in 40.34 seconds**. The old
  M1 health test expected the not-yet-implemented evaluation endpoint to return
  404. M5 intentionally implements that endpoint. Its assertion now verifies
  missing input and LIVE mode return safe 422 errors and create no evaluation.
  The affected health file plus evaluation regression file then passed:
  **14 passed in 6.66 seconds**. All **164 distinct backend tests** have passed.
- New evaluation tests were run during isolated implementation (five tests, then
  one added concurrent-delivery test). The later full suite also includes the
  interrupted-initialization regression. New activity tests verify actual saved
  traces, filters, pagination, scope validation and unchanged event/audit counts
  across reads.
- Frontend ESLint initially found one accidental unused token; removing it fixed
  the affected file. TypeScript found response guards narrowing a base type before
  checking its additional fields. Reordering validation preserved all checks;
  the affected static checks and subsequent type check passed.
- **One production frontend build passed**, using one build worker. No production
  build was repeated or run concurrently with another build.
- Browser suite ran once using one Edge worker, no automatic retries and separate
  temporary SQLite data: **20 passed, 3 failed**. All existing 18 M1-M4 checks
  passed. The new activity and evaluation isolation checks also passed.
- The three failures were test selectors: selecting two inspector headings,
  matching a wrapped select label, and matching Next.js's route announcer along
  with the application error. Scoping the selectors to the intended role/region
  corrected them without application changes. Only those three failed tests were
  rerun: **3 passed**. All **23 distinct browser tests** have passed.
- Browser checks verify actual metrics against backend responses, persisted
  journey messages, read-only inspection, keyboard graph selection, all navigation
  destinations, mobile menu/no page overflow, existing workflows, saved assertions
  after reload, evaluation isolation and uncertain-delivery replay. The mobile
  screenshot was inspected. Desktop and mobile width assertions passed.
- Independent backend review found an interrupted catalog initialization edge
  case; it was corrected with a regression before the full backend run. Follow-up
  confirmed the correction. Independent frontend review found no critical or
  important issue. No issue exceeded three correction attempts.
- Ruff lint/format and Git whitespace checks passed. Dependency manifests and
  locks are unchanged. No additional security audit or scan was necessary for
  this milestone; existing Gitleaks controls remain unchanged.

## Acceptance result and limits

All nine acceptance criteria above are verified. No incomplete acceptance
criterion or unresolved critical/important issue remains.

The system remains a local synthetic demo with mock-only model execution and
loopback authority, not production authentication. No deployment, paid service,
new dependency, Docker/WSL, live model call, commit or push was performed.
Changes remain unstaged/uncommitted against approved M4 commit
cc69c18744c822375cd8ef49cac2f811814e8313; M6 has not started.
Final checks confirmed an empty Git index, valid documentation links, ignored
screenshots/evaluation databases and no remaining listeners on ports 3000/8000.
All 32 changed source files are under 250 lines (largest: 211 lines).

Known limitations:

- The explorer retrieves bounded per-row details/history in batches of five
  instead of adding a new joined business endpoint. Large portfolios would need
  a dedicated summary query; pages remain limited to 25 journeys.
- Existing M3/M4 workflow record lists retain their first-100-record bounds.
  Unified journey/activity/evaluation lists and journey history have pagination.
- Current graphs keep existing 50-node/100-edge/two-hop limits. This is a record
  inspector, without advanced graph layout or a new visualization dependency.
- Evaluation catalogs are discovered from local files and retained without an
  automatic cleanup/deletion control. Keep them with the corresponding demo
  dataset. Export, scheduling and live evaluation are outside M5.
- No additional production authentication, vendor integration or real dispatch
  is implied by the dashboard. M3/M4 synthetic business-rule limits still apply.
