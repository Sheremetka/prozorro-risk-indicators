@echo off
chcp 65001 >nul
rem ANU-7: зібрати статистику моніторингів ДАСУ за регіонами (через Docker, Python не потрібен)
cd /d "%~dp0.."
del data\raw\anu7.status 2>nul
echo Збираю моніторинги ДАСУ з audit-api.prozorro.gov.ua (кілька хвилин)...
docker run --rm -v "%cd%:/work" -w /work python:3.12-slim python -u scripts/anu7_monitorings.py
if errorlevel 1 (
  echo.
  echo ПОМИЛКА. Напишіть Claude.
  echo FAIL> data\raw\anu7.status
  pause
  exit /b 1
)
echo.
echo ГОТОВО. Можна закрити вікно і написати Claude.
echo DONE> data\raw\anu7.status
pause
