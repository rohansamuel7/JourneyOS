# Connect an OpenAI account for live AI (optional)

## Current boundary

Mock is the default. Initial implementation used only offline simulations.
Subsequently authorized live checks verified model access, routine/urgent
maintenance and the full leasing function-call round trip; see M6_VERIFICATION.md.
These focused checks do not establish broad model quality or production readiness.
Further live requests require explicit authorization and remaining allowance.
Do not paste credentials into chat, Git, frontend settings or test output.

## Backend configuration

The credential file is **.env** in the project folder, ignored by Git.
Authorized live verification loaded it without printing or modifying its values.
Copy the sanitized template only if no local file exists, then edit it locally. Run
this in the project folder:

~~~powershell
if (-not (Test-Path -LiteralPath .env)) { Copy-Item -LiteralPath .env.example -Destination .env }
notepad.exe .env
~~~

Required live entries (replace the key placeholder locally; never commit it):

~~~text
OPENAI_API_KEY=<your local key>
OPENAI_MODEL=gpt-6.1-terra
JOURNEYOS_MODEL_MODE=live
JOURNEYOS_ENABLE_LIVE=1
~~~

DATABASE_URL is optional; leave empty to retain the existing configured default.
JOURNEYOS_FRONTEND_ORIGIN is optional (default http://127.0.0.1:3000). All secrets
remain backend-only. The startup script loads only these allowlisted names, with
no interpolation or value logging, and only when explicitly given the file.

Start only after review and separate authorization for a live test:

~~~powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\Start-Backend.ps1 -EnvironmentFile .env
~~~

In another PowerShell terminal, use the existing frontend script. On **AI activity**,
the block **AI settings** shows the backend's mode, model and spending limits. The
browser cannot activate live mode or change spending limits. Mock mode needs no
environment file or key:

~~~powershell
$env:JOURNEYOS_MODEL_MODE = 'mock'
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\Start-Backend.ps1
~~~

## Selected model and costs

The official [model page](https://developers.openai.com/api/docs/models/gpt-6.1-terra)
lists gpt-6.1-terra with Responses API, function calling and structured outputs.
Standard text rates verified on 2026-11-23 are USD 1/million input tokens and
USD 5/million output tokens. See [pricing verification](MODEL_PRICING.md).
The application uses standard tier, no hosted/paid tools, no reasoning, and
store=False. Account access and real provider behavior were checked in authorized live
tests; see [M6_VERIFICATION.md](M6_VERIFICATION.md).

The shared application ledger is backend/data/ai-spending.sqlite3. It persists
across restarts, workflow runs and evaluation datasets. Maximum total reservations
plus settled costs are USD 1, with at most 20 live requests. Unknown usage remains
reserved. Never delete or replace the ledger to retry a failed call. Expired
pricing, missing usage bounds, exhausted budget or invalid configuration fails
closed. The recorded price check ended on 2026-11-30 UTC, so live mode does not start
now. A developer must check the prices again and update the dates in
`backend/app/agent/spending.py`; see [MODEL_PRICING.md](MODEL_PRICING.md).
This application estimate does not control calls made outside JourneyOS or
replace provider billing controls; do not assume the account credit balance was
queried or independently verified.

## Single maintenance test procedure (completed during authorized verification)

After configuring locally and explicitly approving live testing, submit one
synthetic maintenance event. It records a real local demo request/order, never a
vendor dispatch or external resident message. Reuse its event ID if delivery is
uncertain; do not create new IDs to retry an unknown outcome.

~~~powershell
$base = 'http://127.0.0.1:8000/api/v1'
$resident = (Invoke-RestMethod "$base/customers?kind=RESIDENT&limit=1").items[0]
$eventId = 'first-live:' + [guid]::NewGuid().ToString()
$body = @{
    event_id = $eventId
    workflow = 'MAINTENANCE'
    customer = @{ kind = 'RESIDENT'; id = $resident.id }
    message = 'The kitchen sink is dripping slowly.'
} | ConvertTo-Json -Depth 4
Invoke-RestMethod "$base/events" -Method Post -ContentType 'application/json' `
    -Headers @{ Origin = 'http://127.0.0.1:3000' } -Body $body |
    Select-Object event_id,run_status,outcome,error,run_id
~~~

Inspect the saved run in AI activity for tools, actual token usage, estimated
cost and any fallback. Stop after that one call until its effects and spending
are reviewed. No API key is included in this command or browser request.

## Deployment prerequisites

Deployment remains outside scope. Production use requires real authentication,
authorization, reviewed safety rules, provider/project billing controls, protected
secret storage, retention/backups, operational monitoring and a separate deployment
decision. No current local demo control establishes production readiness.
