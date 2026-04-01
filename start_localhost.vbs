Option Explicit

Dim shell
Dim fso
Dim scriptDir
Dim batchPath
Dim command

Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
batchPath = fso.BuildPath(scriptDir, "run.bat")
command = "cmd.exe /c """ & batchPath & """"

shell.CurrentDirectory = scriptDir
shell.Run command, 1, False
