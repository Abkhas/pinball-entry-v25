// Boot: build the table, size the canvas, run the fixed-step loop, keep the HUD in step.
// Nothing here touches the network — the page is plain files plus this module graph.

import { AuroraTable, TABLE } from "./table.js";
import { drawTable } from "./render.js";
import { applyShot, isShot, SHOT_LABELS } from "./shots.js";
import { createHud } from "./hud.js";
import { bindInput } from "./input.js";
import { ladderSnapshot, recordRun } from "./ladder.js";

const STEP_MS = 1000 / 60;
// Scripted frames freeze the animation clock, so ?shot= renders the same pixels every time.
const SHOT_CLOCK = 4200;

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d", { alpha: false });
const table = new AuroraTable();
const hud = createHud(document);

const params = new URLSearchParams(window.location.search);
const shotParam = params.get("shot");
const shot = isShot(shotParam) ? shotParam : null;
if (shot) applyShot(table, shot);

function resize() {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  const scale = Math.min(rect.width / TABLE.width, rect.height / TABLE.height) * dpr;
  const ox = (canvas.width - TABLE.width * scale) / 2;
  const oy = (canvas.height - TABLE.height * scale) / 2;
  ctx.setTransform(scale, 0, 0, scale, ox, oy);
}

resize();
new ResizeObserver(resize).observe(canvas);
window.addEventListener("resize", resize);

function launch() {
  if (table.phase === "over") table.resetGame();
  table.launch();
  hud.update(table.snapshot());
}

bindInput({
  win: window,
  canvas,
  getTable: () => table,
  onChange: (snapshot) => hud.update(snapshot),
  onLaunch: launch,
});

document.getElementById("launch").addEventListener("click", launch);
hud.updateLadder(ladderSnapshot());
hud.update(table.snapshot());

// The rules for the scripted frames live in shots.js; expose them for the capture script.
window.aurora = {
  shot,
  labels: SHOT_LABELS,
  score: () => table.snapshot().score,
};

let last = performance.now();
let acc = 0;
let recorded = false;

function frame(now) {
  if (!shot) {
    acc += Math.min(now - last, 120);
    last = now;
    let ticks = 0;
    while (acc >= STEP_MS && ticks < 5) {
      table.step();
      acc -= STEP_MS;
      ticks += 1;
    }
    if (ticks === 5) acc = 0;
  }

  drawTable(ctx, table, shot ? SHOT_CLOCK : now);

  const snapshot = table.snapshot();
  hud.update(snapshot);

  if (snapshot.phase === "over") {
    if (!recorded && !shot) {
      recorded = true;
      recordRun(snapshot.score);
      hud.updateLadder(ladderSnapshot());
    }
  } else {
    recorded = false;
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
