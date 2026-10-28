@echo off
chcp 65001 >nul
rem Синхронізація з Prozorro API (ANU-9). Можна закрити вікно будь-коли:
rem наступний запуск продовжить з місця зупинки. Повторний запуск підтягує лише нові зміни.
rem Використання: scripts\sync.cmd [all|tenders|monitorings|contracts|status]
cd /d "%~dp0.."
set JOB=%1
if "%JOB%"=="" set JOB=all
docker compose up -d
docker compose exec -T backend python -m app.sync %JOB%
echo.
echo Завершено (%JOB%). Можна закрити вікно.
pause
