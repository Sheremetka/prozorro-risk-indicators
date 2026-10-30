#!/usr/bin/env bash
# Юніт-тести індикаторів: чиста БД → фікстури → нормалізація → індикатори → перевірки.
# Використання: PSQL="psql -h ... -U ..." db/tests/run_indicator_tests.sh [dbname]
set -euo pipefail
cd "$(dirname "$0")/../.."
DB=${1:-indicators_test}
PSQL=${PSQL:-psql}
$PSQL -q -c "DROP DATABASE IF EXISTS $DB" -c "CREATE DATABASE $DB"
for f in db/init/*.sql; do $PSQL -q -d "$DB" -f "$f" >/dev/null; done
python3 db/tests/indicators_fixtures.py | $PSQL -q -v ON_ERROR_STOP=1 -d "$DB" >/dev/null
$PSQL -q -v ON_ERROR_STOP=1 -d "$DB" -f db/transform/core.sql >/dev/null
$PSQL -v ON_ERROR_STOP=1 -d "$DB" -f db/indicators/indicators.sql | grep -v '^Time:'
$PSQL -v ON_ERROR_STOP=1 -d "$DB" -f db/tests/indicators_expected.sql
$PSQL -v ON_ERROR_STOP=1 -d "$DB" -f db/indicators/scores.sql | grep -v '^Time:'
$PSQL -v ON_ERROR_STOP=1 -d "$DB" -f db/tests/scores_expected.sql
