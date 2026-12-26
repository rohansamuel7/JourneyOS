# JourneyOS

JourneyOS is a demo of a workspace for a team that looks after rental apartments. It
runs on your own computer with made-up people and buildings. It brings customer
messages, apartment offers and repairs together and keeps a record of every step. The AI
can ask for an action; fixed rules written in Python decide what is allowed and check
every repair report for emergencies.

> **This is a demo, and it can't be relied on to detect emergencies.** Its check can miss
> a danger, and it contacts nobody. In a real emergency, call your local emergency
> services.

## Application Screenshots

All screenshots show the made-up [sample data with two properties](docs/DEVELOPMENT.md#sample-data-for-showing-journeyos). No real AI model was used: the AI actions ran in mock mode, which the application calls demo mode. Each screenshot shows the top of a page: first all seven pages by day, then night mode and phone size.

**Today** — The cases that need a person, emergencies first, below four key figures for the last seven days.

![Today page with a building for each of two properties, seven cases that need a person, ten open cases, one of four leasing cases won back, and a kitchen gas leak with its safety guidance](docs/screenshots/today.png)

**Leasing** — A customer's $1,800 budget and an available $1,740 apartment that fits it.

![Leasing page with four prospects, a budget slider at $1,800, and apartment 202 at $1,740 a month](docs/screenshots/leasing.png)

**Maintenance** — A new report by room, and the latest reports with emergencies first.

![Maintenance page with an illustrated apartment, the new report form, and a kitchen gas leak labeled Emergency at the top of the latest reports](docs/screenshots/maintenance.png)

**Customer cases** — Every case by where it stands: needs you, under way, or done.

![Customer cases page with three columns, and a kitchen gas leak opened to show its safety guidance](docs/screenshots/customer-cases.png)

**Connections** — The records behind one case, as stops on a line.

![Connections page with the safety guidance for a kitchen gas leak above a line with four stops: an apartment, a resident, a work order, and the customer's message](docs/screenshots/connections.png)

**AI activity** — What the AI did, which reports were emergencies, and which actions still need a person.

![AI activity page with 15 saved actions, one labeled Emergency and one labeled Needs you, and a note that all of them ran in demo mode](docs/screenshots/ai-activity.png)

**AI performance** — Finished actions, and quality checks that run in demo mode and do not measure live AI. In new sample data the checks are empty until you choose "Run checks" on this page.

![AI performance page with 15 of 15 actions finished, one action that still needs a person, and three sample cases whose checks all passed](docs/screenshots/ai-performance.png)

**Night mode** — Every page has a dark version, one click away with "Switch to night" in the menu.

![Today page in night mode, with the two buildings under a dark blue sky with a moon, the four key figures, and a kitchen gas leak at the top of the list](docs/screenshots/today-night.png)

**Phone size** — Today and Maintenance by day, and Connections in night mode, in a window as narrow as a phone. A Menu button takes the place of the side menu.

<p>
  <img src="docs/screenshots/today-phone.png" width="32%" alt="Today page in phone size, with a Menu button, the two buildings, and the first key figures">
  <img src="docs/screenshots/maintenance-phone.png" width="32%" alt="Maintenance page in phone size, with an illustrated apartment to choose the room with the problem">
  <img src="docs/screenshots/connections-phone-night.png" width="32%" alt="Connections page in phone size and night mode, with the safety guidance for a kitchen gas leak above a line that runs down the page">
</p>

## Capabilities

- **Leasing:** write down why an apartment does not suit a customer, find one that fits
  their saved needs, and save an offer for it. A case counts as won back only when the
  customer accepts a valid offer.
- **Maintenance:** check every report for urgency before any AI is asked, link repeated
  reports to the same work order, and record the repair until the case is closed.
- **Daily work:** a list of the cases that need a person, four key figures, all customer
  cases with their connected records, and everything the AI did.
- **Quality checks:** sample cases that run apart from your records and never change the
  key figures.
- **AI:** a built-in stand-in answers (mock mode), and no AI service is contacted.
  JourneyOS can also use the OpenAI Responses API, with checked tool calls and a fixed
  spending limit, but that is [switched off at the moment](#configuration-and-security).

## Technology stack

Next.js 16, React, and TypeScript; Python/FastAPI and Pydantic; SQLAlchemy with
SQLite; NetworkX for the graph of connected records; the official OpenAI Python SDK.

## Architecture

```mermaid
flowchart LR
    UI[Next.js frontend] --> API[FastAPI]
    API --> Rules[Python workflow rules]
    API --> Runner[Bounded agent runner]
    Runner --> Model[Mock / OpenAI Responses]
    Model --> Tools[Validated tools]
    Tools --> Rules
    Rules --> DB[(SQLite)]
    Runner --> Context[Graph of connected records]
    Context --> DB
    Runner --> Evidence[Saved run and audit evidence]
    Evidence --> DB
    Runner --> Ledger[(Live spending ledger)]
```

All cases and their records are in one SQLite database; the quality checks and the count
of AI spending have files of their own. The graph of connected records is built when it
is needed and holds at most 50 of them. Python checks every requested change again before
it is saved. See [Architecture](docs/ARCHITECTURE.md) for details.

## Local setup

These steps are for Windows. Install [Git](https://git-scm.com/download/win),
[Python](https://www.python.org/downloads/windows/) 3.11 or newer, except 3.14.1 (tested
with 3.11 and 3.14), and [Node.js](https://nodejs.org/en/download) 20.9 or newer first,
and let the Python installer add Python to PATH. You need about 1 GB of free disk space,
but no API key and no `.env` file.

**1. Download and install.** Open PowerShell in the folder where you keep projects and
run these lines once. The last two download packages and take a few minutes each.

```powershell
git clone https://github.com/rohansamuel7/JourneyOS.git
Set-Location JourneyOS
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
npm.cmd --prefix frontend ci --no-fund
```

**2. Start the backend** in the same window, and leave the window open:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\Start-Backend.ps1
```

**3. Start the frontend** in a second PowerShell window, in the same `JourneyOS` folder:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\Start-Frontend.ps1
```

Windows does not run script files until someone allows it. `-ExecutionPolicy Bypass`
allows only this one start and changes no setting.

**4. Open http://127.0.0.1:3000.** The first page can take a minute. Use exactly this
address: with `localhost` the page opens but shows no data. To stop, press Ctrl+C in
both windows and answer `Y` if Windows asks. Next time, open two windows in the
`JourneyOS` folder and do only steps 2 to 4.

The first start creates one made-up property with a few cases, so the pages show less
than the pictures above. Your changes are saved. For a fuller example, start the
[sample data with two properties](docs/DEVELOPMENT.md#sample-data-for-showing-journeyos).
It is new at every start and never touches other records.

JourneyOS uses ports 3000 and 8000. If a window says `address already in use` or
`[Errno 10048]`, another program has the port: close that program and start again, or
[use other ports](docs/DEVELOPMENT.md#safe-configuration).

Only this computer can open the page. http://127.0.0.1:8000/api/v1/health shows
`"model_mode":"mock"` and `"live_model_enabled":false`: no AI service is contacted.
See [Development](docs/DEVELOPMENT.md) for details and troubleshooting.

## Configuration and security

- Use made-up data only. JourneyOS is for one person on one computer, has no login and
  is not ready for real customers or the internet.
- The emergency check only looks for words. When it is unsure, it treats a report as an
  emergency, so some harmless reports get that label too. It can still miss a danger: it
  is part of the demo, not a safety system.
- Keep `.env`, credentials, and local databases out of Git. Never place secrets
  in `NEXT_PUBLIC_*` variables. Mock mode requires no credential file.
- Real AI calls are off by default, and at the moment they cannot be switched on: JourneyOS
  allows them only for seven days after a developer has checked the prices of the AI model,
  and the last check ran out on November 30, 2026. [AI setup](docs/AI_SETUP.md) has the
  details.
- Real AI calls are limited to USD 1 and 20 requests in total. The first start with real AI
  creates `backend/data/ai-spending.sqlite3`, where they are counted, so keep that file.
  This does not replace the limits of your OpenAI account.
- JourneyOS sends no messages, calls no repair company, reserves no apartment and signs
  no lease. There is no online version.

The [test record of milestone 6](docs/M6_VERIFICATION.md) describes a few tests with a
real AI model. They do not show how good the model is in general. Results from mock mode
say nothing about a real model.

See [API contracts](docs/API.md), [Data model](docs/DATA_MODEL.md), and
[Evaluation](docs/EVALUATION.md) for engineering details. The rules for working on the
code are in [AGENTS.md](AGENTS.md) and [LOOP_ENGINEERING.md](LOOP_ENGINEERING.md).

## Rights

This project is shared for viewing only. All rights reserved. Fonts and other third-party parts keep their own licences.
