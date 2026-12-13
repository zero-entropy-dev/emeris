@echo off
cd /d "%~dp0"
node scripts\playtest.mjs menu
if errorlevel 1 pause
