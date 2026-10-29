@echo off
chcp 65001 >nul
rem ANU-10: моніторинги ДАСУ raw → core.monitorings, вигляд analytics.tender_labels, статистика міток
cd /d "%~dp0.."
docker compose up -d db
echo [1/3] Оновлюю схему analytics...
docker compose exec -T db sh -c "psql -q -v ON_ERROR_STOP=1 -U $POSTGRES_USER -d $POSTGRES_DB" < db\init\03_analytics.sql
echo [2/3] Переношу моніторинги в core.monitorings...
docker compose exec -T db sh -c "psql -q -v ON_ERROR_STOP=1 -U $POSTGRES_USER -d $POSTGRES_DB" < db\transform\monitorings.sql
echo [3/3] Рахую статистику міток (data\labels-stats.txt)...
docker compose exec -T db sh -c "psql -U $POSTGRES_USER -d $POSTGRES_DB" < db\analysis\labels_stats.sql > data\labels-stats.txt 2>&1
type data\labels-stats.txt
echo DONE>> data\labels-stats.txt
