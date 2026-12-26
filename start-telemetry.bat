@echo off
title Galaxy Unwritten telemetry
python "%~dp0telemetry.py" %*
if errorlevel 1 pause
