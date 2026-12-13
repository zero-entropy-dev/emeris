' Starts the Emeris app with no console window. Use Open Emeris.cmd or the Emeris shortcut, not this file.
Set sh = CreateObject("Wscript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
here = fso.GetParentFolderName(WScript.ScriptFullName)
sh.Run """C:\Program Files\nodejs\node.exe"" """ & here & "\hub.mjs""", 0, False
