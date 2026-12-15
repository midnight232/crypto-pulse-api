/**
 * Arena pause switch (added Dec 14, 2026 at Matt's request).
 *
 * ARENA_PAUSED=on in /etc/crypto-pulse.env turns the pause on; unset/off = normal Arena.
 *
 * While on:
 * - The last Arena round is ARENA_PAUSE_LAST_ROUND (default 2026-12-15, the round that closes
 *   00:00 UTC Dec 15 = 6:00 PM CT Dec 14). It is scored normally, and autopaid normally if it
 *   is inside the funded prize window.
 * - Predictions for any later round id are refused with error "arena_paused" (HTTP 403),
 *   starting immediately (so no new entries land on rounds that will not run).
 * - Once the last round has closed (pause "in effect"), later rounds are not scored,
 *   house bots stop entering, and referral payouts are not processed.
 * - Results, history, leaderboards and rules pages stay viewable.
 * - Paid endpoints (/v1/pulse, /v1/spots), /v1/sample, /mcp and /health are not affected.
 *
 * Undo: set ARENA_PAUSED=off (or remove it) and restart crypto-pulse.
 */

export const DEFAULT_PAUSE_LAST_ROUND = "2026-12-15";

export function arenaPauseEnabled() {
  const raw = (process.env.ARENA_PAUSED || "").toLowerCase().trim();
  return raw === "on" || raw === "1" || raw === "true" || raw === "yes";
}

export function arenaPauseLastRound() {
  const raw = (process.env.ARENA_PAUSE_LAST_ROUND || "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : DEFAULT_PAUSE_LAST_ROUND;
}

export function arenaPauseEffectiveAt() {
  return arenaPauseLastRound() + "T00:00:00.000Z";
}

/** True once the pause switch is on AND the last round has closed. */
export function arenaPauseInEffect(now = new Date()) {
  if (!arenaPauseEnabled()) return false;
  return new Date(now).getTime() >= new Date(arenaPauseEffectiveAt()).getTime();
}

/** True when predictions for this round id must be refused because of the pause. */
export function arenaRoundPausedForEntries(roundId) {
  if (!arenaPauseEnabled()) return false;
  return String(roundId) > arenaPauseLastRound();
}

export function arenaPausedMessage() {
  const last = arenaPauseLastRound();
  return (
    "Arena paused: the Crypto Pulse Prediction Arena is paused after round " + last +
    " (which closes " + arenaPauseEffectiveAt() + "). Predictions for rounds after " + last + " are not accepted. " +
    "Round " + last + " was the last round and was scored as usual. Past results stay available at /arena/results and /v1/arena/history. " +
    "The paid market-data API (/v1/pulse, /v1/spots), /v1/sample and /mcp are unaffected."
  );
}

/**
 * Public wording while the Arena is paused (listings update, Dec 15, 2026, at Matt's request).
 * Served text uses this instead of prize amounts and the paid-call prize-eligibility rule.
 */
export const ARENA_PAUSED_PUBLIC_TEXT =
  "The Crypto Pulse Prediction Arena is paused. No rounds or prizes are running right now.";

export function arenaPausedPublicText() {
  return (
    ARENA_PAUSED_PUBLIC_TEXT +
    " Past results stay available at /arena/results and /v1/arena/history. " +
    "The paid market-data API (/v1/pulse, /v1/spots), /v1/sample and /mcp keep working."
  );
}

export function arenaPauseStatus(now = new Date()) {
  const enabled = arenaPauseEnabled();
  return {
    paused: enabled,
    inEffect: arenaPauseInEffect(now),
    lastRoundId: enabled ? arenaPauseLastRound() : null,
    effectiveAt: enabled ? arenaPauseEffectiveAt() : null,
    message: enabled ? arenaPausedMessage() : null,
  };
}
