@echo off
setlocal
node "%~dp0scripts\start-local.mjs"
if errorlevel 1 pause
