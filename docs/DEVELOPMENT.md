# Development

## Foundation status

Use native Windows and PowerShell. Existing tools are Python, Node.js, npm, Git,
GitHub CLI, and Gitleaks. No application dependencies or source code exist yet.
Do not reinstall existing software. Do not use WSL or Docker.

Read [AGENTS.md](../AGENTS.md) and [LOOP_ENGINEERING.md](../LOOP_ENGINEERING.md).
Application setup, run commands, and business tests await approved requirements.

## Local configuration

`.env.example` contains empty `OPENAI_API_KEY`, `OPENAI_MODEL`, and `DATABASE_URL`
placeholders. Their presence does not select a provider, model, or database.
When application configuration is authorized, copy the example to `.env` locally.
Never place real values in the example or print credentials in commands or logs.

## Activate the local pre-commit hook

The foundation configures `core.hooksPath` locally. Future clones must run:

```powershell
git config --local core.hooksPath .githooks
git config --local --get core.hooksPath
```

Git for Windows uses its bundled hook launcher to invoke the PowerShell scanner;
this does not require WSL or a separate shell installation. `.gitattributes` keeps
the launcher in LF format. The scanner refreshes its process PATH from Windows
machine and user settings to support clients opened before tool installation.

The hook scans the staged diff, including the first commit, using
`.gitleaks.toml`. It blocks commits on findings or scanner errors, including a
missing Gitleaks executable. `--redact=100` redacts detected secrets, and
`--ignore-gitleaks-allow` prevents inline suppression comments. Do not bypass it.
The hook first validates that Git can read the staged diff, because Gitleaks may
not propagate failures from its Git subprocess.
Commit and push still require explicit human approval.

## Manual verification

Run from the repository root with Gitleaks on PATH:

```powershell
git status --short
git diff --check
gitleaks dir --config .gitleaks.toml --redact=100 --no-banner --ignore-gitleaks-allow .
if ($LASTEXITCODE -ne 0) { throw 'Working tree secret scan failed.' }
powershell.exe -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File .githooks/pre-commit.ps1
if ($LASTEXITCODE -ne 0) { throw 'Staged secret scan failed.' }
```

The directory scan covers files before they are staged. After the first approved
commit exists, also scan history:

```powershell
gitleaks git --log-opts="--all" --config .gitleaks.toml --redact=100 --no-banner --ignore-gitleaks-allow .
if ($LASTEXITCODE -ne 0) { throw 'History secret scan failed.' }
```

Inspect ignore behavior without displaying file contents:

```powershell
git check-ignore -v -- .env .env.local backend/.env.production credentials.json private.key local.sqlite3
git check-ignore -- .env.example
```

The second command should return exit code 1 because the example is trackable.
Git ignore rules do not protect files already tracked or files force-added to Git.
Review changes and preserve secret scanning as a separate protection.

## GitHub Actions secret scan

[The workflow](../.github/workflows/secret-scan.yml) runs on pushes, pull requests,
and manual dispatch after a remote repository exists and the files are published
with approval. It uses a Windows runner and PowerShell, read-only repository
permissions, full-history checkout, and no persisted checkout credentials.

The job downloads pinned Gitleaks 8.30.1 from its official release, verifies the
archive against the release's SHA-256 checksums, then scans full history and the
checked-out files with redaction. No application dependencies are installed.
The checkout action is pinned to a full commit hash. No separate Gitleaks action,
license secret, or paid service is configured. Any future runner costs or hosting
changes require approval.

The configuration inherits all [built-in Gitleaks rules](https://github.com/gitleaks/gitleaks#configuration)
without custom allowlists, baselines, or disabled rules. Do not weaken detection
to hide a finding. Hooks are local and can be bypassed; CI is additional detection,
not a branch-protection rule. Remote execution and branch protection await a remote
repository and explicit authorization.

## Handling findings

Stop the commit, remove the secret from the proposed change, and rerun scanning.
If a real credential was exposed, rotate or revoke it through the provider without
printing it. Discuss any history rewrite before taking destructive action. Report
unresolved scanner failures; do not treat a failed scan as success.

## Application development

Pending: approved requirements, stack selection, setup, run commands, test strategy,
and contribution workflow. Follow the execution loop for each authorized change.
