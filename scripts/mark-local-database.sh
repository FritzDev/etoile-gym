#!/bin/sh
# Marks the local database as one the development seed may write to
# (src/lib/seed/seed.ts). Run by `pnpm db:up`. `docker compose exec` only reaches the
# container of this Compose project, so a hosted database cannot be marked here.
set -eu

# Through standard input: psql only fills in :"DBNAME" there, not with --command.
echo "COMMENT ON DATABASE :\"DBNAME\" IS 'etoile-gym:local-development';" |
  docker compose exec -T postgres sh -c \
    'psql --quiet --set ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB"'
