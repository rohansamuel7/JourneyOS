$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$python = Join-Path $projectRoot '.venv/Scripts/python.exe'
if (-not (Test-Path -LiteralPath $python)) {
    throw 'Create the project-local .venv and install backend/requirements.txt first.'
}

& $python -m uvicorn app.main:app --app-dir (Join-Path $projectRoot 'backend') `
    --host 127.0.0.1 --port 8000
exit $LASTEXITCODE
