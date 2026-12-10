// HUD panel rendering. Everything here is derived from the table snapshot, so the
// PAYOFF lines are the same awards the physics engine wrote when the ball hit a bumper.

import { LADDER, nextTierFor, progressToNext, tierFor } from "./ladder.js";

const nf = new Intl.NumberFormat("en-US");
const n = (value) => nf.format(value);

const PHASE_LABEL = { ready: "READY", playing: "LIVE", over: "CLOSED" };

export function createHud(doc) {
  const $ = (id) => doc.getElementById(id);

  const scoreEl = $("hud-score");
  const phaseEl = $("hud-phase");
  const eventEl = $("hud-event");
  const ballEls = [...$("hud-balls").children];

  const payoffStatus = $("payoff-status");
  const receiptEl = $("receipt");
  const receiptEmpty = $("receipt-empty");
  const receiptTotal = $("receipt-total");
  const receiptHits = $("receipt-hits");
  const receiptPoints = $("receipt-points");

  const tierEl = $("hud-tier");
  const progressEl = $("hud-progress");
  const nextEl = $("hud-next");
  const tiersEl = $("tiers");

  const bestEl = $("hud-best");
  const runsEl = $("runs");
  const runsEmpty = $("runs-empty");

  const bannerLive = $("banner-live");
  const bannerOver = $("banner-over");
  const bannerOverNote = $("banner-over-note");

  const tierRows = LADDER.map((tier) => {
    const li = doc.createElement("li");
    const name = doc.createElement("span");
    name.textContent = tier.name;
    const floor = doc.createElement("span");
    floor.className = "tabular";
    floor.textContent = n(tier.floor);
    li.append(name, floor);
    tiersEl.append(li);
    return { tier, li };
  });

  let stateSig = "";
  let receiptSig = "";
  let ladderSig = "";
  let logRef = { runs: [], best: 0 };

  function renderReceipt(ledger, score, hits) {
    const lines = Object.entries(ledger)
      .map(([label, award]) => ({
        label,
        count: award.count,
        unit: award.count ? Math.round(award.points / award.count) : award.points,
        points: award.points,
      }))
      .sort((a, b) => b.points - a.points);
    receiptEl.replaceChildren();
    for (const line of lines) {
      const li = doc.createElement("li");
      const left = doc.createElement("span");
      left.className = "line-label";
      left.textContent = `${line.label} ${line.count} × ${line.unit}`;
      const right = doc.createElement("span");
      right.textContent = n(line.points);
      li.append(left, right);
      receiptEl.append(li);
    }
    receiptEmpty.hidden = lines.length > 0;
    if (lines.length === 0) return;

    receiptTotal.hidden = false;
    receiptHits.textContent = `TOTAL · ${n(hits)} HITS`;
    receiptPoints.textContent = n(score);
  }

  return {
    update(snapshot) {
      const sig = `${snapshot.score}|${snapshot.ballsLeft}|${snapshot.phase}|${snapshot.lastEvent}`;
      if (sig === stateSig) return;
      stateSig = sig;

      scoreEl.textContent = n(snapshot.score);
      bestEl.textContent = `BEST ${n(Math.max(logRef.best, snapshot.score))}`;
      phaseEl.textContent = PHASE_LABEL[snapshot.phase] ?? "";
      eventEl.textContent = snapshot.lastEvent;
      ballEls.forEach((el, index) => {
        el.dataset.live = String(index < snapshot.ballsLeft);
      });

      const hits = Object.values(snapshot.ledger).reduce((sum, award) => sum + award.count, 0);
      const points = Object.values(snapshot.ledger).reduce((sum, award) => sum + award.points, 0);
      const receiptKey = `${snapshot.score}|${hits}|${points}|${Object.keys(snapshot.ledger).length}`;
      if (receiptKey !== receiptSig) {
        receiptSig = receiptKey;
        renderReceipt(snapshot.ledger, snapshot.score, hits);
        payoffStatus.textContent = points === snapshot.score ? "reconciles ✓" : "out of step";
      }

      const tier = tierFor(snapshot.score);
      tierEl.textContent = tier.name;
      progressEl.style.width = `${Math.round(progressToNext(snapshot.score) * 100)}%`;
      const next = nextTierFor(snapshot.score);
      nextEl.textContent = next
        ? `${n(next.floor - snapshot.score)} to ${next.name}`
        : "Top of the ladder — the whole sky is lit.";
      for (const row of tierRows) {
        row.li.dataset.reached = String(snapshot.score >= row.tier.floor);
        row.li.dataset.current = String(row.tier.name === tier.name);
      }

      bannerLive.dataset.show = String(snapshot.phase === "ready");
      bannerOver.dataset.show = String(snapshot.phase === "over");
      if (snapshot.phase === "over") {
        bannerOverNote.textContent = `${n(snapshot.score)} POINTS · SPACE TO REPLAY`;
      }
    },

    updateLadder(log) {
      const sig = JSON.stringify(log);
      if (sig === ladderSig) return;
      ladderSig = sig;
      logRef = log;
      // The best score is shown next to the score, so let the next frame redraw it.
      stateSig = "";

      runsEl.replaceChildren();
      log.runs.forEach((run, index) => {
        const li = doc.createElement("li");
        const rank = doc.createElement("span");
        rank.className = "rank";
        rank.textContent = String(index + 1).padStart(2, "0");
        const value = doc.createElement("span");
        value.className = "tabular";
        value.textContent = n(run.score);
        li.append(rank, value);
        runsEl.append(li);
      });
      runsEmpty.hidden = log.runs.length > 0;
    },
  };
}
