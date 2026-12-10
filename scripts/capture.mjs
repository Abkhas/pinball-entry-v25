// Captures the entry screenshots from the running game over the Chrome DevTools
// Protocol, at an exact 1440x900 viewport. Node 22+ stdlib only.
//
//   BASE_URL=http://127.0.0.1:3100 node scripts/capture.mjs screenshots
//
// Each shot is a scripted table state (?shot=<name>) so the frames are reproducible.

import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME =
  process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3100";
const OUT_DIR = process.argv[2] ?? "screenshots";
const SHOTS = ["cover", "aim", "proof", "grand-prize"];
const PORT = 9333;
const VIEW = { width: 1440, height: 900 };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class Session {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.waiters = [];
    ws.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(JSON.stringify(message.error)));
        else resolve(message.result);
        return;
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
  await session.send(
    "Emulation.setDeviceMetricsOverride",
    { ...VIEW, deviceScaleFactor: 1, mobile: false },
    sessionId,
  );

  await mkdir(OUT_DIR, { recursive: true });

  for (const shot of SHOTS) {
    const loaded = session.once("Page.loadEventFired");
    await session.send("Page.navigate", { url: `${BASE}/?shot=${shot}` }, sessionId);
    await loaded;
    // A couple of frames for the canvas, fonts and the frozen state to settle.
    await sleep(900);
    const ready = await session.send(
      "Runtime.evaluate",
      {
        expression: `document.querySelector("canvas")?.width ?? 0`,
        returnByValue: true,
      },
      sessionId,
    );
    if (!ready.result?.value) throw new Error(`Canvas never sized for shot ${shot}`);

    const { data } = await session.send(
      "Page.captureScreenshot",
      {
        format: "jpeg",
        quality: 90,
        optimizeForSpeed: false,
        clip: { x: 0, y: 0, ...VIEW, scale: 1 },
      },
      sessionId,
    );
    const path = join(OUT_DIR, `${shot}.jpg`);
    await writeFile(path, Buffer.from(data, "base64"));
    console.log(`${shot.padEnd(12)} -> ${path}`);
  }
} finally {
  chrome.kill();
  await sleep(300);
  await rm(profile, { recursive: true, force: true });
  console.log("done");
}
