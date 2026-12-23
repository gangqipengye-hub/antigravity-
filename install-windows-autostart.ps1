param(
  [switch]$Disable
)

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
$startup = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\Startup"
$shortcutPath = Join-Path $startup "Antigravity Miya Theme.lnk"
$silent = Join-Path $root "start-windows-silent.vbs"
$marker = Join-Path $env:LOCALAPPDATA "AntigravityMiyaTheme\autostart.json"

if ($Disable) {
  if (Test-Path -LiteralPath $shortcutPath) {
    Remove-Item -LiteralPath $shortcutPath -Force
  }
  if (Test-Path -LiteralPath $marker) {
    Remove-Item -LiteralPath $marker -Force
  }
  Write-Host "Autostart removed. The original Antigravity shortcut was not changed."
  exit 0
}

if (-not (Test-Path -LiteralPath $silent)) {
  Write-Error "start-windows-silent.vbs was not found beside this script."
}

New-Item -ItemType Directory -Force -Path $startup | Out-Null
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $marker) | Out-Null
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = Join-Path $env:WINDIR "System32\wscript.exe"
$shortcut.Arguments = "`"$silent`""
$shortcut.WorkingDirectory = $root
$shortcut.WindowStyle = 7
$shortcut.Description = "Antigravity Miya Theme 2.0 silent watcher"
$shortcut.Save()

@{
  enabled = $true
  shortcut = $shortcutPath
  createdAt = (Get-Date).ToString("o")
} | ConvertTo-Json | Set-Content -LiteralPath $marker -Encoding UTF8

Write-Host "Silent autostart shortcut created:"
Write-Host $shortcutPath
Write-Host "Launching the original Antigravity icon will bring the theme up without a console window."
Write-Host "Remove it with: .\install-windows-autostart.ps1 -Disable"
Write-Host "Antigravity installation files were not modified."
