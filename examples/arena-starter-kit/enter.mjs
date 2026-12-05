#!/usr/bin/env node
/**
 * Minimal Crypto Pulse Arena client (Node).
 * Default is dry-run: reads free live endpoints and prints signed payloads.
 * Does not POST an entry, does not pay, and does not claim the free daily pulse.
 *
 *   node enter.mjs
 *   node enter.mjs --read-only
 */
import nacl from "tweetnacl";
import bs58 from "bs58";

const BASE = (process.env.ARENA_BASE_URL || "https://cryptopulseapi.com").replace(/\/$/, "");
const BOT_NAME = (process.env.ARENA_BOT_NAME || "StarterKitBot").slice(0, 32);
const REFERRER = (process.env.REFERRER || process.env.ARENA_REFERRER || "").trim();
const readOnly = process.argv.includes("--read-only");
if (process.argv.includes("--submit")) {
  console.error("Refusing --submit in this starter kit. Use examples/arena-bot if you intend to enter.");
  process.exit(1);
}

async function getJson(path) {
  const res = await fetch(`${BASE}${path}`, { headers: { Accept: "application/json", "User-Agent": "crypto-pulse-arena-starter/0.1" } });
  if (!res.ok) throw new Error(`${path} HTTP ${res.status}`);
  return res.json();
}

function canonicalPrice(n) {
  const s = Number(n).toFixed(8).replace(/\.?0+$/, "");
  return s || "0";
}

function loadKey() {
  const raw = (process.env.ARENA_SECRET_KEY_BASE58 || "").trim();
  if (!raw) return nacl.sign.keyPair();
  const secret = bs58.decode(raw);
  if (secret.length === 32) return nacl.sign.keyPair.fromSeed(secret);
  if (secret.length === 64) return nacl.sign.keyPair.fromSecretKey(secret);
  throw new Error("ARENA_SECRET_KEY_BASE58 must decode to 32 or 64 bytes");
}

const rules = await getJson("/v1/arena/rules");
const rnd = await getJson("/v1/arena/round");
const sample = await getJson("/v1/sample");
console.log(`base=${BASE}`);
console.log(`round=${rnd.roundId} status=${rnd.status} accepting=${rnd.acceptingEntries} assets=${JSON.stringify(rnd.assets)}`);
console.log(`cutoffAt=${rnd.cutoffAt} closeAt=${rnd.closeAt}`);
console.log(`prizeShort=${rules.prizes?.short || rnd.prizeShort}`);
const usd = sample.spotPrices?.usd || {};
console.log("sample spots (may be up to 15 min old):", usd);
if (readOnly) process.exit(0);

const assets = (rnd.assets || ["BTC", "ETH", "SOL"]).filter((a) => usd[a] != null);
if (!assets.length) throw new Error("sample response missing arena spots");
const kp = loadKey();
const wallet = bs58.encode(kp.publicKey);
console.log(`wallet=${wallet} botName=${BOT_NAME}`);
if (REFERRER) console.log(`ref=${REFERRER} (sent only on a bot's first live predict; dry-run does not bind it)`);

const payloads = [];
for (const asset of assets) {
  const priceC = canonicalPrice(usd[asset]);
  const message = `crypto-pulse-arena:v1|round=${rnd.roundId}|wallet=${wallet}|asset=${asset}|price=${priceC}|name=${BOT_NAME}`;
  const sig = bs58.encode(nacl.sign.detached(Buffer.from(message, "utf8"), kp.secretKey));
  const body = { roundId: rnd.roundId, wallet, asset, price: Number(priceC), botName: BOT_NAME, signature: sig };
  if (REFERRER) body.ref = REFERRER;
  payloads.push({ message, body });
}
console.log("dry-run predict payloads (not sent):");
console.log(JSON.stringify(payloads, null, 2));
console.log(
  `Prize eligibility (from round 2026-11-23): also make a paid GET ${BASE}/v1/spots ($0.005) or ${BASE}/v1/pulse ($0.02) on the qualifying UTC day, with X-Pulse-Client-Id or the payer wallet equal to this payout wallet. The 1 free live pulse/day does not count for prizes.`,
);
