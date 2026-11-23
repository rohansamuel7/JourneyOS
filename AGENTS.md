# Engineering standards

Read and follow [LOOP_ENGINEERING.md](LOOP_ENGINEERING.md) for every task.
These standards apply throughout the repository unless a more specific instruction
adds requirements. Explicit user instructions take precedence.

## Design and implementation

- Prioritize simplicity, readability, maintainability, and correctness.
- Prefer straightforward implementations over unnecessary design patterns.
- Use clever abstractions only when genuinely needed, never as the first option.
- Follow DRY principles without premature abstraction.
- Keep most files under 250 lines without artificially splitting cohesive logic.
  Avoid files containing thousands of lines; refactor around clear responsibilities.
- Use meaningful variable, function, and file names.
- Avoid unnecessary dependencies and boilerplate.
- Inspect existing files and dependencies before installing or creating anything.
- Reuse existing functionality where appropriate.
- Separate frontend, backend, business logic, and database responsibilities.
- Consider memory and CPU consumption during development.
- Comments should explain why something is done, not repeat what the code does.
- Explain technical decisions in simple language without unnecessary jargon.

## Verification and collaboration

- Define acceptance criteria and follow the execution loop before reporting success.
- Write tests for critical business logic and failure scenarios.
- Never silently suppress errors or hardcode results to pass tests.
- Do not weaken tests to make an implementation pass.
- Use parallel agents only when they provide a meaningful benefit and have clearly
  separated responsibilities and file ownership.
- Use an independent reviewer agent when available and beneficial.
- Review changes before committing.
- Never commit or push without explicit approval.
- Require human approval for destructive operations, infrastructure changes, and
  paid services, as described in LOOP_ENGINEERING.md.

## Security and workspace

- Never print API keys, tokens, or passwords in terminal output, logs, or summaries.
- Keep real credentials out of source files, examples, documentation, and Git.
- Preserve Gitleaks built-in detection rules; do not add exclusions to hide findings.
- Keep sanitized `.env.example` files empty or clearly free of credentials.
- Use native Windows and PowerShell. Do not use WSL or Docker in this project.
- Do not install application dependencies, create application source code, or create
  a remote repository until that work is authorized.

## Current project scope

JourneyOS has an approved engineering foundation and private repository. Phase 1
defines product requirements and architecture in the project documentation.
P1-P5 and the MVP architecture are approved with the refinements recorded in
docs/DECISIONS.md. M1-M5 are approved, committed, and pushed. M6 Responses API
integration, bounded tools, spending controls and focused live verification are
complete. The user authorizes the final M6 commit/push for this task only, after
successful final leasing verification. No additional live calls are authorized.
Mock remains the default. Further live testing or public deployment requires
separate approval. Reuse existing dependencies; do not add infrastructure.
