# JourneyOS

JourneyOS is a local application for synthetic residential property operations.
It connects customer conversations, leasing offers, maintenance work, and audit
history. AI can request actions through typed tools; Python rules control
eligibility, safety decisions, and business state.

## Application Screenshots

All screenshots use synthetic demonstration data. AI activity shown in the screenshots was executed in mock mode.

**Dashboard** — Populated operational KPIs and cases needing attention.

![Dashboard with 66.7% leasing recovery, 1.7-hour resolution time, and three duplicates avoided](docs/screenshots/dashboard.png)

**Leasing** — A $1,750 customer budget, matching $1,700 apartment, and recorded offer.

![Combined leasing views showing the selected prospect, matching apartment, and offer awaiting a decision](docs/screenshots/leasing.png)

**Maintenance** — Emergency electrical triage, internal escalation, and work-order details.

![Urgent electrical maintenance case with emergency guidance and an open work order](docs/screenshots/maintenance.png)

**Customer cases** — Customer records, workflow statuses, and recent updates.

![Customer cases with maintenance and leasing statuses and recent activity](docs/screenshots/customer-cases.png)

**AI activity** — Mock execution details, recorded response, and selected audit records.

![Combined AI action and audit views preserving the Mock adapter designation](docs/screenshots/ai-activity.png)

## Capabilities

- **Leasing:** record price rejection, validate matching apartments, and save an
  alternative offer. Recovery requires explicit acceptance of a valid offer.
- **Maintenance:** classify reports, escalate urgent issues before model work,
  prevent duplicate work orders, and record resolution and closure.
- **Operations:** four database-derived KPIs, customer journeys, context graph,
  and saved agent/tool activity.
- **Evaluation:** isolated workflow checks and simulated Responses comparisons
  that do not affect operational KPIs.
- **AI integration:** OpenAI Responses API function calling, validated tool
  execution, structured outputs, and persistent spending controls. Mock is default.

## Technology stack

Next.js 16, React, and TypeScript; Python/FastAPI and Pydantic; SQLAlchemy with
SQLite; NetworkX context projections; the official OpenAI Python SDK.

## Architecture

```mermaid
flowchart LR
    UI[Next.js frontend] --> API[FastAPI]
    API --> Runner[Bounded agent runner]
    Runner --> Context[Scoped NetworkX context]
    Context --> DB[(SQLite)]
    Runner --> Model[Mock / OpenAI Responses]
    Model --> Tools[Validated tools]
    API --> Rules[Python workflow rules]
    Tools --> Rules
    Rules --> DB
    Runner --> Evidence[Saved run and audit evidence]
    Evidence --> DB
    Runner --> Ledger[(Live spending ledger)]
```

SQLite is authoritative; the graph is a bounded projection of its records.
Python revalidates requested effects before writing. Mock mode does not open the
live spending ledger. See [Architecture](docs/ARCHITECTURE.md) for details.

## Local setup

Use native Windows PowerShell, Python 3.11, and Node.js >=20.9.0. For a fresh
checkout, install the existing pinned dependencies:

```powershell
Set-Location C:\Projects\JourneyOS
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
npm.cmd --prefix frontend ci --no-fund
```

Start the backend in one terminal without loading `.env`:

```powershell
Set-Location C:\Projects\JourneyOS
$env:JOURNEYOS_MODEL_MODE = 'mock'
$env:JOURNEYOS_ENABLE_LIVE = '0'
.\scripts\Start-Backend.ps1
```

Start the frontend in another terminal:

```powershell
Set-Location C:\Projects\JourneyOS
.\scripts\Start-Frontend.ps1
```

Open **http://127.0.0.1:3000**. Backend health is at
http://127.0.0.1:8000/api/v1/health; confirm `model_mode: mock` and
`live_model_enabled: false`. No API key or frontend build is required.
Both servers bind to loopback. Stop each with Ctrl+C.

First startup seeds synthetic SQLite data; subsequent starts preserve changes.
KPI values depend on saved records and the reporting period. See
[Development](docs/DEVELOPMENT.md) for setup details and troubleshooting.

## Configuration and security

- Use synthetic data only. This is a local single-operator application, not a
  production-ready service or a publicly authenticated application.
- Keep `.env`, credentials, and local databases out of Git. Never place secrets
  in `NEXT_PUBLIC_*` variables. Mock mode requires no credential file.
- Live mode requires explicit backend activation and separate authorization.
  Recorded pricing verification expired November 30, 2026; refresh it before any
  further live execution. Follow [AI setup](docs/AI_SETUP.md).
- Preserve the spending ledger across restarts. Its USD 1 / 20-request limits are
  application controls, not provider billing guarantees. Do not delete it to
  replenish allowance.
- No external resident messages, vendor dispatches, inventory reservations, or
  leases are executed. Cloud deployment is postponed indefinitely.

[M6 verification](docs/M6_VERIFICATION.md) records focused real function calling
and offline checks; it does not establish general model quality or performance.
Mock and simulated results are distinct from real model results.

See [API contracts](docs/API.md), [Data model](docs/DATA_MODEL.md), and
[Evaluation](docs/EVALUATION.md) for engineering details. Contributors should read
[AGENTS.md](AGENTS.md) and [LOOP_ENGINEERING.md](LOOP_ENGINEERING.md).
