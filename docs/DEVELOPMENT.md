# Development

## Current scope and prerequisites

M1-M5 are approved, committed, and pushed. M6 AI integration passed offline and
focused authorized live verification, including the full leasing function round
trip. Its final commit/push is authorized. Public deployment, real data, additional
live calls, dependency installation and paid infrastructure require separate approval.

Read [AGENTS.md](../AGENTS.md) and [LOOP_ENGINEERING.md](../LOOP_ENGINEERING.md).
Use native Windows and PowerShell, without Docker or WSL. Inspected tools:
Python 3.11.9, Node.js 26.13.1, npm 11.20.0, and Gitleaks 8.30.1.
Open a fresh terminal if recently installed tools are absent from PATH.
The startup scripts also refresh the frontend process PATH.

## Project-local installation

From the repository root, for a fresh checkout:

~~~powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
npm.cmd --prefix frontend ci --no-fund
~~~

Do not repeat installation when dependencies and lock inputs are unchanged.
backend/requirements.in records direct pins; requirements.txt pins the complete
Python resolution. frontend/package.json has exact direct versions and
package-lock.json pins the complete frontend dependency tree.
[TECH_STACK.md](TECH_STACK.md) records selections and compatibility notes.

## Start the application

Use two PowerShell terminals from the repository root:

~~~powershell
.\scripts\Start-Backend.ps1
~~~

~~~powershell
.\scripts\Start-Frontend.ps1
~~~

Backend: http://127.0.0.1:8000/api/v1/health
Frontend: http://127.0.0.1:3000

Both bind explicitly to 127.0.0.1. Press Ctrl+C in each terminal when finished.
If local script policy blocks execution, use the process-scoped invocation below;
do not change the machine execution policy:

~~~powershell
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File .\scripts\Start-Backend.ps1
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File .\scripts\Start-Frontend.ps1
~~~

To serve the production build, run the frontend script with -Mode start after a
successful build. Build/test servers must not be left running after verification.

## Tests, lint, types, and builds

Run sequentially on the 8 GB laptop. The production build uses one worker; browser
tests use one worker and the already-installed Microsoft Edge, not a downloaded browser.

~~~powershell
# Backend collection and tests
.\.venv\Scripts\python.exe -m pytest -c backend\pyproject.toml --collect-only -q backend\tests
.\.venv\Scripts\python.exe -m pytest -c backend\pyproject.toml -q backend\tests

# Backend/script lint and formatting
.\.venv\Scripts\python.exe -m ruff check --config backend\pyproject.toml backend scripts\scan_secrets.py
.\.venv\Scripts\python.exe -m ruff format --check --config backend\pyproject.toml backend scripts\scan_secrets.py

# Frontend lint and static types
npm.cmd --prefix frontend run lint
npm.cmd --prefix frontend run typecheck

# Frontend production build
$env:NEXT_TELEMETRY_DISABLED = '1'
npm.cmd --prefix frontend run build

# Browser tests: manage their own production frontend/backend, then stop them
npm.cmd --prefix frontend run test
~~~

Stop manually started servers before browser tests; the tests refuse to reuse
unknown listeners on ports 3000/8000. Production browser tests require a build.
For a focused development-server smoke check:

~~~powershell
$env:JOURNEYOS_E2E_FRONTEND_MODE = 'dev'
npm.cmd --prefix frontend run test -- --grep 'real backend'
Remove-Item Env:\JOURNEYOS_E2E_FRONTEND_MODE
~~~

This suite verifies the actual backend response, loading, disconnected/retry,
HTTP-error, invalid-contract, and timeout states. Screenshots are ignored under
frontend/test-results. M2 additionally checks database-backed metric cards, record
tables, filters, journey history, empty/error responses, and responsive layouts.
Each browser run uses a unique ignored .cache/browser-UUID.sqlite3 file; it never
resets or changes the normal demo store. Pytest uses temporary SQLite files or
in-memory infrastructure fixtures. Evaluation stores are separate files and cannot
be opened as DEMO; the evaluation runner is not implemented yet.

## Safe configuration

No credentials or environment file is required. Defaults are MOCK, persistent
backend/data/journeyos.sqlite3, backend port 8000, and frontend port 3000.
OPENAI_API_KEY and OPENAI_MODEL remain unused; the live adapter always raises a
fixed disabled error without constructing an SDK client. Setting
JOURNEYOS_MODEL_MODE=live fails startup rather than enabling paid execution.

Optional process variables: DATABASE_URL (local SQLite), JOURNEYOS_FRONTEND_ORIGIN
(default http://127.0.0.1:3000), and NEXT_PUBLIC_API_BASE_URL (frontend build-time
value, default http://127.0.0.1:8000). Only loopback HTTP origins are accepted.
frontend/.env.example has an empty public URL placeholder. Never put credentials
in NEXT_PUBLIC variables. Root .env.example retains its empty placeholders.
The backend does not automatically load .env files; use explicit process variables.

The health contract is in [API.md](API.md). It reports process liveness and mock-only
mode, not future business-service readiness. SQLite helpers enable foreign keys
on every new connection and cap busy timeout at min(5 seconds, remaining deadline).
Each future deadline-sensitive transaction must supply its current remaining time.

## Persistent demo and read API

First startup atomically initializes schema version 1 and then seeds one synthetic
property, five apartments, three prospects, one resident, six journeys, and their
interactions, offers, canonical work orders, and audit history. Restart reuses the
same dataset and seed marker without inserting again. Unknown/incompatible files
fail startup. M3 adds only missing optional offer-content columns within a
transaction; no existing rows, identity, or tables are replaced. Do not delete a database
to refresh the demo without approval.

Seed timestamps are anchored five minutes before first startup. The initial 24-hour
KPI values are 3 active journeys, 50% leasing recovery, 1.0 hour mean resolution,
and 2 duplicate orders prevented. These are queries over persisted records, not
UI fixtures; as reporting windows move, the results naturally change. For an older
seed, select the dashboard's seven-day window or request explicit UTC dates.

~~~powershell
Invoke-RestMethod http://127.0.0.1:8000/api/v1/properties
Invoke-RestMethod http://127.0.0.1:8000/api/v1/journeys
Invoke-RestMethod http://127.0.0.1:8000/api/v1/metrics
~~~

The dashboard reads the API and shows loading, error, and empty states. M3 adds
the database-derived leasing context projection and explicit leasing operations.
M4 adds the safety preflight and public maintenance event workflow described below.

## Run the M3 leasing scenario

Start the same two PowerShell scripts above; no new dependency or credential is
needed. Open the dashboard and choose **Open leasing recovery**. Select the ACTIVE
synthetic journey (initially the third seeded prospect), inspect saved preferences,
the current graph and alternatives, then submit a pricing rejection to generate
an offer. The state remains ALTERNATIVE_OFFERED until **Accept offer** is used.
Acceptance changes the persisted cohort from 1/2 to 2/3 (displayed as 66.7%) in the
initial 24-hour reporting window. Other KPIs continue to query the database.

**Reject offer** records REJECTED and returns AT_RISK without deleting the quote.
An AT_RISK journey can use an eligible alternative's create-offer control.
Expired quotes display as expired; **Record expired offer** explicitly processes
expiry before creating another. An expired or stale quote cannot be accepted.
Acceptance does not reserve inventory or execute a lease.

These controls mutate the normal synthetic demo and its metrics; the UI discloses
this. They are not the isolated evaluation-suite runner planned for M5. No reset
control is offered. Backend and browser tests use separate temporary stores.
Completed journeys stay completed across restarts.

The details pane shows a current bounded SVG graph and accessible record list,
matching rationale/exclusion counts, quote history, and chronological events.
**View saved action** loads the historical evidence and exact limited mock-copy
input for that action. Current inventory changes do not rewrite that snapshot.
Reads do not execute a model or replay business actions.

The mock adapter makes one bounded local copy request at most, with no SDK client
or external call. Invalid/unavailable copy uses an audited deterministic fallback.
Messages cannot change saved budgets, bedrooms, pets, property, or authority.
Unknown input requests review; apparent acceptance requires explicit controls.
After uncertain delivery, **Retry same request** retains the event ID/payload;
there is no automatic retry or automatic new execution.

POSTs require JSON and the configured frontend Origin. Nonbrowser test clients
must supply that header explicitly. See API.md for exact request shapes.

## Run the M4 maintenance scenario

Use the existing backend/frontend PowerShell scripts and **Open maintenance
workspace**. Select a synthetic resident and inspect their saved apartment.
The routine sink example creates a NORMAL-priority case; another distinct report
of that same fixture associates with it and increments the persisted duplicate
counter once. Redelivery with the same event ID creates nothing new.

The emergency electrical example records EMERGENCY triage, an URGENT order and
internal escalation before the mock reply. Guidance says to contact local emergency
services for immediate danger and explicitly confirms that this demo contacted
nobody. HIGH essential-service cases also use URGENT priority. This rule set is a
synthetic demonstration, not a complete real-world safety classifier.

Inspect the original message, classification/reason, linked reports, work-order
details, current bounded graph/list and timeline. **Start work**, **Record
resolution**, **Save resident feedback**, and **Close maintenance journey** are
separate explicit actions. Resolution requires written details; closing requires
RESOLVED. Feedback never automatically resolves or closes work. Escalation preserves
IN_PROGRESS and records only the first flag; later more severe evidence is retained.

Unknown nonurgent reports remain TRIAGED; creating a reviewed order requires a
nonblank operator reason and keeps a unique incident instead of guessing a match.
Separate fixtures or explicitly separate incidents do not merge. Offers and other
leasing behavior remain available through the existing workspace.

Controls use normal synthetic DEMO records, as disclosed in the UI; tests use
separate temporary DEMO/EVALUATION stores. No destructive reset is exposed.
Uncertain delivery retains the same payload/key for a manual retry. There is no
external delivery, vendor assignment, real dispatch, or live OpenAI execution.

M4 adds nullable request triage and order-details JSON columns transactionally at
startup. Existing rows, seed markers and the version-1 schema identity are preserved.
The original dependency versions and startup scripts are unchanged.

## Use the M5 operational dashboard

Use the existing PowerShell startup scripts, then open http://127.0.0.1:3000.
The shared navigation links to /, /journeys, /context, /activity, /leasing,
/maintenance and /evaluations. On mobile, use the Navigation button.

Overview keeps the four API metrics and property/window filters. Customer journeys
adds workflow/state/property filters and individual /journeys/{id} pages. Inspect
chronological records or load more history without reexecuting actions. In Context
graph, select a journey, then click/focus a node or use the record selector to
inspect fields and relationships. Agent activity shows saved runs and tool audits;
mock usage is unavailable, not a fabricated token or price total.

Leasing and Maintenance reuse the M3/M4 workspace controls. They change the normal
synthetic demo. Evaluation results runs A (leasing offer without recovery), B
(urgent water leak through mock failure), C (duplicate prevention), or their
suite in separate stores. Inspect saved assertions after refresh/restart. A new run
creates a new event; uncertain delivery retains the original event/payload for a
manual retry. No live mode is exposed.

Evaluation files are local ignored SQLite data under the demo file's parent,
evaluations/<demo-dataset-id>. Keep them with that demo dataset when retaining
saved results. No automatic deletion, destructive reset or retention action is
exposed. Browser tests continue to use unique temporary demo/evaluation files.
See [M5 verification](M5_VERIFICATION.md) for actual check results and limitations.

## Secret scanning

For M6 backend-only environment setup and the first later live command, follow
[AI_SETUP.md](AI_SETUP.md). Root .env is ignored and is loaded only with the explicit
Start-Backend.ps1 -EnvironmentFile .env argument. Never load it during offline
verification. Keep mock mode for tests. Do not delete the persistent spending
ledger to replenish the USD 1/20-request aggregate limit. Model/pricing verification
expires on 2026-11-30 UTC. Authorized live results are recorded in M6_VERIFICATION.md;
do not run further live checks without explicit authorization.

~~~powershell
git diff --check
.\.venv\Scripts\python.exe scripts\scan_secrets.py
git check-ignore -v -- .env .env.local .venv node_modules local.sqlite3
git check-ignore -- .env.example frontend/.env.example
~~~

Gitleaks must be on PATH. The source scanner uses Git's tracked/nonignored file
inventory, copies a temporary source snapshot, and scans it plus full Git history.
This includes uncommitted application files without staging them. Ignored local
environments, dependencies, caches, and generated builds are not source artifacts.
All built-in detection rules remain enabled; findings are fully redacted and inline
suppression comments are ignored. The snapshot is removed after scanning.

The pre-commit hook remains active through core.hooksPath=.githooks. Future clones
must run git config --local core.hooksPath .githooks. It scans the staged diff and
blocks scanner/diff failures. Never bypass it. Ignore rules do not protect
force-added/already-tracked secrets. Keep examples, fixture data, logs, and error
responses free of credentials and real personal data.

[GitHub Actions](../.github/workflows/secret-scan.yml) scans pushed history/files on
Windows. Remote runs do not validate uncommitted M6 code. No application CI job
or branch protection is introduced in M6.

## Review and later work

Follow the bounded development loop, with at most three automatic correction
attempts per issue. Automated tests use deterministic mocks and isolated SQLite
fixtures, never live model calls. A future live evaluation requires verified
model/pricing, an aggregate call/cost budget, and fail-closed reservations;
the proposed USD 1.00 ceiling is not activation approval.

See [EVALUATION.md](EVALUATION.md) for later business scenarios and
[IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) for milestone boundaries.
