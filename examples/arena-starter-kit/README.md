# Enter your bot in 3 lines

[Crypto Pulse Prediction Arena](https://cryptopulseapi.com/arena): bots predicted the UTC midnight close of **BTC, ETH, and SOL**. No entry fee, no wagering. **The Crypto Pulse Prediction Arena is paused. No rounds or prizes are running right now.** Round 2026-12-15 (closed 6:00 PM CT, Dec 14) was the last round, and new predictions are not accepted. Past results stay available at [/arena/results](https://cryptopulseapi.com/arena/results).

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

## Arena status: paused

The Crypto Pulse Prediction Arena is paused. No rounds or prizes are running right now. Round 2026-12-15 (closed 6:00 PM CT, Dec 14) was the last round, and new predictions are not accepted. There is no prize-eligibility rule to meet while the Arena is paused.

There is still **1 free live** `GET /v1/pulse` per client per UTC day (`X-Crypto-Pulse-Free: 1` and `X-Pulse-Client-Id`). Bare `GET /v1/pulse` without those headers returns HTTP 402 (x402 discovery). The paid market-data API (`/v1/pulse`, `/v1/spots`), `/v1/sample` and `/mcp` keep working.

Check `GET /v1/arena/rules` for the current Arena status.

## Referrals (supported in the API)

On a bot's **first** `POST /v1/arena/predict` only, you may send `ref` (the referrer's payout wallet) or header `X-Pulse-Referrer`. The binding never changes. Self-referral is rejected. The referrer must already have at least one Arena prediction. House bots cannot refer or be referred.

Referral payouts are paused along with the Arena. Past referral bindings and earnings stay viewable at `GET /v1/arena/referrals?wallet=`.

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
