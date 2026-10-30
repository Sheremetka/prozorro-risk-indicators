@echo off
chcp 65001 >nul
rem ANU-14: композитний ризик-скор (після scripts\indicators.cmd)
cd /d "%~dp0.."
docker compose up -d db
docker compose exec -T db sh -c "psql -q -v ON_ERROR_STOP=1 -U $POSTGRES_USER -d $POSTGRES_DB" < db\init\03_analytics.sql
docker compose exec -T db sh -c "psql -v ON_ERROR_STOP=1 -U $POSTGRES_USER -d $POSTGRES_DB" < db\indicators\indicators.sql > data\indicators.log 2>&1
docker compose exec -T db sh -c "psql -v ON_ERROR_STOP=1 -U $POSTGRES_USER -d $POSTGRES_DB" < db\indicators\scores.sql > data\scores.log 2>&1
type data\scores.log
docker compose exec -T db sh -c "psql -U $POSTGRES_USER -d $POSTGRES_DB" < db\analysis\scores_stats.sql > data\scores-stats.txt 2>&1
echo DONE>> data\scores-stats.txt
echo.
echo Готово. Можна закрити вікно.
pause
