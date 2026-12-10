# AURORA — table dossier

AURORA is a single-screen pinball table that runs entirely in one canvas element. No image
assets, no physics library: the field is a handful of line segments and circles, and the ball
is integrated forward on a fixed 60 Hz step.

## Playfield

Coordinates are table units, `400 x 660` (y grows downward). The canvas is drawn at that size
and scaled to whatever width the page gives it.

```
        (10,120)      (150,24)──(250,24)      (389,120)
            \______________  ▲  ______________/  │  ← shooter lane
                            │                   │  (x 362..389)
              (200,166) LUMEN ●                 │
       (140,238) CORONA ●       ● SOLSTICE (260,238)
                            │                   │
   (74,330) DRIFT ●                        ● GLIMMER (326,330)
                            │                   │
      (86,462) /                       \ (286,462)   ← slingshots
     (128,520)                         (244,520)
                            │                   │
   (10,540)──(110,596)   ◣ flippers ◢   (290,596)──(362,540)
                          drain gap
```

- **Shooter lane** — right column, floor at `y = 600`, ball parks at `(375, 585)`. A one-way
  gate at the top lets the ball out but not back in; a ball that settles in the lane can be
  plunged again without losing it.
- **Bumpers** — CORONA (150), SOLSTICE (150), LUMEN (200). They reflect and kick.
- **Targets** — DRIFT and GLIMMER (250 each), with a 40-step cooldown so they cannot be farmed
  by a ball resting on them.
- **Slingshots** — two segments near the flippers, +50 and a hard kick.
- **Flippers** — pivots at `(118, 604)` and `(282, 604)`, length 56, sweeping from 0.42 rad
  (rest, pointing down) to -0.50 rad (up). The tip-to-tip gap is ~62 units, so a dead ball
  drains through the middle.

## Physics

| Constant | Value |
| --- | --- |
| gravity | 0.34 units/step² |
| max speed | 20 units/step |
| ball radius | 8 |
| flipper radius | 7 |
| flipper sweep | 0.6 rad/step |
| wall restitution | 0.72 |
| flipper restitution | 0.86 |
| bumper kick | 3.4 |
| slingshot kick | 2.6 |
| launch speed | 19 (upward) |
| drain line | y > 648 |

Integration is velocity-per-step (`x += vx`) split into up to four sub-steps when the ball is
fast, which keeps a 19-unit launch from tunnelling through the gate. Flipper contacts add the
flipper's surface velocity (`ω × r`) to the reflected ball, so a moving flipper actually
throws the ball instead of just bouncing it. The flipper itself sweeps in slices of at most
0.05 rad with a collision check after each slice, otherwise a full 0.6 rad flip can rotate
straight through the ball and flick it out of the far side.

## Scoring and the payoff receipt

Every point in the table passes through one function (`scorePoints`), which appends to a
ledger: `label × unit × count`. The HUD renders that ledger as the **PAYOFF** panel, so the
line items, the hit count and the total on screen are the same numbers the table scored —
nothing is recomputed for display.

| Label | Unit |
| --- | --- |
| CORONA | 150 |
| SOLSTICE | 150 |
| LUMEN | 200 |
| DRIFT | 250 |
| GLIMMER | 250 |
| SLING | 50 |

The receipt reconciles by construction, e.g. the record run in `screenshots/grand-prize.jpg`:

```
CORONA    48 × 150 = 7,200
SOLSTICE  40 × 150 = 6,000
LUMEN     30 × 200 = 6,000
DRIFT     18 × 250 = 4,500
GLIMMER   16 × 250 = 4,000
SLING     55 ×  50 = 2,750
TOTAL    207 hits  = 30,450   (AURORA, gate 30,000)
```

## Games and ladder

Three balls per game. The ladder is local to the device (`aurora.ladder.v1` in localStorage)
and keeps the five best runs.

| Tier | Floor |
| --- | --- |
| GLIMMER | 0 |
| DRIFT | 2,500 |
| CORONA | 7,500 |
| SOLSTICE | 15,000 |
| AURORA | 30,000 |

## Controls

- `←` / `A` — left flipper, `→` / `D` — right flipper (also `Z` / `M`).
- `Space` / `Enter` — launch, and replay after the table closes.
- Pointer or touch — pressing the left or right half of the table flips that side; a tap while
  the table is idle launches.

## Files

| File | Role |
| --- | --- |
| `game/table.ts` | Geometry, physics, scoring, the payoff ledger, game phases. No DOM access. |
| `game/render.ts` | Canvas painting: sky, aurora ribbons, furniture, ball, trail. |
| `game/ladder.ts` | Tier definitions and the local five-run ladder. |
| `game/scenarios.ts` | Deterministic shot states (`cover`, `aim`, `proof`, `grand-prize`). |
| `game/AuroraGame.tsx` | Client component: rAF loop, fixed timestep, input, HUD. |
| `screenshots/`, `dashboard/screenshots/` | The four entry captures, 1440×900, byte-identical copies. |
| `scripts/capture.mjs` | Headless capture harness (CDP over Node's global `WebSocket`). |
| `main.ts` | Submission entry: copies `game/` + `screenshots/`, writes `dossier.json`. |

## Screenshots

Each shot is a real frame of the running build, requested with `?shot=<name>`. A scenario
seeds the ball, the flippers and the ledger, and the loop freezes so the frame is stable;
the scores themselves are produced through the table's own scoring path:

| Shot | `?shot=` | Score | State |
| --- | --- | --- | --- |
| cover | `cover` | 0 | Fresh table, three balls, launch ready. |
| aim | `aim` | 800 | Ball leaving the left lane, both flippers live. |
| proof | `proof` | 8,250 | CORONA, receipt open, one ball left. |
| grand-prize | `grand-prize` | 30,450 | AURORA, table closed, run stored. |

```bash
npm run build && npx next start -p 3100   # capture needs a production build
node scripts/capture.mjs screenshots     # writes screenshots/*.jpg at 1440x900
```

## Running it

```bash
npm run dev     # http://localhost:3000
npm run build   # production build

MAKEFUN_OUTPUT_DIR=out node main.ts   # stage game/, screenshots/ and dossier.json
```
