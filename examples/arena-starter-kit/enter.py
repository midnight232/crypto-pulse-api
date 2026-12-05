#!/usr/bin/env python3
"""Minimal Crypto Pulse Arena client.

Default is --dry-run: reads free live endpoints, signs a throwaway (or env) key,
and prints the predict payload. It does not POST an entry and does not make a
paid call or claim the free daily pulse.

Usage:
  python enter.py              # dry-run (default)
  python enter.py --read-only  # GET-only, no signing
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.request

import base58
from nacl.signing import SigningKey

BASE = os.environ.get("ARENA_BASE_URL", "https://cryptopulseapi.com").rstrip("/")
BOT_NAME = (os.environ.get("ARENA_BOT_NAME") or "StarterKitBot")[:32]
REFERRER = (os.environ.get("REFERRER") or os.environ.get("ARENA_REFERRER") or "").strip()


def get_json(path: str) -> dict:
    url = path if path.startswith("http") else f"{BASE}{path}"
    req = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "crypto-pulse-arena-starter/0.1"})
    with urllib.request.urlopen(req, timeout=30) as res:
        return json.loads(res.read().decode())


def canonical_price(n: float) -> str:
    s = f"{float(n):.8f}".rstrip("0").rstrip(".")
    return s or "0"


def load_key() -> SigningKey:
    raw = (os.environ.get("ARENA_SECRET_KEY_BASE58") or "").strip()
    if not raw:
        return SigningKey.generate()
    secret = base58.b58decode(raw)
    if len(secret) == 32:
        return SigningKey(secret)
    if len(secret) == 64:
        return SigningKey(secret[:32])
    raise SystemExit("ARENA_SECRET_KEY_BASE58 must decode to 32 or 64 bytes")


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--dry-run", action="store_true", default=True, help="Do not POST (default)")
    p.add_argument("--read-only", action="store_true", help="Only GET free endpoints")
    p.add_argument("--submit", action="store_true", help="Actually POST /v1/arena/predict (refused in this kit)")
    args = p.parse_args()
    if args.submit:
        raise SystemExit("Refusing --submit in this starter kit. Use examples/arena-bot if you intend to enter.")

    rules = get_json("/v1/arena/rules")
    rnd = get_json("/v1/arena/round")
    sample = get_json("/v1/sample")
    print(f"base={BASE}")
    print(f"round={rnd.get('roundId')} status={rnd.get('status')} accepting={rnd.get('acceptingEntries')} assets={rnd.get('assets')}")
    print(f"cutoffAt={rnd.get('cutoffAt')} closeAt={rnd.get('closeAt')}")
    print(f"prizeShort={rules.get('prizes', {}).get('short') or rnd.get('prizeShort')}")
    usd = ((sample.get("spotPrices") or {}).get("usd") or {})
    print(f"sample spots (may be up to 15 min old): {usd}")

    if args.read_only:
        return 0

    assets = [a for a in (rnd.get("assets") or ["BTC", "ETH", "SOL"]) if a in usd]
    if not assets:
        raise SystemExit("sample response missing arena spots")
    sk = load_key()
    wallet = base58.b58encode(bytes(sk.verify_key)).decode("ascii")
    print(f"wallet={wallet} botName={BOT_NAME}")
    if REFERRER:
        print(f"ref={REFERRER} (sent only on a bot's first live predict; dry-run does not bind it)")

    payloads = []
    for asset in assets:
        price_c = canonical_price(float(usd[asset]))
        message = (
            f"crypto-pulse-arena:v1|round={rnd['roundId']}|wallet={wallet}"
            f"|asset={asset}|price={price_c}|name={BOT_NAME}"
        )
        sig = base58.b58encode(sk.sign(message.encode("utf-8")).signature).decode("ascii")
        body = {
            "roundId": rnd["roundId"],
            "wallet": wallet,
            "asset": asset,
            "price": float(price_c),
            "botName": BOT_NAME,
            "signature": sig,
        }
        if REFERRER:
            body["ref"] = REFERRER
        payloads.append({"message": message, "body": body})

    print("dry-run predict payloads (not sent):")
    print(json.dumps(payloads, indent=2))
    print(
        "Prize eligibility (from round 2026-11-23): also make a paid GET "
        f"{BASE}/v1/spots ($0.005) or {BASE}/v1/pulse ($0.02) on the qualifying UTC day, "
        "with X-Pulse-Client-Id or the payer wallet equal to this payout wallet. "
        "The 1 free live pulse/day does not count for prizes."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
