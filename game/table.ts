// AURORA table — pure, DOM-free pinball physics.
// All motion is per fixed step (60 Hz). Distances are table units: 400 x 660.

export const TABLE = { width: 400, height: 660 } as const;

export type Vec = { x: number; y: number };
export type Phase = "ready" | "playing" | "over";

export type BallState = { x: number; y: number; vx: number; vy: number };

export type BumperState = {
  x: number;
  y: number;
  r: number;
  label: string;
  points: number;
  flash: number;
};

export type TargetState = BumperState & { cooldown: number };

export type SegmentState = {
  a: Vec;
  b: Vec;
  restitution: number;
  sling: boolean;
  oneWayDown: boolean;
  flash: number;
};

export type FlipperState = {
  pivot: Vec;
  length: number;
  rest: number;
  up: number;
  angle: number;
  omega: number;
  side: "left" | "right";
  pressed: boolean;
};

export type FlipperInput = { left: boolean; right: boolean };

export const PHYSICS = {
  gravity: 0.34,
  maxSpeed: 20,
  ballRadius: 8,
  flipperRadius: 7,
  flipperSpeed: 0.6,
  wallRestitution: 0.72,
  flipperRestitution: 0.86,
  bumperKick: 3.4,
  slingKick: 2.6,
  launchSpeed: 19,
  drainY: 648,
} as const;

export const BALL_START: Vec = { x: 375, y: 585 };
export const TRAIL_LENGTH = 16;

type SegmentDef = {
  a: Vec;
  b: Vec;
  restitution?: number;
  sling?: boolean;
  oneWayDown?: boolean;
};

const SEGMENT_DEFS: SegmentDef[] = [
  // Shooter lane, right column.
  { a: { x: 389, y: 120 }, b: { x: 389, y: 600 } },
  { a: { x: 362, y: 182 }, b: { x: 362, y: 600 } },
  { a: { x: 362, y: 600 }, b: { x: 389, y: 600 } },
  // Gate: the ball passes upward, falling balls bounce off and slide into play.
  { a: { x: 389, y: 158 }, b: { x: 362, y: 182 }, oneWayDown: true },

  // Top arc.
  { a: { x: 250, y: 24 }, b: { x: 389, y: 120 } },
  { a: { x: 150, y: 24 }, b: { x: 250, y: 24 } },
  { a: { x: 10, y: 120 }, b: { x: 150, y: 24 } },

  // Left flank and funnel toward the left flipper.
  { a: { x: 10, y: 120 }, b: { x: 10, y: 540 } },
  { a: { x: 10, y: 540 }, b: { x: 110, y: 596 } },

  // Right funnel: the playfield wall is the lane separator above this point.
  { a: { x: 362, y: 540 }, b: { x: 290, y: 596 } },

  // Slingshots.
  { a: { x: 86, y: 462 }, b: { x: 128, y: 520 }, sling: true, restitution: 1.16 },
  { a: { x: 286, y: 462 }, b: { x: 244, y: 520 }, sling: true, restitution: 1.16 },
];

const BUMPER_DEFS: Omit<BumperState, "flash">[] = [
  { x: 140, y: 238, r: 26, label: "CORONA", points: 150 },
  { x: 260, y: 238, r: 26, label: "SOLSTICE", points: 150 },
  { x: 200, y: 166, r: 22, label: "LUMEN", points: 200 },
];

const TARGET_DEFS: Omit<TargetState, "flash" | "cooldown">[] = [
  { x: 74, y: 330, r: 13, label: "DRIFT", points: 250 },
  { x: 326, y: 330, r: 13, label: "GLIMMER", points: 250 },
];

const FLIPPER_DEFS = [
  {
    side: "left" as const,
    pivot: { x: 118, y: 604 },
    length: 56,
    rest: 0.42,
    up: -0.5,
  },
  {
    side: "right" as const,
    pivot: { x: 282, y: 604 },
    length: 56,
    rest: 0.42,
    up: -0.5,
  },
];

export type Award = { count: number; points: number };
export type Ledger = Record<string, Award>;

export type Snapshot = {
  score: number;
  ballsLeft: number;
  phase: Phase;
  lastEvent: string;
  ledger: Ledger;
};

function closestPoint(px: number, py: number, a: Vec, b: Vec): Vec {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const len2 = abx * abx + aby * aby;
  if (len2 === 0) return { x: a.x, y: a.y };
  let t = ((px - a.x) * abx + (py - a.y) * aby) / len2;
  t = Math.max(0, Math.min(1, t));
  return { x: a.x + abx * t, y: a.y + aby * t };
}

function flipperTip(f: FlipperState): Vec {
  const sign = f.side === "left" ? 1 : -1;
  return {
    x: f.pivot.x + sign * f.length * Math.cos(f.angle),
    y: f.pivot.y + f.length * Math.sin(f.angle),
  };
}

function segmentSurfaceVelocity(f: FlipperState, contact: Vec, omega: number): Vec {
  const rx = contact.x - f.pivot.x;
  const ry = contact.y - f.pivot.y;
  if (f.side === "left") return { x: -omega * ry, y: omega * rx };
  return { x: omega * ry, y: -omega * rx };
}

function clampSpeed(ball: BallState): void {
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > PHYSICS.maxSpeed) {
    const k = PHYSICS.maxSpeed / speed;
    ball.vx *= k;
    ball.vy *= k;
  }
}

export class AuroraTable {
  ball: BallState = { ...BALL_START, vx: 0, vy: 0 };
  score = 0;
  ballsLeft = 3;
  phase: Phase = "ready";
  lastEvent = "";
  trail: Vec[] = [];
  ledger: Ledger = {};

  segments: SegmentState[] = [];
  bumpers: BumperState[] = [];
  targets: TargetState[] = [];
  flippers: { left: FlipperState; right: FlipperState };

  constructor() {
    this.segments = SEGMENT_DEFS.map((def) => ({
      a: { ...def.a },
      b: { ...def.b },
      restitution: def.restitution ?? PHYSICS.wallRestitution,
      sling: Boolean(def.sling),
      oneWayDown: Boolean(def.oneWayDown),
      flash: 0,
    }));
    this.resetTable();
    const [leftDef, rightDef] = FLIPPER_DEFS;
    this.flippers = {
      left: this.makeFlipper(leftDef),
      right: this.makeFlipper(rightDef),
    };
  }

  private makeFlipper(def: (typeof FLIPPER_DEFS)[number]): FlipperState {
    return {
      pivot: { ...def.pivot },
      length: def.length,
      rest: def.rest,
      up: def.up,
      angle: def.rest,
      omega: 0,
      side: def.side,
      pressed: false,
    };
  }

  private resetTable(): void {
    this.bumpers = BUMPER_DEFS.map((def) => ({ ...def, flash: 0 }));
    this.targets = TARGET_DEFS.map((def) => ({ ...def, flash: 0, cooldown: 0 }));
  }

  resetGame(): void {
    this.score = 0;
    this.ballsLeft = 3;
    this.phase = "ready";
    this.lastEvent = "";
    this.ledger = {};
    this.ball = { ...BALL_START, vx: 0, vy: 0 };
    this.trail = [];
    this.resetTable();
    this.segments.forEach((seg) => {
      seg.flash = 0;
    });
  }

  setFlippers(input: FlipperInput): void {
    this.flippers.left.pressed = input.left;
    this.flippers.right.pressed = input.right;
  }

  launch(): boolean {
    if (this.phase !== "ready") return false;
    this.ball = { ...BALL_START, vx: 0, vy: -PHYSICS.launchSpeed };
    this.phase = "playing";
    this.trail = [];
    this.lastEvent = "LAUNCH";
    return true;
  }

  private scorePoints(points: number, label: string): void {
    this.score += points;
    const entry = this.ledger[label] ?? { count: 0, points: 0 };
    entry.count += 1;
    entry.points += points;
    this.ledger[label] = entry;
    this.lastEvent = `${label} +${points}`;
  }

  // Used by the deterministic screenshot scenarios; every award goes through the same
  // ledger the live game writes, so the displayed total always matches the score.
  applyAwards(awards: Array<{ label: string; points: number; count: number }>): void {
    for (const award of awards) {
      for (let i = 0; i < award.count; i += 1) this.scorePoints(award.points, award.label);
    }
  }

  private advanceFlippers(): void {
    for (const f of [this.flippers.left, this.flippers.right]) {
      const target = f.pressed ? f.up : f.rest;
      const delta = target - f.angle;
      if (delta === 0) {
        f.omega = 0;
        continue;
      }
      // Sweep in slices so a fast flipper cannot rotate straight through the ball and
      // flick it out of the far side. The impulse still uses the full per-step rate.
      const slices = Math.max(1, Math.ceil(Math.abs(delta) / 0.05));
      const slice = delta / slices;
      for (let i = 0; i < slices; i += 1) {
        f.angle += slice;
        if (this.phase === "playing") this.collideFlipper(f, delta);
      }
      f.omega = delta;
    }
  }

  private decay(): void {
    this.bumpers.forEach((b) => {
      b.flash = Math.max(0, b.flash - 0.06);
    });
    this.targets.forEach((t) => {
      t.flash = Math.max(0, t.flash - 0.06);
      t.cooldown = Math.max(0, t.cooldown - 1);
    });
    this.segments.forEach((s) => {
      s.flash = Math.max(0, s.flash - 0.08);
    });
  }

  private collideSegment(seg: SegmentState, radius: number): void {
    const b = this.ball;
    const cp = closestPoint(b.x, b.y, seg.a, seg.b);
    let dx = b.x - cp.x;
    let dy = b.y - cp.y;
    let dist = Math.hypot(dx, dy);
    if (dist === 0) {
      dx = 0;
      dy = -1;
      dist = 1;
    }
    if (dist >= radius) return;
    if (seg.oneWayDown && b.vy <= 0) return;

    const nx = dx / dist;
    const ny = dy / dist;
    b.x = cp.x + nx * radius;
    b.y = cp.y + ny * radius;

    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) {
      b.vx -= (1 + seg.restitution) * vn * nx;
      b.vy -= (1 + seg.restitution) * vn * ny;
    }

    if (seg.sling) {
      b.vx += nx * PHYSICS.slingKick;
      b.vy += ny * PHYSICS.slingKick;
      seg.flash = 1;
      this.scorePoints(50, "SLING");
    }
  }

  private collideCircle(cx: number, cy: number, cr: number, restitution: number, kick: number): boolean {
    const b = this.ball;
    const dx = b.x - cx;
    const dy = b.y - cy;
    const dist = Math.hypot(dx, dy) || 0.001;
    const min = cr + PHYSICS.ballRadius;
    if (dist >= min) return false;

    const nx = dx / dist;
    const ny = dy / dist;
    b.x = cx + nx * min;
    b.y = cy + ny * min;

    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) {
      b.vx -= (1 + restitution) * vn * nx;
      b.vy -= (1 + restitution) * vn * ny;
    }
    b.vx += nx * kick;
    b.vy += ny * kick;
    return true;
  }

  private collideFlipper(f: FlipperState, omega: number): void {
    const b = this.ball;
    const tip = flipperTip(f);
    const cp = closestPoint(b.x, b.y, f.pivot, tip);
    let dx = b.x - cp.x;
    let dy = b.y - cp.y;
    let dist = Math.hypot(dx, dy);
    if (dist === 0) {
      dx = 0;
      dy = -1;
      dist = 1;
    }
    const min = PHYSICS.ballRadius + PHYSICS.flipperRadius;
    if (dist >= min) return;

    const nx = dx / dist;
    const ny = dy / dist;
    b.x = cp.x + nx * min;
    b.y = cp.y + ny * min;

    const surface = segmentSurfaceVelocity(f, cp, omega);
    let rvx = b.vx - surface.x;
    let rvy = b.vy - surface.y;
    const vn = rvx * nx + rvy * ny;
    if (vn < 0) {
      rvx -= (1 + PHYSICS.flipperRestitution) * vn * nx;
      rvy -= (1 + PHYSICS.flipperRestitution) * vn * ny;
      const pop = Math.min(1.4, Math.abs(omega) * 2.2);
      b.vx = rvx + surface.x + nx * pop;
      b.vy = rvy + surface.y + ny * pop;
    }
  }

  private collide(radius: number): void {
    for (const seg of this.segments) this.collideSegment(seg, radius);
    this.collideFlipper(this.flippers.left, this.flippers.left.omega);
    this.collideFlipper(this.flippers.right, this.flippers.right.omega);

    for (const bumper of this.bumpers) {
      if (this.collideCircle(bumper.x, bumper.y, bumper.r, 1.02, PHYSICS.bumperKick)) {
        bumper.flash = 1;
        this.scorePoints(bumper.points, bumper.label);
      }
    }

    for (const target of this.targets) {
      if (this.collideCircle(target.x, target.y, target.r, 0.9, 0)) {
        target.flash = 1;
        if (target.cooldown === 0) {
          target.cooldown = 40;
          this.scorePoints(target.points, target.label);
        }
      }
    }
  }

  private drainBall(): void {
    this.ballsLeft -= 1;
    this.trail = [];
    if (this.ballsLeft > 0) {
      this.phase = "ready";
      this.ball = { ...BALL_START, vx: 0, vy: 0 };
      this.lastEvent = "BALL LOST";
    } else {
      this.ballsLeft = 0;
      this.phase = "over";
      this.ball = { ...BALL_START, vx: 0, vy: 0 };
      this.lastEvent = "TABLE CLOSED";
    }
  }

  step(): void {
    this.advanceFlippers();

    if (this.phase !== "playing") {
      this.decay();
      return;
    }

    const b = this.ball;
    b.vy += PHYSICS.gravity;

    const speed = Math.hypot(b.vx, b.vy);
    const subSteps = Math.min(4, Math.max(1, Math.ceil(speed / 5)));
    const inv = 1 / subSteps;
    for (let i = 0; i < subSteps; i += 1) {
      b.x += b.vx * inv;
      b.y += b.vy * inv;
      this.collide(PHYSICS.ballRadius);
    }

    clampSpeed(b);

    this.trail.push({ x: b.x, y: b.y });
    if (this.trail.length > TRAIL_LENGTH) this.trail.shift();

    if (b.y > PHYSICS.drainY) {
      this.drainBall();
    } else if (b.x > 362 && b.y > 555 && Math.hypot(b.vx, b.vy) < 1.2) {
      // Ball settled back into the shooter lane: let the player plunge again.
      this.phase = "ready";
      this.ball = { ...BALL_START, vx: 0, vy: 0 };
      this.lastEvent = "READY";
    }

    this.decay();
  }

  snapshot(): Snapshot {
    const ledger: Ledger = {};
    for (const [label, award] of Object.entries(this.ledger)) {
      ledger[label] = { count: award.count, points: award.points };
    }
    return {
      score: this.score,
      ballsLeft: this.ballsLeft,
      phase: this.phase,
      lastEvent: this.lastEvent,
      ledger,
    };
  }
}
