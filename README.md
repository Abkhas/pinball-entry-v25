# AURORA — pinball entry 25

A three-ball pinball table that lives in a single `<canvas>`, drawn procedurally and stepped at
a fixed 60 Hz. Three balls under a moving sky: keep the silver alive, feed the bumpers, wake the
targets, and climb the five-tier ladder from Glimmer to Aurora.

![AURORA](screenshots/cover.jpg)

## Run it

```bash
npm install
npm run dev     # http://localhost:3000
npm run build   # production build
```

`←`/`A` and `→`/`D` flip, `Space` or `Enter` launch and replay, or tap either half of the table.

## Screenshots

Four frames captured from the production build at 1440×900 — `cover`, `aim`, `proof` and
`grand-prize`. Every shot is reachable in the running table: append `?shot=cover`, `?shot=aim`,
`?shot=proof` or `?shot=grand-prize` to the URL and the table freezes on that state.

| | |
| --- | --- |
| ![cover](screenshots/cover.jpg) | ![aim](screenshots/aim.jpg) |
| ![proof](screenshots/proof.jpg) | ![grand-prize](screenshots/grand-prize.jpg) |

`screenshots/` and `dashboard/screenshots/` hold the same four files, byte for byte.

## Staging the submission

`main.ts` uses the Node 22+ standard library only. Point it at an output directory and it copies
the playable table and the captures, then writes `dossier.json` describing the entry — including
the ladder and the payoff arithmetic, recomputed from `game/ladder.ts` and `game/scenarios.ts`:

```bash
MAKEFUN_OUTPUT_DIR=out node main.ts
```

```
out/
  game/            # table, renderer, ladder, scenarios, client component
  screenshots/     # cover, aim, proof, grand-prize (1440x900, each < 512 KiB)
  dossier.json     # entry metadata, ladder, receipts, screenshot hashes
```

The design notes — playfield coordinates, physics constants, scoring, ladder — are in
[`game/dossier.md`](game/dossier.md).
