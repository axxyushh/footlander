#!/usr/bin/env bash
# Gets Footlander running on this computer, and can be run again at any time:
#   npm run local            real data (about 5 minutes the first time)
#   npm run local -- --demo  small fictional league instead
#   npm run local -- --check everything except loading data and starting the site
# It stops a stuck dev server for this folder, creates the local database if it is
# missing, applies migrations, loads data into an empty database and starts the site.
# It never drops, resets or overwrites anything.
set -euo pipefail
cd "$(dirname "$0")/.."
root="$(pwd -P)"
say() { printf '\n==> %s\n' "$*"; }
fail() { printf '\nStopped: %s\n' "$*" >&2; exit 1; }

[ -f .env ] || { cp .env.example .env; say "Created .env from .env.example"; }
[ -d node_modules ] || npm install

# 1. A dev server left over from an earlier run.
if [ -f .next/dev/lock ]; then
  pid="$(node -p 'JSON.parse(require("fs").readFileSync(".next/dev/lock","utf8")).pid' 2>/dev/null || true)"
  if [[ "$pid" =~ ^[0-9]+$ ]] && kill -0 "$pid" 2>/dev/null; then
    # Process numbers are reused, so check that it is Next and that it belongs to this folder.
    dir="$(lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p' | head -1 || true)"
    [ -n "$dir" ] || dir="$(readlink "/proc/$pid/cwd" 2>/dev/null || true)"
    if ps -p "$pid" -o command= | grep -qiE 'next|node' && [ "$dir" = "$root" ]; then
      say "Stopping the old dev server (process $pid)"
      kill "$pid" 2>/dev/null || true
      for _ in 1 2 3 4 5; do kill -0 "$pid" 2>/dev/null || break; sleep 1; done
      if kill -0 "$pid" 2>/dev/null; then echo "It did not respond, so it is being forced."; kill -9 "$pid" 2>/dev/null || true; sleep 1; fi
    elif ps -p "$pid" -o command= | grep -qiE 'next|node'; then
      fail "process $pid may be this site's old server, but that could not be confirmed. If it is, run: kill -9 $pid"
    fi
  fi
fi

# 2. The database named in .env.
read_url='require("dotenv").config({quiet:true});const u=new URL(process.env.DATABASE_URL||"postgresql://x");'
field() { node -p "${read_url}$1"; }
host="$(field 'u.hostname')"; port="$(field 'u.port||"5432"')"
role="$(field 'decodeURIComponent(u.username)')"; pass="$(field 'decodeURIComponent(u.password)')"
name="$(field 'decodeURIComponent(u.pathname.slice(1))')"
reachable() { node -e "${read_url}"'const {Client}=require("pg");const c=new Client({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:5000});c.connect().then(()=>c.end()).catch(e=>{console.error("    "+(e.message||e.code));process.exit(1)})'; }

say "Checking database \"$name\" on $host:$port"
if ! reachable; then
  case "$host" in localhost|127.0.0.1|::1) ;; *) fail "the database in .env is not on this computer. Check DATABASE_URL." ;; esac
  psql="$(command -v psql || true)"
  if [ -z "$psql" ]; then
    for p in /Library/PostgreSQL/*/bin/psql /opt/homebrew/opt/postgresql@*/bin/psql /usr/local/opt/postgresql@*/bin/psql /Applications/Postgres.app/Contents/Versions/latest/bin/psql; do
      [ -x "$p" ] && psql="$p"
    done
  fi
  [ -n "$psql" ] || fail "no PostgreSQL tools found. Install PostgreSQL 15 or newer, or Docker and run: docker compose up -d"
  admin="${PGADMIN_USER:-postgres}"
  say "Creating it. If asked for a password, type the one for your PostgreSQL user \"$admin\" (nothing appears as you type)."
  # Only creates what is missing. An existing user or database is left as it is.
  "$psql" -X -h "$host" -p "$port" -U "$admin" -d postgres -v ON_ERROR_STOP=1 -q -v role="$role" -v pass="$pass" -v name="$name" <<'SQL' || fail "PostgreSQL refused. If your administrator is not \"postgres\", run: PGADMIN_USER=its_name npm run local"
SELECT current_setting('server_version_num')::int < 150000 AS old \gset
\if :old
  DO $$ BEGIN RAISE EXCEPTION 'PostgreSQL 15 or newer is needed'; END $$;
\endif
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', :'role', :'pass') WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = :'role') \gexec
SELECT format('CREATE DATABASE %I OWNER %I', :'name', :'role') WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = :'name') \gexec
SQL
  reachable || fail "the user \"$role\" exists with a different password. Put that password in DATABASE_URL in .env."
fi
echo "Database is ready."

say "Applying migrations"
npm run --silent db:migrate

[ "${1:-}" = "--check" ] && { say "All good."; exit 0; }

# 3. Data, only when there is none.
players="$(node -e "${read_url}"'const {Client}=require("pg");const c=new Client({connectionString:process.env.DATABASE_URL});c.connect().then(()=>c.query("SELECT count(*)::int n FROM \"Player\"")).then(r=>{console.log(r.rows[0].n);return c.end()})')"
if [ "$players" = 0 ]; then
  if [ "${1:-}" = "--demo" ]; then
    say "Loading the fictional demo league"; npm run --silent db:seed:demo
  else
    say "Downloading and importing real data (about 5 minutes)"
    npm run --silent ingest -- 11footy fjelstul openfootball
    npm run --silent fantasy:setup
  fi
else
  echo "Found $players players, so nothing is imported."
fi

say "Starting the site. Press Ctrl+C to stop it."
exec npm run dev
