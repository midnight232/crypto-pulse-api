import { arenaPauseEnabled, arenaPausedPublicText } from "./pause.js";
/**
 * Crypto Pulse Prediction Arena — public API used by HTTP + MCP.
 * Free entry. Automatic USDC payouts from the public prize wallet while funded.
 */
import { ArenaStore } from "./store.js";
import {
  arenaRoundPausedForEntries,
  arenaPauseInEffect,
  arenaPauseLastRound,
  arenaPausedMessage,
  arenaPauseStatus,
} from "./pause.js";
import {
  ARENA_ASSETS,
  arenaAssetsForRound,
  describeArenaAssetSchedule,
  arenaRules,
  currentEntryRound,
  parseRoundId,
  prizePoolLabel,
  prizePoolShort,
  prizeSummary,
  recentClosableRoundIds,
  roundStatusAt,
} from "./rounds.js";
import {
  DAILY_PRIZE_USDC,
  WEEKLY_PRIZE_USDC,
  FIRST_WEEK_START,
  currentWeekId,
  weekIdFromRoundId,
  weekBounds,
} from "./prizes.js";
import { buildWeeklyLeaderboard } from "./weekly.js";
import {
  processAutopay,
  listPublicPayoutHistory,
  autopayEnabled,
  weekReadyForPayout,
  dailyRoundInAutopayWindow,
  weeklyInAutopayWindow,
} from "./autopay.js";
import { getPrizeWalletPublicStatus, resolvePrizeWalletAddress } from "./wallet.js";
import { verifyPredictionSignature, buildCanonicalMessage, normalizePrice, normalizeAsset, sanitizeBotName } from "./verify.js";
import { buildLeaderboard, scoreRound } from "./scoring.js";
import {
  HOUSE_BOT_DEFS,
  isHouseEntrant,
  isReservedHouseName,
  isHouseWallet,
  listHouseWalletsPublic,
  startHouseBotScheduler,
  runHouseBotEntries,
  ensureHouseWalletsFile,
  houseBotsEnabled,
} from "./house.js";
import { describePulseEligibilityRule, ineligibleReasonForRound, pulseQualification } from "../pulse-usage.js";
import { publicBaseUrl } from "../discovery.js";
import {
  bindReferral,
  getReferralView as referralViewForWallet,
  getReferrerDashboard,
  getReferralStore,
  refreshReferralProgress,
  processReferralPayouts,
  referralAdminSummary,
  walletHasPrediction,
  describeReferralProgram,
} from "./referrals.js";
import { describeForgeCatalog } from "./forge/signals.js";
import { applyRoundProgress, readProgress, emptyProgress } from "./forge/progress.js";
import { nonCashForReferred, nonCashReferrerSummary } from "./forge/referrals.js";
import { shareUrls } from "./forge/cards.js";

let storeSingleton = null;
let scorerTimer = null;

export function getStore() {
  if (!storeSingleton) storeSingleton = new ArenaStore();
  return storeSingleton;
}

/** Test helper */
export function _setStoreForTests(store) {
  storeSingleton = store;
}

export function getArenaPublicConfig() {
  return {
    assets: arenaAssetsForRound(currentEntryRound().roundId),
    assetSchedule: describeArenaAssetSchedule(),
    prize: prizePoolLabel(),
    prizeShort: prizePoolShort(),
    prizes: prizeSummary(),
    rulesUrl: "/v1/arena/rules",
    pageUrl: "/arena",
    resultsUrl: "/arena/results",
    historyUrl: "/v1/arena/history",
    houseBots: listHouseWalletsPublic(),
    houseBotsNote:
      "Bots named official-* are operator house bots. They appear on the board for transparency but are ineligible for prizes and autopay (house:true, eligible:false).",
    pulseEligibility: describePulseEligibilityRule(),
    forge: {
      catalogUrl: "/v1/forge",
      modulesUrl: "/v1/forge/modules",
      templatesUrl: "/v1/forge/templates",
      note: "Pulse Forge bots, XP, share cards, and non-cash Pro-day credits. Cash prizes, autopay, and paid-call eligibility are unchanged.",
    },
  };
}

export function describeRound(meta, store) {
  const ensured = store.ensureRound(meta);
  const lifecycle = roundStatusAt(meta);
  // Reflect lock in persisted status without clobbering scored.
  if (ensured.status !== "scored") {
    if (lifecycle === "locked" || lifecycle === "closed") {
      if (ensured.status !== lifecycle) store.setRoundStatus(meta.roundId, lifecycle === "closed" ? "locked" : "locked");
    } else if (lifecycle === "open" && ensured.status !== "open") {
      store.setRoundStatus(meta.roundId, "open");
    }
  }
  const round = store.getRound(meta.roundId);
  const { rows, incomplete } = buildLeaderboard(round);
  const assets = arenaAssetsForRound(meta.roundId);
  const pausedForEntries = arenaRoundPausedForEntries(meta.roundId);
  const entryCounts = {};
  for (const a of assets) entryCounts[a] = 0;
  const wallets = new Set();
  for (const p of round.predictions) {
    entryCounts[p.asset] = (entryCounts[p.asset] || 0) + 1;
    wallets.add(p.wallet);
  }
  return {
    roundId: meta.roundId,
    openAt: meta.openAt,
    cutoffAt: meta.cutoffAt,
    closeAt: meta.closeAt,
    status: round.status === "scored" ? "scored" : lifecycle === "upcoming" ? "upcoming" : lifecycle,
    prize: prizePoolLabel(),
    prizeShort: prizePoolShort(),
    prizes: prizeSummary(),
    dailyPrizeUsdc: DAILY_PRIZE_USDC,
    assets,
    entryCounts,
    uniqueWallets: wallets.size,
    closes: round.closes,
    scoredAt: round.scoredAt,
    leaderboardTop: rows.slice(0, 10).map(withProgression),
    incompleteCount: incomplete.length,
    acceptingEntries: lifecycle === "open" && !pausedForEntries,
    ...(pausedForEntries ? { arenaPaused: true, pausedMessage: arenaPausedMessage() } : {}),
    arenaPause: arenaPauseStatus(),
    prizeWinner: rows.find((r) => r.prizeEligible && r.prizeRank === 1) || null,
    houseBotsActive: houseBotsEnabled(),
  };
}

export function getCurrentRound() {
  const store = getStore();
  const meta = currentEntryRound();
  return describeRound(meta, store);
}

export function getRoundById(roundId) {
  const store = getStore();
  const meta = parseRoundId(roundId);
  return describeRound(meta, store);
}

export function getRules() {
  return {
    ...arenaRules(),
    referrals: describeReferralProgram(),
    forge: describeForgeCatalog(),
    arenaPause: arenaPauseStatus(),
  };
}

function safeProgress(wallet) {
  try {
    return readProgress(wallet);
  } catch {
    return emptyProgress(wallet);
  }
}

function withProgression(row) {
  if (!row || !row.wallet) return row;
  return { ...row, progression: safeProgress(row.wallet) };
}

function withShare(roundId, row) {
  const decorated = withProgression(row);
  if (!decorated?.wallet) return decorated;
  const links = shareUrls({ baseUrl: "", roundId, wallet: decorated.wallet });
  return {
    ...decorated,
    share: {
      ref: decorated.wallet,
      cardPath: links.cardPath,
      pagePath: links.pagePath,
      streakCardPath: links.streakCardPath,
      streakPagePath: links.streakPagePath,
    },
  };
}

function withNonCashReferral(view, wallet, opts = {}) {
  if (!view || typeof view !== "object") return view;
  try {
    return {
      ...view,
      nonCash: nonCashForReferred(wallet, {
        arenaStore: opts.arenaStore || getStore(),
        referralStore: opts.store,
      }),
    };
  } catch {
    return view;
  }
}

export function getReferralView(wallet, opts = {}) {
  const arenaStore = opts.arenaStore || getStore();
  const view = referralViewForWallet(wallet, { ...opts, arenaStore });
  return withNonCashReferral(view, wallet, { ...opts, arenaStore });
}

export function getLeaderboard(roundId) {
  const store = getStore();
  const meta = parseRoundId(roundId || currentEntryRound().roundId);
  store.ensureRound(meta);
  const round = store.getRound(meta.roundId);
  const { rows, incomplete, prizeWinner } = buildLeaderboard(round);
  const ranking = rows.map((row) => withShare(meta.roundId, row));
  return {
    roundId: meta.roundId,
    status: round.status,
    closes: round.closes,
    scoredAt: round.scoredAt,
    prize: prizePoolLabel(),
    prizeShort: prizePoolShort(),
    dailyPrizeUsdc: DAILY_PRIZE_USDC,
    ranking,
    incomplete: incomplete.map((r) => {
      const house = isHouseEntrant({ wallet: r.wallet, botName: r.botName });
      const pulse = pulseQualification({ wallet: r.wallet, roundId: meta.roundId });
      const prizeEligible = !house && pulse.qualified;
      let ineligibleReason = null;
      if (house) ineligibleReason = "house bot";
      else if (pulse.applies && !pulse.qualified) ineligibleReason = ineligibleReasonForRound(meta.roundId);
      return {
        ...r,
        house,
        pulseQualified: pulse.qualified,
        prizeEligible,
        eligible: prizeEligible,
        ineligibleReason,
        progression: safeProgress(r.wallet),
      };
    }),
    prizeWinner: ranking.find((r) => r.prizeEligible && r.prizeRank === 1) || prizeWinner || null,
    pulseEligibility: describePulseEligibilityRule(),
    houseBotsNote: arenaPauseEnabled()
      ? "Rows with house:true are official operator bots, shown for transparency. " + arenaPausedPublicText()
      : "Rows with house:true / eligible:false are official operator bots and cannot win prizes. Starting with round 2026-11-13, prize eligibility also requires a qualifying market-data call on the UTC day that ends at closeAt (X-Pulse-Client-Id or payer wallet = payout wallet): a /v1/pulse call (free or paid) through round 2026-11-22, and at least one paid call (GET /v1/pulse, /v1/pulse/:asset, or /v1/spots) from round 2026-11-23 onward.",
  };
}

export function getWeeklyLeaderboard(weekId) {
  const store = getStore();
  const board = buildWeeklyLeaderboard(store, weekId || undefined);
  const ranking = (board.ranking || []).map(withProgression);
  const prizeWinner = ranking.find((r) => r.prizeEligible && r.prizeRank === 1) || null;
  return {
    ...board,
    ranking,
    ineligible: ranking.filter((r) => !r.prizeEligible),
    winner: prizeWinner,
    prizeWinner,
  };
}

export function signingHelp(example = {}) {
  const round = example.roundId || currentEntryRound().roundId;
  const wallet = example.wallet || "<base58-solana-pubkey>";
  const asset = example.asset || "BTC";
  const priceCanonical = example.priceCanonical || "100000";
  const botName = example.botName || "";
  const message = buildCanonicalMessage({
    roundId: round,
    wallet,
    asset,
    priceCanonical,
    botName,
  });
  return {
    algorithm: "ed25519 (Solana wallet keypair)",
    encoding: "signature as base58",
    message,
    note: "Sign the exact UTF-8 bytes of message. Server never receives private keys.",
  };
}

/**
 * Submit or update a prediction. Throws errors with .code and .status.
 */

/**
 * Machine-readable prize-eligibility notice for predict / entry responses.
 * Existing fields stay unchanged; this object is additive.
 *
 * House bots: applicable=false, no warning (notice is not applicable).
 */
export function buildPrizeEligibility({ wallet, botName, roundId, baseUrl, req } = {}) {
  const base = String(baseUrl || publicBaseUrl(req) || "https://cryptopulseapi.com").replace(/\/$/, "");
  let meta;
  try {
    meta = parseRoundId(roundId || currentEntryRound().roundId);
  } catch {
    meta = currentEntryRound();
  }
  const w = String(wallet || "").trim();
  const house = isHouseEntrant({ wallet: w, botName });
  const pulse = pulseQualification({ wallet: w, roundId: meta.roundId });
  const docs = `${base}/v1/arena/rules`;
  const clientId = w || "<payout wallet>";
  const rule = pulse.rule || "none";
  const howToPaid =
    `GET ${base}/v1/spots ($0.005) or GET ${base}/v1/pulse ($0.02) as a paid x402 call, with X-Pulse-Client-Id: ${clientId} (or pay from that payout wallet). Free-tier pulse calls no longer count starting with round 2026-11-23`;
  const howToPulse =
    `GET ${base}/v1/pulse with headers X-Crypto-Pulse-Free: 1 and X-Pulse-Client-Id: ${clientId}`;
  const howTo = rule === "paid" ? howToPaid : howToPulse;
  const deadline = meta.closeAt;
  if (house) {
    return {
      eligible: false,
      applicable: false,
      rule,
      requirement:
        "Official house bots (official-*) are never prize-eligible; this prize-eligibility notice is not applicable.",
      howTo,
      deadline,
      docs,
    };
  }
  const applies = pulse.applies;
  const eligible = Boolean(pulse.qualified);
  let requirement;
  if (rule === "paid") {
    requirement =
      "To be prize-eligible for this daily round, make at least one paid call (GET /v1/spots at $0.005, GET /v1/pulse at $0.02, or GET /v1/pulse/:asset) during the qualifying UTC day (the 24 hours ending at closeAt), with X-Pulse-Client-Id or the payer wallet equal to your payout wallet. Free-tier pulse calls do not count.";
  } else if (rule === "pulse") {
    requirement =
      "To be prize-eligible for this daily round, make at least one GET /v1/pulse call during the qualifying UTC day (the 24 hours ending at closeAt), with X-Pulse-Client-Id or the payer wallet equal to your payout wallet.";
  } else {
    requirement =
      "The prize-eligibility call rule does not apply to this already-closed or pre-enforcement round.";
  }
  return {
    eligible,
    applicable: applies,
    rule,
    requirement,
    howTo,
    deadline,
    docs,
  };
}

export function prizeEligibilityWarning(info) {
  if (!info || info.applicable === false || info.eligible) return null;
  if (info.rule === "paid") {
    return (
      `Not prize-eligible: no paid call this qualifying UTC day. ${info.howTo} before ${info.deadline}. See ${info.docs}`
    );
  }
  return (
    `Not prize-eligible: no /v1/pulse call this qualifying UTC day. ${info.howTo} before ${info.deadline}. See ${info.docs}`
  );
}

/** Additive: attaches prizeEligibility (and warning when not eligible) without removing existing fields. */
export function decorateWithPrizeEligibility(body, ctx = {}) {
  // While the Arena is paused there are no rounds, prizes, or prize-eligibility rule,
  // so do not attach paid-call requirements or "not prize-eligible" warnings.
  if (arenaPauseEnabled()) {
    return {
      ...body,
      arenaPaused: true,
      prizeEligibility: {
        arenaPaused: true,
        applicable: false,
        status: arenaPausedPublicText(),
        note: "There is no prize-eligibility rule to meet while the Arena is paused.",
      },
    };
  }
  const prizeEligibility = buildPrizeEligibility(ctx);
  const warning = prizeEligibilityWarning(prizeEligibility);
  const out = { ...body, prizeEligibility };
  if (warning) out.warning = warning;
  return out;
}

export function applyPrizeEligibilityHeaders(res, payload) {
  if (!res || !payload?.warning) return;
  const notice = String(payload.warning).replace(/[\r\n]+/g, " ").slice(0, 500);
  res.set("X-Arena-Notice", notice);
  const safe = notice.replace(/["\\]/g, "'");
  res.set("Warning", `299 crypto-pulse-api "${safe}"`);
}

export function getArenaEntry({ wallet, roundId, botName, baseUrl, req } = {}) {
  const w = String(wallet || "").trim();
  if (!w) {
    throw Object.assign(new Error("wallet required"), { code: "missing_wallet", status: 400 });
  }
  const store = getStore();
  let meta;
  try {
    meta = parseRoundId(roundId || currentEntryRound().roundId);
  } catch {
    throw Object.assign(new Error("invalid roundId"), { code: "invalid_round", status: 400 });
  }
  store.ensureRound(meta);
  const round = store.getRound(meta.roundId);
  const preds = (round.predictions || []).filter((p) => p.wallet === w);
  const displayName = botName || preds[0]?.botName || null;
  const house = preds.some((p) => p.house) || isHouseEntrant({ wallet: w, botName: displayName });
  const assets = arenaAssetsForRound(meta.roundId);
  const assetsPresent = assets.filter((a) => preds.some((p) => p.asset === a));
  const payload = {
    roundId: meta.roundId,
    openAt: meta.openAt,
    cutoffAt: meta.cutoffAt,
    closeAt: meta.closeAt,
    status: round.status === "scored" ? "scored" : roundStatusAt(meta),
    wallet: w,
    botName: displayName,
    house,
    assets,
    assetsPresent,
    complete: assets.every((a) => assetsPresent.includes(a)),
    predictions: preds.map((p) => ({
      asset: p.asset,
      price: p.price,
      submittedAt: p.submittedAt,
      updatedAt: p.updatedAt,
    })),
  };
  const out = decorateWithPrizeEligibility(payload, {
    wallet: w,
    botName: displayName,
    roundId: meta.roundId,
    baseUrl,
    req,
  });
  out.referral = getReferralView(w, { arenaStore: store });
  return out;
}

export function submitPrediction(body) {
  const store = getStore();
  const roundId = String(body.roundId || "").trim();
  if (!roundId) {
    throw Object.assign(new Error("roundId required"), { code: "missing_round", status: 400 });
  }
  let meta;
  try {
    meta = parseRoundId(roundId);
  } catch {
    throw Object.assign(new Error("invalid roundId"), { code: "invalid_round", status: 400 });
  }
  if (arenaRoundPausedForEntries(roundId)) {
    throw Object.assign(new Error(arenaPausedMessage()), {
      code: "arena_paused",
      status: 403,
      lifecycle: roundStatusAt(meta),
      cutoffAt: meta.cutoffAt,
    });
  }
  store.ensureRound(meta);
  const lifecycle = roundStatusAt(meta);
  // Persist accurate lifecycle so locked/closed rounds are not left marked "open".
  if (lifecycle === "locked" || lifecycle === "closed") {
    const round = store.getRound(meta.roundId);
    if (round && round.status !== "scored") store.setRoundStatus(meta.roundId, "locked");
  }
  if (lifecycle !== "open") {
    throw Object.assign(
      new Error(`round is ${lifecycle}; entries only accepted while open (before cutoff)`),
      { code: "round_not_open", status: 403, lifecycle, cutoffAt: meta.cutoffAt },
    );
  }

  let verified;
  try {
    verified = verifyPredictionSignature({
      roundId,
      wallet: body.wallet,
      asset: body.asset,
      price: body.price,
      botName: body.botName,
      signature: body.signature,
    });
  } catch (err) {
    throw Object.assign(new Error(err.message), {
      code: err.code || "verify_failed",
      status: 400,
    });
  }

  // Reserve official-* names for configured house wallets only.
  if (isReservedHouseName(verified.botName) && !isHouseWallet(verified.wallet)) {
    throw Object.assign(
      new Error("botName prefix official- is reserved for Crypto Pulse house bots"),
      { code: "reserved_bot_name", status: 403 },
    );
  }

  const firstEntry = !walletHasPrediction(store, verified.wallet);
  const ref = String(body.ref || "").trim();
  if (firstEntry && ref) {
    bindReferral({
      referred: verified.wallet,
      referrer: ref,
      botName: verified.botName,
      arenaStore: store,
    });
  }

  const house = isHouseEntrant({ wallet: verified.wallet, botName: verified.botName });
  const pulse = pulseQualification({ wallet: verified.wallet, roundId });
  const prizeEligible = !house && pulse.qualified;
  let ineligibleReason = null;
  if (house) ineligibleReason = "house bot";
  else if (pulse.applies && !pulse.qualified) ineligibleReason = ineligibleReasonForRound(meta.roundId);
  const { created, prediction } = store.upsertPrediction(roundId, {
    wallet: verified.wallet,
    botName: verified.botName,
    asset: verified.asset,
    price: verified.price,
    priceCanonical: verified.priceCanonical,
    message: verified.message,
    signature: verified.signature,
    house,
  });

  refreshReferralProgress({ wallet: prediction.wallet, arenaStore: store });
  const referral = getReferralView(prediction.wallet, { arenaStore: store });

  return decorateWithPrizeEligibility(
    {
      ok: true,
      created,
      updated: !created,
      roundId,
      cutoffAt: meta.cutoffAt,
      closeAt: meta.closeAt,
      referral,
      prediction: {
        wallet: prediction.wallet,
        botName: prediction.botName,
        asset: prediction.asset,
        price: prediction.price,
        house: Boolean(prediction.house || house),
        pulseQualified: pulse.qualified,
        prizeEligible,
        eligible: prizeEligible,
        ineligibleReason,
        submittedAt: prediction.submittedAt,
        updatedAt: prediction.updatedAt,
      },
    },
    { wallet: prediction.wallet, botName: prediction.botName, roundId },
  );
}

function storedPayoutRow(store, type, id) {
  const all = store.listPayouts();
  const bucket = type === "weekly" ? all.weekly || {} : all.daily || {};
  return Object.prototype.hasOwnProperty.call(bucket, id) ? bucket[id] : null;
}

function dailyRoundClosed(roundId, now) {
  try {
    return now.getTime() >= new Date(parseRoundId(roundId).closeAt).getTime();
  } catch {
    return false;
  }
}

/**
 * Display-only payout status for the admin export.
 * Does not write payout records or change autopay behavior.
 */
function exportPayoutStatus({ stored, closedAndScored, hasEligibleWinner, inWindow }) {
  const paid = Boolean(stored?.paid || stored?.status === "paid");
  if (paid) return "paid";
  if (stored?.status && stored.status !== "unpaid") return stored.status;
  if (!closedAndScored) return "pending";
  if (!hasEligibleWinner) return "skipped";
  if (!inWindow) return "outside_window";
  return stored?.status || "unpaid";
}

export function exportWinners({ roundId, weekId, now = new Date() } = {}) {
  const store = getStore();
  const at = now instanceof Date ? now : new Date(now);
  const payoutNote = autopayEnabled()
    ? "Automatic on-chain USDC payouts from the public prize wallet while funded and within the program window. Insufficient balance is recorded as unpaid/owed. Kill switch: ARENA_AUTOPAY=off."
    : "Autopay is disabled (ARENA_AUTOPAY=off). Eligible prizes are recorded as unpaid until re-enabled or paid manually.";

  const daily = [];
  const roundIds = store.listRoundIds().sort();
  for (const id of roundIds) {
    const board = getLeaderboard(id);
    const winner = board.prizeWinner || board.ranking.find((r) => r.prizeEligible) || null;
    const stored = storedPayoutRow(store, "daily", id);
    const payout = stored || store.getPayout("daily", id);
    const closedAndScored = board.status === "scored" && dailyRoundClosed(id, at);
    const hasEligibleWinner = Boolean(winner);
    const inWindow = dailyRoundInAutopayWindow(id);
    const payoutStatus = exportPayoutStatus({ stored, closedAndScored, hasEligibleWinner, inWindow });
    const eligible = hasEligibleWinner && closedAndScored;
    const note =
      payout.note ||
      (closedAndScored && !hasEligibleWinner ? "no_eligible_winner" : payout.note);
    daily.push({
      type: "daily",
      roundId: id,
      status: board.status,
      scoredAt: board.scoredAt,
      amountUsdc: payout.amountUsdc ?? DAILY_PRIZE_USDC,
      wallet: payout.wallet || winner?.wallet || null,
      botName: payout.botName || winner?.botName || null,
      score: payout.score ?? winner?.avgAbsPctError ?? null,
      paid: Boolean(payout.paid || payout.status === "paid"),
      payoutStatus,
      paidAt: payout.paidAt,
      pendingAt: payout.pendingAt || null,
      txSignature: payout.txSignature || null,
      explorer: payout.explorer || null,
      paidUtcDay: payout.paidUtcDay || null,
      error: payout.error || null,
      note,
      closed: closedAndScored,
      eligible,
    });
  }

  const weeks = new Set([FIRST_WEEK_START, currentWeekId(at)]);
  for (const id of roundIds) {
    try {
      weeks.add(weekIdFromRoundId(id));
    } catch {
      /* ignore */
    }
  }
  for (const wid of Object.keys(store.listPayouts().weekly || {})) weeks.add(wid);
  if (weekId) weeks.add(weekId);

  const weekly = [];
  for (const wid of [...weeks].sort()) {
    if (wid < FIRST_WEEK_START) continue;
    const board = getWeeklyLeaderboard(wid);
    const winner = board.winner;
    const stored = storedPayoutRow(store, "weekly", wid);
    const payout = stored || store.getPayout("weekly", wid);
    const closedAndScored = weekReadyForPayout(store, wid, at);
    const hasEligibleWinner = Boolean(winner) && winner.avgAbsPctError != null;
    const inWindow = weeklyInAutopayWindow(wid);
    const payoutStatus = exportPayoutStatus({ stored, closedAndScored, hasEligibleWinner, inWindow });
    const eligible = hasEligibleWinner && closedAndScored;
    const note =
      payout.note ||
      (closedAndScored && !hasEligibleWinner ? "no_eligible_winner" : payout.note);
    weekly.push({
      type: "weekly",
      weekId: wid,
      startRoundId: board.startRoundId,
      endRoundId: board.endRoundId,
      amountUsdc: payout.amountUsdc ?? WEEKLY_PRIZE_USDC,
      wallet: payout.wallet || winner?.wallet || null,
      botName: payout.botName || winner?.botName || null,
      score: payout.score ?? winner?.avgAbsPctError ?? null,
      roundsEntered: winner?.roundsEntered ?? 0,
      paid: Boolean(payout.paid || payout.status === "paid"),
      payoutStatus,
      paidAt: payout.paidAt,
      pendingAt: payout.pendingAt || null,
      txSignature: payout.txSignature || null,
      explorer: payout.explorer || null,
      paidUtcDay: payout.paidUtcDay || null,
      error: payout.error || null,
      note,
      closed: closedAndScored,
      eligible,
    });
  }

  const dailyOut = roundId ? daily.filter((d) => d.roundId === roundId) : daily;
  const weeklyOut = weekId ? weekly.filter((w) => w.weekId === weekId) : weekly;
  const rows = [...dailyOut, ...weeklyOut];
  const owedUnpaid = rows.filter(
    (x) =>
      x.closed &&
      x.eligible &&
      !x.paid &&
      (x.payoutStatus === "unpaid" || x.payoutStatus === "insufficient"),
  );
  const pending = rows.filter((x) => !x.closed && !x.paid && x.payoutStatus === "pending");
  return {
    prize: prizePoolLabel(),
    prizeShort: prizePoolShort(),
    prizes: prizeSummary(),
    payoutNote,
    daily: dailyOut,
    weekly: weeklyOut,
    owedUnpaid,
    pending,
    prizeWallet: resolvePrizeWalletAddress(),
    autopayEnabled: autopayEnabled(),
    referrals: referralAdminSummary({ arenaStore: store }),
  };
}

export async function getPrizeStatus() {
  const store = getStore();
  const wallet = await getPrizeWalletPublicStatus();
  return {
    autopayEnabled: autopayEnabled(),
    wallet,
    recentPayouts: listPublicPayoutHistory(store, { limit: 40 }),
  };
}

export function setPayoutAdmin({ type, id, paid, note }) {
  const store = getStore();
  if (type !== "daily" && type !== "weekly") {
    throw Object.assign(new Error("type must be daily or weekly"), { code: "invalid_type", status: 400 });
  }
  if (!id) {
    throw Object.assign(new Error("id required (roundId or weekId)"), { code: "missing_id", status: 400 });
  }
  if (typeof paid !== "boolean") {
    throw Object.assign(new Error("paid must be boolean"), { code: "invalid_paid", status: 400 });
  }
  const row = store.setPayout(type, id, { paid, note });
  return { ok: true, type, id, ...row };
}

export function deletePredictionAdmin({ roundId, wallet, asset }) {
  const store = getStore();
  return store.deletePrediction(roundId, wallet, asset || null);
}

export function deleteReferralAdmin({ wallet }) {
  const w = String(wallet || "").trim();
  if (!w) {
    throw Object.assign(new Error("wallet required"), { code: "missing_wallet", status: 400 });
  }
  const deleted = getReferralStore().deleteBinding(w);
  return { ok: true, deleted, wallet: w };
}

export function getReferrerDashboardForRequest(wallet) {
  const arenaStore = getStore();
  const dash = getReferrerDashboard(wallet, { arenaStore });
  const nonCash = nonCashReferrerSummary(wallet, { arenaStore });
  const byWallet = new Map(nonCash.referred.map((row) => [row.wallet, row]));
  const { referred: _rows, ...nonCashSummary } = nonCash;
  return {
    ...dash,
    referred: dash.referred.map((row) => ({
      ...row,
      nonCash: byWallet.get(row.wallet) || null,
    })),
    nonCash: nonCashSummary,
  };
}

export { getReferrerDashboard, processReferralPayouts };

export async function runDueScoring() {
  const store = getStore();
  // Only score rounds that already exist in the store (created when someone entered
  // or when the current round was described). Skip empty historical ids so we do
  // not hammer CoinGecko on every process start.
  const known = new Set(store.listRoundIds());
  const ids = [...known].filter((id) => {
    try {
      const meta = parseRoundId(id);
      return Date.now() >= new Date(meta.closeAt).getTime();
    } catch {
      return false;
    }
  });
  const results = [];
  for (const id of ids) {
    const round = store.getRound(id);
    if (!round) continue;
    if (round.status === "scored") {
      try {
        applyRoundProgress(store, id);
      } catch (err) {
        console.error(
          JSON.stringify({ event: "forge_progress_error", roundId: id, error: String(err?.message || err) }),
        );
      }
      results.push({ roundId: id, skipped: true });
      continue;
    }
    if (arenaPauseInEffect() && id > arenaPauseLastRound()) {
      // Arena paused: rounds after the last round are not scored.
      results.push({ roundId: id, skipped: true, paused: true });
      continue;
    }
    if (!round.predictions.length) {
      store.setRoundStatus(id, "scored");
      results.push({ roundId: id, ok: true, empty: true });
      continue;
    }
    try {
      const r = await scoreRound(store, id);
      try {
        applyRoundProgress(store, id);
      } catch (progressErr) {
        console.error(
          JSON.stringify({
            event: "forge_progress_error",
            roundId: id,
            error: String(progressErr?.message || progressErr),
          }),
        );
      }
      results.push(r);
    } catch (err) {
      results.push({ roundId: id, ok: false, error: String(err?.message || err) });
      console.error(
        JSON.stringify({ event: "arena_score_error", roundId: id, error: String(err?.message || err) }),
      );
    }
  }
  let autopay = null;
  try {
    autopay = await processAutopay(store);
  } catch (err) {
    autopay = { ok: false, error: String(err?.message || err) };
    console.error(JSON.stringify({ event: "arena_autopay_tick_error", error: String(err?.message || err) }));
  }
  let referrals = null;
  try {
    referrals = arenaPauseInEffect()
      ? { ok: true, mode: "off", paused: true, results: [] }
      : await processReferralPayouts(store);
    if (referrals?.results?.length) {
      console.log(
        JSON.stringify({
          event: "arena_referral_tick",
          mode: referrals.mode,
          prizeReserveUsdc: referrals.prizeReserveUsdc,
          spentTodayUsdc: referrals.spentTodayUsdc,
          results: referrals.results.length,
        }),
      );
    }
  } catch (err) {
    referrals = { ok: false, error: String(err?.message || err) };
    console.error(JSON.stringify({ event: "arena_referral_tick_error", error: String(err?.message || err) }));
  }
  return { scoring: results, autopay, referrals };
}

export function startArenaScorer({ intervalMs = 60_000 } = {}) {
  if (scorerTimer) return;
  const tick = () => {
    runDueScoring().catch((err) => {
      console.error(JSON.stringify({ event: "arena_scorer_tick_error", error: String(err?.message || err) }));
    });
  };
  tick();
  scorerTimer = setInterval(tick, intervalMs);
  if (typeof scorerTimer.unref === "function") scorerTimer.unref();
  console.log(JSON.stringify({ event: "arena_scorer_started", intervalMs }));
  startHouseBotScheduler({
    submitPrediction,
    getStore,
  });
}

export function stopArenaScorer() {
  if (scorerTimer) {
    clearInterval(scorerTimer);
    scorerTimer = null;
  }
}


/**
 * Full public results for a round: closes, every prediction with score, winner, payout.
 */
export function getRoundResults(roundId) {
  const store = getStore();
  const meta = parseRoundId(roundId || currentEntryRound().roundId);
  store.ensureRound(meta);
  const round = store.getRound(meta.roundId);
  const board = getLeaderboard(meta.roundId);
  const payout = store.getPayout("daily", meta.roundId);
  const predictions = (round.predictions || []).map((p) => {
    const house = Boolean(p.house) || isHouseEntrant({ wallet: p.wallet, botName: p.botName });
    const pulse = pulseQualification({ wallet: p.wallet, roundId: meta.roundId });
    const prizeEligible = !house && pulse.qualified;
    let ineligibleReason = null;
    if (house) ineligibleReason = "house bot";
    else if (pulse.applies && !pulse.qualified) ineligibleReason = ineligibleReasonForRound(meta.roundId);
    return {
      wallet: p.wallet,
      botName: p.botName,
      asset: p.asset,
      price: p.price,
      absPctError: p.absPctError,
      submittedAt: p.submittedAt,
      updatedAt: p.updatedAt,
      house,
      pulseQualified: pulse.qualified,
      prizeEligible,
      eligible: prizeEligible,
      ineligibleReason,
    };
  });
  const ranking = (board.ranking || []).map((row) => withShare(meta.roundId, row));
  const prizeWinner = ranking.find((r) => r.prizeEligible && r.prizeRank === 1) || null;
  return {
    roundId: meta.roundId,
    openAt: meta.openAt,
    cutoffAt: meta.cutoffAt,
    closeAt: meta.closeAt,
    status: round.status,
    assets: arenaAssetsForRound(meta.roundId),
    closes: round.closes,
    scoredAt: round.scoredAt,
    source: round.closes?.source || null,
    predictions: predictions.map((p) => ({ ...p, progression: safeProgress(p.wallet) })),
    ranking,
    incomplete: (board.incomplete || []).map(withProgression),
    prizeWinner,
    displayLeader: ranking[0] || null,
    payout: {
      amountUsdc: payout.amountUsdc ?? DAILY_PRIZE_USDC,
      wallet: payout.wallet || prizeWinner?.wallet || null,
      botName: payout.botName || prizeWinner?.botName || null,
      paid: Boolean(payout.paid || payout.status === "paid"),
      payoutStatus: payout.status || (payout.paid ? "paid" : "unpaid"),
      paidAt: payout.paidAt || null,
      txSignature: payout.txSignature || null,
      explorer: payout.explorer || null,
      note: payout.note || null,
      error: payout.error || null,
    },
    houseBots: listHouseWalletsPublic(),
    houseBotsNote:
      "official-* house bots are shown for transparency and are never prize-eligible or autopaid.",
  };
}

/**
 * Rate-limited public history of rounds / predictions / results.
 */
export function getArenaHistory({ limit = 30, includePredictions = true } = {}) {
  const store = getStore();
  const ids = store.listRoundIds().sort().reverse().slice(0, Math.min(100, Math.max(1, Number(limit) || 30)));
  const rounds = ids.map((id) => {
    const r = getRoundResults(id);
    if (!includePredictions) {
      const { predictions, ...rest } = r;
      return { ...rest, predictionCount: (predictions || []).length };
    }
    return r;
  });
  return {
    count: rounds.length,
    houseBots: listHouseWalletsPublic(),
    rounds,
  };
}

export function arenaHistoryToCsv(history) {
  const lines = [
    "roundId,status,scoredAt,asset,wallet,botName,house,eligible,predicted,actual,absPctError,prizeWinnerWallet,payoutStatus,txSignature,explorer",
  ];
  for (const round of history.rounds || []) {
    const closes = round.closes || {};
    const win = round.prizeWinner?.wallet || "";
    const pay = round.payout || {};
    const preds = round.predictions || [];
    if (!preds.length) {
      lines.push(
        [
          round.roundId,
          round.status,
          round.scoredAt || "",
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          win,
          pay.payoutStatus || "",
          pay.txSignature || "",
          pay.explorer || "",
        ].join(","),
      );
      continue;
    }
    for (const p of preds) {
      lines.push(
        [
          round.roundId,
          round.status,
          round.scoredAt || "",
          p.asset,
          p.wallet,
          JSON.stringify(p.botName || ""),
          Boolean(p.house),
          Boolean(p.eligible),
          p.price ?? "",
          closes[p.asset] ?? "",
          p.absPctError ?? "",
          win,
          pay.payoutStatus || "",
          pay.txSignature || "",
          pay.explorer || "",
        ].join(","),
      );
    }
  }
  return lines.join("\n") + "\n";
}

export async function triggerHouseBotEntries() {
  return runHouseBotEntries({ submitPrediction, getStore });
}

// Re-exports useful for scripts/MCP
export {
  ARENA_ASSETS,
  arenaAssetsForRound,
  describeArenaAssetSchedule,
  buildCanonicalMessage,
  normalizePrice,
  normalizeAsset,
  sanitizeBotName,
  verifyPredictionSignature,
  parseRoundId,
  currentEntryRound,
  processAutopay,
  listPublicPayoutHistory,
  autopayEnabled,
  getPrizeWalletPublicStatus,
  resolvePrizeWalletAddress,
  HOUSE_BOT_DEFS,
  listHouseWalletsPublic,
  isHouseEntrant,
  houseBotsEnabled,
  ensureHouseWalletsFile,
};
