#!/usr/bin/env bash
# First launch of grantchi.uz on the owner's Cloudflare account. Run once, from worker/:
#   npx wrangler login        # or CLOUDFLARE_API_TOKEN with Workers Scripts, D1, Workers Routes on grantchi.uz
#   bash scripts/launch.sh
# It asks for the bot token from @BotFather and the channel. Safe to run again: done steps are skipped.
# Manual steps it cannot do (Cloudflare Access, WAF rule, GitHub secrets) are printed at the end.
set -euo pipefail
cd "$(dirname "$0")/.."

WRANGLER=${WRANGLER:-npx wrangler}
TELEGRAM_API=${TELEGRAM_API:-https://api.telegram.org}
SITE=${SITE:-https://grantchi.uz}
PLACEHOLDER_DB=00000000-0000-0000-0000-000000000000

step() { printf '\n== %s\n' "$*"; }
ask() { local v; read -r -p "$1: " v; printf '%s' "$v"; }
ask_secret() { local v; read -r -s -p "$1: " v; echo >&2; printf '%s' "$v"; }
put_secret() { printf '%s' "$2" | $WRANGLER secret put "$1" >/dev/null; echo "secret $1 set"; }

step "Cloudflare account"
$WRANGLER whoami

step "Telegram bot"
BOT_TOKEN=${BOT_TOKEN:-$(ask_secret "Bot token from @BotFather")}
me=$(curl -sf "$TELEGRAM_API/bot$BOT_TOKEN/getMe") || { echo "Telegram does not accept this token"; exit 1; }
BOT_USERNAME=$(printf '%s' "$me" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);if(!j.ok)process.exit(1);console.log(j.result.username)})')
echo "bot: @$BOT_USERNAME"
CHANNEL_ID=${CHANNEL_ID-$(ask "Channel for posts (@name or numeric id; empty to skip)")}

# The bot username is in three places: the Worker's vars, the Mini App and the landing page.
node - "$BOT_USERNAME" "$CHANNEL_ID" <<'JS'
const fs = require("node:fs");
const [user, channel] = process.argv.slice(2);
const edit = (file, from, to) => {
  const s = fs.readFileSync(file, "utf8");
  if (!from.test(s)) throw new Error(`${file}: pattern not found`);
  fs.writeFileSync(file, s.replace(from, to));
};
edit("wrangler.jsonc", /"BOT_USERNAME": "[^"]*"/, `"BOT_USERNAME": "${user}"`);
edit("wrangler.jsonc", /"CHANNEL_ID": "[^"]*"/, `"CHANNEL_ID": "${channel}"`);
edit("public/app/app.js", /const BOT_USERNAME = "[^"]*";/, `const BOT_USERNAME = "${user}";`);
edit("public/index.html", /https:\/\/t\.me\/[A-Za-z0-9_]+"/g, `https://t.me/${user}"`);
console.log("bot username written to wrangler.jsonc, public/app/app.js, public/index.html");
JS

step "D1 database"
if grep -q "$PLACEHOLDER_DB" wrangler.jsonc; then
  out=$($WRANGLER d1 create grantchi 2>&1) || { echo "$out"; exit 1; }
  id=$(printf '%s' "$out" | grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' | head -1)
  [ -n "$id" ] || { echo "$out"; echo "could not read database_id"; exit 1; }
  sed -i.bak "s/$PLACEHOLDER_DB/$id/" wrangler.jsonc && rm wrangler.jsonc.bak
  echo "created grantchi ($id), written to wrangler.jsonc"
else
  echo "database_id already set"
fi
$WRANGLER d1 migrations apply grantchi --remote

step "Deploy"
$WRANGLER deploy

step "Secrets"
INGEST_SECRET=${INGEST_SECRET:-$(openssl rand -hex 32)}
put_secret INGEST_SECRET "$INGEST_SECRET"
put_secret BOT_TOKEN "$BOT_TOKEN"
put_secret BOT_WEBHOOK_SECRET "${BOT_WEBHOOK_SECRET:-$(openssl rand -hex 32)}"

step "Bot webhook, commands and menu button"
for _ in 1 2 3 4 5 6; do
  if curl -sf -X POST -H "Authorization: Bearer $INGEST_SECRET" "$SITE/api/internal/bot-setup"; then echo; break; fi
  echo "waiting for $SITE ..."; sleep 10
done

cat <<EOF

== Done. Left to do by hand (free plan):
1. Zero Trust → Access → Applications: self-hosted app for grantchi.uz/admin and grantchi.uz/api/admin,
   allow the moderators' emails. Put its AUD tag and team name into wrangler.jsonc
   (ACCESS_AUD, ACCESS_TEAM_DOMAIN) and run: $WRANGLER deploy
2. Security → WAF → Rate limiting rules: one rule on URI path starting with /api/.
3. GitHub → Settings → Secrets and variables → Actions:
   secret GRANTCHI_INGEST_SECRET = $INGEST_SECRET
   variable GRANTCHI_API_URL = $SITE
   secrets for the AI pool (at least one): GEMINI_API_KEY, GROQ_API_KEY, ... (see collector/README.md)
   secrets CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID for deploys from main.
4. Make @$BOT_USERNAME an admin of the channel ${CHANNEL_ID:-(not set)} so it can post.
5. Commit the edited wrangler.jsonc, public/app/app.js and public/index.html.
EOF
