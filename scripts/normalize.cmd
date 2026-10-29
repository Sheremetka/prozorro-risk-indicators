@echo off
chcp 65001 >nul
rem ANU-11: нормалізація raw.* → core.* (повна перебудова) і перевірка якості
cd /d "%~dp0.."
docker compose up -d db
echo [1/3] Оновлюю схему core...
docker compose exec -T db sh -c "psql -q -v ON_ERROR_STOP=1 -U $POSTGRES_USER -d $POSTGRES_DB" < db\init\02_core.sql
echo [2/3] Нормалізую дані (кілька хвилин, вікно не закривайте)...
docker compose exec -T db sh -c "psql -v ON_ERROR_STOP=1 -U $POSTGRES_USER -d $POSTGRES_DB" < db\transform\core.sql > data\normalize.log 2>&1
type data\normalize.log
echo [3/3] Перевіряю якість (data\core-stats.txt)...
docker compose exec -T db sh -c "psql -U $POSTGRES_USER -d $POSTGRES_DB" < db\analysis\core_stats.sql > data\core-stats.txt 2>&1
echo DONE>> data\core-stats.txt
echo.
echo Готово. Можна закрити вікно.
pause
