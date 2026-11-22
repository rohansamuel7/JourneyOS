param(
    [ValidateSet('dev', 'start')]
    [string]$Mode = 'dev'
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$machinePath = [Environment]::GetEnvironmentVariable('Path', 'Machine')
$userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
$env:Path = "$machinePath;$userPath;$env:Path"
$env:NEXT_TELEMETRY_DISABLED = '1'

& npm.cmd --prefix (Join-Path $projectRoot 'frontend') run $Mode
exit $LASTEXITCODE
