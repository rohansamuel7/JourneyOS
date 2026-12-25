# JourneyOS

JourneyOS is a local application for synthetic residential property operations.
It connects customer conversations, leasing offers, maintenance work, and audit
history. AI can request actions through typed tools; Python rules control
eligibility, safety decisions, and business state.

## Application Screenshots

All screenshots use synthetic demonstration data. AI activity shown in the screenshots was executed in mock mode, which the application calls demo mode. They show the top of each page in the light theme; a dark theme is one click away.

**Today** — The cases that need a person, emergencies first, below four KPIs for the last seven days.

![Today page with a building for each of two properties, seven cases that need a person, ten open cases, one of four leasing cases won back, and a kitchen gas leak with its safety guidance](docs/screenshots/today.png)

**Leasing** — A customer's $1,750 budget and an available $1,700 apartment that fits it.

![Leasing page with three prospects, a budget slider at $1,750, and apartment 102 at $1,700 a month](docs/screenshots/leasing.png)

**Maintenance** — A new report by room, and the latest reports with emergencies first.

![Maintenance page with an illustrated apartment, the new report form, and a kitchen gas leak labeled Emergency at the top of the latest reports](docs/screenshots/maintenance.png)

**Customer cases** — Every case by where it stands: needs you, under way, or done.

![Customer cases page with three columns, and a kitchen gas leak opened to show its safety guidance](docs/screenshots/customer-cases.png)

**Connections** — The records behind one case, as stops on a line.

![Connections page with the safety guidance for a kitchen gas leak above a line with four stops: an apartment, a resident, a work order, and the customer's message](docs/screenshots/connections.png)

**AI activity** — What the AI did, and which actions still need a person.

![AI activity page with seven saved actions, one of them labeled Needs you, and a note that all of them ran in demo mode](docs/screenshots/ai-activity.png)

**AI performance** — Finished actions, and saved quality checks that run in demo mode and do not measure live AI.

![AI performance page with 7 of 7 actions finished, one action that still needs a person, and three sample cases whose checks all passed](docs/screenshots/ai-performance.png)

## Capabilities

- **Leasing:** record price rejection, validate matching apartments, and save an
  alternative offer. Recovery requires explicit acceptance of a valid offer.
- **Maintenance:** classify reports, escalate urgent issues before model work,
  prevent duplicate work orders, and record resolution and closure.
- **Operations:** a daily list of the cases that need a person, four
  database-derived KPIs, customer cases, their connected records, and saved
  agent/tool activity.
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

To show JourneyOS to others, start the
[sample data with two properties](docs/DEVELOPMENT.md#sample-data-for-showing-journeyos).
It is new at every start and never touches other records.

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
