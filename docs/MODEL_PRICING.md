# Selected model and pricing

Verified against official documentation on 2026-11-23, without API credentials or
an OpenAI API request. Selected model: **gpt-6.1-terra**. Its documented snapshot
identifier is the same model ID. It supports the Responses API, function calling,
structured outputs and reasoning effort `none`.

Official sources:

- [Model support and standard pricing](https://developers.openai.com/api/docs/models/gpt-6.1-terra)
- [API pricing](https://developers.openai.com/api/docs/pricing)

Standard text input is USD 1 per million tokens; output is USD 5 per million
tokens. The implementation reserves uncached input pricing for every input token;
it does not assume cache savings. Requests must use standard service tier, no
regional processing premium, paid hosted tools, fast mode or cache-write feature.
Only application function tools are supported by this pricing record.

The persisted ledger accounts in integer nano-USD: 1,000 per input token and
5,000 per output token. The maximum application budget is 1,000,000,000 nano-USD
(USD 1), shared across all runs and evaluation datasets, with at most 20 live
requests. A lower configured cap/call count is allowed; reopening the same ledger
cannot replenish either limit. The call cap may stop execution before USD 1.

Before each request the adapter reserves the full conservatively estimated input,
including instructions, schemas, history and tool results, plus maximum output.
Unknown usage and failed requests retain their full reservation. Valid provider
usage settles at verified standard rates. Usage beyond the reserved bounds blocks
further live calls and records its actual estimated cost for review.

Pricing is valid only from 2026-11-23 through 2026-11-29 UTC. Requests fail closed
at 2026-11-30 UTC until a developer re-verifies model availability/pricing and
updates the dated pricing record and tests. Other model identifiers are rejected.
This protects against silently using an unpriced model or an indefinitely stale
price table. Model aliases and provider prices can change; offline verification
does not guarantee account-specific access.

This is an application accounting limit, not a provider billing guarantee. It
cannot control calls from other programs or deliberate deletion/modification of
the local ledger. Keep the same ignored ledger file across application restarts
and mock/live evaluation stores. Do not delete it to retry an exhausted budget.
Explicitly authorized live verification completed five inference requests, with
estimated cumulative cost USD 0.005008 and USD 0.994992 remaining at M6 completion.
No further live requests are implied; preserve the existing ledger and caps.
