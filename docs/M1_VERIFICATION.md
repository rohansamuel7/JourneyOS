# M1 completion verification

## Scope and checkpoint

M1 application foundation is complete locally. No M2 business tables, workflows,
metrics, operational tools, full dashboard, or live-model activation is implemented.
Application and follow-up documentation changes remain uncommitted and unstaged.

Approved architecture checkpoint:
feeaadeb7b842f65d6a6cdb49dc68c57f8e8f706

The checkpoint is pushed to private origin/main with matching local/remote hashes.
GitHub Actions secret-scan run 44945916989 completed successfully. That run checks
architecture source; uncommitted M1 changes were verified locally as described below.

## Acceptance evidence

| User criterion | Observed result |
| --- | --- |
| 1. Backend dependency installation | Project-local .venv installation succeeded; pip check reports no broken requirements |
| 2. Native backend imports | Required modules imported on Windows/Python 3.11.9 in the passing dependency smoke test |
| 3. Runtime health | Real Uvicorn HTTP response exactly matches API.md, both production-shell and development-shell browser checks |
| 4. Strict validation | Valid input accepted; invalid types, extra fields, blank/oversized input, invalid health responses, and invalid origins/ports rejected |
| 5. SQLite transactions | Persisted commit and explicit rollback assertions pass |
| 6. SQLite foreign keys | Enabled on fresh connections; orphan insertion rejected and no child row retained |
| 7. NetworkX | Small projection derived from persisted smoke rows passes; missing-node/node-bound failures covered |
| 8. Mock without credentials | Mock response succeeds with OPENAI_API_KEY absent; no operational success is fabricated |
| 9. Pytest | 40 tests collected; 40 passed in 3.23 seconds |
| 10. Frontend installation | npm installed the exact manifest/lock dependencies; installed Node satisfies declared engine constraints |
| 11. Frontend types | npm run typecheck passed |
| 12. Production build | Next.js webpack build passed with one worker; static root and not-found pages generated |
| 13. Actual frontend health | All six production browser tests passed in 16.6 seconds; actual backend health, loading, disconnect/retry, HTTP error, invalid response, and timeout covered |
| 14. Versions and commands | Exact pins/locks and verified PowerShell startup/check commands recorded in TECH_STACK.md and DEVELOPMENT.md |
| 15. Secret scans | Git-visible working-source snapshot and full two-commit history passed Gitleaks with full redaction and built-in rules unchanged |
| 16. No live API calls | Live adapter cannot initialize; live configuration fails; network transport guard tested; no live model request issued |

Additional runtime check: the documented default development startup scripts passed
one focused Edge test in 19.2 seconds. Desktop/mobile screenshots were inspected;
1280px and 390px layouts have no page-level horizontal overflow. Browser tests use
preinstalled headless Edge, one worker, no test retries, and owned-server teardown.
Python Ruff lint/format checks passed. Recharts runtime module import passed.
npm dependency audit reported zero vulnerabilities. No global tools or browser
binaries were installed, and no resource-intensive builds ran concurrently.

## Verified backend response

~~~json
{"status":"ok","service":"journeyos-api","version":"0.1.0","model_mode":"mock","live_model_enabled":false}
~~~

This is process liveness and the enforced M1 model mode, not future workflow readiness.

## Startup and dependency records

From the project root in separate PowerShell terminals:

~~~powershell
.\scripts\Start-Backend.ps1
.\scripts\Start-Frontend.ps1
~~~

See [DEVELOPMENT.md](DEVELOPMENT.md) for process-scoped execution-policy invocation,
fresh-checkout installation, lint/type/build/test commands, environment defaults,
and server shutdown. See [TECH_STACK.md](TECH_STACK.md) for direct versions;
backend/requirements.txt and frontend/package-lock.json contain exact transitive pins.

## Problems and corrections

- Sandbox process creation blocked the first Next build with spawn EPERM. The
  authorized build ran outside that restriction with one worker and passed.
- The first backend network guard blocked the in-process ASGI client. It now blocks
  actual HTTP network transports while preserving in-process tests; the blocking
  guard itself is tested. No business test assertion was weakened.
- Initial frontend lint found a native home link and an anonymous configuration
  export; Next Link and a named configuration resolved both.
- Review caught malformed-origin/port handling. Configuration now rejects invalid
  ports and the frontend reports a fixed configuration error without echoing values.
- The first cold Edge suite timed out on the real-backend case. A focused diagnostic
  run and the final complete suite passed with unchanged assertions/timeouts and
  no automatic retries. The transient timeout's precise cause was not established.
- ESLint 9 emits an upstream deprecation warning, but the current shared Next
  React/accessibility plugins reject ESLint 10. Peer checks were preserved; the
  compatible pinned tooling and this maintenance limitation are documented.

## Review, limitations, and next gate

Independent read-only code review passed after configuration corrections.
No mandatory M1 acceptance criterion is incomplete. ESLint maintenance and the
unexplained first cold-browser timeout remain disclosed limitations, not hidden
verification results. Mock tests establish application behavior, not real-model
quality. Future live evaluation requires separate approval, verified pricing,
aggregate reservations/call limits, and the proposed USD 1.00 ceiling before activation.

Stop for completion review. Do not commit/push M1 or begin M2 until separately authorized.

## New source/configuration files

- backend/app/__init__.py
- backend/app/agent/__init__.py
- backend/app/agent/model.py
- backend/app/api/__init__.py
- backend/app/api/health.py
- backend/app/config.py
- backend/app/context/__init__.py
- backend/app/context/graph.py
- backend/app/contracts/__init__.py
- backend/app/contracts/foundation.py
- backend/app/main.py
- backend/app/repositories/__init__.py
- backend/app/repositories/database.py
- backend/app/services/__init__.py
- backend/pyproject.toml
- backend/requirements.in
- backend/requirements.txt
- backend/tests/conftest.py
- backend/tests/test_contracts.py
- backend/tests/test_database.py
- backend/tests/test_graph.py
- backend/tests/test_health.py
- backend/tests/test_model.py
- frontend/.env.example
- frontend/AGENTS.md
- frontend/app/globals.css
- frontend/app/layout.tsx
- frontend/app/page.tsx
- frontend/components.json
- frontend/components/health-panel.tsx
- frontend/components/ui/button.tsx
- frontend/eslint.config.mjs
- frontend/lib/api.ts
- frontend/lib/utils.ts
- frontend/next.config.ts
- frontend/package-lock.json
- frontend/package.json
- frontend/playwright.config.ts
- frontend/postcss.config.mjs
- frontend/tests/health.spec.ts
- frontend/tsconfig.json
- scripts/Start-Backend.ps1
- scripts/Start-Frontend.ps1
- scripts/scan_secrets.py

Also created this verification record. Updated README.md, DEVELOPMENT.md, and
TECH_STACK.md after the architecture checkpoint. Generated environments, caches,
build outputs, and browser artifacts remain ignored.
