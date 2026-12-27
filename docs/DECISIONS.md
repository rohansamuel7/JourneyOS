# Decision record

## Status and precedence

P1-P5 and the MVP architecture were approved on 2026-11-21 in the user's
architecture-refinement and M1 request. The refinements below are part of that
approval. M1-M6 are approved, committed, and pushed. The M6 request authorized
Responses integration and offline readiness, with a USD 1 initial application
budget. Initial implementation was offline; subsequent explicit requests authorized
the focused live checks and final M6 commit/push recorded in M6_VERIFICATION.md.
Those authorizations are complete; new commits and pushes need explicit approval.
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
| A8 | GitHub Actions/Gitleaks and explicit approval for commits/pushes | Existing controls remain; every commit and push needs its own explicit approval |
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

## Later recorded changes

### D1 - Interface theme (recorded 2026-12-22)

Status: implemented on 2026-11-25 in commit 111dffb, recorded here afterwards.
Requirement: dashboard appearance in PRODUCT_REQUIREMENTS.md. The approved Phase 1
text specified a light theme in navy, white, muted blue and subtle gold.
Change: the workspace redesign introduced a purple primary with neutral surfaces
and added a dark theme. The requirement text now describes that implementation.
Rationale: none was recorded with the redesign, so none is stated here.
Consequences: accessibility targets are unchanged and apply to both themes.
Milestone records through M5 describe the earlier navy theme and stay as history.
Verification: compared with the theme CSS and toggle source; contrast not remeasured.
Approval: the user approved recording this change on 2026-12-22.

### D2 - Handover visual direction (recorded 2026-12-22)

Status: both steps implemented on 2026-12-22 and committed. Replaces D1. Its
look and page layouts were replaced the same day by D3.
Requirement: dashboard appearance in PRODUCT_REQUIREMENTS.md.
Change: all screens use cool grey and white surfaces, one teal primary and the
Atkinson Hyperlegible typefaces, in light and dark. The skyline photograph, blurred
panels, glow, drifting background and top bar are gone. The theme button and Demo
label moved to the end of the sidebar.
Rationale: the photograph competed with the records people came to read, and purple
carried no meaning. The typeface was designed to keep similar characters apart, which
helps with apartment numbers and record identifiers.
Consequences: colors are defined once per theme, so a new style needs no separate dark
rule. Font files and their Open Font License texts are stored in frontend/app/fonts;
no package was added. README screenshots still show the earlier look, and the skyline
image remains in frontend/public/images without being used.
Verification: typecheck, lint, build and 45 browser tests passed. Seven screens and one
case page were measured in both themes at 1440, 768 and 375 pixels: no sideways
overflow, and the lowest text contrast was 5.6 to 1.
Approval: the user chose the direction and approved this step on 2026-12-22.

Second step, the customer case page. The case history is a chart with one column each
for the customer, the rules, the AI and the team. One line joins the steps and ends at
whoever acts next, which is read from the current case status.
Folding: the chart hides an explicit list of routine records and repeats of the entry
beside them. Errors, timeouts, rejected actions, review requests and record kinds the
page does not know are always shown. "Show all recorded entries" lists every loaded
record with its status change and saved result.
Consequences: a new record kind appears in the chart until lib/case-history.ts gives
it wording or marks it routine. Three color tokens (--hold, --hold-text, --hold-soft)
were added for the solid "waiting" card. No backend, API or package changed.
Verification: typecheck, lint, build and 52 browser tests passed, seven of them new. Nine
cases were measured in both themes at 1440, 1280, 768 and 375 pixels: no sideways
overflow, every step on the line, and the lowest text contrast was 5.6 to 1.
Approval: the user approved this step on 2026-12-22.

### D3 - Workspace remodel (recorded 2026-12-22)

Status: implemented on 2026-12-22 and committed. Replaces the look and the page
layouts of D2. Its typefaces and its rule for folding routine records stay. Its own look
and page layouts were replaced by D4; its times and its rules for tables and saving stay.
Requirement: dashboard appearance in PRODUCT_REQUIREMENTS.md.
Change: every screen is one white sheet on a dim frame and uses the same page header,
filter row, panel, table and status label. Buttons are near black in light and near white
in dark. Color is kept for status and for the kind of work: blue is leasing and teal is
maintenance. The dashboard shows the four figures, then the cases that need attention
beside a line of open cases over the period, then cases by stage and the records. The
case history is a list of what happened, who did it and when. It replaces the chart with
a column for each actor.
Times: screens show US Eastern time, such as "Dec 22, 2:13 PM EST". Saved records, API
requests and raw technical details stay in UTC.
Rationale: the user found the earlier screens plain, inconsistent and misaligned, and
named Attio, Linear, Azure and Snowflake as references. Shared parts with fixed rows and
columns keep words lined up without each screen setting its own spacing.
Consequences: a table that does not fit moves its columns closer, then drops its spare
ones, and then becomes a list, instead of scrolling sideways. One browser test required
the scrolling and was replaced, and the tests that measured the lanes of the old case
history now measure the list. The line of open cases asks the metrics endpoint for the
count at each point, which adds up to nine small reads to a dashboard load. It is plain
SVG: no version of the app has used Recharts, so that package is gone. The three --hold
colors are gone. README screenshots show an earlier look, and the skyline image is still
unused. No backend, API or package changed.
Saving: within one page, saves and reads now take turns, because the local API then refused a
save that overlapped a read; see SQLite write contention below. The page's lists therefore
wait while a save is running, which in live mode can take up to 65 seconds. Closing a
form or leaving its page no longer cancels its save.
Verification: typecheck, lint, build and all 89 browser tests passed, 37 of them new. No
page scrolled sideways at 1440, 1280, 1024, 768, 375 or 320 pixels, and no table value
was cut short. The lowest text contrast was 5.35 to 1 in light and 6.42 to 1 in dark.
axe-core found no problem on nine pages in both themes, or in 26 special states such as
loading and failed. Checked in Microsoft Edge only: not in Safari, with a screen reader
or on a real phone.
Approval: the user asked for the remodel on 2026-12-22. D4 has since replaced its look.

### D4 - Color-block design (recorded 2026-12-25)

Status: implemented from 2026-12-23 to 2026-12-25 and committed. Replaces the look
and the page layouts of D3.
Requirement: dashboard appearance in PRODUCT_REQUIREMENTS.md.
Change: the user supplied a finished design and asked for an exact match, one page at a
time. Screens use solid color blocks, an illustrated building, floor plan and
neighborhood, and two new typefaces, Bricolage Grotesque and Figtree. Coral is
maintenance, blue is leasing and mint is done.
Names: in these documents, Overview is now Today, Customer journeys is Customer cases,
Context graph is Connections, Agent activity is AI activity and Evaluation results is AI
performance. The page addresses are unchanged.
Emergencies: they come first in the lists of work with their own label, and keep their
safety notice. Their titles name the danger from the saved safety rule (fire or smoke, gas
leak, electrical sparks or flooding) on every page.
Kept beyond the design: phones have a Menu button, and every earlier feature that the
design does not show stands below it in the same style.
AI performance: the numbers count saved runs. The quality checks come from the latest
saved run of all sample cases, and the page says that they run in demo mode and do not
measure live AI.
Backend: "Mark as reviewed" needed one approved change, described in API.md. A review only
sets reviewed_at on an open work order and changes no status. The other approved change
closed a gap in saving; see Saving below.
Rationale: the old look felt generic and flat to the user, who wanted a livelier, clearer
and more interactive app.
Consequences: fonts and their licences are stored in frontend/app/fonts; no package was
added. Today reads up to 1,000 cases, work orders and reports instead of the first 100 of
each, and says so when there are more. README screenshots show this look. The skyline
image and the three font files of Atkinson Hyperlegible Next were unused and are removed.
Saving: "Mark as reviewed" and "Mark resolved" are refused while a report of the case has
not been on screen. A step that was refused or not confirmed keeps its case open with the
words that were written, and an answer that comes after its page was left is shown on the
next page. The page looks for unseen reports just before it saves, so that it can say what
is new. A report that arrives after that is not missed either: every repeated report
raises the versions of its work order and its case, so the API answers a step from before
it with 409 STALE_VERSION.
Verification: on 2026-12-25 typecheck, lint, build, all 249 backend tests and all 205
browser tests passed. One review of emergencies and saving across the app found ten
problems, and all ten are fixed. Every page was compared with the design by screenshot in
light, dark and phone size. Checked in Microsoft Edge only, and without live calls.
Approval: the user approved the design on 2026-12-23 and each finished page up to AI
activity by 2026-12-24. On 2026-12-25 the user reviewed the app and approved AI
performance, the final cleanup and with them the finished result.

### D5 - One accepted offer for each apartment, and a no that counts (recorded 2026-12-26)

Status: implemented on 2026-12-26. Refines P2, whose tradeoff said that an accepted offer
does not secure inventory. Now nobody else can accept the same apartment.
Requirement: leasing policy in PRODUCT_REQUIREMENTS.md.
Change: an apartment can have only one accepted offer. The next acceptance is refused with
a clear message, its offer ends, and the journey returns to AT_RISK, so that another
apartment can be offered at once. An apartment that a customer declined is left out of
their matches until its rent drops or one of their saved needs changes. A concern or a
clear no in a message counts as a no to the customer's last offer, also when it comes
after the 15 minutes. An offer that only ran out does not count as a no.
Options: a unique index in the database, or a check inside the write step. The check was
chosen because only one write step runs at a time, so it needs no database change.
Rationale: two customers could accept the same apartment, and after a no the rules
suggested the same apartment again.
Consequences: an open offer still holds nothing, so the first acceptance wins. The needs
from the time of the offer are compared with the current ones through the rationale saved
with it, word for word, so its text must not change. The oldest offers have none, so for
them only a lower rent counts. No page can change a rent or a need yet, so in practice a
no stays a no. Before a page can change rents, an acceptance that is refused because the
rent has changed should end its offer too. Otherwise the customer has to decline it, or
the team has to wait until its 15 minutes are over. After a decline, a higher rent does
not bring the apartment back. A no in a message is recognized
by a short list of words, so a harmless message can count as one, and an unusual no does
not. Then the reply says that nothing has changed. With a real model the list still
decides about a clear no, and the model about a concern. Saved runs now carry the policy
version leasing-v2. In the starter data the accepted offer is now for apartment 104. A
database from before this change keeps its accepted offer for apartment 102.
Verification: on 2026-12-26 typecheck, lint, build, all 578 backend tests and all 239
browser tests passed, 57 of them new. The last of several independent reviews could not
break either rule, and the problems that they found around the rules are fixed. Checked in
Microsoft Edge only, and without live calls.
Approval: the user asked for both rules on 2026-12-26.

## Deferred decisions and risks

- Dependency versions and installed Node compatibility: implementation M1.
- M6 selects the model and enforces the USD 1 application budget described in
  MODEL_PRICING.md. Live-test approval, account access and provider billing
  verification remain separate; no provider request is needed for offline acceptance.
- Production identity, retention, compliance, real triage policy, emergency routing,
  public hosting, real data, integrations: outside MVP; require separate design.
- SQLite write contention, audit retention growth, context truncation, model
  reliability, and desktop hardware performance: measure in M6.
- SQLite write contention, measured on 2026-12-22: POST /events, /evaluations and
  /journeys/{id}/offers saved on the server's main loop. When a read overlapped, the API
  stopped answering for about 5 seconds and returned 503. In four local trials with
  overlapping reads, 6, 5, 2 and 1 of 6 saves failed this way; with nothing else
  running, none did. Since then the frontend lets saves and reads take turns, and since
  2026-12-26 these routes save in worker threads, so a waiting save no longer stops the
  other requests. A save still returns 503 when something else keeps the database locked
  for more than 5 seconds.
- Four-to-six-day scope assumes the approved lean UI; report overruns honestly.

## Future record format

Record ID/title/date, proposed/accepted/rejected/superseded status, requirement,
options, decision and plain explanation, consequences, verification, and explicit
approval reference. Never retroactively label a proposal as approved.
