param(
    [ValidateSet('dev', 'start')]
    [string]$Mode = 'dev'
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path -LiteralPath (Join-Path $projectRoot 'frontend/node_modules'))) {
    throw 'Install the frontend packages first: npm.cmd --prefix frontend ci --no-fund'
}
$machinePath = [Environment]::GetEnvironmentVariable('Path', 'Machine')
$userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
$env:Path = "$machinePath;$userPath;$env:Path"
$env:NEXT_TELEMETRY_DISABLED = '1'

& npm.cmd --prefix (Join-Path $projectRoot 'frontend') run $Mode
exit $LASTEXITCODE
