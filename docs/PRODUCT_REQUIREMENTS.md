# Product requirements

## Status and purpose

Approved Phase 1 specification, including P1-P5 refinements in
[DECISIONS.md](DECISIONS.md). M1-M5 are approved and committed. M6 Responses
integration and offline readiness are complete. Subsequent focused live checks and
the final M6 commit/push were explicitly authorized and are complete. Further live
calls, commits and pushes need new approval.

JourneyOS demonstrates measurable outcomes from one AI agent operating on
persistent synthetic property-management data through authorized tools.

## Users

| User | MVP job |
| --- | --- |
| Property manager | Inspect journeys, offers, and operational exceptions |
| Leasing team | Recover pricing rejections with eligible apartments |
| Resident services team | Trace reports and communicate recorded outcomes |
| Maintenance coordinator | Reuse orders, escalate urgency, and update progress |
| Operations manager | Compare persisted KPIs and evaluation results |

## Mandatory requirements and acceptance

| ID | Requirement and observable acceptance |
| --- | --- |
| PR-01 | Persist a synthetic input message, unique event ID, receipt time, and processing result. Reject unknown or unauthorized identities without business writes. |
| PR-02 | Retrieve prospect preferences, budget, history, journey, and inventory. Validate alternatives in Python; persist offer and transition with audit. Offering alone never means RECOVERED. |
| PR-03 | Retrieve resident/unit/history, classify, check urgency and duplicates, create or reuse an order, and record actions. Urgent rules run even if the model fails. |
| PR-04 | Derive bounded NetworkX context from SQLite; save source IDs/versions and truncation metadata. Never send the entire database to the model. |
| PR-05 | One agent uses validated typed tools and structured decisions. Python enforces permissions, transitions, urgency, availability, budget, and duplicates. Invalid calls cause no business writes. |
| PR-06 | Persist evidence, concise decision summary, tool arguments/results, transitions, UTC times, errors, and available model usage/latency. Never request or store hidden chain-of-thought. |
| PR-07 | Replayed events and tool retries create no extra interactions, offers, work orders, escalation events, or KPI contributions. Changed payload under the same event ID is rejected. |
| PR-08 | Seven UI sections and A/B/C runner read backend records. Replay is read-only and never calls the model or tools. |
| PR-09 | Exactly four primary KPI cards use the formulas below; never hardcode metrics. |
| PR-10 | Mandatory scenarios and failure cases pass with deterministic mocks. Live evaluations require separate authorization. |
| PR-11 | Synthetic local demo only: no real customer imports, external delivery, paid infrastructure, or production deployment. |

## Leasing policy - approved P2

- Associate the event with a known prospect and its nonterminal leasing journey.
  Pricing rejection sets the first AT_RISK event; first_at_risk_at never resets.
- Eligible apartments have the same property, AVAILABLE status, rent <= saved
  budget, required bedroom count, and pet compatibility when required. Money uses
  integer USD cents. No negotiation, fees, or concessions; disclose listed-rent scope.
  An apartment that another prospect has accepted is not eligible. One that this
  prospect has declined is eligible again only once its rent drops or a saved need changes.
- Filter in Python, rank by rent ascending then apartment ID, and permit selection
  only from that eligible list. Recheck all constraints when creating the offer.
- Save one OFFERED alternative per rejection event and move to ALTERNATIVE_OFFERED.
  No eligible result leaves AT_RISK with outcome NO_ELIGIBLE_ALTERNATIVE.
- Approved offer validity: 15 minutes; an offer does not reserve inventory. An apartment
  can have only one accepted offer. The next acceptance is refused, its offer ends, and
  another apartment can be offered.
- RECOVERED requires an explicit typed acceptance event for that valid offer,
  confirmed in the demo customer control. Recheck offer ownership, expiry, current
  availability, budget, eligibility, and current rent equal to the saved quote
  transactionally. Any price change requires a fresh offer/confirmation. Apparent acceptance in
  free text requests confirmation; model opinion alone never authorizes recovery.
- Acceptance records recovered_at and the accepted offer; it is not a lease. No other
  MVP recovery event exists.
- Explicit rejection or processed expiry returns ALTERNATIVE_OFFERED to AT_RISK. A
  concern or a clear no in a message is also a rejection of the last offer, even after
  that has expired. An expired offer alone is not a rejection.
  Explicitly ending the search permits LOST. No automatic LOST timeout.
- Full state set: NEW, ACTIVE, AT_RISK, ALTERNATIVE_OFFERED, RECOVERED, LOST.
  [DATA_MODEL.md](DATA_MODEL.md) is canonical for allowed transitions.

## Maintenance policy - approved P3

- Resolve resident, property, apartment, and authorization before reading or acting.
- Categories: WATER_LEAK, PLUMBING_OTHER, ELECTRICAL, HVAC, OTHER. Unit locations:
  KITCHEN, BATHROOM, BEDROOM, LIVING_AREA, OTHER, UNKNOWN.
- A versioned deterministic demo rule table inspects the raw message and validated
  facts for active uncontrolled leaking/flooding, smoke/fire reports, gas odor or
  carbon monoxide reports, exposed sparking wiring, electric shocks, alarms that are
  going off, and other signs of danger. When unsure, it treats a report as an
  emergency: a possible danger counts as one, and so does a report that names no
  ordinary fault. It looks at each part of a report, so that an ordinary fault is less
  likely to hide a danger beside it: a part about something that can hurt people, such
  as wiring or a ceiling, has to name an ordinary fault too. The check only looks for
  words and can still miss a danger. No keyword match is never proof of safety.
- Rule-matched reports become URGENT. Create/reuse and escalate the order before
  waiting for the model. The agent cannot downgrade matched urgency.
- Escalation means a saved flag and operations-queue item, not contact with an
  external team, emergency dispatch, or a completed repair.
- Duplicate match: same property, apartment, category, known canonical location,
  and an OPEN or IN_PROGRESS order. OTHER categories and UNKNOWN/OTHER locations
  require review; do not merge vague similarity. This exact-key demo policy can
  still conflate separate incidents and needs human confirmation before real use.
- A distinct duplicate report creates its own interaction and request, linked to
  the existing order and canonical journey. Save DUPLICATE_PREVENTED once; create
  no new journey/order and never resolve/close or regress the existing case.
- A duplicate can raise urgency and escalate the existing order. If already
  IN_PROGRESS, preserve that state and append the escalation event.
- An unclear nonurgent report remains TRIAGED with a request and no order.
  An urgent report with unknown category/location still gets a request-specific
  incident key, order, and escalation; clarification must not delay that action.
- Operator events start, resolve, and close work. Only actual recorded resolution
  sets resolved_at; closing requires resolution. Reopening is outside MVP; a
  later report after resolution starts a new case.
- Journey states: REPORTED, TRIAGED, WORK_ORDER_CREATED, ESCALATED, IN_PROGRESS,
  RESOLVED, CLOSED. Order status and escalation remain separate fields.

## Dashboard acceptance

Use the implemented light and dark themes. Screens are built from solid color blocks and
white cards on a light grey page; in dark, charcoal cards on a near-black page. The solid
blocks keep their colors in both themes, and words on them are always near black. Main
buttons are near black, and yellow on the dark cards. On cases, blue marks leasing, coral
maintenance and mint finished work; elsewhere the block colors only tell the parts of a
page apart. Drawings are flat: no photographs, blur or glow. Motion is short and follows
the reduced-motion setting. Headings and large numbers are set in Bricolage Grotesque,
other text in Figtree, and record identifiers and saved data in Atkinson Hyperlegible
Mono; all are served from frontend/app/fonts. The first visit follows the system
preference and the day and night switch in the menu saves an explicit choice. Keep
semantic status colors with labels/icons. Target WCAG AA contrast, keyboard operation, and
visible focus in both themes. Light values live in frontend/app/globals.css and dark
values in theme.css; other styles use those names. This replaces the look in D3; see D4 in
[DECISIONS.md](DECISIONS.md).
An emergency comes first in the lists of work, its title names the danger, such as "Gas
leak, kitchen", and its safety notice stands at the top of its details.
Show times in US Eastern, such as "Dec 22, 2:13 PM EST". Saved records, API requests
and raw technical details stay in UTC.
No new graph package is required.

| Section | Required content and behavior |
| --- | --- |
| Today | Four KPI cards, cases needing a person with their next step, open cases over the period, property/window filters, actual data, loading/error/empty states |
| Leasing | Prospects with saved requirements, eligible apartments, offers with their expiry; guarded accept/decline/expire controls. Moving the budget slider saves nothing |
| Maintenance | Priority, escalation, unit, linked reports, status; guarded start/resolve/close controls |
| Customer cases | Columns by where a case stands; filter by workflow/state/property; show customer, state, latest event, drill-down |
| Detail and replay | Messages, saved evidence, summaries, tools/results, transitions, errors, outcome, timestamps; replay causes no execution. Routine entries may be folded into the full list, but errors, timeouts and rejected actions stay visible |
| Connections | Bounded typed records as stops on a line, their relations, source IDs, truncation indicator; every stop works with the keyboard |
| AI activity | Run status, elapsed time, available usage, tool results, structured failures, whether a run still needs a person; no hidden reasoning |
| AI performance | Finished runs and runs that still need a person, scenario assertions, pass/fail, fixture version, mock/live mode, saved evidence; clear words that mock checks do not measure live AI |

The interactive runner selects A/B/C, creates an isolated synthetic fixture set,
shows the input, and runs once per event/idempotency key. Redelivery returns the
same result. A deliberate new run gets a new isolated fixture set. Evaluation
records never contribute to dashboard KPIs. Normal demo seeding is separate.
Destructive reseeding is not an MVP UI action.

At 1280px, keep navigation and primary content free of page-level horizontal
scrolling. Collapse navigation on smaller screens. A table that does not fit gives up
its spare columns and then becomes a list, instead of scrolling sideways.
Use compact tables, 25 rows/page (maximum 100), and a wide detail pane. Verify
keyboard navigation, confirmations, and loading/error/empty/partial states.

## Exactly four primary KPIs - approved P4

Common scope: authorized property, dataset_kind DEMO, UTC interval [start,end)
with start < end and snapshot as_of = end. Reject a future end; capture server time
when omitted. Return scope, start, end, as_of, computed_at, and numerator/denominator
where applicable. Historical state means the latest transition strictly before as_of;
exclude records received/created at or after as_of. An event exactly at start is
included; an event exactly at end is excluded, including from the snapshot. Use server receipt, not supplied
backdated dates. Each metric documents its own cohort below.

| Primary KPI | Formula, denominator, states, and timestamps |
| --- | --- |
| Active journeys | Count distinct journeys created before as_of whose state immediately before as_of is NEW, ACTIVE, AT_RISK, ALTERNATIVE_OFFERED, REPORTED, TRIAGED, WORK_ORDER_CREATED, ESCALATED, or IN_PROGRESS. Snapshot includes creations before start. Exclude RECOVERED, LOST, RESOLVED, CLOSED. No denominator. |
| Leasing recovery rate | 100 * recovered cohort members / at-risk cohort members. Cohort = distinct LEASING journeys with first_at_risk_at in [start,end). Numerator = members with a valid acceptance transition to RECOVERED before as_of. All cohort states stay in the denominator, including LOST/open. Empty denominator => null and "No at-risk journeys." |
| Average maintenance resolution time | Sum(resolved_at - first_reported_at) / count of distinct MAINTENANCE journeys with resolved_at in [start,end) and state RESOLVED/CLOSED immediately before as_of. Original canonical request receipt defines first_reported_at; duplicates never reset it. Nonnegative seconds, display hours to one decimal. Empty denominator => null and "No resolved cases." Unresolved cases excluded. |
| Duplicate maintenance work orders prevented | Count distinct requests with outcome DUPLICATE_PREVENTED and duplicate_prevented_at in [start,end), linked to a preexisting order. No denominator. Replay/tool retry adds zero; a distinct duplicate report may add one. |

Compute from persisted records/transitions, never model-provided totals. Test
boundaries, historical states, null cohorts, and evaluation isolation. Recovery is
a cohort measure with delayed outcomes; resolution time excludes backlog. Show
both limitations in help text. Supporting chart/list counts are not primary KPIs.

## Nonfunctional boundaries - approved P1/P5

- Local-only, single-process synthetic demo; server-owned demo_operator with
  explicit property/action allowlists. No public deployment or production identity.
  Normal endpoints/tools reject cross-property IDs and non-DEMO data. Only the
  trusted evaluation harness may inject an isolated EVALUATION scope into the
  same services/tools; browser/model arguments cannot select that scope or store.
- Per run: max 3 model requests, 8 total tool attempts (invalid calls count),
  3 mutating tool attempts, 60 seconds wall time, min(20 seconds, remaining overall deadline)/model request,
  20 KiB serialized model context, and 1,000 output tokens/request.
- Total reserved input+output budget: 12,000 tokens/run. Estimate conservatively
  before each request and reject budget overflow. Disable SDK automatic retries.
  On any bound, stop and expose partial/manual-review status.
- SQLite busy timeout is min(5 seconds, remaining deadline); reject an exhausted
  deadline before accessing the database. All typed policy/tool attempts share limits.
- Aggregate live-model call/cost reservations must be persisted and checked before
  execution. Fail closed without verified pricing, remaining funds, and explicit
  activation approval. The ceiling is USD 1.00 and 20 requests for all live use
  together; live mode stays off until the price is verified again.
- No automatic side-effect retries. Replaying a failed event returns saved state;
  an operator-approved new event may retry after inspecting persisted effects.
- Reject message-requested SQL, shell, files, arbitrary URLs, new tools, and
  permission changes. Secrets remain server-side. No real data ingestion.
- Target <=500 demo journeys and <=5,000 interactions on one developer machine.
  Provisional mock scenario target <=2 seconds; warm graph/KPI reads <=500ms each.
  Record hardware and measured results; display live latency without a promise.
- Lean scope excludes integrations, external delivery, payments, lease execution,
  reservations, attachments, scheduling, reopening, production identity/hosting,
  multi-tenancy, and additional infrastructure.

## Optional future work and traceability

Live evaluations need explicit authorization. Broader triage rules, integrations,
production identity, deployment, and graph enhancements are separate proposals.
They must not displace mandatory tests.

[EVALUATION.md](EVALUATION.md) defines scenario/failure evidence.
[IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) maps PR-01-PR-11 to milestones.
P1-P5 remain approved. M6 prepares live integration under those bounds, with a
USD 1 aggregate application spending ceiling. Initial implementation was offline;
focused later live verification is recorded separately. Mock remains default.
