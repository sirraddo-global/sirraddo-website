#!/usr/bin/env bash
# 🗄️ Moves another app's database (e.g. StoreWatch) from Neon onto this server, with backups. Exact copy only.
#   bash scripts/move-app-db.sh storewatch install   → its own empty database and user here
#   bash scripts/move-app-db.sh storewatch copy      → pauses the app, copies everything from Neon, checks every table, switches
#   bash scripts/move-app-db.sh storewatch status    → where its database is, tables, last backups
#   bash scripts/move-app-db.sh storewatch back      → points the app at Neon again
#   bash scripts/move-app-db.sh sirraddo-website schedule → only turns on the hourly + twice-daily backups (for an app
#                                                   already on this server's database, e.g. the website)
# Installed by "copy" (run automatically): hourly copy on this server (24 hourly + 14 daily), and a copy into Neon twice a day.
# The app must live in /opt/apps/<name> with its settings in .env (or in its vps-app.sh subfolder), and run in PM2 as <name>.
# Passwords and addresses are never printed.
set -uo pipefail
NAME="${1:-}"; CMD="${2:-}"
[[ "$NAME" =~ ^[a-z][a-z0-9-]{1,30}$ ]] || { echo "Usage: bash scripts/move-app-db.sh <app> install|copy|status|back"; exit 1; }
DB=$(printf '%s' "$NAME" | tr '-' '_')
APP=/opt/apps/$NAME
ENVF=$APP/.env
# An app added with a subfolder (vps-app.sh add … SUBFOLDER, e.g. Oreh's "server") keeps its settings there.
if [ ! -f "$ENVF" ] && [ -f "$APP/.vps-app" ]; then SUB=$(sed -n 's/^SUB=//p' "$APP/.vps-app"); [ -n "$SUB" ] && ENVF=$APP/$SUB/.env; fi
STATE=/root/.$NAME-db
PM2_NAME=$NAME
BK=/var/backups/$NAME
LOG=/var/log/$NAME-db.log
CRON=/etc/cron.d/$NAME-db
SELF="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"

say() { printf '%s\n' "$*"; }
die() { printf '❌ %s\n' "$*"; exit 1; }
[ "$(id -u)" = 0 ] || die "Run as root."
[ -f "$ENVF" ] || die "No .env at $ENVF"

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
hide() { sed -E 's#postgres(ql)?://[^ ]+#(address)#g'; }
local_url() { sed -n 's/^URL=//p' "$STATE"; }
tables() { psql -X -Atq "$1" -c "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY 1"; }
count() { psql -X -Atq "$1" -c "SELECT count(*) FROM \"$2\""; }

cmd_install() {
  [ -x /usr/lib/postgresql/18/bin/postgres ] || die "PostgreSQL isn't installed yet (bash scripts/move-db.sh install)"
  systemctl is-active --quiet postgresql || systemctl start postgresql
  local pw; if [ -f "$STATE" ]; then pw=$(sed -n 's/^PW=//p' "$STATE"); else pw=$(openssl rand -hex 24); fi
  sudo -u postgres psql -X -q -tc "SELECT 1 FROM pg_roles WHERE rolname='$DB'" | grep -q 1 \
    && sudo -u postgres psql -X -q -c "ALTER ROLE \"$DB\" WITH LOGIN PASSWORD '$pw'" >/dev/null \
    || sudo -u postgres psql -X -q -c "CREATE ROLE \"$DB\" WITH LOGIN PASSWORD '$pw'" >/dev/null
  sudo -u postgres psql -X -q -tc "SELECT 1 FROM pg_database WHERE datname='$DB'" | grep -q 1 || sudo -u postgres createdb -O "$DB" "$DB"
  sudo -u postgres psql -X -q -c "REVOKE ALL ON DATABASE \"$DB\" FROM PUBLIC" >/dev/null
  umask 077; printf 'PW=%s\nURL=postgresql://%s:%s@127.0.0.1:5432/%s\n' "$pw" "$DB" "$pw" "$DB" > "$STATE"
  psql -X -Atq "$(local_url)" -c "SELECT 1" >/dev/null || die "The new database doesn't answer"
  say "✅ $NAME database ready on this server (its own user and password)."
  say "Next: bash scripts/move-app-db.sh $NAME copy"
}

cmd_copy() {
  [ -f "$STATE" ] || die "Run: bash scripts/move-app-db.sh $NAME install  first"
  local LOCAL NEON SRC; LOCAL=$(local_url); NEON=$(envget DATABASE_URL)
  isneon "$NEON" || die "$NAME already uses $(host "$NEON"). Check: bash scripts/move-app-db.sh $NAME status"
  SRC=$(direct "$NEON")
  say "🔌 Checking Neon answers…"
  if ! psql -X -Atq "$SRC" -c "SELECT 1" >/dev/null 2>/tmp/mad.err; then
    psql -X -Atq "$NEON" -c "SELECT 1" >/dev/null 2>/tmp/mad.err && SRC="$NEON" || die "Neon refused: $(tail -1 /tmp/mad.err | hide). Nothing changed."
  fi
  say "⏸️  Pausing $NAME…"
  pm2 stop "$PM2_NAME" >/dev/null 2>&1
  undo() { pm2 start "$PM2_NAME" >/dev/null 2>&1; say "▶️  $NAME running again on Neon (unchanged)."; }
  local DUMP=/root/$NAME-neon-$(date +%Y%m%d-%H%M).dump
  say "⬇️  Copying from Neon…"
  pg_dump -Fc --no-owner --no-acl --schema=public -f "$DUMP" "$SRC" 2>/tmp/mad.err || { undo; die "Copy failed: $(tail -1 /tmp/mad.err | hide)"; }
  chmod 600 "$DUMP"
  say "⬆️  Putting it into this server's database…"
  psql -X -q "$LOCAL" -c "DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;" >/dev/null 2>&1 || { undo; die "Couldn't empty the local database"; }
  pg_restore --no-owner --no-acl -d "$LOCAL" "$DUMP" 2>/tmp/mad.err
  say "🔎 Checking every table…"
  local bad=0 n=0 t a b
  for t in $(tables "$SRC"); do
    a=$(count "$SRC" "$t"); b=$(count "$LOCAL" "$t" 2>/dev/null || echo missing); n=$((n+1))
    [ "$a" = "$b" ] || { say "   ❌ $t: Neon $a, here $b"; bad=1; }
  done
  [ "$n" -gt 0 ] || { undo; die "No tables found at Neon"; }
  [ "$bad" = 0 ] || { undo; die "Some tables don't match. Nothing switched."; }
  say "   ✅ All $n tables match."
  NEWVAL="$NEON" envset BACKUP_DATABASE_URL
  NEWVAL="$LOCAL" envset DATABASE_URL
  # Prisma apps sometimes have a second address for migrations: point it here too.
  if [ -n "$(envget DIRECT_URL)" ]; then NEWVAL="$(envget DIRECT_URL)" envset BACKUP_DIRECT_URL; NEWVAL="$LOCAL" envset DIRECT_URL; fi
  install_cron
  say "🔀 Switching $NAME to this server's database…"
  pm2 restart "$PM2_NAME" --update-env >/dev/null 2>&1 || pm2 start "$PM2_NAME" >/dev/null 2>&1
  sleep 5
  cmd_hourly >/dev/null 2>&1 || true
  local st; st=$(pm2 jlist 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const a=JSON.parse(s).find(p=>p.name===process.argv[1]);process.stdout.write(a?a.pm2_env.status:"?")}catch{process.stdout.write("?")}})' "$PM2_NAME")
  say "✅ Done. $NAME database: this server · app: $st · extra copy of the Neon data: $DUMP"
  say "   Backups: hourly here, twice a day to Neon. If anything looks wrong: bash scripts/move-app-db.sh $NAME back"
}

install_cron() {
  mkdir -p "$BK"; chmod 700 "$BK"
  cat > "$CRON" <<EOF
# $NAME database backups (made by scripts/move-app-db.sh)
35 * * * * root bash $SELF $NAME hourly >> $LOG 2>&1
40 1,13 * * * root bash $SELF $NAME neon >> $LOG 2>&1
EOF
  chmod 644 "$CRON"
}

# Backups run gently so the websites on this server keep answering:
# lowest CPU and disk priority, light compression, and each app at its own time
# (all apps used to dump at :35 together, which froze the server for a minute).
LOW="nice -n 19"; command -v ionice >/dev/null && LOW="$LOW ionice -c3"
spread() { local n; n=$((16#$(printf %s "$NAME" | md5sum | cut -c1-6))); sleep $(( (n % 22) * 60 + n % 50 )); }

cmd_hourly() {
  local U; U=$(envget DATABASE_URL); isneon "$U" && return 0
  mkdir -p "$BK"; chmod 700 "$BK"
  local f="$BK/hour-$(date -u +%H).dump"
  if $LOW pg_dump -Fc -Z 1 --no-owner --no-acl -f "$f.tmp" "$U" 2>/tmp/mad-h.err; then
    mv "$f.tmp" "$f"; chmod 600 "$f"; cp -f "$f" "$BK/day-$(date -u +%Y%m%d).dump"; find "$BK" -name 'day-*.dump' -mtime +14 -delete
    echo "$(date -u '+%F %T') hourly ok $(du -h "$f" | cut -f1)"
  else rm -f "$f.tmp"; echo "$(date -u '+%F %T') hourly FAILED: $(tail -1 /tmp/mad-h.err | hide)"; return 1; fi
}

cmd_neon() {
  local U B; U=$(envget DATABASE_URL); B=$(envget BACKUP_DATABASE_URL)
  isneon "$U" && return 0; [ -n "$B" ] || return 0
  if $LOW pg_dump --no-owner --no-acl --clean --if-exists --schema=public "$U" 2>/tmp/mad-n.err | $LOW psql -X -q "$(direct "$B")" >/dev/null 2>>/tmp/mad-n.err && ! grep -v -E 'unrecognized configuration parameter|does not exist, skipping|transaction_timeout' /tmp/mad-n.err | grep -q ERROR; then
    echo "$(date -u '+%F %T') neon ok"
  elif grep -qi 'quota' /tmp/mad-n.err; then echo "$(date -u '+%F %T') neon paused (Neon's monthly allowance used up; resumes after the reset)"
  else echo "$(date -u '+%F %T') neon FAILED: $(grep -m1 ERROR /tmp/mad-n.err | hide)"; return 1; fi
}

cmd_status() {
  local U; U=$(envget DATABASE_URL)
  if isneon "$U"; then say "🗄️ $NAME database: Neon ($(host "$U"))"; return 0; fi
  say "🗄️ $NAME database: this server · size: $(psql -X -Atq "$U" -c "SELECT pg_size_pretty(pg_database_size(current_database()))")"
  [ -n "$(envget BACKUP_DATABASE_URL)" ] && say "🛟 Copy to: $(host "$(envget BACKUP_DATABASE_URL)")"
  local lf; lf=$(ls -1t "$BK"/hour-*.dump 2>/dev/null | head -1); say "Last hourly copy: $([ -n "$lf" ] && date -r "$lf" '+%d %b %H:%M' || echo none)"
  say "Last Neon copy: $(grep ' neon ' "$LOG" 2>/dev/null | tail -1 || echo 'not yet')"
  for t in $(tables "$U"); do say "   $t: $(count "$U" "$t")"; done
}

cmd_back() {
  local B; B=$(envget BACKUP_DATABASE_URL)
  [ -n "$B" ] || die "No Neon address saved."; isneon "$(envget DATABASE_URL)" && die "$NAME already uses Neon."
  say "⚠️  Anything saved since the switch is only on this server, not at Neon."
  NEWVAL="$B" envset DATABASE_URL
  [ -n "$(envget BACKUP_DIRECT_URL)" ] && NEWVAL="$(envget BACKUP_DIRECT_URL)" envset DIRECT_URL
  rm -f "$CRON"; pm2 restart "$PM2_NAME" --update-env >/dev/null 2>&1
  say "↩️  $NAME points at Neon again. This server's copy and backups are kept."
}

case "$CMD" in
  schedule) { isneon "$(envget DATABASE_URL)" && die "$NAME still uses Neon: move it first (copy)"; install_cron; cmd_hourly; say "✅ $NAME: hourly copies on this server (24 + 14 daily) and a copy to Neon at 02:40 and 14:40 Lagos are on."; } ;;
  install) cmd_install ;; copy) cmd_copy ;; hourly) spread; cmd_hourly ;; neon) spread; cmd_neon ;; status) cmd_status ;; back) cmd_back ;;
  *) say "Usage: bash scripts/move-app-db.sh $NAME install|copy|schedule|status|back" ;;
esac
