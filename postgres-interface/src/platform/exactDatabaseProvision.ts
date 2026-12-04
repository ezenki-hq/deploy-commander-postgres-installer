// Exact-name role provisioning is kept separate from the legacy plan builders.

const readiness = String.raw`log() {
  printf '%s\n' "$1"
}
fail() {
  printf '%s\n' "POSTGRES_MANAGER_ERROR: $1" >&2
  exit "$2"
}
if [ -z "$PGCONNECT_TIMEOUT" ]; then PGCONNECT_TIMEOUT=5; fi
export PGCONNECT_TIMEOUT
trap 'status=$?; if [ "$status" -eq 0 ]; then log "POSTGRES_MANAGER: postgres-admin completed"; else printf "%s\\n" "POSTGRES_MANAGER_ERROR: postgres-admin failed (exit $status)" >&2; fi' EXIT
log "POSTGRES_MANAGER: postgres-admin started"
log "POSTGRES_MANAGER: waiting for PostgreSQL"
attempt=1
while ! pg_isready -q; do
  if [ "$attempt" -ge 60 ]; then
    echo "POSTGRES_MANAGER_ERROR: postgres-unavailable" >&2
    exit 47
  fi
  attempt=$((attempt + 1))
  sleep 2
done
log "POSTGRES_MANAGER: PostgreSQL ready"`;

export const EXACT_DATABASE_PROVISION_SCRIPT = String.raw`${readiness}
log "POSTGRES_MANAGER: reserving requested PostgreSQL login"
reservation_status=0
reservation_output=$(psql -X --quiet --set=ON_ERROR_STOP=1 2>/dev/null <<'SQL'
\getenv target_username TARGET_USERNAME
\getenv claim_key CLAIM_KEY
\getenv reservation RESERVATION
SELECT pg_advisory_lock(hashtextextended('dc-postgres-exact-claim-v1:' || :'claim_key', 0));
SELECT pg_advisory_lock(hashtextextended('dc-postgres-exact-role-v1:' || :'target_username', 0));
BEGIN;
SELECT EXISTS (
  SELECT 1 FROM pg_authid
  WHERE shobj_description(oid, 'pg_authid') LIKE 'dc-exact-v1:' || :'claim_key' || ':%'
    AND rolname <> :'target_username'
) AS claim_conflict,
EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'target_username') AS role_exists \gset
\if :claim_conflict
ROLLBACK;
\echo ROLE_COLLISION
\quit
\endif
\if :role_exists
SELECT (NOT rolcanlogin AND shobj_description(oid, 'pg_authid') = 'dc-exact-v1:' || :'claim_key' || ':' || :'reservation') AS resumable
FROM pg_authid WHERE rolname = :'target_username' \gset
\if :resumable
\else
ROLLBACK;
\echo ROLE_COLLISION
\quit
\endif
\else
SELECT format('CREATE ROLE %I NOLOGIN', :'target_username') \gexec
SELECT format('COMMENT ON ROLE %I IS %L', :'target_username', 'dc-exact-v1:' || :'claim_key' || ':' || :'reservation') \gexec
\endif
COMMIT;
SQL
) || reservation_status=$?
if [ "$reservation_status" -eq 48 ] || printf '%s' "$reservation_output" | grep -q 'ROLE_COLLISION'; then
  echo "POSTGRES_MANAGER_ERROR: role-collision" >&2
  exit 48
fi
if [ "$reservation_status" -ne 0 ]; then
  role_now_exists=$(psql -X --quiet --tuples-only --no-align --set=ON_ERROR_STOP=1 2>/dev/null <<'SQL'
\getenv target_username TARGET_USERNAME
SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'target_username');
SQL
  ) || role_now_exists=""
  if [ "$role_now_exists" = "t" ]; then
    echo "POSTGRES_MANAGER_ERROR: role-collision" >&2
    exit 48
  fi
  fail "postgres-role-reservation-failed" 41
fi
log "POSTGRES_MANAGER: checking database ownership"
database_status_code=0
database_status=$(psql -X --quiet --set=ON_ERROR_STOP=1 2>/dev/null <<'SQL'
\getenv target_database TARGET_DATABASE
\getenv database_owner DATABASE_OWNER
SELECT pg_advisory_lock(hashtextextended('dc-postgres-database-v1:' || :'target_database', 0));
SELECT format('CREATE ROLE %I NOLOGIN', :'database_owner')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'database_owner') \gexec
SELECT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'target_database') AS database_exists \gset
\if :database_exists
SELECT (pg_get_userbyid(datdba) = :'database_owner') AS database_owned
FROM pg_database WHERE datname = :'target_database' \gset
\if :database_owned
\else
\echo DATABASE_COLLISION
\quit
\endif
\else
SELECT format('CREATE DATABASE %I OWNER %I', :'target_database', :'database_owner') \gexec
\endif
SQL
) || database_status_code=$?
if [ "$database_status_code" -eq 45 ] || printf '%s' "$database_status" | grep -q 'DATABASE_COLLISION'; then
  echo "POSTGRES_MANAGER_ERROR: database-collision" >&2
  exit 45
fi
if [ "$database_status_code" -ne 0 ]; then
  database_owner_now=$(psql -X --quiet --tuples-only --no-align --set=ON_ERROR_STOP=1 2>/dev/null <<'SQL'
\getenv target_database TARGET_DATABASE
SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname = :'target_database';
SQL
  ) || database_owner_now=""
  if [ -n "$database_owner_now" ] && [ "$database_owner_now" != "$DATABASE_OWNER" ]; then
    echo "POSTGRES_MANAGER_ERROR: database-collision" >&2
    exit 45
  fi
  fail "postgres-database-create-failed" 42
fi
log "POSTGRES_MANAGER: granting database access"
PGDATABASE="$TARGET_DATABASE" psql -X --quiet --set=ON_ERROR_STOP=1 >/dev/null 2>&1 <<'SQL' || fail "postgres-grants-failed" 43
\getenv target_database TARGET_DATABASE
\getenv target_username TARGET_USERNAME
SELECT pg_advisory_lock(hashtextextended('dc-postgres-database-v1:' || :'target_database', 0));
SELECT format('GRANT CONNECT, TEMPORARY ON DATABASE %I TO %I', :'target_database', :'target_username')
\gexec
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
SELECT format('GRANT USAGE, CREATE ON SCHEMA public TO %I', :'target_username')
\gexec
SQL
log "POSTGRES_MANAGER: finalizing requested PostgreSQL login"
finalization_status=0
finalization_output=$(psql -X --quiet --set=ON_ERROR_STOP=1 2>/dev/null <<'SQL'
\getenv target_username TARGET_USERNAME
\getenv target_password TARGET_PASSWORD
\getenv claim_key CLAIM_KEY
\getenv reservation RESERVATION
SELECT pg_advisory_lock(hashtextextended('dc-postgres-exact-claim-v1:' || :'claim_key', 0));
SELECT pg_advisory_lock(hashtextextended('dc-postgres-exact-role-v1:' || :'target_username', 0));
SELECT (NOT rolcanlogin AND shobj_description(oid, 'pg_authid') = 'dc-exact-v1:' || :'claim_key' || ':' || :'reservation') AS resumable
FROM pg_authid WHERE rolname = :'target_username' \gset
\if :resumable
SELECT format('ALTER ROLE %I WITH LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS', :'target_username', :'target_password')
\gexec
\else
\echo ROLE_COLLISION
\quit
\endif
SQL
 ) || finalization_status=$?
if [ "$finalization_status" -ne 0 ]; then fail "postgres-role-finalization-failed" 41; fi
if printf '%s' "$finalization_output" | grep -q 'ROLE_COLLISION'; then
  echo "POSTGRES_MANAGER_ERROR: role-collision" >&2
  exit 48
fi
exit 0`;
