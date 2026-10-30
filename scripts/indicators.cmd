@echo off
chcp 65001 >nul
rem ANU-13: розрахунок ризик-індикаторів (після нормалізації) і статистика спрацювань
cd /d "%~dp0.."
docker compose up -d db
echo [1/3] Оновлюю схему analytics...
docker compose exec -T db sh -c "psql -q -v ON_ERROR_STOP=1 -U $POSTGRES_USER -d $POSTGRES_DB" < db\init\03_analytics.sql
echo [2/3] Рахую індикатори (кілька хвилин)...
docker compose exec -T db sh -c "psql -v ON_ERROR_STOP=1 -U $POSTGRES_USER -d $POSTGRES_DB" < db\indicators\indicators.sql > data\indicators.log 2>&1
type data\indicators.log
echo [3/3] Статистика (data\indicators-stats.txt)...
docker compose exec -T db sh -c "psql -U $POSTGRES_USER -d $POSTGRES_DB" < db\analysis\indicators_stats.sql > data\indicators-stats.txt 2>&1
echo DONE>> data\indicators-stats.txt
echo.
echo Готово. Можна закрити вікно.
pause
