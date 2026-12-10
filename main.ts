// AURORA — submission entry point.
// Node 22+ standard library only (no dependencies, no network, no build step).
//
//   MAKEFUN_OUTPUT_DIR=out node main.ts
//
// Copies the playable table (game/) and the entry screenshots (screenshots/) into
// $MAKEFUN_OUTPUT_DIR and writes dossier.json next to them. The dossier's ladder and
// payoff arithmetic are parsed out of the game sources and recomputed here, so the
// numbers in dossier.json cannot drift from the numbers the table actually scores.

import { cp, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url));
const OUT = process.env.MAKEFUN_OUTPUT_DIR;

type Tier = { name: string; floor: number; note: string };
type Award = { label: string; points: number; count: number };
type ReceiptLine = { label: string; count: number; unit: number; points: number };

const SHOTS = [
  { shot: "cover", caption: "Fresh table: three balls, sky lit, waiting for the launch." },
  { shot: "aim", caption: "Ball climbing out of the left lane with the left flipper cocked." },
  { shot: "proof", caption: "A CORONA run with the payoff receipt open; the lines sum to the score." },
  { shot: "grand-prize", caption: "AURORA reached — 30,450 over the 30,000 gate, top of the ladder." },
];

function parseTiers(source: string): Tier[] {
  const tiers: Tier[] = [];
  const pattern = /name: "([A-Z]+)",\s*floor: (\d+),\s*note: "([^"]+)"/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source)) !== null) {
    tiers.push({ name: match[1], floor: Number(match[2]), note: match[3] });
  }
  if (tiers.length < 2) throw new Error("main.ts: could not read the ladder from game/ladder.ts");
  return tiers;
}

function parseAwards(source: string, shot: string): Award[] {
  const start = source.indexOf(`case "${shot}"`);
  if (start < 0) throw new Error(`main.ts: game/scenarios.ts has no scenario named "${shot}"`);
  const next = source.indexOf('case "', start + 8);
  const block = source.slice(start, next < 0 ? source.length : next);
  const awards: Award[] = [];
  const pattern = /label: "([A-Z]+)", points: (\d+), count: (\d+)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(block)) !== null) {
    awards.push({ label: match[1], points: Number(match[2]), count: Number(match[3]) });
  }
  if (awards.length === 0) throw new Error(`main.ts: scenario "${shot}" has no awards to total`);
  return awards;
}

function totalise(awards: Award[]) {
  const lines: ReceiptLine[] = awards
    .map((award) => ({
      label: award.label,
      count: award.count,
      unit: award.points,
      points: award.count * award.points,
    }))
    .sort((a, b) => b.points - a.points);
  const hits = lines.reduce((sum, line) => sum + line.count, 0);
  const points = lines.reduce((sum, line) => sum + line.points, 0);
  return { lines, hits, points };
}

function summarise(score: number, tiers: Tier[]) {
  let current = tiers[0];
  for (const tier of tiers) if (score >= tier.floor) current = tier;
  const next = tiers.find((tier) => score < tier.floor) ?? null;
  return {
    score,
    tier: current.name,
    next: next ? next.name : null,
    to_next: next ? next.floor - score : 0,
  };
}

function jpegSize(buffer: Buffer): { width: number; height: number } | null {
  if (buffer[0] !== 0xff || buffer[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 9 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buffer[offset + 1];
    const length = buffer.readUInt16BE(offset + 2);
    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) {
      return { height: buffer.readUInt16BE(offset + 5), width: buffer.readUInt16BE(offset + 7) };
    }
    offset += 2 + length;
  }
  return null;
}

async function walk(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(full)));
    else if (entry.isFile()) files.push(full);
  }
  return files;
}

async function copyTree(name: string, target: string): Promise<void> {
  await cp(join(ROOT, name), target, { recursive: true });
}

async function main(): Promise<void> {
  if (!OUT) {
    console.error("main.ts: set MAKEFUN_OUTPUT_DIR before running this file");
    process.exit(1);
  }

  const outputDir = OUT.startsWith("/") || /^[A-Za-z]:/.test(OUT) ? OUT : join(process.cwd(), OUT);
  await mkdir(outputDir, { recursive: true });

  await copyTree("game", join(outputDir, "game"));
  await copyTree("screenshots", join(outputDir, "screenshots"));

  const ladderSource = await readFile(join(ROOT, "game/ladder.ts"), "utf8");
  const scenarioSource = await readFile(join(ROOT, "game/scenarios.ts"), "utf8");
  const tiers = parseTiers(ladderSource);

  const screenshots = [];
  for (const { shot, caption } of SHOTS) {
    const file = join(ROOT, "screenshots", `${shot}.jpg`);
    const bytes = await readFile(file);
    const size = jpegSize(bytes);
    if (!size) throw new Error(`main.ts: screenshots/${shot}.jpg is not a readable JPEG`);
    screenshots.push({
      shot,
      caption,
      path: `screenshots/${shot}.jpg`,
      bytes: bytes.byteLength,
      width: size.width,
      height: size.height,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    });
  }

  const proof = totalise(parseAwards(scenarioSource, "proof"));
  const prize = totalise(parseAwards(scenarioSource, "grand-prize"));

  const gameFiles = (await walk(join(ROOT, "game")))
    .map((file) => relative(join(ROOT, "game"), file).split(sep).join("/"))
    .sort();

  const dossier = {
    title: "AURORA",
    subtitle: "A three-ball pinball table under a moving sky, drawn in one canvas.",
    kind: "playable table",
    entry: {
      run: "npm run dev",
      page: "app/page.tsx",
      component: "game/AuroraGame.tsx",
      physics: "game/table.ts",
      renderer: "game/render.ts",
      ladder: "game/ladder.ts",
    },
    table: {
      units: "400 x 660",
      step_hz: 60,
      balls: 3,
      stall_after_seconds: 80,
    },
    controls: [
      "Left arrow / Z / A — left flipper",
      "Right arrow / M / D — right flipper",
      "Space / Enter — launch or replay",
      "Tap the left or right half of the table — flip that flipper",
    ],
    ladder: tiers,
    payoff: {
      proof: {
        screenshot: "screenshots/proof.jpg",
        ...summarise(proof.points, tiers),
        hits: proof.hits,
        lines: proof.lines,
      },
      grand_prize: {
        screenshot: "screenshots/grand-prize.jpg",
        ...summarise(prize.points, tiers),
        hits: prize.hits,
        lines: prize.lines,
      },
    },
    screenshots,
    files: {
      game: gameFiles,
      screenshots: screenshots.map((shot) => shot.path),
      mirrors: "dashboard/screenshots is a byte-identical copy of screenshots/",
    },
    checks: {
      build: "npm run build",
      lint: "npm run lint",
      visual: "All four screenshots were captured from the running production build at 1440x900 and reviewed by eye.",
    },
  };

  const dossierPath = join(outputDir, "dossier.json");
  await writeFile(dossierPath, `${JSON.stringify(dossier, null, 2)}\n`, "utf8");

  const totalBytes = screenshots.reduce((sum, shot) => sum + shot.bytes, 0);
  console.log(`main.ts: wrote ${relative(process.cwd(), outputDir) || "."}`);
  console.log(`  game/       ${gameFiles.length} files`);
  console.log(`  screenshots ${screenshots.length} files, ${(totalBytes / 1024).toFixed(1)} KiB total`);
  console.log(`  dossier.json ${dossierPath}`);
  console.log(`  proof  ${proof.points.toLocaleString("en-US")} across ${proof.hits} hits`);
  console.log(`  prize  ${prize.points.toLocaleString("en-US")} across ${prize.hits} hits`);
}

await main();
