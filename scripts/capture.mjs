// Captures the entry screenshots from the statically served game over the Chrome
// DevTools Protocol, at an exact 1280x800 viewport. Node 22+ stdlib only.
//
//   node serve.ts &                 # serves game/ on http://127.0.0.1:8080
//   BASE_URL=http://127.0.0.1:8080 node scripts/capture.mjs screenshots
//
// Each shot is a scripted table state (?shot=<name>) so the frames are reproducible.
// The script fails if the page logs or throws anything, or if the PAYOFF receipt does
// not add up to the score shown in the HUD.

import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME =
  process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:8080";
const OUT_DIR = process.argv[2] ?? "screenshots";
// The names order the shots: the first by name is the cover.
const SHOTS = [
  { file: "1-cover", query: "cover" },
  { file: "2-aim", query: "aim" },
  { file: "3-proof", query: "proof" },
  { file: "4-grand-prize", query: "grand-prize" },
];
const PORT = 9333;
const VIEW = { width: 1280, height: 800 };
const MAX_BYTES = 262144;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class Session {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.waiters = [];
    this.problems = [];
    ws.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(JSON.stringify(message.error)));
        else resolve(message.result);
        return;
      }
      if (message.method === "Runtime.exceptionThrown") {
        const details = message.params.exceptionDetails;
        this.problems.push(details.exception?.description ?? details.text);
      }
      if (message.method === "Runtime.consoleAPICalled" && message.params.type === "error") {
        this.problems.push(
          message.params.args.map((arg) => arg.value ?? arg.description).join(" "),
        );
      }
      if (message.method === "Log.entryAdded" && message.params.entry.level === "error") {
        this.problems.push(message.params.entry.text);
      }
      if (message.method) {
        for (const waiter of [...this.waiters]) {
          if (waiter.method === message.method) {
            this.waiters.splice(this.waiters.indexOf(waiter), 1);
            waiter.resolve(message.params);
          }
        }
      }
    });
  }

  send(method, params = {}, sessionId) {
    const id = this.nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(payload));
    });
  }

  once(method, timeoutMs = 20000) {
    return new Promise((resolve, reject) => {
      const waiter = { method, resolve };
      this.waiters.push(waiter);
      setTimeout(() => {
        const index = this.waiters.indexOf(waiter);
        if (index >= 0) {
          this.waiters.splice(index, 1);
          reject(new Error(`Timed out waiting for ${method}`));
        }
      }, timeoutMs);
    });
  }
}

async function browserWsUrl() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      const info = await response.json();
      if (info.webSocketDebuggerUrl) return info.webSocketDebuggerUrl;
    } catch {
      // Chrome is still booting.
    }
    await sleep(250);
  }
  throw new Error("Chrome never exposed a debugging endpoint");
}

// Reads back what the frame shows: the score, the receipt lines and their sum.
const PROBE = `(() => {
  const lines = [...document.querySelectorAll("#receipt li")].map((li) => {
    const [label, points] = li.children;
    return { line: label.textContent, points: Number(points.textContent.replace(/[^0-9]/g, "")) };
  });
  const total = Number(document.getElementById("receipt-points").textContent.replace(/[^0-9]/g, ""));
  return {
    shot: window.aurora?.shot ?? null,
    score: document.getElementById("hud-score").textContent,
    phase: document.getElementById("hud-phase").textContent,
    tier: document.getElementById("hud-tier").textContent,
    status: document.getElementById("payoff-status").textContent,
    hits: document.getElementById("receipt-hits").textContent,
    lines,
    total,
  };
})()`;

const profile = await mkdtemp(join(tmpdir(), "aurora-shots-"));
const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    "--disable-gpu",
    "--hide-scrollbars",
    "--no-first-run",
    "--no-default-browser-check",
    "--force-device-scale-factor=1",
    `--window-size=${VIEW.width},${VIEW.height}`,
    `--user-data-dir=${profile}`,
    `--remote-debugging-port=${PORT}`,
    "about:blank",
  ],
  { stdio: "ignore" },
);

let session;
try {
  const wsUrl = await browserWsUrl();
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });
  session = new Session(ws);

  const { targetId } = await session.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await session.send("Target.attachToTarget", {
    targetId,
    flatten: true,
  });

  await session.send("Page.enable", {}, sessionId);
  await session.send("Runtime.enable", {}, sessionId);
  await session.send("Log.enable", {}, sessionId);
  await session.send(
    "Emulation.setDeviceMetricsOverride",
    { ...VIEW, deviceScaleFactor: 1, mobile: false },
    sessionId,
  );

  await mkdir(OUT_DIR, { recursive: true });

  for (const { file, query: shot } of SHOTS) {
    session.problems.length = 0;
    const loaded = session.once("Page.loadEventFired");
    await session.send("Page.navigate", { url: `${BASE}/?shot=${shot}` }, sessionId);
    await loaded;
    // A couple of frames for the canvas, fonts and the frozen state to settle.
    await sleep(700);
    const ready = await session.send(
      "Runtime.evaluate",
      { expression: `document.querySelector("canvas")?.width ?? 0`, returnByValue: true },
      sessionId,
    );
    if (!ready.result?.value) throw new Error(`Canvas never sized for shot ${shot}`);

    const probe = await session.send(
      "Runtime.evaluate",
      { expression: PROBE, returnByValue: true, awaitPromise: false },
      sessionId,
    );
    const state = probe.result?.value;
    if (!state) throw new Error(`Probe failed for shot ${shot}`);
    if (session.problems.length) {
      throw new Error(`Page errors on ${shot}:\n${session.problems.join("\n")}`);
    }

    const score = Number(state.score.replace(/[^0-9]/g, ""));
    const lineSum = state.lines.reduce((sum, entry) => sum + entry.points, 0);
    if (lineSum !== score) {
      throw new Error(
        `Receipt does not add up on ${shot}: lines ${lineSum} vs score ${score}`,
      );
    }

    const { data } = await session.send(
      "Page.captureScreenshot",
      {
        format: "jpeg",
        quality: 88,
        optimizeForSpeed: false,
        clip: { x: 0, y: 0, ...VIEW, scale: 1 },
      },
      sessionId,
    );
    const path = join(OUT_DIR, `${file}.jpg`);
    await writeFile(path, Buffer.from(data, "base64"));
    const { size } = await readFile(path).then((buffer) => ({ size: buffer.length }));
    if (size > MAX_BYTES) throw new Error(`${path} is ${size} bytes, over ${MAX_BYTES}`);

    const unitless = state.lines.map((entry) => entry.line).join(", ");
    console.log(
      `${shot.padEnd(12)} score ${String(score).padStart(6)} · ` +
        `${state.lines.length} lines · ${state.hits} · ${state.tier} ${state.phase} · ` +
        `${state.status} · ${size} B`,
    );
    if (unitless) console.log(`             ${unitless}`);
  }
} finally {
  chrome.kill();
  await sleep(300);
  await rm(profile, { recursive: true, force: true });
  console.log("done");
}
