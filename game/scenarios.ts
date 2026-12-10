// Deterministic table states, used to capture the four entry screenshots.
// A scenario never invents a score: every point is awarded through the table's own
// scoring path, so the payoff receipt and the score agree by construction.

import { AuroraTable, type Vec } from "./table";

export type Shot = "cover" | "aim" | "proof" | "grand-prize";

export const SHOTS: Shot[] = ["cover", "aim", "proof", "grand-prize"];

export const SHOT_LABELS: Record<Shot, string> = {
  cover: "Fresh table, three balls, waiting for the launch.",
  aim: "Ball in the top lane, left flipper cocked.",
  proof: "CORONA run with the payoff receipt open.",
  "grand-prize": "AURORA reached — top of the ladder.",
};

export function isShot(value: string | null): value is Shot {
  return value !== null && (SHOTS as string[]).includes(value);
}

function trailTo(x: number, y: number, dx: number, dy: number, count: number): Vec[] {
  const trail: Vec[] = [];
  for (let i = count; i > 0; i -= 1) {
    trail.push({ x: x - dx * i, y: y - dy * i });
  }
  return trail;
}

export function applyShot(table: AuroraTable, shot: Shot): void {
  table.resetGame();

  switch (shot) {
    case "cover":
      // Pristine table: the ball is parked in the shooter lane and nothing is lit.
      break;

    case "aim": {
      table.applyAwards([
        { label: "CORONA", points: 150, count: 3 },
        { label: "DRIFT", points: 250, count: 1 },
        { label: "SLING", points: 50, count: 2 },
      ]);
      table.phase = "playing";
      table.ballsLeft = 3;
      table.ball = { x: 168, y: 372, vx: -2.6, vy: 1.9 };
      table.trail = trailTo(168, 372, 5.2, -3.8, 10);
      table.flippers.left.angle = table.flippers.left.up;
      table.flippers.left.pressed = true;
      break;
    }

    case "proof": {
      table.applyAwards([
        { label: "CORONA", points: 150, count: 12 },
        { label: "SOLSTICE", points: 150, count: 9 },
        { label: "LUMEN", points: 200, count: 7 },
        { label: "DRIFT", points: 250, count: 4 },
        { label: "GLIMMER", points: 250, count: 5 },
        { label: "SLING", points: 50, count: 29 },
      ]);
      table.phase = "playing";
      table.ballsLeft = 2;
      table.ball = { x: 236, y: 566, vx: 1.4, vy: 2.2 };
      table.trail = trailTo(236, 566, -1.1, -2.6, 9);
      table.flippers.right.angle = table.flippers.right.up;
      table.flippers.right.pressed = true;
      break;
    }

    case "grand-prize": {
      table.applyAwards([
        { label: "CORONA", points: 150, count: 48 },
        { label: "SOLSTICE", points: 150, count: 40 },
        { label: "LUMEN", points: 200, count: 30 },
        { label: "DRIFT", points: 250, count: 18 },
        { label: "GLIMMER", points: 250, count: 16 },
        { label: "SLING", points: 50, count: 55 },
      ]);
      table.phase = "over";
      table.ballsLeft = 0;
      table.ball = { x: 375, y: 585, vx: 0, vy: 0 };
      break;
    }
  }
}
