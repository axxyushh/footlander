#!/usr/bin/env sh
# Compressed logical backup with a restore check. Run daily from cron or your scheduler:
#   DATABASE_URL=postgresql://… BACKUP_DIR=/backups KEEP_DAYS=14 ops/backup.sh
set -eu
: "${DATABASE_URL:?Set DATABASE_URL}"
dir="${BACKUP_DIR:-./backups}"
mkdir -p "$dir"
file="$dir/footlander-$(date -u +%Y%m%dT%H%M%SZ).dump"
pg_dump --format=custom --no-owner --file="$file.part" "$DATABASE_URL"
# A dump that cannot list its own contents is not a backup.
pg_restore --list "$file.part" > /dev/null
mv "$file.part" "$file"
find "$dir" -name 'footlander-*.dump' -mtime "+${KEEP_DAYS:-14}" -delete
echo "$file"
