"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AuroraTable, TABLE, type Snapshot } from "./table";
import { drawTable } from "./render";
import { applyShot, isShot } from "./scenarios";
import {
  LADDER,
  ladderServerSnapshot,
  ladderSnapshot,
  nextTierFor,
  progressToNext,
  recordRun,
  subscribeLadder,
  tierFor,
} from "./ladder";

const STEP_MS = 1000 / 60;
const IDLE: Snapshot = { score: 0, ballsLeft: 3, phase: "ready", lastEvent: "", ledger: {} };
const LEFT_KEYS = new Set(["arrowleft", "z", "a"]);
const RIGHT_KEYS = new Set(["arrowright", "m", "d"]);

type Side = "left" | "right";

export default function AuroraGame() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tableRef = useRef<AuroraTable | null>(null);
  const inputRef = useRef<{ left: boolean; right: boolean }>({ left: false, right: false });
  const pointersRef = useRef(new Map<number, Side>());
  const recordedRef = useRef(false);

  const [ui, setUi] = useState<Snapshot>(IDLE);
  const log = useSyncExternalStore(
    subscribeLadder,
    ladderSnapshot,
    ladderServerSnapshot,
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const table = new AuroraTable();
    tableRef.current = table;

    // ?shot=<name> pins a scripted state, so the entry screenshots are reproducible.
    const shotParam = new URLSearchParams(window.location.search).get("shot");
    const shotId = isShot(shotParam) ? shotParam : null;
    if (shotId) applyShot(table, shotId);

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.width * (TABLE.height / TABLE.width) * dpr);
      const scale = (rect.width / TABLE.width) * dpr;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
    };
    resize();

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const applyInput = () => {
      table.setFlippers({ left: inputRef.current.left, right: inputRef.current.right });
    };
    const press = (side: Side, down: boolean) => {
      inputRef.current[side] = down;
      applyInput();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (LEFT_KEYS.has(key)) {
        event.preventDefault();
        press("left", true);
        return;
      }
      if (RIGHT_KEYS.has(key)) {
        event.preventDefault();
        press("right", true);
        return;
      }
      if (key === " " || key === "enter") {
        event.preventDefault();
        if (event.repeat) return;
        if (table.phase === "over") table.resetGame();
        table.launch();
        setUi(table.snapshot());
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (LEFT_KEYS.has(key)) {
        event.preventDefault();
        press("left", false);
      } else if (RIGHT_KEYS.has(key)) {
        event.preventDefault();
        press("right", false);
      }
    };
    const onBlur = () => {
      inputRef.current = { left: false, right: false };
      applyInput();
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);

    let raf = 0;
    let last = performance.now();
    let acc = 0;

    const frame = (now: number) => {
      if (shotId) {
        last = now;
        acc = 0;
      } else {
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

      drawTable(ctx, table, now);

      const next = table.snapshot();
      setUi((prev) =>
        prev.score === next.score &&
        prev.ballsLeft === next.ballsLeft &&
        prev.phase === next.phase &&
        prev.lastEvent === next.lastEvent
          ? prev
          : next,
      );

      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      tableRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (ui.phase === "over" && !recordedRef.current) {
      recordedRef.current = true;
      recordRun(ui.score);
    }
    if (ui.phase !== "over") recordedRef.current = false;
  }, [ui.phase, ui.score]);

  const press = (side: Side, down: boolean) => {
    inputRef.current[side] = down;
    tableRef.current?.setFlippers({ ...inputRef.current });
  };

  const launch = () => {
    const table = tableRef.current;
    if (!table) return;
    if (table.phase === "over") table.resetGame();
    table.launch();
    setUi(table.snapshot());
  };

  const tier = tierFor(ui.score);
  const next = nextTierFor(ui.score);
  const progress = progressToNext(ui.score);
  const best = Math.max(log.best, ui.score);

  // Every point the table awards lands in this ledger, so the lines below always add
  // up to the score shown above them.
  const receipt = Object.entries(ui.ledger)
    .map(([label, award]) => ({
      label,
      count: award.count,
      unit: Math.round(award.points / award.count),
      points: award.points,
    }))
    .sort((a, b) => b.points - a.points);
  const receiptPoints = receipt.reduce((sum, line) => sum + line.points, 0);
  const receiptHits = receipt.reduce((sum, line) => sum + line.count, 0);

  return (
    <div className="flex w-full flex-col items-center gap-6 lg:flex-row lg:items-center lg:justify-center lg:gap-10">
      <div className="flex w-full max-w-[400px] flex-col gap-3">
        <div
          className="relative mx-auto w-full overflow-hidden rounded-[26px] border border-cyan-300/20 bg-[#04060d] shadow-[0_30px_90px_-30px_rgba(56,189,248,0.55)] lg:h-[min(66vh,600px)] lg:w-auto"
          style={{ aspectRatio: `${TABLE.width} / ${TABLE.height}` }}
        >
          <canvas
            ref={canvasRef}
            className="block h-full w-full touch-none select-none"
            onPointerDown={(event) => {
              event.preventDefault();
              const table = tableRef.current;
              if (!table) return;
              if (table.phase !== "playing") {
                launch();
                return;
              }
              const rect = event.currentTarget.getBoundingClientRect();
              const side: Side =
                event.clientX - rect.left < rect.width / 2 ? "left" : "right";
              pointersRef.current.set(event.pointerId, side);
              press(side, true);
            }}
            onPointerUp={(event) => {
              const side = pointersRef.current.get(event.pointerId);
              if (side) {
                pointersRef.current.delete(event.pointerId);
                press(side, false);
              }
            }}
            onPointerCancel={(event) => {
              const side = pointersRef.current.get(event.pointerId);
              if (side) {
                pointersRef.current.delete(event.pointerId);
                press(side, false);
              }
            }}
            onContextMenu={(event) => event.preventDefault()}
          />

          <div className="pointer-events-none absolute inset-x-0 top-[60%] flex justify-center px-6">
            {ui.phase === "ready" && (
              <div className="flex flex-col items-center gap-1 rounded-2xl border border-cyan-300/20 bg-[#04060d]/70 px-4 py-2 text-center backdrop-blur-sm">
                <span className="font-mono text-[11px] tracking-[0.3em] text-cyan-200/80">
                  LAUNCH READY
                </span>
                <span className="font-mono text-[10px] tracking-[0.2em] text-cyan-200/45">
                  SPACE OR TAP THE TABLE
                </span>
              </div>
            )}
            {ui.phase === "over" && (
              <div className="flex flex-col items-center gap-1 rounded-2xl border border-fuchsia-300/25 bg-[#04060d]/75 px-4 py-2 text-center backdrop-blur-sm">
                <span className="font-mono text-[11px] tracking-[0.3em] text-fuchsia-200/85">
                  TABLE CLOSED
                </span>
                <span className="font-mono text-[10px] tracking-[0.2em] text-cyan-200/50">
                  {ui.score.toLocaleString("en-US")} POINTS · SPACE TO REPLAY
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={launch}
            className="flex-1 rounded-xl border border-cyan-300/30 bg-cyan-300/10 px-3 py-2 font-mono text-[11px] tracking-[0.2em] text-cyan-100 transition-colors hover:bg-cyan-300/20"
          >
            {ui.phase === "playing" ? "LAUNCH BALL" : ui.phase === "over" ? "REPLAY" : "LAUNCH"}
          </button>
          <span className="font-mono text-[10px] tracking-[0.12em] text-cyan-200/35">
            ← A · D → · SPACE
          </span>
        </div>
      </div>

      <aside className="w-full max-w-[400px] space-y-4 lg:max-w-[320px]">
        <section className="rounded-2xl border border-cyan-300/15 bg-white/[0.03] p-4">
          <div className="flex items-baseline justify-between">
            <span className="font-mono text-[10px] tracking-[0.25em] text-cyan-300/60">SCORE</span>
            <span className="font-mono text-2xl tabular-nums text-cyan-100">
              {ui.score.toLocaleString("en-US")}
            </span>
          </div>
          <div className="mt-3 flex items-center justify-between">
            <span className="font-mono text-[10px] tracking-[0.25em] text-cyan-300/60">BALLS</span>
            <div className="flex gap-1.5">
              {[0, 1, 2].map((index) => (
                <span
                  key={index}
                  className={`h-2.5 w-2.5 rounded-full ${
                    index < ui.ballsLeft
                      ? "bg-cyan-300 shadow-[0_0_10px_rgba(34,211,238,0.9)]"
                      : "bg-white/10"
                  }`}
                />
              ))}
            </div>
          </div>
          <p className="mt-3 h-4 font-mono text-[10px] tracking-[0.15em] text-cyan-200/40">
            {ui.lastEvent}
          </p>
        </section>

        <section className="rounded-2xl border border-cyan-300/15 bg-white/[0.03] p-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] tracking-[0.25em] text-cyan-300/60">PAYOFF</span>
            <span className="font-mono text-[10px] tracking-[0.12em] text-cyan-200/40">
              {receiptPoints === ui.score ? "✓ reconciles" : "—"}
            </span>
          </div>
          {receipt.length === 0 ? (
            <p className="mt-2 font-mono text-[10px] text-white/25">No points scored yet.</p>
          ) : (
            <>
              <ul className="mt-2 space-y-0.5">
                {receipt.map((line) => (
                  <li
                    key={line.label}
                    className="flex items-baseline justify-between gap-2 font-mono text-[10px] tabular-nums"
                  >
                    <span className="text-cyan-200/45">
                      {line.label} {line.count} × {line.unit}
                    </span>
                    <span className="text-cyan-100/80">{line.points.toLocaleString("en-US")}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex items-baseline justify-between border-t border-white/10 pt-2 font-mono text-[10px] tabular-nums text-cyan-100">
                <span className="tracking-[0.15em]">TOTAL · {receiptHits} HITS</span>
                <span>{receiptPoints.toLocaleString("en-US")}</span>
              </div>
            </>
          )}
        </section>

        <section className="rounded-2xl border border-cyan-300/15 bg-white/[0.03] p-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] tracking-[0.25em] text-cyan-300/60">LADDER</span>
            <span className="font-mono text-xs tracking-[0.15em] text-fuchsia-200">{tier.name}</span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-300 via-cyan-300 to-fuchsia-300"
              style={{ width: `${Math.round(progress * 100)}%` }}
            />
          </div>
          <p className="mt-2 font-mono text-[10px] text-cyan-200/45">
            {next
              ? `${(next.floor - ui.score).toLocaleString("en-US")} to ${next.name}`
              : "Top of the ladder."}
          </p>
          <ul className="mt-3 space-y-1">
            {LADDER.map((entry) => {
              const reached = ui.score >= entry.floor;
              return (
                <li
                  key={entry.name}
                  className={`flex items-center justify-between font-mono text-[10px] tracking-[0.12em] ${
                    entry.name === tier.name ? "text-cyan-100" : reached ? "text-cyan-200/50" : "text-white/20"
                  }`}
                >
                  <span>{entry.name}</span>
                  <span className="tabular-nums">{entry.floor.toLocaleString("en-US")}</span>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="rounded-2xl border border-cyan-300/15 bg-white/[0.03] p-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] tracking-[0.25em] text-cyan-300/60">RUNS</span>
            <span className="font-mono text-[10px] tracking-[0.15em] text-cyan-200/50">
              BEST {best.toLocaleString("en-US")}
            </span>
          </div>
          {log.runs.length === 0 ? (
            <p className="mt-2 font-mono text-[10px] text-white/25">No runs stored on this device.</p>
          ) : (
            <ol className="mt-2 space-y-1">
              {log.runs.map((run, index) => (
                <li
                  key={`${run.date}-${index}`}
                  className="flex items-center justify-between font-mono text-[10px] text-cyan-200/60"
                >
                  <span className="text-white/30">{String(index + 1).padStart(2, "0")}</span>
                  <span className="tabular-nums text-cyan-100/80">
                    {run.score.toLocaleString("en-US")}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>

      </aside>
    </div>
  );
}
