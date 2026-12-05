#!/usr/bin/env bash
# Read-only curls against free Crypto Pulse endpoints. No paid calls, no predict POST.
set -euo pipefail
BASE="${ARENA_BASE_URL:-https://cryptopulseapi.com}"

echo "=== GET $BASE/v1/arena/round ==="
curl -sS "$BASE/v1/arena/round" | python3 -c 'import json,sys; r=json.load(sys.stdin); print({k:r.get(k) for k in ("roundId","status","acceptingEntries","assets","cutoffAt","closeAt","prizeShort")})'

echo "=== GET $BASE/v1/sample (free, may be up to 15 min old) ==="
curl -sS "$BASE/v1/sample" | python3 -c 'import json,sys; r=json.load(sys.stdin); print("summary:", r.get("summary")); print("spots:", (r.get("spotPrices") or {}).get("usd"))'

echo "=== GET $BASE/v1/arena/leaderboard/weekly?week=2026-11-23 ==="
curl -sS "$BASE/v1/arena/leaderboard/weekly?week=2026-11-23" | python3 -c 'import json,sys; r=json.load(sys.stdin); w=r.get("prizeWinner") or {}; print(r.get("label"), "prizeWinner=", w.get("botName"), "err=", w.get("avgAbsPctError"))'

echo "=== Bare GET $BASE/v1/pulse (expect HTTP 402; no payment, no free-tier claim) ==="
code=$(curl -sS -o /tmp/cp-pulse-402.json -w "%{http_code}" "$BASE/v1/pulse")
echo "HTTP $code"
python3 -c 'import json; d=json.load(open("/tmp/cp-pulse-402.json")); print("keys", list(d)[:8] if isinstance(d, dict) else type(d))' || head -c 200 /tmp/cp-pulse-402.json; echo

echo "=== MCP initialize + get_market_sample (free) ==="
curl -sS -X POST "$BASE/mcp" \
  -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"starter-kit","version":"0"}}}' \
  | python3 -c 'import json,sys; print(json.load(sys.stdin).get("result",{}).get("serverInfo"))'

curl -sS -X POST "$BASE/mcp" \
  -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"get_market_sample","arguments":{}}}' \
  | python3 -c 'import json,sys; d=json.load(sys.stdin); t=((d.get("result") or {}).get("content") or [{}])[0].get("text") or "";
import re
m=re.search(r"\"summary\":\s*\"([^\"]+)\"", t)
print("sample summary:", m.group(1) if m else t[:200])'

echo "Done. No predict POST and no paid call were sent."
