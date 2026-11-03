@echo off
chcp 65001 >nul
cd /d "%~dp0.."

docker compose up -d db
if not exist data\experiment mkdir data\experiment
docker compose exec -T db sh -c "psql -v ON_ERROR_STOP=1 -U $POSTGRES_USER -d $POSTGRES_DB" < db\analysis\experiment_export.sql > data\experiment\tenders.csv 2> data\experiment\export.err
echo DONE> data\experiment\export.status
