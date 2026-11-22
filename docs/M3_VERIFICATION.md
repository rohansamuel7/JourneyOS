# M3 verification

## Result and scope

M3 leasing recovery and context graphs are implemented locally for review.
M1/M2 behavior is preserved. Changes remain uncommitted; M4 has not started.
Existing dependencies are reused. No installation, live OpenAI request, deployment,
infrastructure, external delivery, commit, or push was performed.

## Features and business rules

- A scoped prospect rejection claims one Interaction and AgentRun. It records
  AT_RISK, retrieves context, finds eligible alternatives, and creates a saved
  offer through the existing mock adapter. Plain-text interest never recovers.
- SQLite remains authoritative. Each NetworkX projection is rebuilt from scoped
  rows, with prospect/journey roots, two-hop neighborhoods, at most 50 nodes and
  100 edges, ten recent interactions/audits/offers, and twenty inventory candidates.
  Omission counts and eligible-result totals are explicit; matching searches all
  scoped inventory before applying the response limit.
- Eligibility uses the saved same property/location, exact bedroom requirement,
  pet compatibility, AVAILABLE inventory, and rent <= budget. The original rejected
  apartment is excluded. Ranking is monthly rent ascending, then apartment UUID.
  Score is budget minus rent in cents; rationale explains the hard constraints.
  Messages cannot override saved requirements or authorize privileged operations.
- The mock receives only validated prospect name and selected apartment facts.
  Generated copy is constrained and validated against those facts. Malformed,
  unavailable, or timed-out copy uses a deterministic personalized fallback;
  source/error and needs_review are persisted without raw exception text.
- Quotes last fifteen minutes and do not reserve inventory. At most one outstanding
  OFFERED row is allowed by serialized fresh guards/version checks. A new rejection
  explicitly supersedes the preceding offer; rows remain auditable.
- Explicit acceptance checks ownership, expiry after acquiring the writer lock,
  current eligibility/availability, and unchanged quoted rent. Only then are
  ACCEPTED, accepted_at, RECOVERED, recovered_at, and audit committed together.
  Rejection/processed expiry returns AT_RISK. Reads label expiry without writes.
- Event/command arguments participate in the existing payload hash. Replays reuse
  saved results; changed payloads conflict. Failed commands roll back and receive
  a separate safe rejection record that reserves the event ID. No automatic retry.
- Each meaningful step is audited: rejection, context, matching, selection, copy,
  local delivery, response, transitions, and run outcome. Context and exact model
  input are saved before the mock call. Read-only historical evidence stays separate
  from current projections. Interrupted runs retain actual committed offer IDs.

## Database changes

LeasingOffer adds nullable message and matching_rationale_json columns. Startup
adds missing columns transactionally to existing supported M2 stores, preserving
all rows, dataset identity, and seed marker. Older offers display absent historical
copy honestly. This compatible extension retains the version-1 schema baseline;
no table rebuild, reset, new database service, or dependency was introduced.
Regression coverage injects failure between column additions and verifies rollback.

Existing AgentRun, Interaction, and AuditEvent tables now store leasing execution
and evidence. Connection busy timeouts can be reduced to the operation's remaining
deadline and are reset appropriately when pooled connections are reused.

## API endpoints

All paths below use /api/v1 and server-owned DEMO property scope.

| Method/path | Purpose |
| --- | --- |
| POST /events | Submit a leasing rejection and generate the best eligible offer |
| GET /events/{event_id} | Saved result/running status; bounded timeout reconciliation |
| GET /journeys/{id}/context | Current structured scoped graph and alternatives |
| GET /journeys/{id}/alternatives | Deterministic eligible candidates and rationale |
| GET /journeys/{id}/offers | Saved quotes, content, expiry, and effective status |
| POST /journeys/{id}/offers | Create a selected eligible offer for AT_RISK |
| POST /journeys/{id}/commands | Explicit ACCEPT_OFFER, REJECT_OFFER, EXPIRE_OFFER |
| GET /agent-runs/{id} | Saved context/model input, summary, limits, usage, and status |

Existing journey/detail/timeline/metric routes are reused. Timeline audit responses
include run_id for scoped evidence inspection. POST requires JSON and the configured
Origin. Pydantic validates body shape, UUIDs, message bounds, and command versions.
Errors expose safe codes/messages; no browser/model argument selects a dataset,
store, role, arbitrary tool, or live model.

## Frontend functionality

The existing dashboard gains an optional leasing workspace with synthetic prospect
journeys and latest messages, preferences, deterministic alternatives/rationale,
current SVG graph plus accessible list, saved quotes and expiry, explicit response
controls, historical evidence, and a paginated chronological timeline.
The pricing scenario runs through real APIs and persisted rows. A completed
acceptance updates the four existing KPI cards from backend responses; recovery
percentage formatting is limited to one decimal for readability.

Loading, errors, missing historical copy, no alternatives, stale state, and
uncertain delivery are displayed explicitly. Uncertain delivery retains the same
operation/payload/event ID for manual replay and blocks another action in that
detail. Current and saved context are labeled separately. Desktop and 390px images
were inspected; table scrolling stays within its container.

The M3 interactive operational demo intentionally updates normal synthetic DEMO
records and KPIs, as disclosed in the UI. Automated evaluations/browser checks use
separate temporary stores. The isolated A/B/C evaluation-suite runner remains M5.

## Execution limits

The fixed M3 workflow attempts at most one local model-copy call, two context/match
operations, and one offer mutation. Shared guards retain P5 ceilings of three model
requests, eight total tool attempts, three mutating attempts, sixty seconds/run,
min(twenty seconds, remaining deadline)/model call, twenty KiB model context,
1,000 output tokens, and 12,000 total reserved tokens. Reservations conservatively
use UTF-8 bytes plus 1,024 overhead and maximum output. Invalid attempts consume
their counters. Actual provider usage is null in MOCK; retries are zero.
No transaction spans the awaited model call. Expired runs cannot write an offer;
status inspection reconciles them without reexecution. General M4 tool dispatch
and live aggregate spending reservations are not claimed as implemented.

## Verification results

- Full essential backend suite: **117 passed** before the saved-evidence read route.
- After that read-route addition: **24 passed** in the affected storage/evidence
  checks and the existing record-API regression suite; this includes two new cases.
  Final collection is **119 tests**. No successful full suite was repeated.
- Mandatory M3 scenarios A-E pass: pricing rejection; explicit recovery; expired
  acceptance; no eligible alternatives; duplicate input. Guard checks cover budget
  boundaries, bedrooms/pets, unavailable/changed-price inventory, invalid subjects,
  state/version conflicts, expiry during writer acquisition, concurrent acceptance,
  malformed/failed/timeout mocks, prompt injection, audit rollback, deadlines,
  replay, schema extension, graph bounds/freshness, and saved evidence immutability.
- Frontend ESLint and TypeScript pass. The initial TypeScript narrowing error was
  corrected by checking extension fields before the shared record guards.
- Production build passed with one worker. Browser suite: **14 passed** using one
  Edge worker and isolated per-run SQLite data. It covers all existing M1/M2 checks,
  actual leasing recovery, saved/current context, uncertainty replay without extra
  audit/interaction rows, malformed context, and desktop/mobile page overflow.
- Known expected persisted outcome: A-102 at 170000 cents, fifteen-minute quote,
  ALTERNATIVE_OFFERED before acceptance. After acceptance the recovery cohort is
  2/3 = 66.666...%, displayed 66.7%; active journeys become 2, maintenance mean
  remains 1.0 hour, and duplicates prevented remains 2.

Independent read-only backend review identified expiry time captured before writer
lock acquisition. It was corrected before the full test run and has a regression.
Other reviewed corrections protect manual-offer replay, denied-command identity,
pre-call evidence, and interrupted committed offers. Final independent frontend
review found no Critical/Important issues. No issue exceeded three corrections.

## Security and final workspace checks

- Gitleaks source snapshot and full Git history: no leaks; all default rules and
  full redaction retained (four existing commits inspected).
- Final Ruff check and formatting check pass for 61 Python files. Git whitespace
  check passes. Final collection confirms 119 tests.
- Dependency manifests/locks unchanged; index empty; HEAD remains the approved M2
  commit dfc0c85faf8482de012287144606476f94d999a9. No commit or push performed.
- No listeners remain on application ports 3000/8000. Database, screenshots,
  dependency directories, caches, and build output remain ignored.
- No model SDK client or external model transport is constructed. Backend tests
  block real HTTP transports and browser application traffic is loopback only.

## Known limitations and next gate

This is a local synthetic, single-process demo. Location preference is the saved
property boundary; there is no invented commute/geography scoring or free-text
profile editing. Intent recognition is deliberately limited and ambiguous input
requests review. The mock copy style is constrained; it is not live generation.
Offer delivery means display in this UI, not email or external communication.
Acceptance is neither a reservation nor lease execution.

History/offers use bounded pages; graph omissions are explicit. No destructive
reseed/reset is exposed, so completed demo journeys remain completed. Full general
agent orchestration, maintenance safety execution, evaluation runner, and measured
M6 performance targets remain later milestones. No M3 acceptance criterion remains
intentionally incomplete. Stop for review before committing or starting M4.
