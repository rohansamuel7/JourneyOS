# Technology stack

## Status

The stack below is agreed in the Phase 1 request. Select compatible versions,
create manifests/lockfiles, and install project-locally during authorized M1.
Version selection and actual verification will be recorded after installation.

## Agreed stack

| Layer | Technology | Responsibility |
| --- | --- | --- |
| Frontend | Next.js, TypeScript | Dashboard routes, typed UI, backend API client |
| Styling | Tailwind CSS, shadcn/ui | Light theme, accessible controls and tables |
| Charts | Recharts | Trends from backend records |
| Runtime/API | Python 3.11, FastAPI | Single backend process and request lifecycle |
| Contracts | Pydantic | Strict HTTP, tool, and decision schemas |
| Persistence | SQLAlchemy, SQLite | Authoritative records, transactions, audit |
| Context | NetworkX | Bounded typed neighborhoods derived from SQLite |
| Model adapter | Official OpenAI Python SDK | One agent, structured interfaces, usage/latency |
| Synthetic data | Faker | Seeded fictional records with stable fixture IDs |
| Testing | Pytest, deterministic model mocks | Business rules, failures, scenarios |
| Repository/CI | Git, GitHub, GitHub Actions, Gitleaks | Reviewable changes and default secret detection |
| Environment | Native Windows, PowerShell, VS Code | No Docker or WSL |

## Approved minimal implementation choices

- One repository, FastAPI backend process, SQLite file per demo/evaluation dataset,
  and Next.js frontend. No networked data services or separate workers.
- Small application-owned loop around the SDK; no orchestration framework.
  Structured outputs constrain shape; Python still validates business authority.
- Request-scoped NetworkX MultiDiGraph built from authorized rows; no graph cache
  or graph database. Draw the bounded graph with simple SVG and a node list.
- SQLAlchemy metadata plus an explicit schema version for fresh demo stores.
  Reject incompatible schemas; never silently drop/rewrite data. Defer migration
  tooling until persistent schema evolution needs it.
- Short synchronous database operations; no transaction held across a model call.

## Implementation compatibility gate

1. Inspect installed Python/Node/npm and existing files before changing anything.
2. Select maintained versions supporting Python 3.11 and the installed Node runtime.
   Verify Next.js/React, Tailwind/shadcn, Recharts/React, FastAPI/Pydantic,
   SQLAlchemy/SQLite, NetworkX, and SDK/schema compatibility together.
3. Add only required dependencies. Record exact resolved frontend versions in the
   lockfile and Python versions in reproducible pinned requirements or a lock.
   Framework-required peers such as React do not represent a new stack decision.
4. Verify native-Windows imports, frontend build/typecheck, SQLite transaction,
   NetworkX projection, mock SDK contract, and Pytest collection.
5. Choose a compatible model only after explicit live-use authorization. This plan
   selects neither a model name nor pricing and makes no model API calls.

Do not add Redis, Kafka, Kubernetes, vector/dedicated graph databases,
microservices, or multi-agent frameworks without separate approval and need.
No paid infrastructure is configured.

## Primary capability references

- [Function calling](https://developers.openai.com/api/docs/guides/function-calling):
  tools are requested by the model and executed by the application.
- [Structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs):
  schema constraints complement, rather than replace, runtime business validation.
- [NetworkX MultiDiGraph](https://networkx.org/documentation/stable/reference/classes/multidigraph.html):
  directed typed relationships can retain parallel edges.
- [SQLite indexes](https://www.sqlite.org/lang_createindex.html):
  unique/partial indexes support the proposed active-incident constraint.

These references establish capabilities, not version choices or installation approval.
