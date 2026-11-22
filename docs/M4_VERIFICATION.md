# M4 verification

## Result and scope

M4 maintenance resolution is implemented locally for review. M1-M3 remain in
place; M5 has not started. Changes remain uncommitted and unstaged.
Existing dependencies, startup scripts, SQLite authority, and mock-only model
mode are preserved. No installation, live OpenAI request, infrastructure,
deployment, vendor dispatch, commit, or push was performed.

## Implemented workflow

- Intake validates a resident and their saved apartment before recording the
  original message. Event IDs and payload hashes prevent repeated effects or
  reuse of the same event for different input.
- Versioned deterministic rules run before any model invocation. The saved
  classification includes category, location, fixture, severity, priority,
  rule IDs, reason, safety guidance, and confidence. Caller/model overrides
  cannot lower priority or authorize mutations.
- Explanatory EMERGENCY/HIGH severities map to the approved URGENT database
  priority; NORMAL/LOW map to NORMAL. The original priority constraints remain.
  Unknown nonurgent reports remain TRIAGED for explicit review; urgent unknowns
  still create a unique order and escalate internally.
- Preflight claims the event, creates or associates the request/order, records
  urgency and duplicate outcomes, escalates urgent cases, and saves initial run
  evidence in one SQLite transaction. Audit failure rolls those writes back.
  Failed urgent persistence returns SAFETY_ACTION_FAILED rather than claiming
  escalation. No transaction is held while awaiting the mock reply.
- Duplicate matching uses the same property/unit, active state, category, known
  location, and fixture. Explicit separate incidents use distinct keys. A legacy
  coarse key requires explicit same-issue evidence. Same-unit co-residents retain
  their own reporter identity. Unknown cases never merge automatically.
- Duplicate reports attach to the canonical journey/order without resetting its
  first report, resolving it, or creating another order. Repeated escalation has
  one flag/effect; later greater severity raises the saved reason/classification
  without downgrading urgency or regressing IN_PROGRESS.
- Explicit version-checked operator actions start work, resolve with required
  details, and close only a resolved case. Feedback is a saved same-unit resident
  event after resolution; it does not automatically close the journey. Status,
  details, version changes, and corresponding audit events commit together.
- Fresh resident/unit context includes relevant requests, open orders, previous
  interactions, journeys, and audit history. NetworkX is rebuilt from SQLite,
  with two hops, at most 50 nodes/100 edges and ten recent entities per collection;
  omissions are reported.
- The adapter receives committed facts for reply wording only. Invalid, failed,
  or timed-out replies preserve saved effects and use truthful fallback guidance.
  Immediate-danger guidance says to contact emergency services and explicitly
  avoids claiming that a responder has been contacted.

## API and interface

The existing POST /api/v1/events now accepts a strict MAINTENANCE event with a
RESIDENT subject. Existing saved-event, run-evidence, journey/timeline, work-order
list, and KPI reads remain available. Added routes:

| Method/path (under /api/v1) | Purpose |
| --- | --- |
| GET /maintenance-requests | Bounded, filtered persisted reports and triage |
| GET /residents/{id}/context | Fresh scoped resident/unit context and graph |
| GET /work-orders/{id} | Versioned order, linked requests, resolution and feedback |
| POST /maintenance-requests/{id}/work-order | Explicit reviewed creation or existing association |
| POST /work-orders/{id}/commands | Start, resolve, close, or internally escalate |
| POST /work-orders/{id}/feedback | Persist validated resident feedback |

The maintenance workspace uses actual API records. It shows resident/unit context,
requests, classifications, duplicate indicators, order/escalation details, graph,
and chronological history. Interactive examples support routine intake, emergency
intake, duplicate association, operator progress, repair details, feedback, and
closure. Loading, disconnected, malformed-response, and uncertain-delivery states
are explicit; manual retries retain the original event ID and payload.

Two nullable JSON columns store request triage and order details. Their startup
extension is transactional and preserves existing version-1 schema identity,
seed markers, and M1-M3 records. No dependency or startup-script change is needed.

## Execution limits

The existing shared budget enforces 3 model attempts, 8 tool attempts, 3 mutating
attempts, 60 seconds overall, min(20 seconds, remaining deadline) per model call,
20 KiB model input, 1,000 output tokens, and 12,000 reserved tokens per run.
Failed/unknown attempts count. Automatic retries are zero.

M4 uses fixed policy steps rather than a general model-selected tool loop: find,
create/associate, optional escalate, then context. That is at most four tool
attempts, two mutating attempts, and one mock reply call on the implemented path.
There are no live provider calls or API charges. Actual provider usage is null in
mock mode. Interrupted runs reconcile from committed effects without reexecution.

## Acceptance evidence

| Criterion | Verification |
| --- | --- |
| 1. Resident context | Scoped graph, resident/unit/history, freshness and bounds tests |
| 2. Deterministic urgency | Routine, essential-service, cosmetic, emergency and unknown rule cases |
| 3. Emergency escalation | Saved before mock invocation; guidance and failure/rollback assertions |
| 4. Duplicate prevention | Canonical order, separate report, persisted outcome and unchanged order count |
| 5. Distinct incidents | Different fixtures, explicit separate cases, other units, resolved-order follow-ups |
| 6. Persistent orders | SQLAlchemy relationship and actual database/API assertions |
| 7. Valid transitions | Invalid start/resolve/close paths, stale versions, repeated escalation |
| 8. Resolution/feedback | Required saved repair details, validated feedback, explicit closure |
| 9. Audit history | Stored original input, classification, context, tools, transitions and feedback; rollback tests |
| 10. Full frontend flow | Real-backend browser routine-to-close and emergency workflows |
| 11. Persisted duplicate KPI | One distinct linked report changes fixture count from 2 to 3; replay has no effect |
| 12. M1-M3 retained | Existing backend and browser regression tests included |
| 13. Automated scenarios | A routine, B emergency, C duplicate, D separate, E resolution, F idempotency pass |
| 14. Secret scanning | Final redacted source/history scan recorded below |
| 15. No live model calls | Mock adapter only; live adapter remains disabled and tests guard outbound access |

The frozen-clock resolution test checks 30 + 90 + 20 minutes = 8,400 seconds
across three resolved cases: the existing rounded KPI is 0.8 hours. KPI production
formulas are unchanged. Independent EVALUATION stores cannot alter DEMO metrics.

## Executed checks and corrections

- Backend full suite ran once: **154 passed, 1 failed** in 40.42 seconds. The
  failure was an inspection-clock error in the new duplicate KPI test: the new
  report was exactly at the excluded reporting-window end under approved P4.
  Advancing only the test's inspection clock one microsecond corrected the fixture.
- Reran that affected test and the existing KPI regression file only:
  **14 passed** in 5.55 seconds. All **155 distinct backend tests** have passed.
  No production metric logic or test expectations were weakened.
- Frontend ESLint passed. Type checking found one omitted shared graph roots
  field; adding the existing field to the shared type corrected it, and the
  affected type check passed.
- One production frontend build passed. Browser suite ran once, one Edge worker,
  no retries: **18 passed** in 39.0 seconds, including the existing M1-M3 cases
  and four new maintenance cases against a separate per-run SQLite database.
- Browser cases verify routine-to-close, emergency safety, uncertain-delivery
  replay without repeated effects, and malformed context disabling controls.
  Desktop/mobile screenshots were inspected; the page has no horizontal overflow,
  with wide tables scrolling inside their containers and graph text available
  through the accessible list.
- Independent backend review identified missing higher-severity retention on an
  already-escalated case and incomplete effects during interrupted duplicate
  reconciliation. Both were corrected with regression tests before the full run.
  Final backend and frontend reviews found no remaining material issue.
- No issue exceeded three automatic correction attempts. Successful suites and
  the production build were not repeated.

Final checks passed:

- Ruff lint and formatting checks; collection confirms 155 backend tests.
- Gitleaks with built-in rules and full redaction: no leaks in the Git-visible
  source snapshot or all five existing commits. Detection rules were unchanged.
- git diff --check and all changed-document relative links are valid.
- Dependency manifests/locks and PowerShell startup scripts are unchanged.
- Of 36 changed source files, 35 are under 250 lines; the cohesive maintenance
  runtime is 260 lines. No file approaches thousands of lines.
- Git index is empty; all 48 changed/new files remain unstaged and uncommitted.
  HEAD remains approved M3 commit 4a611bf67b26972cfc17251dd898af3ba07cadc4.
- Screenshots, caches, virtual environment and frontend build output remain
  ignored. No backend/frontend listeners remain on ports 8000 or 3000.

No unresolved critical or important issue was identified in this implementation
review. M4 awaits the user's acceptance review and separate commit authorization.

## Limitations and later work

The rules are deliberately limited synthetic demonstrations, not a complete
real-world safety system. Ambiguous same-fixture incidents require explicit
separate wording or operator review; there is no fuzzy matching. The original
URGENT/NORMAL priorities remain canonical. Escalation is an internal flag, without
external contact, vendor assignment, or dispatch.

The scenario interface mutates the normal synthetic DEMO dataset, with disclosure;
automated evaluation uses separate temporary stores. The persisted isolated M5
evaluation-runner interface is not implemented. Initial lists and linked-request
details are bounded (up to 100); the interface does not implement full pagination.
Loopback demo authority is unchanged and is not production authentication.
