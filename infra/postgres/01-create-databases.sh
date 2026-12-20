#!/bin/sh
# Runs once, on the first start of an empty PostgreSQL volume (docker-entrypoint-initdb.d).
# One database and one login role per service; each role owns only its own database and no role
# but the owner (and the superuser) may connect to it.
set -eu

: "${AUTH_DB_PASSWORD:?AUTH_DB_PASSWORD is required}"
: "${DETECTION_DB_PASSWORD:?DETECTION_DB_PASSWORD is required}"
AUTH_DB_USER="${AUTH_DB_USER:-auth_user}"
DETECTION_DB_USER="${DETECTION_DB_USER:-detection_user}"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
    --set=auth_user="$AUTH_DB_USER" --set=auth_pw="$AUTH_DB_PASSWORD" \
    --set=det_user="$DETECTION_DB_USER" --set=det_pw="$DETECTION_DB_PASSWORD" <<'SQL'
CREATE ROLE :"auth_user" LOGIN PASSWORD :'auth_pw';
CREATE DATABASE auth_db OWNER :"auth_user";
REVOKE ALL ON DATABASE auth_db FROM PUBLIC;
GRANT CONNECT ON DATABASE auth_db TO :"auth_user";

CREATE ROLE :"det_user" LOGIN PASSWORD :'det_pw';
CREATE DATABASE detection_db OWNER :"det_user";
REVOKE ALL ON DATABASE detection_db FROM PUBLIC;
GRANT CONNECT ON DATABASE detection_db TO :"det_user";

-- Nobody but the owner creates objects in the public schemas.
\connect auth_db
REVOKE ALL ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO :"auth_user";
\connect detection_db
REVOKE ALL ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO :"det_user";
SQL

echo "myoscope: created auth_db/${AUTH_DB_USER} and detection_db/${DETECTION_DB_USER}"
