// The AURORA ladder: rank tiers plus locally stored best runs.
// The stored ladder is an external store, read through useSyncExternalStore.

export type Tier = { name: string; floor: number; note: string };

export const LADDER: Tier[] = [
  { name: "GLIMMER", floor: 0, note: "The table is warm. Keep the ball alive." },
  { name: "DRIFT", floor: 2500, note: "You are reading the bounce." },
  { name: "CORONA", floor: 7500, note: "Slingshots are working for you now." },
  { name: "SOLSTICE", floor: 15000, note: "Long nights above the table." },
  { name: "AURORA", floor: 30000, note: "The whole sky is lit." },
];

export type Run = { score: number; date: string };
export type RunLog = { runs: Run[]; best: number };

const STORAGE_KEY = "aurora.ladder.v1";
const LADDER_EVENT = "aurora:ladder";
const MAX_RUNS = 5;

function emptyLog(): RunLog {
  return { runs: [], best: 0 };
}

const SERVER_LOG: RunLog = { runs: [], best: 0 };

export function tierFor(score: number): Tier {
  let current = LADDER[0];
  for (const tier of LADDER) {
    if (score >= tier.floor) current = tier;
  }
  return current;
}

export function nextTierFor(score: number): Tier | null {
  for (const tier of LADDER) {
    if (score < tier.floor) return tier;
  }
  return null;
}

export function progressToNext(score: number): number {
  const next = nextTierFor(score);
  if (!next) return 1;
  const current = tierFor(score);
  const span = next.floor - current.floor || 1;
  return Math.max(0, Math.min(1, (score - current.floor) / span));
}

function parseLog(raw: string | null): RunLog {
  if (!raw) return emptyLog();
  try {
    const parsed = JSON.parse(raw) as Partial<RunLog>;
    const runs = Array.isArray(parsed.runs)
      ? parsed.runs
          .filter(
            (run): run is Run =>
              typeof run?.score === "number" && typeof run?.date === "string",
          )
          .sort((a, b) => b.score - a.score)
          .slice(0, MAX_RUNS)
      : [];
    return { runs, best: runs.reduce((top, run) => Math.max(top, run.score), 0) };
  } catch {
    return emptyLog();
  }
}

function readRaw(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

let cachedRaw: string | null = null;
let cachedLog: RunLog = SERVER_LOG;

export function ladderSnapshot(): RunLog {
  const raw = readRaw();
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedLog = parseLog(raw);
  }
  return cachedLog;
}

export function ladderServerSnapshot(): RunLog {
  return SERVER_LOG;
}

export function subscribeLadder(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(LADDER_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(LADDER_EVENT, onChange);
  };
}

export function recordRun(score: number): void {
  if (typeof window === "undefined" || score <= 0) return;
  const current = ladderSnapshot();
  const runs = [...current.runs, { score, date: new Date().toISOString() }]
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_RUNS);
  const next: RunLog = {
    runs,
    best: runs.reduce((top, run) => Math.max(top, run.score), 0),
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage can be full or blocked; the ladder is a convenience, not state of record.
    return;
  }
  window.dispatchEvent(new Event(LADDER_EVENT));
}
