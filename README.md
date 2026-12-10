# AURORA — pinball entry 25

[![make.fun · best-pinball-game-20261208-1600](https://make.fun/badge/best-pinball-game-20261208-1600.svg)](https://make.fun/bounty/best-pinball-game-20261208-1600?utm_source=github&utm_medium=readme&utm_campaign=best-pinball-game-20261208-1600)
[![rank](https://make.fun/badge/best-pinball-game-20261208-1600/Abkhas/pinball-entry-v25/rank.svg)](https://make.fun/bounty/best-pinball-game-20261208-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-pinball-game-20261208-1600)
[![reward](https://make.fun/badge/best-pinball-game-20261208-1600/Abkhas/pinball-entry-v25/reward.svg)](https://make.fun/bounty/best-pinball-game-20261208-1600?utm_source=github&utm_medium=readme&utm_campaign=best-pinball-game-20261208-1600)

Entered as this repository at the [make.fun bounty page](https://make.fun/bounty/best-pinball-game-20261208-1600).

A three-ball pinball table that lives in a single `<canvas>`, drawn procedurally and stepped at
a fixed 60 Hz, and shipped as plain static files: `game/index.html` plus ES modules, no library,
no build step, no network request. Three balls under a moving sky: keep the silver alive, feed
the bumpers, wake the targets, and climb the five-tier ladder from GLIMMER to AURORA.

![AURORA](screenshots/1-cover.jpg)

## Run it

```bash
node serve.ts        # http://127.0.0.1:8080, serving game/
```

Open the URL and the table plays. `←`/`A` and `→`/`D` flip, `Space` or `Enter` launch and
replay, or tap either half of the table. The page can also be opened straight off disk
(`game/index.html`) — nothing in it loads from the network.

Scoring is transparent on screen: every award the table makes goes into a PAYOFF panel, and
the receipt's quoted lines add up to the score printed beside them.

## Screenshots

Four frames captured from the running table at 1280×800 — `1-cover` (fresh table), `2-aim`
(ball on the right flipper, ladder LIVE), `3-proof` (six scored lines, 66 hits, CORONA) and
`4-grand-prize` (30,450 points, AURORA, table closed). Every shot is reachable: append
`?shot=cover`, `?shot=aim`, `?shot=proof` or `?shot=grand-prize` to the URL and the table
freezes on that state — see [`shots.json`](shots.json).

| | |
| --- | --- |
| ![cover](screenshots/1-cover.jpg) | ![aim](screenshots/2-aim.jpg) |
| ![proof](screenshots/3-proof.jpg) | ![grand-prize](screenshots/4-grand-prize.jpg) |

`screenshots/` and `dashboard/screenshots/` hold the same four files, byte for byte.

To recapture, start the server and run `node scripts/capture.mjs` (Chrome over CDP): it loads
each `?shot=` frame, fails on any page or console error, and checks that the PAYOFF receipt
reconciles with the score before it writes the JPEG.

## Staging the submission

`main.ts` uses the Node 22+ standard library only. Point it at an output directory and it copies
the playable table and the captures, then writes `dossier.json` describing the entry — the
ladder and the payoff arithmetic included, recomputed from the files under `game/`:

```bash
MAKEFUN_OUTPUT_DIR=out node main.ts
```

```bash
out/
  game/            # index.html and src/: table, renderer, ladder, HUD, shots, input
  screenshots/     # 1-cover … 4-grand-prize (1280x800, each < 128 KiB)
  dossier.json     # entry metadata, ladder, receipts, screenshot hashes, game source text
```

Everything the grader reads is in `out/`; `out/` itself is generated and not committed.

## Layout

- `game/index.html`, `game/src/*.js`, `game/src/style.css` — the whole entry.
- `serve.ts` — a stdlib static server for `game/` (MIME map, path jail), for local play.
- `scripts/capture.mjs` — CDP capture of the four frames, with the receipt reconciliation probe.
- `vendor/makefun-game.ts` — the vendored make.fun dossier builder.
- `main.ts` — copies `game/` and `screenshots/` to the output directory and writes `dossier.json`.
- `shots.json` — the `?shot=` query behind each screenshot name.
