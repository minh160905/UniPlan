#!/bin/sh
set -eu
# A separate application owner, with no cluster administration privileges.
psql --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --set=app_password="$APP_DB_PASSWORD" <<'SQL'
CREATE ROLE uniplan_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD :'app_password';
ALTER DATABASE uniplan OWNER TO uniplan_app;
GRANT USAGE, CREATE ON SCHEMA public TO uniplan_app;
SQL
