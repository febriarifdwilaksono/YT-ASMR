@echo off
title AuraFlow Setup
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\windows\setup.ps1"
if errorlevel 1 (echo. & echo Setup stopped with an error. See the message above. & pause)
