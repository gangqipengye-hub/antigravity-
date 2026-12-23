' Silent launcher for Antigravity Miya Theme. No console window.
Option Explicit
Dim shell, root, nodeCmd
Set shell = CreateObject("WScript.Shell")
root = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory = root
nodeCmd = "node """ & root & "\relaunch-antigravity-miya.mjs"" --watch --silent"
shell.Run nodeCmd, 0, False
