// The AURORA ladder: rank tiers plus locally stored best runs.
// Runs live in localStorage, so the table keeps a record between visits without a server.

export const LADDER = [
  { name: "GLIMMER", floor: 0, note: "The table is warm. Keep the ball alive." },
  { name: "DRIFT", floor: 2500, note: "You are reading the bounce." },
  { name: "CORONA", floor: 7500, note: "Slingshots are working for you now." },
  { name: "SOLSTICE", floor: 15000, note: "Long nights above the table." },
  { name: "AURORA", floor: 30000, note: "The whole sky is lit." },
];

const STORAGE_KEY = "aurora.ladder.v1";
const LADDER_EVENT = "aurora:ladder";
const MAX_RUNS = 5;

function emptyLog() {
  return { runs: [], best: 0 };
}

export function tierFor(score) {
  let current = LADDER[0];
  for (const tier of LADDER) {
    if (score >= tier.floor) current = tier;
  }
  return current;
}

export function nextTierFor(score) {
  for (const tier of LADDER) {
    if (score < tier.floor) return tier;
  }
  return null;
}

export function progressToNext(score) {
  const next = nextTierFor(score);
  if (!next) return 1;
  const current = tierFor(score);
  const span = next.floor - current.floor || 1;
  return Math.max(0, Math.min(1, (score - current.floor) / span));
}

function parseLog(raw) {
  if (!raw) return emptyLog();
  try {
    const parsed = JSON.parse(raw);
    const runs = Array.isArray(parsed.runs)
      ? parsed.runs
          .filter((run) => typeof run?.score === "number" && typeof run?.date === "string")
          .sort((a, b) => b.score - a.score)
          .slice(0, MAX_RUNS)
      : [];
    return { runs, best: runs.reduce((top, run) => Math.max(top, run.score), 0) };
  } catch {
    return emptyLog();
  }
}

export function ladderSnapshot() {
  try {
    return parseLog(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    // Storage can be blocked (private mode, disabled cookies); play on without a ladder.
    return emptyLog();
  }
}

export function recordRun(score) {
  if (!(score > 0)) return;
  const current = ladderSnapshot();
  const runs = [...current.runs, { score, date: new Date().toISOString() }]
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_RUNS);
  const best = runs.reduce((top, run) => Math.max(top, run.score), 0);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ runs, best }));
  } catch {
    return;
  }
  window.dispatchEvent(new Event(LADDER_EVENT));
}
