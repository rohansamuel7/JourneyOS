# Technology stack

## Status

The stack below is agreed in the Phase 1 request. Select compatible versions,
create manifests/lockfiles, and install project-locally during authorized M1.
The exact M1 selections below were installed project-locally; no global tools were replaced.
M2 uses those existing dependencies unchanged; no installation or new dependency
was required.

## Agreed stack

M6 reuses every existing dependency, including openai 3.57.0 and its HTTPX2
transport. Responses API calls use explicit strict application function tools and
structured JSON schemas; no agent framework, tokenizer dependency or hosted tool
is added. Full UTF-8 payload bytes plus overhead reserve tokens conservatively.
Selected model support/pricing is recorded in [MODEL_PRICING.md](MODEL_PRICING.md).
Mock remains default. Initial implementation was offline; subsequent authorized
live verification is recorded separately in M6_VERIFICATION.md.

| Layer | Technology | Responsibility |
| --- | --- | --- |
| Frontend | Next.js, TypeScript | Dashboard routes, typed UI, backend API client |
| Styling | Tailwind CSS, shadcn/ui | Light and dark themes, accessible controls and tables |
| Typefaces | Bricolage Grotesque, Figtree, Atkinson Hyperlegible Mono | Headings, other text, and record identifiers; served from frontend/app/fonts |
| Charts | Plain SVG; Recharts is installed but unused | Trends from backend records |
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
  or graph database. Show the bounded graph without a graph package, as a line of
  stops and a list of records.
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

## M1 exact selections

Inspected runtime: Python 3.11.9, Node.js 26.13.1, npm 11.20.0.
Next.js declares Node >=20.9.0; installed Node satisfies that requirement.
NetworkX 3.6.1 is compatible with Python 3.11.

| Backend direct dependency | Exact version |
| --- | --- |
| fastapi | 0.165.0 |
| uvicorn | 0.54.0 |
| pydantic | 2.14.4 |
| SQLAlchemy | 2.1.9 |
| networkx | 3.6.1 |
| Faker | 40.63.0 |
| pytest | 9.2.0 |
| openai | 3.57.0 |
| httpx2 | 2.16.2 |
| ruff | 0.17.6 |

| Frontend direct dependency | Exact version |
| --- | --- |
| @radix-ui/react-slot | 1.5.0 |
| class-variance-authority | 0.7.1 |
| clsx | 2.1.1 |
| lucide-react | 1.77.0 |
| next | 16.4.6 |
| react | 19.3.1 |
| react-dom | 19.3.1 |
| react-is | 19.3.1 |
| recharts | 3.11.0 |
| tailwind-merge | 3.7.1 |
| tw-animate-css | 1.4.0 |
| @playwright/test | 1.65.1 |
| @tailwindcss/postcss | 4.3.5 |
| @types/node | 26.6.6 |
| @types/react | 19.3.0 |
| @types/react-dom | 19.3.0 |
| eslint | 9.39.2 |
| eslint-config-next | 16.4.6 |
| tailwindcss | 4.3.5 |
| typescript | 5.9.3 |

Full transitive pins: backend/requirements.txt and frontend/package-lock.json.
shadcn/ui is configured manually with components.json, shared theme tokens,
class utilities, and one local Button component; no unnecessary component set or
CLI runtime is installed. Recharts is installed with its React peer and its module
import is verified; no chart or sample metric is invented for the M1 shell.

Compatibility choice: TypeScript 5.9.3 satisfies the current parser's <6.1 peer
range. ESLint 9.39.2 satisfies the Next.js React/accessibility plugin peer ranges;
those plugins currently reject ESLint 10. ESLint 9 emits an upstream deprecation
warning. This maintenance limitation is recorded rather than bypassing peer checks,
forcing incompatible versions, or globally replacing tools. Review tooling updates
when the shared plugins support the maintained ESLint major.

HTTPX2 is a direct test dependency used by the installed Starlette/OpenAI SDK;
its network transports are denied during backend tests while the in-process
ASGI test transport remains functional. Ruff and Playwright are local verification
tools. Browser tests use the preinstalled Edge; no browser binary was installed.
