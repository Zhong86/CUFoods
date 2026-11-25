#!/usr/bin/env bash
# Applies all migrations + seed to a throwaway Postgres (Docker) and runs the checks
# in supabase/tests/smoke.sql. Nothing touches your Supabase project.
#   usage: scripts/test-db.sh
set -euo pipefail
cd "$(dirname "$0")/.."

NAME=cufoods-db-test
IMAGE=${PG_IMAGE:-postgres:17-alpine}

docker rm -f "$NAME" >/dev/null 2>&1 || true
docker run -d --name "$NAME" -e POSTGRES_PASSWORD=test "$IMAGE" >/dev/null
trap 'docker rm -f "$NAME" >/dev/null 2>&1' EXIT

# wait for the final server: during first-time init a temporary server answers on the
# unix socket only, then restarts, so require a TCP connection
for _ in $(seq 1 60); do
  docker exec "$NAME" psql -h 127.0.0.1 -U postgres -c 'select 1' >/dev/null 2>&1 && break
  sleep 1
done

# run FILE [psql flags]: apply a SQL file, stop the script if it errors
run() {
  local file=$1 out
  shift
  echo "== $file"
  if ! out=$(docker exec -i "$NAME" psql -U postgres -X -q -v ON_ERROR_STOP=1 "$@" <"$file" 2>&1); then
    echo "$out"
    echo "FAILED: $file"
    exit 1
  fi
  # the stub publication warns that this test server isn't set up for replication
  echo "$out" | grep -v -E 'wal_level|before creating subscriptions' || true
}

run supabase/tests/stubs.sql -1
# each migration in one transaction, like the Supabase SQL Editor
for f in supabase/migrations/*.sql; do run "$f" -1; done
run supabase/seed.sql
# run the seed twice: it must be safe to re-run
run supabase/seed.sql

echo "== supabase/tests/smoke.sql"
docker exec -i "$NAME" psql -U postgres -X -q <supabase/tests/smoke.sql
