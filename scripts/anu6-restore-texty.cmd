@echo off
chcp 65001 >nul
rem ANU-6: завантажити дамп texty.org.ua, перевірити, відновити в базу texty, зібрати опис схеми
cd /d "%~dp0.."
set OUT=data\dumps
set DUMP=%OUT%\z_dump_latest.sql.gz
del %OUT%\anu6.status 2>nul

echo [1/6] Завантаження дампа (~400 МБ)...
if exist %DUMP% (
  echo     файл уже є, пропускаю
) else (
  rem -k: у z.texty.org.ua прострочений сертифікат; цілісність перевіряємо на кроці 3
  curl.exe -k -L --fail -o %DUMP% https://z.texty.org.ua/data/z_dump_latest.sql.gz
  if errorlevel 1 goto fail
)
for %%A in (%DUMP%) do set SZ=%%~zA
echo     розмір: %SZ% байт
if %SZ% LSS 10000000 (
  echo     файл підозріло малий - схоже, це не дамп
  goto fail
)

echo [2/6] Запуск контейнерів...
docker compose up -d
if errorlevel 1 goto fail

echo [3/6] Перевірка дампа: цілісність архіву і підозрілі команди...
docker compose exec -T db gzip -t /dumps/z_dump_latest.sql.gz
if errorlevel 1 (
  echo     архів пошкоджений або обрізаний
  goto fail
)
docker compose exec -T db sh -c "gunzip -c /dumps/z_dump_latest.sql.gz | grep -nE 'PROGRAM|ALTER SYSTEM|lo_import|lo_export|pg_read_file|pg_read_binary_file|pg_ls_dir|dblink|SUPERUSER|LANGUAGE (c|C|plpython3u|plpythonu|plperlu|plsh)' | head -50" > %OUT%\suspicious.txt
for %%A in (%OUT%\suspicious.txt) do if %%~zA GTR 0 goto suspicious
echo     все чисто

echo [4/6] Створення бази texty...
docker compose exec -T db createdb -U prozorro texty 2>nul || echo     база texty вже існує

echo [5/6] Відновлення дампа (5-20 хв, вікно не закривайте)...
docker compose exec -T db sh -c "gunzip -c /dumps/z_dump_latest.sql.gz | psql -U prozorro -d texty -q" > %OUT%\restore.log 2>&1

echo [6/6] Збір опису схеми...
docker compose exec -T db psql -U prozorro -d texty -c "\dt+ *.*" > %OUT%\texty-tables.txt 2>&1
docker compose exec -T db psql -U prozorro -d texty -c "SELECT table_schema, table_name, column_name, data_type FROM information_schema.columns WHERE table_schema NOT IN ('pg_catalog','information_schema') ORDER BY 1,2,ordinal_position" > %OUT%\texty-columns.txt 2>&1
docker compose exec -T db pg_dump -U prozorro -d texty --schema-only --no-owner --no-privileges > %OUT%\texty-schema.sql 2>&1

echo.
echo ГОТОВО. Можна закрити вікно і написати Claude.
echo DONE> %OUT%\anu6.status
pause
exit /b 0

:suspicious
echo.
echo У дампі знайдено підозрілі рядки (data\dumps\suspicious.txt). Відновлення НЕ запускалось. Напишіть Claude.
echo SUSPICIOUS> %OUT%\anu6.status
pause
exit /b 2

:fail
echo.
echo ПОМИЛКА на кроці вище. Напишіть Claude.
echo FAIL> %OUT%\anu6.status
pause
exit /b 1
