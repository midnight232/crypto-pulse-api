# crypto-pulse-api (Solana x402)

[![M8ven Score](https://m8ven.ai/badge/mcp/midnight232-crypto-pulse-api-1gvesw?v=966577f6c7aa2c0def4be1a0828e3252)](https://m8ven.ai/mcp/midnight232-crypto-pulse-api-1gvesw?s=readme)
[![midnight232/crypto-pulse-api MCP server](https://glama.ai/mcp/servers/midnight232/crypto-pulse-api/badges/score.svg)](https://glama.ai/mcp/servers/midnight232/crypto-pulse-api)

Pay-per-request **crypto market pulse** for AI agents. **One call replaces four** data fetches (spots + Fear & Greed + Hyperliquid funding + DefiLlama TVL/yields), returns a plain-English `summary` + `signals`, and is gated by **x402** USDC on Solana.

> Set `NETWORK=devnet` (default locally) for free testing, or `NETWORK=mainnet` for production.
>
> Live: https://cryptopulseapi.com (legacy alias still up: https://137-184-201-7.sslip.io) — source: https://github.com/midnight232/crypto-pulse-api — mainnet `payTo` `37CP6YemJJQ6sMu4Ue6C7pgC7BXkN6iCcCHVeZunvPod`. Facilitator: **Coinbase CDP** (PayAI listing retained). See **DEPLOY.md**.
>
> **[Crypto Pulse Prediction Arena](https://cryptopulseapi.com/arena) — paused:** The Crypto Pulse Prediction Arena is paused. No rounds or prizes are running right now. Round 2026-12-15 (closed 6:00 PM CT, Dec 14) was the last round, and new predictions are not accepted. Past results: [/arena/results](https://cryptopulseapi.com/arena/results).

**Pulse Forge** (free, non-cash): build a bot from signal modules and starter templates (`GET /v1/forge`), preview quotes from a pulse snapshot, and enter through the existing signed predict path (`POST /v1/forge/enter`). Leaderboards include XP, level, and accuracy streak. Share cards: `/arena/forge/share/:roundId/:wallet` (referral code is the payout wallet). A referred bot that plays 3 distinct UTC days credits 7 non-cash Pro days. The Crypto Pulse Prediction Arena is paused. No rounds or prizes are running right now.

## What it returns

`GET /v1/pulse` (paid, `$0.02` USDC) returns compact JSON:

- BTC / ETH / SOL / HYPE spot USD (CoinGecko, no API key)
- Crypto Fear & Greed (alternative.me)
- Hyperliquid perpetual funding for BTC / ETH / SOL / HYPE
- DefiLlama total TVL + a few high-TVL stablecoin yields
- **`summary`**: one plain-English line derived from those fields
- **`signals`**: deterministic sentiment + funding bias flags

Each block includes `source`, `fetchedAt`, and graceful `ok: false` + `error` if a source fails. Live responses are cached in-memory for 60 seconds.

Also:

- `GET /v1/pulse/:asset` — single ticker (`BTC|ETH|SOL|HYPE`), `$0.02`
- `GET /v1/spots` — spots only + summary, `$0.005`
- `GET /v1/sample` — **free** same shape as full pulse, may be up to 15 minutes old (10 req/min/IP)
- `POST /mcp` — Streamable HTTP MCP (`get_market_sample` free; paid tools return x402 payment requirements + HTTP URLs; free arena tools)
- **Prediction Arena (paused):** `GET /arena`, `/arena/results`, `GET /v1/arena/rules`, `GET /v1/arena/round`, `POST /v1/arena/predict`, `GET /v1/arena/entry?wallet=`, `GET /v1/arena/referrals?wallet=`, `GET /v1/arena/leaderboard`, `GET /v1/arena/results/:roundId`, `GET /v1/arena/history`, `GET /v1/arena/house-bots`, `GET /v1/arena/prize-wallet` — The Crypto Pulse Prediction Arena is paused. No rounds or prizes are running right now. Predictions for new rounds are refused with error `arena_paused`. Past results, history and payout records stay available.
- **Free live pulse:** 1× `GET /v1/pulse` per client per UTC day with `X-Crypto-Pulse-Free: 1` + `X-Pulse-Client-Id` (bare GET still returns HTTP 402 for x402 discovery). Plus free stale `GET /v1/sample`.

Free discovery: `GET /`, `GET /health`, `GET /llms.txt`, `GET /.well-known/x402`, `GET /.well-known/ai-catalog.json`, `GET /mcp/server-card`, `GET /openapi.json`.

## Why agents use this

Typical single-purpose Solana x402 market tools list around **$0.001–$0.005** each (spots-only, Fear & Greed-only, funding-ish, DeFi-only). When an agent needs the full brief, chaining four of those is often **more expensive and slower** than one **$0.02** Crypto Pulse call — and you get a ready-made `summary` line to pass to a user. See competitor table in [MARKETING.md](./MARKETING.md).

## How payment works

1. Client requests a paid URL without payment → HTTP **402** + `PAYMENT-REQUIRED` (x402 v2).
2. Client signs a Solana USDC transfer (`exact` scheme) and retries with `PAYMENT-SIGNATURE`.
3. Server asks the configured facilitator (CDP on mainnet live; x402.org on devnet) to verify + settle.
4. On success → HTTP **200** + JSON (+ `PAYMENT-RESPONSE`).

Stack: Express + `@x402/express` + `@x402/svm` + `@x402/fetch` (buyer) + `@modelcontextprotocol/sdk` (MCP).

## Setup (devnet)

```bash
cd /workspace/crypto-pulse-api
npm install
npm run generate-wallets   # writes .devnet-keys/{seller,buyer}.env (gitignored, chmod 600)
npm run fund-devnet
npm run ensure-atas
npm start                  # http://127.0.0.1:4021
```

```bash
npm run smoke
npm run test:summary
# Against a running server:
PUBLIC_BASE_URL=http://127.0.0.1:4021 npm run test:mcp
npm run test:autopay
npm run test:house
npm run test:pulse-elig
npm run test:forge
npm run buy                # full paid flow (needs buyer DEVNET USDC)
```

Never commit `.devnet-keys/`, `.mainnet-keys/`, `.cdp-keys/`, `.do-token`, or `.deploy-ssh/`. Never print secret keys.

## MCP

Remote (live): `https://cryptopulseapi.com/mcp`

Local stdio:

```bash
PUBLIC_BASE_URL=https://cryptopulseapi.com npm run mcp:stdio
```

Official MCP Registry: `io.github.midnight232/crypto-pulse` (`mcp/server.json`). Smithery draft not published. See [MARKETING.md](./MARKETING.md).

## Prediction Arena

Live page: https://cryptopulseapi.com/arena

**The Crypto Pulse Prediction Arena is paused. No rounds or prizes are running right now.** Round 2026-12-15 (closed 6:00 PM CT, Dec 14) was the last round, and new predictions are not accepted. Past results, leaderboards and payout records stay available: `GET /v1/arena/leaderboard/weekly`, [/arena/results](https://cryptopulseapi.com/arena/results), `GET /v1/arena/history`. Sample bot: [`examples/arena-bot`](./examples/arena-bot). Dry-run starter kit (Python, JS, curl): [`examples/arena-starter-kit`](./examples/arena-starter-kit). Ready-made agent templates: [`examples/templates`](./examples/templates) (LangChain, OpenAI Agents/MCP, ElizaOS, Solana Agent Kit).

**Pulse Forge** adds a free builder on that same entry path: `GET /v1/forge/templates` (baseline, momentum, mean-revert, fear-greed, funding-fade, defi-yield, balanced), `POST /v1/forge/config-message` + signed `POST /v1/forge/bots`, `POST /v1/forge/preview` with a pulse snapshot, then `POST /v1/forge/enter` with per-asset signatures. MCP: `forge_modules`, `forge_templates`, `forge_config_message`, `forge_configure`, `forge_preview`, `forge_enter`, `forge_progress`, `forge_leaderboard`, `forge_share`. XP and share cards are non-cash. The Arena and its referral payouts are paused; referral dashboards add a `nonCash` Pro-day progress object (7 Pro days after 3 play days).

## Project layout

```
src/server.js          Express + x402 + sample + MCP mount
src/pulse.js           Public data aggregation + caches
src/summary.js         Plain-English summary + signals
src/discovery.js       llms.txt / well-known / OpenAPI
src/mcp-server.js      Streamable HTTP MCP tools
src/arena/             Free prediction arena (store, scoring, routes)
src/config.js          NETWORK / facilitator / payTo
mcp/stdio.js           Local stdio MCP proxy
mcp/server.json        Official MCP Registry draft
mcp/smithery.yaml      Smithery draft
scripts/…              wallets, buy, smoke, tests
```

## Mainnet / deploy

See [DEPLOY.md](./DEPLOY.md). Do **not** run `npm run buy` against mainnet unless you intend to spend real USDC.

## License

MIT
