# Agent execution framework

Required workflow: **Plan → Implement → Test → Review → Correct → Validate**.
Read this document together with [AGENTS.md](AGENTS.md).

## 1. Plan

- Inspect the workspace, existing behavior, instructions, and dependencies.
- Clarify the requested outcome without inventing project requirements.
- Break large work into small, independently verifiable tasks.
- Define acceptance criteria and the checks that demonstrate each criterion before
  implementation. Identify failure scenarios and any required approvals.
- Keep the plan proportional to the task.

## 2. Implement

- Make the smallest coherent change that satisfies one task's acceptance criteria.
- Reuse existing functionality and keep responsibilities separate.
- Avoid unrelated changes, unnecessary dependencies, and premature abstractions.
- Parallel agents must have separate file ownership to prevent conflicting changes.
  Assign ownership before work begins; reviewers may inspect files without editing.

## 3. Test

- Run relevant tests after each meaningful change.
- Cover critical business logic and failure scenarios when application code exists.
- For documentation or configuration changes, validate links, syntax, configuration
  behavior, and relevant security checks rather than creating artificial code tests.
- Record which checks actually ran and their outcomes. Never expose credentials.

## 4. Review

- Compare the result against acceptance criteria, security requirements, and scope.
- Inspect the full change, including new files and dependency changes.
- Use an independent reviewer agent when available and beneficial, with read-only
  responsibility or explicit separate file ownership.
- Review correctness, clarity, maintainability, resource use, and failure handling.

## 5. Correct

- If a test or review fails, identify the root cause before changing the solution.
- Fix the issue and rerun the failing checks and any affected regression checks.
- Allow at most **three automatic correction attempts per issue**. Track the issue,
  attempted correction, and result in the task's progress record.
- After the third failed correction, stop work on that issue and report the
  unresolved problem, evidence, and needed decision. Do not restart the counter by
  renaming the issue or loop indefinitely.
- Never weaken tests, suppress errors, or hardcode results to force a pass.
- If no correction is needed, proceed directly to validation.

## 6. Validate

- Confirm every acceptance criterion with observed evidence.
- Verify the final state and that no unauthorized changes were introduced.
- Do not claim success without verification. Distinguish passed checks, skipped
  checks, limitations, and unresolved issues.
- Keep progress summaries concise and explain decisions clearly.
- Report the outcome and recommended next step; stop at the authorized boundary.

## Human approval boundaries

Require explicit human approval for destructive operations, infrastructure changes,
paid services, committing, and pushing. Prepare a concrete, reviewable result before
requesting approval for its final gated action. Existing explicit authorization
within the current task applies; do not repeatedly ask for the same approval.

Never infer authorization to commit, push, create a remote, provision resources,
or purchase services from a general request to implement or verify a change.
