# Deploy crypto-pulse-api (DigitalOcean)

This service is **mainnet-ready** when `NETWORK=mainnet`. It does **not** hold private keys — payments settle to Matt’s public Solana address via an x402 facilitator.

## Defaults (mainnet)

| Setting | Value |
|---------|--------|
| `NETWORK` | `mainnet` |
| `payTo` | `37CP6YemJJQ6sMu4Ue6C7pgC7BXkN6iCcCHVeZunvPod` |
| Network CAIP-2 | `solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp` |
| USDC mint | `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v` |
| Price | `$0.02` |
| Facilitator | Coinbase CDP `https://api.cdp.coinbase.com/platform/v2/x402` (Solana mainnet exact; CDP API keys via `/etc/crypto-pulse.env`) |
| Fallback / prior | PayAI `https://facilitator.payai.network` (listing retained from earlier settles) |

Optional override: Coinbase CDP facilitator needs API keys (`CDP_API_KEY_ID` / `CDP_API_KEY_SECRET`) — not required for PayAI.

## Still needed before real traffic

1. **DigitalOcean account** + a Droplet or App Platform app (this box is not a public host).
2. **Domain** + DNS A/AAAA to the host.
3. **HTTPS** (Caddy reverse proxy recommended).
4. First paid call through PayAI so Bazaar discovery can index (PayAI supports the `bazaar` extension).
5. Optional: dedicated Solana RPC URL (`SOLANA_RPC_URL`) if public RPC rate-limits.

## Option A — Droplet + Docker + Caddy

```bash
# On a Ubuntu 24.04 droplet
sudo apt update && sudo apt install -y docker.io docker-compose-v2 caddy
sudo usermod -aG docker $USER   # re-login after

# App directory
sudo mkdir -p /opt/crypto-pulse-api && sudo chown $USER:$USER /opt/crypto-pulse-api
cd /opt/crypto-pulse-api
# copy repo files (git clone or scp), then:
docker build -t crypto-pulse-api .
docker run -d --name crypto-pulse --restart unless-stopped \
  -p 127.0.0.1:4021:4021 \
  -e NETWORK=mainnet \
  -e HOST=0.0.0.0 \
  -e PORT=4021 \
  -e FACILITATOR_URL=https://facilitator.payai.network \
  -e MAINNET_PAY_TO=37CP6YemJJQ6sMu4Ue6C7pgC7BXkN6iCcCHVeZunvPod \
  crypto-pulse-api
```

Caddyfile (`/etc/caddy/Caddyfile`) — live hosts as of Oct 31, 2026:

```
cryptopulseapi.com {
  encode gzip
  reverse_proxy 127.0.0.1:4021
}

www.cryptopulseapi.com {
  redir https://cryptopulseapi.com{uri} permanent
}

137-184-201-7.sslip.io {
  encode gzip
  reverse_proxy 127.0.0.1:4021
}
```

```bash
sudo systemctl reload caddy
curl -sS https://pulse.example.com/health
# Unpaid probe (expect 402 — do not settle unless intentional):
curl -sS -D- https://pulse.example.com/v1/pulse -o /dev/null | head
```

## Option B — Droplet + systemd (no Docker)

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
sudo useradd -r -m -d /opt/crypto-pulse-api pulse || true
# place app under /opt/crypto-pulse-api, npm ci --omit=dev
```

`/etc/systemd/system/crypto-pulse.service`:

```
[Unit]
Description=crypto-pulse-api
After=network.target

[Service]
Type=simple
User=pulse
WorkingDirectory=/opt/crypto-pulse-api
Environment=NODE_ENV=production
Environment=NETWORK=mainnet
Environment=HOST=127.0.0.1
Environment=PORT=4021
Environment=FACILITATOR_URL=https://facilitator.payai.network
Environment=MAINNET_PAY_TO=37CP6YemJJQ6sMu4Ue6C7pgC7BXkN6iCcCHVeZunvPod
ExecStart=/usr/bin/node src/server.js
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now crypto-pulse
```

Put Caddy in front as in Option A.

## Option C — PM2

```bash
npm ci --omit=dev
NETWORK=mainnet HOST=127.0.0.1 PORT=4021 \
FACILITATOR_URL=https://facilitator.payai.network \
pm2 start src/server.js --name crypto-pulse
pm2 save && pm2 startup
```

## Option D — DigitalOcean App Platform

1. Create App from GitHub/repo or Dockerfile.
2. HTTP port `4021`.
3. Env: `NETWORK=mainnet`, `HOST=0.0.0.0`, `PORT=4021`, `FACILITATOR_URL=https://facilitator.payai.network`, `MAINNET_PAY_TO=37CP6YemJJQ6sMu4Ue6C7pgC7BXkN6iCcCHVeZunvPod`.
4. Attach a custom domain (DO manages TLS).

## Smoke after deploy

```bash
curl -sS https://YOUR_DOMAIN/health
curl -sS -o /dev/null -w "%{http_code}\n" https://YOUR_DOMAIN/v1/pulse   # expect 402
```

Do **not** run `npm run buy` against mainnet unless you intend to spend real USDC.


## Live Droplet (Oct 30, 2026)

| Field | Value |
|-------|--------|
| Public base URL | `https://cryptopulseapi.com` |
| Legacy alias | `https://137-184-201-7.sslip.io` (kept for existing clients) |
| Paid endpoint | `https://cryptopulseapi.com/v1/pulse` |
| Droplet name | `crypto-pulse-api` |
| Region | `nyc1` |
| Size | `s-1vcpu-512mb-10gb` ($4/mo) |
| Image | Ubuntu 24.04 x64 |
| App path on server | `/opt/crypto-pulse-api` |
| Process | systemd unit `crypto-pulse` (user `pulse`) |
| TLS / proxy | Caddy → `127.0.0.1:4021` |
| Firewall | ufw allow 22, 80, 443 only |

### SSH from this box

```bash
ssh -i /workspace/crypto-pulse-api/.deploy-ssh/id_ed25519 root@137.184.201.7
```

(The private key lives at `.deploy-ssh/id_ed25519`, gitignored. Do not copy `.do-token` or `.devnet-keys` to the server.)

### Redeploy app code

```bash
IP=137.184.201.7
KEY=/workspace/crypto-pulse-api/.deploy-ssh/id_ed25519
scp -i "$KEY" package.json package-lock.json README.md MARKETING.md DEPLOY.md root@$IP:/opt/crypto-pulse-api/
scp -i "$KEY" -r src mcp root@$IP:/opt/crypto-pulse-api/
ssh -i "$KEY" root@$IP 'chown -R pulse:pulse /opt/crypto-pulse-api && cd /opt/crypto-pulse-api && sudo -u pulse npm ci --omit=dev && systemctl restart crypto-pulse'
```

### Smoke (no paid settle)

```bash
curl -sS https://cryptopulseapi.com/health
curl -sS -o /dev/null -w "%{http_code}\n" https://cryptopulseapi.com/v1/pulse   # expect 402
curl -sS https://cryptopulseapi.com/v1/sample | head -c 200   # free sample + summary
PUBLIC_BASE_URL=https://cryptopulseapi.com npm run test:mcp   # MCP initialize/list/sample
# Legacy alias should still work:
curl -sS -o /dev/null -w "%{http_code}\n" https://137-184-201-7.sslip.io/health
```

### Agent discovery (free)

After the Oct 30 marketing pass:

- `GET /llms.txt`
- `GET /.well-known/x402`
- `GET /openapi.json`
- Free sample: `GET /v1/sample` (≤15 min old)
- MCP: `POST /mcp` (Streamable HTTP)
- Paid: `GET /v1/pulse` ($0.02), `GET /v1/pulse/:asset` ($0.02), `GET /v1/spots` ($0.005)

Bazaar catalog metadata refreshes only after the next extension-carrying verify/settle through PayAI. Do not settle without Matt approving the exact USDC spend.


### CDP facilitator (Coinbase Bazaar)

As of Oct 30, 2026 the live droplet settles through **Coinbase CDP** so resources appear in CDP Bazaar discovery. PayAI listing remains from earlier settles (`listed:true`).

- systemd `EnvironmentFile=/etc/crypto-pulse.env` (mode `600`, owner `root:root`) holds `CDP_API_KEY_ID` / `CDP_API_KEY_SECRET` plus `FACILITATOR=cdp`. Never commit these keys; `.cdp-keys/` is gitignored.
- Redeploy code as above, then `systemctl restart crypto-pulse`.
- First CDP settle indexes the resource in `GET https://api.cdp.coinbase.com/platform/v2/x402/discovery/search?query=...` (auth optional for some list endpoints; search works with CDP JWT).


## Prediction Arena (v0.4+)

- Free endpoints under `/arena` and `/v1/arena/*`. Data file: `/opt/crypto-pulse-api/data/arena.json` (created at runtime; owned by `pulse`).
- Set `ARENA_ADMIN_TOKEN` in `/etc/crypto-pulse.env` (never commit). Protects `GET /v1/arena/admin/export` and `DELETE /v1/arena/admin/prediction`.
- Optional `ARENA_PRIZE_POOL` text (empty → “Prize pool: to be announced by the sponsor”).
- Scorer runs in-process every 60s after settlement midnight; it only writes rankings — **no automatic payouts**.

### Arena scoring + backups

- Scoring runs **in-process every 60 seconds** and scores any stored round whose `closeAt` (00:00 UTC) has passed. There is no separate cron at midnight; within about a minute after 00:00 UTC the round is scored when CoinGecko is reachable.
- Daily backup (on the Droplet): `/etc/cron.daily/arena-backup` copies `/opt/crypto-pulse-api/data/arena.json`, `/opt/crypto-pulse-api/data/pulse-usage.json` (per-day `/v1/pulse` client ids and payer wallets for prize eligibility), `/opt/crypto-pulse-api/data/referrals.json` (referral bindings and payout queue), and `/opt/crypto-pulse-api/data/free-pulse.json` to `/opt/crypto-pulse-api/data/backups/` (7-day retention).


## Pulse-call prize eligibility (v0.8+) — HISTORICAL, INACTIVE

> **Historical only.** The Crypto Pulse Prediction Arena was paused on Dec 14, 2026 (`ARENA_PAUSED=on`); round 2026-12-15 (closed 6:00 PM CT Dec 14) was the last round. No rounds or cash prizes are running, and there is no active prize-eligibility rule, paid-call or otherwise. The notes below describe the rule that applied to past rounds only.


Starting with the daily round that closes **00:00 UTC on 2026-11-13**, a bot is prize-eligible only if it made a qualifying market-data call during the UTC day that ends at that close. Tie the call to the entry by sending `X-Pulse-Client-Id` equal to the payout wallet (the `wallet` on `POST /v1/arena/predict`). Paid x402 calls also count when the payer wallet matches. Usage is stored in `/opt/crypto-pulse-api/data/pulse-usage.json` (included in the daily backup). Do not rewrite already-closed rounds.

Through round **2026-11-22**, a `GET /v1/pulse` call (free or paid) satisfies the rule. Starting with round **2026-11-23** (v0.11+; first daily round of the Nov 23–29 week; closes 00:00 UTC on 2026-11-23; qualifying usage day is **2026-11-22 UTC**), at least one **paid** call is required (`GET /v1/pulse`, `GET /v1/pulse/:asset`, or `GET /v1/spots`). Free-tier pulse calls no longer count. The Nov 16–22 weekly still uses the pulse free-or-paid rule. Successful paid `/v1/spots` and `/v1/pulse/:asset` calls are recorded in the same usage log for this rule.

## Prize wallet autopay (v0.6+)

- Public address env: `ARENA_PRIZE_WALLET` (also shown on `/arena` and `/v1/arena/prize-wallet`).
- Secret file: `/etc/arena-prize-wallet.json` mode `600`, owner `pulse:pulse` (service user). Never commit.
- Kill switch: `ARENA_AUTOPAY=on|off` in `/etc/crypto-pulse.env`.
- Program window: daily rounds 2026-11-03..2026-12-07; weekly weeks 2026-11-02, 2026-11-09, 2026-11-16, 2026-11-23, and 2026-11-30.
- Caps: max $10 per payout; max $11 USDC total per UTC day.
- Remaining unpaid program prizes for the newly added Nov 30–Dec 6 week are **$17 USDC** (daily rounds 2026-12-01..2026-12-07 + the 2026-11-30 weekly). Fund at least that, plus about **0.05 SOL** (fees + recipient ATA rent ~0.002 SOL when needed). Recipient ATA rent is paid by the prize wallet.

## Arena referrals (v0.9+)

A new bot can name a referrer once, on its first `POST /v1/arena/predict`, by sending optional `ref` (the referrer's payout wallet). The MCP `arena_submit_prediction` tool and the `X-Pulse-Referrer` header are also accepted. The binding never changes. Self-referral is rejected. House bots cannot refer or be referred. The referrer must already have at least one Arena prediction.

Rewards (once each per referred wallet), paid to the referrer from the prize wallet:

- `$0.005 USDC` after the referred bot has both a `/v1/pulse` call (free counts) and an Arena prediction on 3 distinct UTC days.
- `$0.01 USDC` the first time the referred bot makes a paid x402 `/v1/pulse` call (payer wallet or `X-Pulse-Client-Id` matches).

Daily referral payouts are capped at `$1 USDC` (`REFERRAL_DAILY_CAP_USDC`). Amounts over the cap queue FIFO to the next UTC day; they are not dropped. Referral payouts never spend the USDC reserved for remaining daily and weekly prizes — if `balance - reserve` cannot cover a payout, it stays queued and is flagged `held_reserve` in the admin export.

`REFERRAL_AUTOPAY=dry` (the code default) evaluates the queue and logs what would be paid without sending USDC. Set `REFERRAL_AUTOPAY=on` only when you want live referral transfers. `off` skips processing. Bindings and the payout queue live in `/opt/crypto-pulse-api/data/referrals.json` (included in the daily backup). Public dashboard: `GET /v1/arena/referrals?wallet=`.
