# JourneyOS

JourneyOS is an AI-powered customer journey orchestration platform for residential
property management. One agent combines contextual retrieval, typed tools, and
deterministic business rules to produce persistent, auditable operational outcomes.
All people, properties, messages, and operational data must be synthetic.

## Current phase

The foundation, private repository, Phase 1 architecture, and P1-P5 are approved.
M1 and M2 are approved, committed, and pushed. M3 adds deterministic leasing
recovery, bounded context graphs, saved evidence, and explicit offer response
controls. M3 changes await review; M4 and later milestones are not authorized.
Live model execution remains disabled.

## Lean MVP

- Leasing recovery: retrieve context, validate alternatives, record an offer, and
  recover only after explicit acceptance of a valid offer.
- Maintenance resolution: triage reports, create or reuse orders, escalate urgent
  issues deterministically, and preserve the existing issue on duplicates.
- A light dashboard with journeys/replay, context graph, agent activity, work
  orders, evaluation results, and an interactive runner for three scenarios.
- Exactly four primary KPIs, calculated from persisted application records.

The agreed stack uses a Next.js interface, Python/FastAPI backend,
SQLAlchemy/SQLite persistence, NetworkX contextual retrieval, and the official
OpenAI Python SDK. Automated tests use deterministic model mocks. Detailed
contracts follow the approved architecture. General maintenance/agent orchestration
and the isolated evaluation-suite runner remain later milestones.

## Documentation

| Document | Purpose |
| --- | --- |
| [Product requirements](docs/PRODUCT_REQUIREMENTS.md) | Scope, policy, UI acceptance, and KPI definitions |
| [Architecture](docs/ARCHITECTURE.md) | Services, graph, agent boundary, and sequence |
| [Data model](docs/DATA_MODEL.md) | Entities, integrity, states, and timestamps |
| [API](docs/API.md) | HTTP contracts and typed tools |
| [Technology stack](docs/TECH_STACK.md) | Agreed stack and compatibility gate |
| [Evaluation](docs/EVALUATION.md) | Mandatory scenarios and failure assertions |
| [Implementation plan](docs/IMPLEMENTATION_PLAN.md) | Four-to-six-day milestones and gates |
| [Development](docs/DEVELOPMENT.md) | Verified Windows setup, secrets, and checks |
| [M1 verification](docs/M1_VERIFICATION.md) | Actual acceptance results, file inventory, and limitations |
| [M2 verification](docs/M2_VERIFICATION.md) | Persistence, KPI, API, and dashboard verification |
| [M3 verification](docs/M3_VERIFICATION.md) | Leasing recovery, context, offers, and acceptance evidence |
| [Decisions](docs/DECISIONS.md) | Approved P1-P5, refinements, and deferred decisions |

## Working rules

Read [AGENTS.md](AGENTS.md) and [LOOP_ENGINEERING.md](LOOP_ENGINEERING.md).
Use native Windows and PowerShell; no WSL or Docker. Existing security controls
remain: sanitized .env.example, Gitleaks built-in rules, the active local hook,
and GitHub Actions secret scanning. Future clones must activate the hook.

M3 changes remain uncommitted pending review. Start the backend/frontend with
scripts/Start-Backend.ps1 and scripts/Start-Frontend.ps1 from PowerShell. See the
development guide for installation, verification, safe defaults, and exact commands.
