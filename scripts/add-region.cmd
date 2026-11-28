@echo off
chcp 65001 >nul
rem ANU-21: дозавантаження нового регіону (за замовчуванням Львівська область) і повний перерахунок.
rem Вікно можна закрити будь-коли: повторний запуск продовжить синхронізацію з місця зупинки.
rem Використання: scripts\add-region.cmd ["Назва області"]
cd /d "%~dp0.."
set REGION=%~1
if "%REGION%"=="" set REGION=Львівська область

echo [0/5] Оновлюю код з GitHub і запускаю контейнери...
git pull --ff-only
docker compose up -d
if not exist data mkdir data

echo [1/5] Синхронізація: %REGION% (тендери, моніторинги ДАСУ, договори). Це надовго...
docker compose exec -T -e SYNC_WORKERS=16 backend python -m app.sync all --region "%REGION%"
if errorlevel 1 (
  echo.
  echo Синхронізація перервалась. Запустіть цей файл ще раз - він продовжить з місця зупинки.
  pause
  exit /b 1
)

echo [2/5] Нормалізація raw -^> core (кілька хвилин)...
docker compose exec -T db sh -c "psql -q -v ON_ERROR_STOP=1 -U $POSTGRES_USER -d $POSTGRES_DB" < db\init\02_core.sql
docker compose exec -T db sh -c "psql -v ON_ERROR_STOP=1 -U $POSTGRES_USER -d $POSTGRES_DB" < db\transform\core.sql > data\normalize.log 2>&1

echo [3/5] Мітки ДАСУ...
docker compose exec -T db sh -c "psql -q -v ON_ERROR_STOP=1 -U $POSTGRES_USER -d $POSTGRES_DB" < db\init\03_analytics.sql
docker compose exec -T db sh -c "psql -q -v ON_ERROR_STOP=1 -U $POSTGRES_USER -d $POSTGRES_DB" < db\transform\monitorings.sql

echo [4/5] Індикатори і скор...
docker compose exec -T db sh -c "psql -v ON_ERROR_STOP=1 -U $POSTGRES_USER -d $POSTGRES_DB" < db\indicators\indicators.sql > data\indicators.log 2>&1
docker compose exec -T db sh -c "psql -v ON_ERROR_STOP=1 -U $POSTGRES_USER -d $POSTGRES_DB" < db\indicators\scores.sql > data\scores.log 2>&1

echo [5/5] Підсумок (data\region-summary.txt)...
docker compose exec -T db sh -c "psql -U $POSTGRES_USER -d $POSTGRES_DB" < db\analysis\regions_stats.sql > data\region-summary.txt 2>&1
docker compose exec -T backend python -m app.sync status >> data\region-summary.txt 2>&1
echo DONE>> data\region-summary.txt
type data\region-summary.txt
echo.
echo Готово. Можна закрити вікно.
pause
