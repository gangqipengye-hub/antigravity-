$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
$startup = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\Startup"
$shortcutPath = Join-Path $startup "Antigravity Miya Theme.lnk"
$target = Join-Path $root "start-windows.bat"

if (-not (Test-Path -LiteralPath $target)) {
  Write-Error "start-windows.bat was not found beside this script."
}

New-Item -ItemType Directory -Force -Path $startup | Out-Null
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = $target
$shortcut.WorkingDirectory = $root
$shortcut.WindowStyle = 7
$shortcut.Description = "Antigravity Miya Theme 2.0"
$shortcut.Save()

Write-Host "Autostart shortcut created:"
Write-Host $shortcutPath
Write-Host "Antigravity installation files were not modified."
