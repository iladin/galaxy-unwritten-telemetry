@echo off
title Galaxy Unwritten telemetry (mod)
python "%~dp0telemetry.py" --export-file %*
if errorlevel 1 pause
