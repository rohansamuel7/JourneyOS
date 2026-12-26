# M6 verification

## Scope and acceptance plan

M1-M5 are approved and committed. M6 was initially authorized for offline
integration only. Subsequent explicit user requests authorized the focused live
checks below and, after the final leasing success, the M6 commit and push.
No additional live scenarios or public deployment are authorized.

Acceptance criteria before implementation:

1. Official existing SDK uses Responses, strict structured outputs and explicitly
   allowlisted Pydantic tools. Mock remains the default and works without a key.
2. Explicit backend configuration prepares live mode without browser credentials;
   absent activation, pricing or budget fails closed.
3. Python retains eligibility, explicit acceptance, safety preflight, idempotency,
   transaction and lifecycle authority. Model text cannot grant business authority.
4. Shared P5 limits count model/tool/mutation attempts, deadlines and reservations;
   no automatic SDK or mutation retries occur.
5. A persistent atomic application spending ledger reserves before every request,
   caps total spending at USD 1, retains unknown usage, and exposes honest usage.
6. Offline simulated Responses cover intent, tools, malformed/refused/error cases,
   safety, grounding, budgets and mock regressions without outbound transport.
7. Dashboard displays configured mode/model and saved execution/token/cost/error
   data without enabling live mode or exposing credentials through the browser.
8. Setup instructions name the ignored environment file, required variables,
   supported model/pricing sources and first explicitly gated live test command.

## Execution record

Offline integration completed without credential access or provider requests.
The subsequently authorized live verification is complete; evidence follows.

## Implemented integration

- The installed official SDK now supports an explicitly configured Responses
  adapter. Default mock startup never inspects the API key. Backend activation
  requires both JOURNEYOS_MODEL_MODE=live and JOURNEYOS_ENABLE_LIVE=1, the verified
  model, usable pricing and a backend-only key. The browser cannot enable it.
- Responses use strict function schemas and Pydantic final decisions, standard
  tier, reasoning=none, store=False, explicit API origin and zero SDK retries.
  Customer/history/tool text remains untrusted. The adapter passes no database,
  arbitrary path, shell, browser or hosted paid tool to the model.
- Leasing tools are get_customer_context, find_available_apartments and
  request_validated_offer. Validated arguments call the existing Python eligibility,
  scope, version, idempotency and offer services. Explicit operator selection is
  included in context and cannot be changed. Free-text acceptance never recovers
  a journey or authorizes a new offer.
- Maintenance tools read scoped customer/order context and deterministic
  classification. Existing urgent create/reuse/escalation commits before AI runs.
  Model extraction is saved separately and cannot override the safety decision,
  dispatch a vendor, or resolve/close a case.
- The existing mock API and behavior remain intact. Live orchestration extends
  the adapter execution protocol with task context, typed handlers and the shared
  budget, while reusing the existing business services and HTTP contracts.
- Generated intent/category and tool requests influence validated workflow choices.
  Arbitrary proposed model prose and summaries are saved as explicitly unverified
  evidence. Published customer replies use approved concern/category openings and
  actual recorded facts; unsupported inventory/dispatch/guarantee claims cannot
  enter the operational reply. This conservative text restriction is deliberate.
- AgentRun records actual tool attempts/results, status, errors, known usage and
  estimated costs. Partial effects survive later model failure. Terminal finalization
  retains usage when a post-decision deadline/tool limit is reached.

## Bounds, pricing and credentials

The selected model is gpt-6.1-terra, verified against official model/support and
pricing pages on 2026-11-23. Standard input/output rates are USD 1/5 per million
tokens. See MODEL_PRICING.md for sources and fail-closed expiry at 2026-11-30 UTC.
No account balance was queried. Access to the model was confirmed later by the live
checks below.

P5 remains 3 model attempts, 8 total tool attempts, 3 mutating attempts, 60 seconds
overall, min(20 seconds, remaining deadline) per model call, 20 KiB serialized
request input, 1,000 output tokens and 12,000 conservatively reserved tokens/run.
All request instructions, schemas, conversation and tool results count. Invalid
attempts count. Parallel tool calls and automatic retries are rejected.

backend/data/ai-spending.sqlite3 is one shared persistent ledger for all real
workflow/evaluation requests. Atomic BEGIN IMMEDIATE reservations enforce a USD 1
aggregate cap plus a maximum 20 live requests, surviving restart. Input reserves
full UTF-8 payload bytes plus overhead at uncached rates; output reserves the full
maximum. Unknown usage/errors retain reservations. Known subtotals and unknown
total usage/cost are distinct, so a timeout never appears as a zero-cost request.
Usage exceeding its reservation blocks further requests. The local ledger must
not be deleted or replaced to replenish a budget. This is an application estimate,
not control of spending from other programs or a provider billing guarantee.

The credential file is .env in the project folder; Git ignore checks
confirmed it and the spending database are ignored. Sanitized .env.example values
remain empty. The PowerShell script loads only allowlisted literal assignments
when -EnvironmentFile is explicitly supplied, without evaluation or value logging.
No secret is exposed in AI status, health, usage, error, frontend or setup examples.
Authorized live verification loaded this local file without displaying its values;
fingerprint checks confirmed .env and .env.example were not modified.

## Offline evaluation and UI

Saved AI_OFFLINE comparisons use eight fixtures: pricing, bedroom, location,
no eligible alternative, routine repair, electrical emergency, water leak and
duplicate maintenance. Each runs the mock path and the real integration code with
an in-memory scripted Responses transport in separate EVALUATION datasets.
Sixteen saved results compare mode-specific expected intent/category, relevant
entity IDs, actual tools, strict output validity, business/safety facts, trusted
reply anchors, simulated usage and offline latency. Unsupported mock capabilities
are explicitly labelled, not scored as real model intelligence. Wrong but valid
JSON classification fails semantic assertions while deterministic safety stays intact.

The dashboard identifies configured mode/model, limits and persistent spending;
mode changes require backend configuration/restart. Activity shows saved tokens,
cost estimates, outcomes, tool history, errors and fallbacks. Unknown usage/cost
is labelled unknown with a retained reservation. Evaluation pages label simulated
comparisons clearly even after reload; operational KPIs remain unchanged.

## Verification actually executed

- Existing dependencies reused; no installations or manifest/lock changes.
- Initial full backend suite ran once: **209 passed in 92.53 seconds**.
- Adapter implementation checks: **11 distinct tests passed**, covering function
  execution, strict outputs, auth/rate-limit/timeout/malformed/usage failures,
  tool budgets and unknown reservation handling. Spending checks: **20 passed**,
  including concurrency, persistence, expiry, invalid usage and overrun blocking.
- Configuration and existing contract checks: **23 passed** without credentials.
- Early integrated tests found overlarge prompts. Two corrections removed redundant
  schema/prompt/context content; P5 estimates/limits were not weakened. A separate
  generated-name numeric check was corrected once, before trusted rendering replaced
  unrestricted prose validation.
- Independent review identified post-decision finalization, unsupported prose,
  explicit selection context and weak semantic evaluation assertions. These were
  corrected with regressions and **18 distinct affected checks passed**. Root review
  then scoped an unnecessary final inventory read to its intended no-offer branch
  and added a regression. Latest affected run: **21 passed, 5 deselected in 19.00
  seconds**. One existing mock leasing/KPI acceptance regression passed separately.
- Final collection confirms **218 backend tests**; original and affected runs cover
  the completed implementation. The full suite was not repeated after corrections.
- Frontend ESLint/type checks passed. **One production build passed**, one worker.
- Browser suite ran once, one installed Edge worker, no retries: **26 passed in
  approximately one minute**, including the pagination fix, M1-M5 regressions,
  backend AI controls and isolated saved comparison. No build/suite was repeated.
- Windows emitted ConnectionResetError diagnostics when browser tests deliberately
  reset connections. The relevant uncertainty/disconnection tests passed; no error
  was hidden or suppressed.
- PowerShell syntax and literal assignment splitting were checked. The initial
  String.Split overload was incompatible with native Windows PowerShell; using
  -split '=', 2 corrected it. No credential file was loaded to verify this.
- Ruff lint/format, Git whitespace and ignored-path checks passed. Gitleaks source
  snapshot and all seven existing commits passed with built-in rules and full
  redaction; no exceptions or detection rules were weakened.
- All checks stayed within the three-attempt correction bound. No unverified success
  or real model evaluation result is claimed.

## Authorized live evidence and final leasing verification

All live cases used gpt-6.1-terra, the same persistent application spending ledger,
synthetic data and zero automatic retries. Spending and request limits were checked
before each scenario. Evaluation cases used fresh EVALUATION stores and existing
workflow services; operational KPIs were not populated with evaluation records.

| Case | Inference requests | Input/output tokens | Recorded latency | Estimated USD | Outcome |
| --- | --- | --- | --- | --- | --- |
| Initial routine maintenance | 1 | 561 / 57 | Not captured in initial summary | 0.000846 | SUCCEEDED; NORMAL, OPEN order |
| Targeted leasing with one-request guard | 1 | 637 / 48 | 3,293 ms | 0.000877 | OFFER_CREATED; PARTIAL because follow-up was intentionally blocked |
| Targeted urgent water leak | 1 | 589 / 64 | 3,434 ms | 0.000909 | SUCCEEDED; urgent escalation persisted before inference |
| Final fresh leasing, full round trip | 2 | 1,486 / 178 | 5,205 ms | 0.002376 | SUCCEEDED; OFFER_CREATED, ALTERNATIVE_OFFERED |

The final scenario had enough allowance for two worst-case reservations before
execution. A transient evaluation guard prevented a third request without changing
P5, persistent caps, application code, prompts or environment files. The first
response invoked request_validated_offer; Python validated and persisted the offer,
returned its facts, and the second response completed strict structured output.
Both requests settled: 637/48 tokens ($0.000877), then 849/130 ($0.001499).

Final assertions all passed:

- The persisted apartment is unit 102: AVAILABLE, same property, one bedroom,
  pets allowed, quoted rent 170000 USD cents within the saved 175000-cent budget.
- The final customer reply equals the approved pricing-concern opening plus
  grounded_offer_message from the actual prospect/apartment. It matches the saved
  offer and AgentRun reply exactly; invented inventory or pricing is not published.
- The reply discloses 15-minute expiry, no reservation and explicit acceptance.
  Journey state is ALTERNATIVE_OFFERED, recovered_at and accepted_at remain null.
- Audits retain LEASING_RUN_STARTED, rejection and state transitions,
  OFFER_DELIVERED, AGENT TOOL_EXECUTED/request_validated_offer and
  LEASING_RUN_FINISHED. The run is SUCCEEDED with no error or fallback.
- The final run used two model requests, two tool attempts and one mutation,
  11,121 reserved tokens, and zero retries. All P5 limits were preserved.

Final identifiers: event final-live:leasing:e0ab9be8-ac7a-4c8d-a89b-7dfe86b4bca3;
AgentRun 371400e9-d4a0-4dc0-b132-9628f3e23f16;
EvaluationRun 289d5e77-2c17-4046-bddf-9d2f89a6f0fb;
offer 8f3b4cf8-26cf-4e43-a782-7010f20b175d.
Local ignored evidence is retained under
.cache/final-live-leasing-9bab2bda-e822-42cb-af21-78a9047b5a24
(report.json and A.sqlite3), including persisted evaluation assertions and audits.

Final cumulative ledger: five inference requests, estimated USD 0.005008 spent,
USD 0.994992 remaining, fifteen requests remaining, no unresolved reservations
and no spending block. This is an application cost estimate; provider billing
and account-wide balance were not independently reconciled.

No safety or spending-control failure or required code fix was found in these
focused live checks. The earlier leasing PARTIAL outcome was caused solely by its
explicit one-request evaluation cap; the fresh final run completed the round trip.
No additional live scenario, full test suite or frontend build was run for final
completion. Environment files and application functionality were unchanged.

## Result, limits and deployment prerequisites

M6 offline and focused live verification criteria are satisfied. Model access,
structured responses, actual function calling, validated offer grounding and urgent
maintenance escalation were demonstrated. This small sample does not establish
broad model quality, reliability or production readiness. Trusted reply rendering,
synthetic safety rules, local authority and graph/list limits remain demo constraints.

The final user request authorized committing/pushing M6 after successful verification.
That was completed; it does not authorize any later commit or push.
No public deployment occurred. Any backend started for testing was stopped; the
final isolated leasing harness closed its client and stores without starting a server.
Deployment still requires separate approval, production authentication/authorization,
protected secrets, reviewed real-world safety policy, billing controls, backups,
retention, monitoring and deployment hardening. The recorded pricing expired on
2026-11-30 UTC and must be verified again before any live call. Preserve the
existing spending ledger across restarts.
See [AI_SETUP.md](AI_SETUP.md) for local configuration. Further live calls require
explicit authorization and remaining application allowance.
