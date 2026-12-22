$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
  Write-Error "Node.js 22 or newer is required."
}

$major = & node -p "process.versions.node.split('.')[0]"
if ([int]$major -lt 22) {
  Write-Error "Node.js 22 or newer is required."
}

& node (Join-Path $PSScriptRoot "relaunch-antigravity-miya.mjs") --open @args
exit $LASTEXITCODE
