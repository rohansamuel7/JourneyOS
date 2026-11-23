param([string]$EnvironmentFile)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
if ($EnvironmentFile) {
    $environmentPath = (Resolve-Path -LiteralPath $EnvironmentFile).Path
    $workspacePrefix = [IO.Path]::GetFullPath($projectRoot).TrimEnd('\') + '\'
    if (-not $environmentPath.StartsWith($workspacePrefix, [StringComparison]::OrdinalIgnoreCase)) {
        throw 'Environment file must be inside the JourneyOS workspace.'
    }
    $allowedNames = @('OPENAI_API_KEY', 'OPENAI_MODEL', 'DATABASE_URL',
        'JOURNEYOS_MODEL_MODE', 'JOURNEYOS_ENABLE_LIVE', 'JOURNEYOS_FRONTEND_ORIGIN')
    foreach ($entry in [IO.File]::ReadAllLines($environmentPath)) {
        if (-not $entry.Trim() -or $entry.TrimStart().StartsWith('#')) { continue }
        $parts = $entry -split '=', 2
        if ($parts.Count -ne 2 -or $parts[0].Trim() -notin $allowedNames) {
            throw 'Unsupported environment entry. No values will be printed.'
        }
        $settingValue = $parts[1].Trim()
        if ($settingValue.Length -ge 2 -and (($settingValue.StartsWith('"') -and $settingValue.EndsWith('"')) -or
            ($settingValue.StartsWith("'") -and $settingValue.EndsWith("'")))) {
            $settingValue = $settingValue.Substring(1, $settingValue.Length - 2)
        }
        [Environment]::SetEnvironmentVariable($parts[0].Trim(), $settingValue, 'Process')
    }
}
$python = Join-Path $projectRoot '.venv/Scripts/python.exe'
if (-not (Test-Path -LiteralPath $python)) {
    throw 'Create the project-local .venv and install backend/requirements.txt first.'
}

& $python -m uvicorn app.main:app --app-dir (Join-Path $projectRoot 'backend') `
    --host 127.0.0.1 --port 8000
exit $LASTEXITCODE
