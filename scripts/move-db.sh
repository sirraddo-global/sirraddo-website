#!/usr/bin/env bash
# 🗄️ Moves the website's database from Neon onto this server (VPS), one step at a time:
#   bash scripts/move-db.sh install   → installs PostgreSQL 18 here, small-server settings, an empty "sirraddo" database
#   bash scripts/move-db.sh copy      → pauses the site, copies everything from Neon, checks every table, switches over
#   bash scripts/move-db.sh restore   → (when Neon can't be reached) fills this server's database from the newest daily
#                                       backup on this server and switches over; changes since that backup are lost
#   bash scripts/move-db.sh status    → where the database is now, and its tables
#   bash scripts/move-db.sh back      → points the site at Neon again (only if something is wrong)
# Neon stays untouched: it becomes BACKUP_DATABASE_URL, and the daily run copies this server's database there.
# Passwords and addresses are never printed.
set -uo pipefail
APP="$(cd "$(dirname "$0")/.." && pwd)"
ENVF="$APP/.env"
STATE=/root/.sirraddo-db
PM2_NAME=sirraddo-website
DUMP=/root/sirraddo-neon-$(date +%Y%m%d-%H%M).dump

say() { printf '%s\n' "$*"; }
die() { printf '❌ %s\n' "$*"; exit 1; }
[ "$(id -u)" = 0 ] || die "Run as root."
[ -f "$ENVF" ] || die "No .env at $ENVF"

# Read / write one setting in .env (quotes handled; the value is never shown).
envget() { node -e '
  const fs=require("fs"); const k=process.argv[1];
  for (const l of fs.readFileSync(process.argv[2],"utf8").split(/\r?\n/)) { const m=l.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*)$/); if (m && m[1]===k) { let v=m[2].trim(); if (/^(["\x27]).*\1$/.test(v)) v=v.slice(1,-1); process.stdout.write(v); } }' "$1" "$ENVF"; }
envset() { node -e '
  const fs=require("fs"); const [k,f]=[process.argv[1],process.argv[2]]; const v=process.env.NEWVAL;
  const lines=fs.readFileSync(f,"utf8").split(/\r?\n/); let done=false;
  const out=lines.map(l=>{ const m=l.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=/); if (m && m[1]===k) { if (done) return null; done=true; return k+"="+v; } return l; }).filter(l=>l!==null);
  if (!done) { if (out.length && out[out.length-1]==="") out.pop(); out.push(k+"="+v, ""); }
  fs.writeFileSync(f+".tmp", out.join("\n"), {mode:0o600}); fs.renameSync(f+".tmp", f);' "$1" "$ENVF"; }
host() { printf '%s' "$1" | sed -E 's#^[a-z]+://[^@]*@([^/:?]+).*#\1#'; }
isneon() { case "$1" in *neon.tech*) return 0;; *) return 1;; esac; }
direct() { printf '%s' "$1" | sed -E 's#-pooler\.#.#'; }
tables() { psql -X -Atq "$1" -c "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY 1"; }
count() { psql -X -Atq "$1" -c "SELECT count(*) FROM \"$2\""; }

cmd_install() {
  if ! [ -x /usr/lib/postgresql/18/bin/postgres ]; then
    say "📦 Installing PostgreSQL 18 (official PostgreSQL packages; nothing else is upgraded)…"
    # The official PostgreSQL package list (apt.postgresql.org), added by hand so any error shows.
    local codename; codename=$(. /etc/os-release && echo "${VERSION_CODENAME:-noble}")
    # If the server already has this list (set up earlier, e.g. for another app), use it as it is: adding a second
    # copy with a different key file makes apt refuse to read any list.
    if [ -n "$(find /etc/apt/sources.list /etc/apt/sources.list.d -maxdepth 1 -type f ! -name pgdg.list 2>/dev/null | xargs -r grep -ls "apt.postgresql.org")" ]; then
      rm -f /etc/apt/sources.list.d/pgdg.list; say "✅ The PostgreSQL package list is already on this server"
    else
      install -d /usr/share/postgresql-common/pgdg
      curl -fsSL -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc https://www.postgresql.org/media/keys/ACCC4CF8.asc || die "Couldn't download the PostgreSQL signing key"
      echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt ${codename}-pgdg main" > /etc/apt/sources.list.d/pgdg.list
    fi
    say "🔄 Reading the package lists (this is not an upgrade)…"
    apt-get update -q 2>&1 | grep -E "^(E|W):" | grep -v "^W: .*(changed its|is configured multiple)" || true
    # The package list is sorted out first (above), so apt can read its lists before anything is installed.
    dpkg -s postgresql-common >/dev/null 2>&1 || DEBIAN_FRONTEND=noninteractive apt-get install -y -q postgresql-common >/dev/null || die "Couldn't install postgresql-common"
    apt-cache show postgresql-18 >/dev/null 2>&1 || die "PostgreSQL 18 isn't in the package list (see the E: lines above)"
    DEBIAN_FRONTEND=noninteractive apt-get install -y -q postgresql-18 2>&1 | grep -E "^(E|W):" ; [ -x /usr/lib/postgresql/18/bin/postgres ] || die "Couldn't install postgresql-18"
  else say "✅ PostgreSQL 18 already installed"; fi
  systemctl enable --now postgresql >/dev/null 2>&1
  # Small-server settings: little memory, local connections only (the default).
  sudo -u postgres psql -X -q -c "ALTER SYSTEM SET shared_buffers='64MB'" -c "ALTER SYSTEM SET max_connections=30" \
    -c "ALTER SYSTEM SET work_mem='2MB'" -c "ALTER SYSTEM SET maintenance_work_mem='32MB'" -c "ALTER SYSTEM SET effective_cache_size='256MB'" >/dev/null || die "Couldn't apply settings"
  systemctl restart postgresql; sleep 2
  local pw
  if [ -f "$STATE" ]; then pw=$(sed -n 's/^PW=//p' "$STATE"); else pw=$(openssl rand -hex 24); fi
  sudo -u postgres psql -X -q -tc "SELECT 1 FROM pg_roles WHERE rolname='sirraddo'" | grep -q 1 \
    && sudo -u postgres psql -X -q -c "ALTER ROLE sirraddo WITH LOGIN PASSWORD '$pw'" >/dev/null \
    || sudo -u postgres psql -X -q -c "CREATE ROLE sirraddo WITH LOGIN PASSWORD '$pw'" >/dev/null
  sudo -u postgres psql -X -q -tc "SELECT 1 FROM pg_database WHERE datname='sirraddo'" | grep -q 1 \
    || sudo -u postgres createdb -O sirraddo sirraddo
  umask 077; printf 'PW=%s\nURL=postgresql://sirraddo:%s@127.0.0.1:5432/sirraddo\n' "$pw" "$pw" > "$STATE"
  psql -X -Atq "$(sed -n 's/^URL=//p' "$STATE")" -c "SELECT 1" >/dev/null || die "The new database doesn't answer"
  local mem; mem=$(ps -C postgres -o rss= | awk '{s+=$1} END {printf "%.0f", s/1024}')
  say "✅ Database ready on this server (version $(psql -X -Atq "$(sed -n 's/^URL=//p' "$STATE")" -c 'SHOW server_version')), using about ${mem} MB of memory."
  say "Next: bash scripts/move-db.sh copy"
}

cmd_copy() {
  [ -f "$STATE" ] || die "Run: bash scripts/move-db.sh install  first"
  local LOCAL NEON SRC; LOCAL=$(sed -n 's/^URL=//p' "$STATE"); NEON=$(envget DATABASE_URL)
  [ -n "$NEON" ] || die "DATABASE_URL is empty in .env"
  if ! isneon "$NEON"; then die "The site already uses $(host "$NEON") (not Neon). Nothing to copy. Check: bash scripts/move-db.sh status"; fi
  SRC=$(direct "$NEON")
  say "🔌 Checking Neon answers…"
  # The direct address first; if that's refused, Neon's pooled address (the one the site uses).
  if ! psql -X -Atq "$SRC" -c "SELECT 1" >/dev/null 2>/tmp/move-db.err; then
    say "   direct address: $(tail -1 /tmp/move-db.err | sed -E 's#postgres(ql)?://[^ ]+#(address)#g')"
    if psql -X -Atq "$NEON" -c "SELECT 1" >/dev/null 2>/tmp/move-db.err; then SRC="$NEON"; say "   ✅ the pooled address answers: using it"
    else die "Neon refused: $(tail -1 /tmp/move-db.err | sed -E 's#postgres(ql)?://[^ ]+#(address)#g'). The site is unchanged."; fi
  fi
  [ -d "$APP/node_modules/pg" ] || (cd "$APP" && npm install --omit=dev --no-audit --no-fund >/dev/null 2>&1) || die "Couldn't install the site's packages"
  say "⏸️  Pausing the site so nothing changes during the copy…"
  pm2 stop "$PM2_NAME" >/dev/null 2>&1
  restart_neon() { pm2 start "$PM2_NAME" >/dev/null 2>&1; say "▶️  Site running again on Neon (unchanged)."; }
  say "⬇️  Copying from Neon…"
  pg_dump -Fc --no-owner --no-acl --schema=public -f "$DUMP" "$SRC" 2>/tmp/move-db.err || { restart_neon; die "Copy from Neon failed: $(tail -1 /tmp/move-db.err | sed -E 's#postgres(ql)?://[^ ]+#(address)#g')"; }
  chmod 600 "$DUMP"
  say "⬆️  Putting it into this server's database…"
  psql -X -q "$LOCAL" -c "DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;" >/dev/null 2>&1 || { restart_neon; die "Couldn't empty the local database"; }
  pg_restore --no-owner --no-acl -d "$LOCAL" "$DUMP" 2>/tmp/move-db.err
  grep -v 'schema "public" already exists' /tmp/move-db.err | grep -q 'ERROR' && say "⚠️  Notes while restoring (checking tables next): $(grep ERROR /tmp/move-db.err | grep -v 'already exists' | head -2 | sed -E 's#postgres(ql)?://[^ ]+#(address)#g')"
  say "🔎 Checking every table…"
  local bad=0 n=0 t a b
  for t in $(tables "$SRC"); do
    a=$(count "$SRC" "$t"); b=$(count "$LOCAL" "$t" 2>/dev/null || echo "missing"); n=$((n+1))
    if [ "$a" != "$b" ]; then say "   ❌ $t: Neon $a, here $b"; bad=1; fi
  done
  [ "$n" -gt 0 ] || { restart_neon; die "No tables found at Neon"; }
  [ "$bad" = 0 ] || { restart_neon; die "Some tables don't match. Nothing switched."; }
  say "   ✅ All $n tables match."
  NEWVAL="$NEON" envset BACKUP_DATABASE_URL
  NEWVAL="$LOCAL" envset DATABASE_URL
  say "🔀 Switching the site to this server's database…"
  pm2 restart "$PM2_NAME" --update-env >/dev/null 2>&1 || pm2 start "$PM2_NAME" >/dev/null 2>&1
  sleep 6
  local port code; port=$(envget PORT); code=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${port:-4104}/" || true)
  say "✅ Done. Database: this server · site answers: $code · Neon kept as the daily backup copy."
  say "   Extra copy of the Neon data: $DUMP"
  say "   If anything looks wrong: bash scripts/move-db.sh back"
}

cmd_restore() {
  [ -f "$STATE" ] || die "Run: bash scripts/move-db.sh install  first"
  local LOCAL NEON DIR FILE; LOCAL=$(sed -n 's/^URL=//p' "$STATE"); NEON=$(envget DATABASE_URL)
  # Already switched (e.g. running the restore again): Neon's address is the saved backup one; anything saved since
  # the switch is replaced by the backup.
  if ! isneon "$NEON"; then
    [ "$NEON" = "$LOCAL" ] && isneon "$(envget BACKUP_DATABASE_URL)" || die "The site uses $(host "$NEON"). Check: bash scripts/move-db.sh status"
    NEON=$(envget BACKUP_DATABASE_URL); say "↻ Running the restore again (anything saved since the switch is replaced)"
  fi
  DIR=$(envget BACKUP_DIR); if [ -z "$DIR" ]; then local F; F=$(envget FILES_DIR); [ -n "$F" ] && DIR="$(dirname "${F%/}")/backups"; fi
  [ -n "$DIR" ] && [ -d "$DIR" ] || die "Couldn't find the backups folder (BACKUP_DIR / FILES_DIR in .env)"
  FILE=$(ls -1t "$DIR"/db-*.json.gz 2>/dev/null | head -1)
  [ -n "$FILE" ] || die "No database backups in $DIR"
  say "📦 Newest backup: $(basename "$FILE") (made $(date -r "$FILE" '+%d %b %Y %H:%M'))"
  [ -d "$APP/node_modules/pg" ] || (cd "$APP" && npm install --omit=dev --no-audit --no-fund >/dev/null 2>&1) || die "Couldn't install the site's packages"
  say "⏸️  Pausing the site…"
  pm2 stop "$PM2_NAME" >/dev/null 2>&1
  psql -X -q "$LOCAL" -c "DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;" >/dev/null 2>&1 || { pm2 start "$PM2_NAME" >/dev/null 2>&1; die "Couldn't empty the local database"; }
  say "⬆️  Putting the backup into this server's database…"
  if ! (cd "$APP" && DATABASE_URL="$LOCAL" node --env-file=.env scripts/restore-backup.mjs "$FILE") 2>/tmp/move-db.err | sed 's/^/   /'; then :; fi
  local n; n=$(psql -X -Atq "$LOCAL" -c "SELECT count(*) FROM customer_requests" 2>/dev/null || echo 0)
  if [ "${n:-0}" -lt 1 ]; then pm2 start "$PM2_NAME" >/dev/null 2>&1; die "The restore put back no orders ($(tail -1 /tmp/move-db.err | sed -E 's#postgres(ql)?://[^ ]+#(address)#g')). Nothing switched."; fi
  NEWVAL="$NEON" envset BACKUP_DATABASE_URL
  NEWVAL="$LOCAL" envset DATABASE_URL
  say "🔀 Switching the site to this server's database…"
  pm2 restart "$PM2_NAME" --update-env >/dev/null 2>&1 || pm2 start "$PM2_NAME" >/dev/null 2>&1
  sleep 6
  local port code; port=$(envget PORT); code=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${port:-4104}/" || true)
  say "✅ Done. Database: this server ($n orders and requests) · site answers: $code"
  say "   Staff and store logins need a new temporary password (Admin → Settings). Your admin login works as before."
}

cmd_status() {
  local U; U=$(envget DATABASE_URL)
  if isneon "$U"; then say "🗄️ Database: Neon ($(host "$U"))"; else say "🗄️ Database: this server ($(host "$U"))"; fi
  [ -n "$(envget BACKUP_DATABASE_URL)" ] && say "🛟 Daily copy to: $(host "$(envget BACKUP_DATABASE_URL)")"
  if ! isneon "$U" && [ -n "$U" ]; then
    say "Size: $(psql -X -Atq "$U" -c "SELECT pg_size_pretty(pg_database_size(current_database()))") · memory: $(ps -C postgres -o rss= | awk '{s+=$1} END {printf "%.0f MB", s/1024}')"
    for t in $(tables "$U"); do say "   $t: $(count "$U" "$t")"; done
  fi
}

cmd_back() {
  local B; B=$(envget BACKUP_DATABASE_URL)
  [ -n "$B" ] || die "No Neon address saved (BACKUP_DATABASE_URL)."
  isneon "$(envget DATABASE_URL)" && die "The site already uses Neon."
  say "⚠️  Anything saved since the switch is only on this server, not at Neon."
  NEWVAL="$B" envset DATABASE_URL
  pm2 restart "$PM2_NAME" --update-env >/dev/null 2>&1
  say "↩️  Site points at Neon again. This server's database is kept as it is."
}

case "${1:-}" in
  install) cmd_install ;; copy) cmd_copy ;; restore) cmd_restore ;; status) cmd_status ;; back) cmd_back ;;
  *) say "Usage: bash scripts/move-db.sh install | copy | restore | status | back" ;;
esac
