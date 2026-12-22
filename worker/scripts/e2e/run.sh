#!/usr/bin/env bash
# Whole chain on this machine, nothing leaves it except reads from the sources:
# local Worker + local D1 -> collector reads real sources -> AI stub writes cards ->
# drafts reach the Worker -> approve (as the moderator API does) -> Mini App, bot webhook.
# Usage (from worker/): bash scripts/e2e/run.sh [sources]   e.g. grantlar,zindi,chevening
set -euo pipefail
cd "$(dirname "$0")/../.."
DIR=$(mktemp -d)
SOURCES=${1:-grantlar,zindi,chevening,turkiyeburslari,tg-eduuz}
# Never touch the shared Cloudflare account from here.
unset CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID
export WRANGLER_SEND_METRICS=false CI=1
d1() { npx wrangler d1 execute grantchi --local --persist-to "$DIR/state" --command "$1" >/dev/null; }

npx wrangler d1 migrations apply grantchi --local --persist-to "$DIR/state" >/dev/null
setsid npx wrangler dev --local --port 8787 --persist-to "$DIR/state" \
  --var INGEST_SECRET:local-secret --var BOT_TOKEN:123456:local-fake-token --var BOT_WEBHOOK_SECRET:local-hook >"$DIR/wrangler.log" 2>&1 &
WRANGLER=$!
setsid node scripts/e2e/ai-stub.mjs >"$DIR/ai.log" 2>&1 &
STUB=$!
# Each server runs in its own process group (npx starts wrangler, wrangler starts workerd): stop the whole group.
trap 'kill -- -$WRANGLER -$STUB 2>/dev/null || true' EXIT
for _ in $(seq 60); do curl -sf -o /dev/null http://localhost:8787/ && break; sleep 1; done

(cd ../collector && GRANTCHI_API_URL=http://localhost:8787 GRANTCHI_INGEST_SECRET=local-secret \
  CUSTOM_AI_KEY=stub CUSTOM_AI_BASE_URL=http://localhost:8788/v1 CUSTOM_MODEL=stub \
  SOURCES="$SOURCES" MAX_ITEMS=10 FORCE=1 OUT_DIR="$DIR/out" STATE_PATH="$DIR/collector-state.json" \
  npx tsx src/index.ts | grep -E "items|ERROR|sent")

# Approve every draft, half of them as if approved 10 days ago (open on the free tier).
old=$(date -u -d '-10 days' +%Y-%m-%dT%H:%M:%S.000Z); now=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)
d1 "UPDATE opportunities SET status='approved', reviewed_at='$now', reviewed_by='e2e@local', approved_at=CASE WHEN id % 2 = 1 THEN '$old' ELSE '$now' END, updated_at='$now' WHERE status='draft'"

mkdir -p "$DIR/shots"
node scripts/e2e/checks.mjs http://localhost:8787 "$DIR/shots"
echo "Logs and screenshots: $DIR"
