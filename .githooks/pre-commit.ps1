$ErrorActionPreference = 'Stop'

try {
    # GUI clients may inherit a PATH from before tools were installed.
    $machinePath = [Environment]::GetEnvironmentVariable('Path', 'Machine')
    $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
    $env:Path = "$machinePath;$userPath;$env:Path"

    $scanner = Get-Command gitleaks -CommandType Application -ErrorAction SilentlyContinue
    if (-not $scanner) {
        throw 'Gitleaks is required on PATH. Commit blocked until it is available.'
    }

    $repositoryRoot = Split-Path -Parent $PSScriptRoot
    # Gitleaks may not propagate Git subprocess errors, so validate the diff first.
    & git -C $repositoryRoot diff --cached --no-ext-diff --no-textconv -- . 1>$null 2>$null
    if ($LASTEXITCODE -ne 0) {
        throw 'The staged Git diff could not be read. Commit blocked.'
    }

    & $scanner.Source git --staged --config "$repositoryRoot/.gitleaks.toml" `
        --redact=100 --no-banner --ignore-gitleaks-allow $repositoryRoot
    $scanExitCode = $LASTEXITCODE

    if ($scanExitCode -ne 0) {
        [Console]::Error.WriteLine('Secret scan failed. Resolve findings or scanner errors before committing.')
    }
    exit $scanExitCode
}
catch {
    # Use a fixed message so unexpected exception details cannot expose secrets.
    [Console]::Error.WriteLine('Secret scan could not run. Verify Gitleaks, Git, and the hook configuration. Commit blocked.')
    exit 1
}
