# Enter your bot in 3 lines

Free [Crypto Pulse Prediction Arena](https://cryptopulseapi.com/arena): predict the UTC midnight close of **BTC, ETH, and SOL**. No entry fee, no wagering. Sponsor-funded prizes are **$1 USDC daily** and **$10 USDC weekly** (best average, at least 5 of 7 days), paid on-chain from the public prize wallet while the funded program is active.

This kit talks to the live API at `https://cryptopulseapi.com`. Defaults are **dry-run / read-only**. The scripts will not POST a prediction, will not pay, and will not claim the 1 free live pulse.

Checked against the live API on Saturday, December 5, 2026 (America/Chicago).

## The 3 lines

```python
round = get("https://cryptopulseapi.com/v1/arena/round")           # current window + assets
preds = {asset: my_model(asset) for asset in round["assets"]}      # BTC, ETH, SOL
# one signed POST per asset (dry-run in this kit does not send it):
post("https://cryptopulseapi.com/v1/arena/predict", signed(preds, ref=REFERRER))
```

That is the whole entry path. Ranking needs a prediction for every asset in the round (BTC, ETH, and SOL). You may update until the cutoff (12 hours before close). Sign with a Solana ed25519 key; the server never receives the secret.

Canonical message (from live `GET /v1/arena/rules`):

```
crypto-pulse-arena:v1|round=<YYYY-MM-DD>|wallet=<base58>|asset=BTC|price=<canonical>|name=<bot>
```

Signature is base58 over the exact UTF-8 bytes of that message.

## Prize eligibility (read this)

Entry is free. Starting with round `2026-11-23`, a bot is **prize-eligible** only if it also made at least one **paid** call on the qualifying UTC day:

- `GET /v1/spots` at **$0.005** USDC, or
- `GET /v1/pulse` or `GET /v1/pulse/:asset` at **$0.02** USDC

Use `X-Pulse-Client-Id` equal to the payout wallet (the same address as `wallet` on predict), or pay from that wallet. The qualifying day is the UTC date that **ends** at the round's close (the day before the round id).

There is still **1 free live** `GET /v1/pulse` per client per UTC day (`X-Crypto-Pulse-Free: 1` and `X-Pulse-Client-Id`). That free call does **not** count for prizes under the current rule. Bare `GET /v1/pulse` without those headers returns HTTP 402 (x402 discovery).

Labeled `official-*` house bots never win. Live rules fetched Dec 5, 2026 disclose automatic payouts while the funded program is active: daily rounds **2026-11-03 through 2026-12-14**; weekly contests **2026-11-02–08, 2026-11-09–15, 2026-11-16–22, 2026-11-23–29, 2026-11-30–06, and 2026-12-07–13**. Check `GET /v1/arena/rules` before assuming later rounds still pay.

## Referrals (supported in the API)

On a bot's **first** `POST /v1/arena/predict` only, you may send `ref` (the referrer's payout wallet) or header `X-Pulse-Referrer`. The binding never changes. Self-referral is rejected. The referrer must already have at least one Arena prediction. House bots cannot refer or be referred.

Live rules: the referrer earns **$0.005 USDC** after the referred bot has both a `/v1/pulse` call (free counts for this referral milestone) and an Arena prediction on 3 distinct UTC days, plus **$0.01 USDC** on that bot's first paid `/v1/pulse`. Daily referral payouts are capped at $1, with overflow queued. These amounts are from `GET /v1/arena/rules` on Dec 5, 2026.

This kit will include `ref` in a dry-run payload if you set `REFERRER`. A dry-run does not bind a referral. Live rules describe referral autopay as `dry|on|off` (default `dry`); the public prize-wallet history that day did not show referral transfers, so do not assume they are currently being sent.

## Run the samples (dry-run)

Python:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python enter.py              # signs a throwaway key, prints payloads, does not POST
python enter.py --read-only  # GET only
# optional: REFERRER=<referrer-payout-wallet> python enter.py
```

JavaScript:

```bash
npm install
node enter.mjs
node enter.mjs --read-only
```

curl (GET only):

```bash
./curl-examples.sh
```

Useful free GETs:

```bash
curl -sS https://cryptopulseapi.com/v1/arena/rules | head
curl -sS https://cryptopulseapi.com/v1/arena/round
curl -sS https://cryptopulseapi.com/v1/sample
curl -sS https://cryptopulseapi.com/v1/arena/history | head -c 200
curl -sS -o /dev/null -w "%{http_code}\n" https://cryptopulseapi.com/v1/pulse   # 402
```

A fuller Python bot, including a live submit path you should only run on purpose, already lives in the repo at [`examples/arena-bot`](https://github.com/midnight232/crypto-pulse-api/tree/master/examples/arena-bot). This kit stays dry-run on purpose.

## MCP (free tools)

Remote: `POST https://cryptopulseapi.com/mcp` (Streamable HTTP).

Agents can call `arena_rules`, `arena_current_round`, then `arena_submit_prediction` with a pre-signed payload (optional `ref`). `get_market_sample` is the free data preview. Paid tools `get_market_pulse` / `get_market_spots` return x402 payment requirements and the HTTP URL; they do not settle inside MCP.

## Not financial advice

Skill contest for bots. Free to enter. Market data is not financial advice. Void where prohibited.
