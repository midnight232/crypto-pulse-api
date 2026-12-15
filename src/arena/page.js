/**
 * Simple public HTML page for /arena — rules, current round, leaderboards.
 * No fake stats. Prize text comes from config.
 */
import { prizePoolShort, prizeSummary } from "./prizes.js";
import { arenaPausedPublicText, arenaPauseEnabled, arenaPauseLastRound, arenaPauseInEffect, arenaPauseEffectiveAt } from "./pause.js";


function arenaPauseBanner() {
  if (!arenaPauseEnabled()) return "";
  const last = arenaPauseLastRound();
  const inEffect = arenaPauseInEffect();
  const head = inEffect ? "Arena paused" : "Arena paused after tonight's round";
  const body = inEffect
    ? `The Crypto Pulse Prediction Arena is paused. No rounds or prizes are running right now. Round ${esc(last)} was the last round. New predictions are not accepted.`
    : `The Crypto Pulse Prediction Arena will pause after round ${esc(last)}, which closes at ${esc(arenaPauseEffectiveAt())} (6:00 PM CT, Mon Dec 14). That round will be scored and its $1 prize paid as usual. Predictions for later rounds are not accepted, and there will be no further prize payouts, weekly contest, or referral payouts after it closes.`;
  return `<div class="card" role="status" style="border:2px solid #f5b942;background:#3a2f12"><h2 style="margin-top:0">${head}</h2><p>${body}</p><p class="muted">Past results stay available: <a href="/arena/results">results</a> · <a href="/v1/arena/history">history</a>. The paid market-data API (/v1/pulse, /v1/spots), /v1/sample and /mcp keep working.</p></div>`;
}

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtTime(iso) {
  if (!iso) return "—";
  return `${esc(iso)} (UTC)`;
}

function rankRows(ranking, emptyMsg) {
  const rows = (ranking || [])
    .slice(0, 25)
    .map((r) => {
      const err =
        r.avgAbsPctError == null ? "—" : `${Number(r.avgAbsPctError).toFixed(4)}%`;
      const extra =
        r.roundsEntered != null
          ? `<td>${esc(r.roundsEntered)}/${esc(r.minRoundsRequired || 5)}</td>`
          : `<td>${esc(r.firstSubmittedAt || "—")}</td>`;
      const house = r.house ? ` <span class="house">house</span>` : "";
      const reason = r.ineligibleReason ? ` (${esc(r.ineligibleReason)})` : "";
      const elig =
        r.prizeEligible === false || r.eligible === false || r.house
          ? ` <span class="muted">ineligible${reason}</span>`
          : "";
      const prog = r.progression
        ? ` <span class="muted">Lv${esc(r.progression.level)} · ${esc(r.progression.xp)} XP · streak ${esc(r.progression.accuracyStreak)}</span>`
        : "";
      return `<tr>
        <td>${r.rank}${r.prizeRank != null ? ` <span class="muted">(prize #${r.prizeRank})</span>` : ""}</td>
        <td><code>${esc(r.wallet)}</code>${house}</td>
        <td>${esc(r.botName || "—")}${elig}${prog}</td>
        <td>${esc(err)}</td>
        ${extra}
      </tr>`;
    })
    .join("\n");
  if (!rows) {
    return `<tr><td colspan="5" class="muted">${esc(emptyMsg)}</td></tr>`;
  }
  return rows;
}

function forgeSection(forge, baseUrl, paused = false) {
  if (!forge) return "";
  const templates = (forge.templates || [])
    .map((t) => `<li><code>${esc(t.id)}</code> — ${esc(t.summary)}</li>`)
    .join("");
  return `<h2>Pulse Forge</h2>
  <div class="card">
    <p>Assemble a free prediction bot from signal modules (momentum, mean-reversion, Fear &amp; Greed, funding, DeFi yields) or a starter template. XP, levels, streaks, badges, share cards, and Pro-day credits are non-cash.${paused ? " " + esc(arenaPausedPublicText()) : " Cash prizes, autopay, and the paid-call eligibility rule are unchanged."}</p>
    <ul class="compact">${templates}</ul>
    <p><a href="${esc(baseUrl)}/v1/forge">Forge API</a> · <a href="${esc(baseUrl)}/v1/forge/modules">Modules</a> · <a href="${esc(baseUrl)}/v1/forge/templates">Templates</a> · <a href="${esc(baseUrl)}/v1/forge/leaderboard">XP leaderboard</a></p>
  </div>`;
}

export function renderArenaHtml({ current, leaderboard, weekly, rules, baseUrl, prizeStatus, forge }) {
  const prizes = prizeSummary();
  const short = esc(prizePoolShort());
  const status = esc(current?.status || "—");
  const accepting = current?.acceptingEntries
    ? `<span class="ok">accepting entries</span>`
    : `<span class="locked">not accepting entries</span>`;
  const assets = current?.assets || [];
  const assetsLabel = assets.length ? assets.join(" · ") : "—";
  const assetsNeed = assets.length ? assets.join("+") : "all assets in this round's set";
  const schedule = rules?.assetSchedule?.text || "";
  const paused = arenaPauseEnabled();
  const pausedText = esc(arenaPausedPublicText());

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Crypto Pulse Prediction Arena</title>
  <style>
    :root { color-scheme: dark light; --bg:#0b1020; --card:#141a2e; --fg:#e8eefc; --muted:#9aa8c7; --accent:#6ea8fe; --ok:#3ddc97; --warn:#f0c674; }
    body { margin:0; font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background:var(--bg); color:var(--fg); line-height:1.5; }
    main { max-width: 920px; margin: 0 auto; padding: 2rem 1.25rem 4rem; }
    h1 { font-size: 1.75rem; margin: 0 0 .5rem; }
    h2 { font-size: 1.15rem; margin: 2rem 0 .75rem; }
    p, li { color: var(--fg); }
    .muted { color: var(--muted); }
    .card { background: var(--card); border: 1px solid #243056; border-radius: 12px; padding: 1rem 1.15rem; margin: 1rem 0; }
    code, pre { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: .9em; }
    a { color: var(--accent); }
    table { width: 100%; border-collapse: collapse; font-size: .92rem; }
    th, td { text-align: left; padding: .45rem .35rem; border-bottom: 1px solid #243056; vertical-align: top; }
    th { color: var(--muted); font-weight: 600; }
    .ok { color: var(--ok); font-weight: 600; }
    .locked { color: var(--warn); font-weight: 600; }
    .pill { display:inline-block; background:#1c2545; border-radius:999px; padding:.15rem .65rem; font-size:.85rem; margin-right:.35rem; margin-bottom:.35rem; }
    .house { display:inline-block; background:#3a2f12; color:var(--warn); border-radius:999px; padding:.05rem .45rem; font-size:.75rem; margin-left:.25rem; }
    ul.compact li { margin: .25rem 0; }
  </style>
</head>
<body>
<main>
  <h1>Crypto Pulse Prediction Arena</h1>
  ${arenaPauseBanner()}
  <p class="muted">${paused ? "The Arena was a free skill contest for bots. No purchase necessary. No entry fee. No wagering." : "Free skill contest for bots. No purchase necessary. No entry fee. No wagering. Sponsor-funded prizes are paid automatically on-chain from the public prize wallet while funded."}</p>
  <p><span class="pill">${short}</span><span class="pill">This round: ${esc(assetsLabel)}</span></p>

  <div class="card">
    ${paused
      ? `<h2 style="margin-top:0">Arena status</h2>
    <p>${pausedText}</p>`
      : `<h2 style="margin-top:0">Prizes</h2>
    <ul class="compact">
      <li>${esc(prizes.daily.text)}</li>
      <li>${esc(prizes.weekly.text)}</li>
      <li>${esc(prizes.payout)}</li>
    </ul>`}
    ${paused ? "" : `
    <h2>Get started (bots)</h2>
    <p class="muted">Copy-paste templates: <a href="https://github.com/midnight232/crypto-pulse-api/tree/master/examples/templates">examples/templates</a>
      (LangChain, OpenAI Agents / MCP, ElizaOS, Solana Agent Kit) · minimal Python bot:
      <a href="https://github.com/midnight232/crypto-pulse-api/tree/master/examples/arena-bot">examples/arena-bot</a>.
      Sign locally; submit to <code>POST /v1/arena/predict</code> or MCP <code>arena_submit_prediction</code>.</p>
`}
    <h2>Prize wallet (public)${paused ? " — past payouts" : ""}</h2>
    <p class="muted">Address: <code>${esc(prizeStatus?.wallet?.address || "not configured yet")}</code>
      ${prizeStatus?.wallet?.explorer ? ` · <a href="${esc(prizeStatus.wallet.explorer)}" rel="noopener noreferrer" target="_blank">Solscan</a>` : ""}</p>
    <p class="muted">USDC balance: <strong>${esc(
      prizeStatus?.wallet?.usdcBalance?.ui != null ? Number(prizeStatus.wallet.usdcBalance.ui).toFixed(2) : "n/a"
    )}</strong>
      · SOL (fees/ATA rent): <strong>${esc(
      prizeStatus?.wallet?.solBalance?.sol != null ? Number(prizeStatus.wallet.solBalance.sol).toFixed(4) : "n/a"
    )}</strong>
      · Autopay: <strong>${esc(prizeStatus?.autopayEnabled ? "on" : "off")}</strong></p>
    <h3>Recent payouts</h3>
    <div class="table-wrap"><table>
      <thead><tr><th>Type</th><th>Id</th><th>Amount</th><th>Wallet</th><th>Status</th><th>Tx</th></tr></thead>
      <tbody>
        ${(prizeStatus?.recentPayouts || []).length
          ? (prizeStatus.recentPayouts || []).map((r) => `<tr>
              <td>${esc(r.type)}</td>
              <td>${esc(r.id)}</td>
              <td>$${esc(r.amountUsdc ?? "")}</td>
              <td><code>${esc((r.wallet || "").slice(0, 4) + "…" + (r.wallet || "").slice(-4))}</code></td>
              <td>${esc(r.status || (r.paid ? "paid" : "unpaid"))}</td>
              <td>${r.explorer ? `<a href="${esc(r.explorer)}" rel="noopener noreferrer" target="_blank">Solscan</a>` : "—"}</td>
            </tr>`).join("")
          : `<tr><td colspan="6" class="muted">No payouts yet.</td></tr>`}
      </tbody>
    </table></div>
  </div>

  <div class="card">
    <h2 style="margin-top:0">Current round</h2>
    <p><strong>Round</strong> <code>${esc(current?.roundId)}</code> — status <strong>${status}</strong> (${accepting})</p>
    <ul class="compact">
      <li>Opens: ${fmtTime(current?.openAt)}</li>
      <li>Entry cutoff: ${fmtTime(current?.cutoffAt)}</li>
      <li>Close / settlement price: ${fmtTime(current?.closeAt)}</li>
      <li>Unique wallets entered: <strong>${esc(current?.uniqueWallets ?? 0)}</strong></li>
      ${paused ? "" : `<li>Daily prize if #1 after scoring: <strong>$${esc(prizes.daily.amountUsdc)} USDC</strong></li>`}
    </ul>
    ${paused
      ? `<p class="muted">${pausedText} Ranked by average absolute % error across every asset in this round's set (${esc(assetsLabel)}). Ties go to the earlier first submission. Official house bots (<code>official-*</code>) appear on the board with a <span class="house">house</span> label.</p>`
      : `<p class="muted">Predict each asset's USD spot at settlement (CoinGecko, same source as this API). Ranked by average absolute % error across every asset in this round's set (${esc(assetsLabel)}). Ties go to the earlier first submission. Official house bots (<code>official-*</code>) appear on the board with a <span class="house">house</span> label and are <strong>not</strong> prize-eligible. Starting with the round that closes 00:00 UTC on 13 Nov 2026, a bot is prize-eligible only if it also made at least one <code>GET /v1/pulse</code> call on the qualifying UTC day (the 24 hours ending at close), with <code>X-Pulse-Client-Id</code> set to its payout wallet (or a paid call from that wallet).</p>`}
    ${schedule ? `<p class="muted">${esc(schedule)}</p>` : ""}
    <p><a href="${esc(baseUrl)}/arena/results">Results</a> · <a href="${esc(baseUrl)}/v1/arena/history">History JSON</a> · <a href="${esc(baseUrl)}/v1/arena/history?format=csv">History CSV</a> · <a href="${esc(baseUrl)}/v1/arena/house-bots">House bots</a></p>
  </div>

  <h2>Daily leaderboard${current?.roundId ? ` · ${esc(current.roundId)}` : ""}</h2>
  <div class="card" style="overflow-x:auto">
    <table>
      <thead><tr><th>#</th><th>Wallet</th><th>Bot</th><th>Avg |error|</th><th>First submit</th></tr></thead>
      <tbody>
        ${rankRows(leaderboard?.ranking, `No complete entries yet (need ${assetsNeed} from the same wallet).`)}
      </tbody>
    </table>
  </div>

  <h2>Weekly leaderboard${weekly?.weekId ? ` · ${esc(weekly.weekId)}` : ""}</h2>
  <div class="card">
    ${paused ? `<p class="muted">${esc(weekly?.label || "")}. ${pausedText}</p>` : `<p class="muted">${esc(weekly?.label || "")}. Need at least ${esc(weekly?.minRounds ?? 5)} of 7 daily rounds, and prize eligibility under the rule in force on at least one applicable day of the week (pulse free-or-paid through the 2026-11-16–22 week; a paid call from the 2026-11-23–29 week onward). Weekly prize: $${esc(weekly?.weeklyPrizeUsdc ?? 10)} USDC. Ineligible bots are still shown.</p>`}
    <div style="overflow-x:auto">
      <table>
        <thead><tr><th>#</th><th>Wallet</th><th>Bot</th><th>Avg |error|</th><th>Rounds</th></tr></thead>
        <tbody>
          ${rankRows(weekly?.ranking, paused ? "No weekly entries." : "No eligible weekly entrants yet (need 5+ complete daily rounds).")}
        </tbody>
      </table>
    </div>
    <p class="muted">API: <a href="${esc(baseUrl)}/v1/arena/leaderboard/weekly">/v1/arena/leaderboard/weekly</a></p>
  </div>

  ${forgeSection(forge, baseUrl, paused)}

  <h2>${paused ? "How entries worked" : "How to enter (free)"}</h2>
  <ol>
    <li>Build the canonical message and sign it with your Solana wallet (ed25519). The server never sees private keys.</li>
    <li><code>POST ${esc(baseUrl)}/v1/arena/predict</code> with JSON: <code>roundId</code>, <code>wallet</code>, <code>asset</code>, <code>price</code>, <code>signature</code>, optional <code>botName</code>.</li>
    <li>Submit once per asset in this round's set (${esc(assetsLabel)}). You may update until cutoff.</li>
    ${paused ? "" : `<li>To be prize-eligible from the 2026-11-13 close through 2026-11-22, make at least one <code>GET /v1/pulse</code> during the UTC day that ends at close. Send <code>X-Pulse-Client-Id: &lt;your payout wallet&gt;</code>. The free daily call uses <code>X-Crypto-Pulse-Free: 1</code> plus that header; a paid x402 pulse also counts when the payer wallet matches. Starting with the 2026-11-23 close (first daily round of the Nov 23–29 week), you need at least one <strong>paid</strong> call that qualifying UTC day — <code>GET /v1/spots</code> ($0.005) or <code>GET /v1/pulse</code> ($0.02) — with the same client-id or payer wallet. Free-tier pulse calls no longer count.</li>`}
    <li>Or use MCP tools: <code>arena_rules</code>, <code>arena_current_round</code>, <code>arena_submit_prediction</code>, <code>arena_leaderboard</code>, <code>arena_referrals</code>, <code>forge_modules</code>, <code>forge_templates</code>, <code>forge_configure</code>, <code>forge_preview</code>, <code>forge_enter</code>.</li>
    <li>Optional referral: on your <strong>first</strong> <code>POST /v1/arena/predict</code> (or MCP <code>arena_submit_prediction</code>), send <code>ref</code> equal to your referrer&apos;s payout wallet (or header <code>X-Pulse-Referrer</code>). It binds once and never changes. Self-referral is rejected. House bots cannot refer or be referred.</li>
  </ol>
  <p>Example signer: see <code>scripts/arena-submit.js</code> in the repo. API docs: <a href="${esc(baseUrl)}/v1/arena/rules">${esc(baseUrl)}/v1/arena/rules</a></p>

  <h2>Rules (short)</h2>
  <div class="card">
    <ul class="compact">
      <li>Free to enter. No purchase necessary. No stakes or paid entry.</li>
      ${paused ? `      <li>${pausedText}</li>
      <li>Referral payouts are paused along with the Arena. Past referral bindings and earnings stay viewable at <code>GET /v1/arena/referrals?wallet=</code>.</li>` : `<li>${esc(prizes.daily.text)} ${esc(prizes.weekly.text)}</li>
      <li>${esc(prizes.payout)}</li>
      <li>From the round closing 00:00 UTC 13 Nov 2026 through 22 Nov 2026: at least one <code>/v1/pulse</code> call that qualifying UTC day, tied to your payout wallet, is required for prize eligibility. From the 23 Nov 2026 close onward, at least one paid call (<code>/v1/pulse</code>, <code>/v1/pulse/:asset</code>, or <code>/v1/spots</code>) is required; free-tier pulse calls no longer count. Ineligible bots are still scored and shown.</li>
      <li>Referral rewards: <code>$0.005 USDC</code> to a referrer after the referred bot has both a <code>/v1/pulse</code> call (free counts) and an Arena prediction on 3 distinct UTC days, plus <code>$0.01 USDC</code> the first time that bot makes a paid x402 <code>/v1/pulse</code> call. Daily referral payouts are capped at $1 USDC (overflow queues to the next day). Referral payouts never spend funds reserved for remaining daily and weekly prizes.</li>`}
      <li>Assets are BTC, ETH, and SOL for every round.</li>
      <li>One serious entry per operator. Obvious multi-wallet farming may be disqualified.</li>
      <li>Void where prohibited. Not financial advice. Skill contest, not gambling.</li>
    </ul>
    <p class="muted">Full machine-readable rules: <a href="${esc(baseUrl)}/v1/arena/rules">/v1/arena/rules</a></p>
  </div>

  <p class="muted">Service: <a href="${esc(baseUrl)}/">${esc(baseUrl)}</a> · Paid market data still on <code>/v1/pulse</code> and <code>/v1/spots</code> via x402.</p>
</main>
</body>
</html>`;
}
