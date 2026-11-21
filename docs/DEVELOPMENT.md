# Development

## Current phase

The foundation, Phase 1 architecture, and P1-P5 are approved. The architecture
documentation checkpoint commit/push is authorized, followed by M1 application
foundation and required project-local dependency installation. Do not commit/push
M1 application changes before completion review. M2+, live calls, and paid
infrastructure are not authorized. See [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md).

Read [AGENTS.md](../AGENTS.md) and [LOOP_ENGINEERING.md](../LOOP_ENGINEERING.md).
Use native Windows, PowerShell, and VS Code. Python, Node.js, npm, Git, GitHub CLI,
and Gitleaks are already installed. Do not reinstall them; no WSL or Docker.

## Future local layout and setup - proposed

During M1, use frontend/ for Next.js presentation and backend/
for FastAPI routes/contracts, application services, persistence, context, model
adapter/runner, synthetic seed utilities, and tests. Keep responsibilities separate
without multiplying tiny layers. Most files should remain below 250 lines.

M1 first checks installed versions and existing files, then selects compatible
dependencies and records reproducible versions. Application run/install commands
will be added when manifests exist and are tested on Windows. This document does
not provide speculative commands for nonexistent applications.

Use one backend process and a separate local Next.js development process. Future
configuration binds to loopback and permits only the configured frontend origin.
Normal demo and evaluation stores are isolated; never silently reset a database
to fix a test or incompatible schema. Destructive resets need explicit approval.

## Environment and model handling

.env.example keeps empty OPENAI_API_KEY, OPENAI_MODEL, DATABASE_URL placeholders.
Never commit real values, print credentials, send them to the browser, include them
in fixtures, or copy provider debug errors into audit/log output.

During M1, use ignored local environment files and server-side
configuration. Default to the deterministic MOCK adapter without credentials or
network access. Live mode requires separate explicit authorization, selected model,
finite aggregate call/token/cost budget, and server configuration; a UI request cannot enable it.
An absent key in MOCK mode is normal. An absent key in authorized LIVE mode must
fail clearly, without falling back to unexpected model calls.

All fixtures use seeded Faker data, stable IDs, controlled clocks, and explicit
DEMO/EVALUATION dataset kinds. Test assertions check database outcomes, not canned
dashboard values. Never use real residents or import production exports.

## Local pre-commit hook

The repository is configured with core.hooksPath = .githooks. Future clones run:

~~~powershell
git config --local core.hooksPath .githooks
git config --local --get core.hooksPath
~~~

Git for Windows uses its bundled hook launcher to invoke PowerShell; no WSL or
additional shell installation is required. .gitattributes preserves LF on the
launcher. The PowerShell scanner refreshes its process PATH from installed Windows
machine/user settings, checks that the staged diff is readable, and invokes
Gitleaks with all built-in rules, full redaction, and inline suppression disabled.
A failed diff/scan or missing executable blocks the commit. Do not bypass it.
Human approval is still required for every commit/push unless expressly authorized.

## Documentation and security verification

Run from the repository root, with installed Gitleaks available on the process PATH:

~~~powershell
git status --short --branch
git diff --check
gitleaks dir --config .gitleaks.toml --redact=100 --no-banner --ignore-gitleaks-allow .
if ($LASTEXITCODE -ne 0) { throw 'Working tree secret scan failed.' }
gitleaks git --log-opts="--all" --config .gitleaks.toml --redact=100 --no-banner --ignore-gitleaks-allow .
if ($LASTEXITCODE -ne 0) { throw 'History secret scan failed.' }
git hook run pre-commit
if ($LASTEXITCODE -ne 0) { throw 'Staged secret scan failed.' }
~~~

A staged scan alone does not cover unstaged documentation; always scan the working
tree too. Check new-file contents, relative links, Mermaid source, encoding,
whitespace, policy consistency, and required coverage. State whether diagrams were
actually rendered; source inspection is not a visual rendering check.

~~~powershell
git check-ignore -v -- .env .env.local credentials.json private.key local.sqlite3
git check-ignore -- .env.example
~~~

The example should return exit code 1 (trackable). Ignore rules do not protect
already-tracked/force-added secrets; preserve scanning as an independent defense.

## GitHub Actions

[Secret scan](../.github/workflows/secret-scan.yml) is already present in the private
repository and passed on the initial foundation push. It runs on push, pull request,
and manual dispatch using a Windows runner/PowerShell, read-only permissions,
full-history checkout, and no persisted checkout credentials. Gitleaks 8.30.1 and
checkout are pinned; the release archive checksum is verified before execution.
Both Git history and checked-out files are scanned with redaction.

There are no custom detection allowlists, baselines, or disabled rules. Do not
weaken detection. No separate Gitleaks action license or paid service is configured.
Branch protection is not configured by this phase. The architecture documentation
checkpoint is authorized for commit/push; M1 changes remain local pending review.
Do not imply CI tested unpushed application changes.

## Future test workflow

Run relevant Pytest cases after each meaningful business change; use isolated
SQLite files, mock model responses, a frozen clock, and assertions for transactions,
state transitions, duplicate races, scope, budget bounds, and failures.
Never call a live model from automated tests or ordinary CI.
Frontend verification includes build/typecheck and focused interaction/accessibility
checks; add only test tooling justified by the critical behavior being verified.

Follow Plan -> Implement -> Test -> Review -> Correct -> Validate. Track correction
attempts; stop/report after three unsuccessful fixes to one issue. Do not weaken
assertions, suppress errors, or hardcode application outcomes to pass a test.

## Handling secret findings

Stop, remove the secret from the proposed change, and rerun scanning. If a real
credential was exposed, revoke/rotate it without printing it. Discuss destructive
history rewrites before acting. Report failures and partial verification honestly.
