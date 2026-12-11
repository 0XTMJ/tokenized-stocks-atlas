#!/usr/bin/env bash
# Copy the server database into a local Postgres for development (default: docker container atlas-pg on 127.0.0.1:55432).
#   docker run -d --name atlas-pg -e POSTGRES_PASSWORD=dev -e POSTGRES_USER=atlas -e POSTGRES_DB=atlas -p 127.0.0.1:55432:5432 postgres:16-alpine
#   scripts/pull_db.sh            then DATABASE_URL=postgresql://atlas:dev@127.0.0.1:55432/atlas
set -euo pipefail
cd "$(dirname "$0")/.."
. ./.deploy.env
LOCAL="${LOCAL_PG_CONTAINER:-atlas-pg}"
ssh -o BatchMode=yes "$SERVER" "cd /opt/tokenized-stocks-atlas/src && sudo -n docker compose -p tokenized-stocks-atlas exec -T postgres pg_dump -U atlas -Fc atlas" > /tmp/atlas.dump.$$
docker exec -i "$LOCAL" pg_restore -U atlas -d atlas --clean --if-exists --no-owner < /tmp/atlas.dump.$$ || true
rm -f /tmp/atlas.dump.$$
echo "restored into $LOCAL"
