@echo off
chcp 65001 >nul
rem Стиснути вже збережені картки raw.tenders (~3x менше місця) і продовжити синхронізацію.
rem Зупиняє бекенд (а з ним і синхронізацію; вона продовжиться з місця зупинки).
cd /d "%~dp0.."
echo [1/4] Зупиняю бекенд і синхронізацію...
docker compose stop backend
echo [2/4] Оновлюю код з GitHub...
git pull --ff-only
echo [3/4] Стискаю raw.tenders (кілька хвилин, вікно не закривайте)...
docker compose exec -T db sh -c "psql -U $POSTGRES_USER -d $POSTGRES_DB" < db\maintenance\slim_raw_tenders.sql > data\slim.log 2>&1
type data\slim.log
echo [4/4] Запускаю бекенд і продовжую синхронізацію...
docker compose up -d
call scripts\sync.cmd all
