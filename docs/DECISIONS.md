# Decision record

## Purpose

Record approved technical choices, their context, and consequences. Distinguish
confirmed constraints from proposals. Do not invent decisions before requirements.

## Confirmed foundation constraints

- Native Windows and PowerShell; no WSL or Docker.
- Reuse installed tools; no application dependency installation at this stage.
- No application source code, remote creation, commits, or pushes in this phase.
- Use the engineering standards and execution loop.
- Keep secrets out of Git and use Gitleaks built-in detection rules locally and in CI.

These constraints come from the project setup request. They do not define product
behavior or select an application architecture.

## Application decisions

Awaiting project requirements. No application decisions have been approved.

## Future decision template

- Title and date
- Status: proposed, accepted, rejected, or superseded
- Context and requirements
- Options considered
- Decision and simple explanation
- Consequences and tradeoffs
- Verification evidence
- Approval reference
