@echo off
chcp 65001 >nul
rem Застосувати всі SQL з db/init до наявної бази (файли ідемпотентні, можна запускати повторно)
cd /d "%~dp0.."
docker compose up -d
docker compose exec -T db sh -c "for f in /docker-entrypoint-initdb.d/*.sql; do echo $f; psql -v ON_ERROR_STOP=1 -q -U $POSTGRES_USER -d $POSTGRES_DB -f $f 2>&1 | grep -v NOTICE; done"
echo.
echo Таблиці в базі:
docker compose exec -T db sh -c "psql -U $POSTGRES_USER -d $POSTGRES_DB -c '\dt raw.*' -c '\dt core.*' -c '\dt analytics.*'"
docker compose exec -T db sh -c "psql -U $POSTGRES_USER -d $POSTGRES_DB -tAc \"select count(*) from information_schema.tables where table_schema in ('raw','core','analytics')\"" > data\migrate.result 2>&1
echo.
echo ГОТОВО. Можна закрити вікно.
pause
