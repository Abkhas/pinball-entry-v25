// Canvas renderer for the AURORA table. Draws in table units (400 x 660).

import {
  BALL_START,
  PHYSICS,
  TABLE,
  type AuroraTable,
  type FlipperState,
} from "./table";

const SKY_TOP = "#060a18";
const SKY_MID = "#0a1029";
const SKY_BOTTOM = "#04060d";

type Star = { x: number; y: number; r: number; a: number };

function makeStars(count: number): Star[] {
  const stars: Star[] = [];
  let seed = 20261210;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  for (let i = 0; i < count; i += 1) {
    stars.push({
      x: rand() * TABLE.width,
      y: rand() * (TABLE.height * 0.8),
      r: 0.4 + rand() * 1.1,
      a: 0.15 + rand() * 0.5,
    });
  }
  return stars;
}

const STARS = makeStars(70);

const RIBBONS = [
  { color: "52, 211, 153", base: 118, amp: 30, speed: 0.00022 },
  { color: "167, 139, 250", base: 196, amp: 42, speed: 0.00031 },
  { color: "34, 211, 238", base: 288, amp: 26, speed: 0.00017 },
];

function ribbonY(x: number, base: number, amp: number, t: number, phase: number): number {
  return (
    base +
    Math.sin((x / TABLE.width) * Math.PI * 2 + t * 0.0004 + phase) * amp +
    Math.sin(x * 0.028 + t * 0.0007 + phase) * 10
  );
}

function drawSky(ctx: CanvasRenderingContext2D, t: number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, TABLE.height);
  sky.addColorStop(0, SKY_TOP);
  sky.addColorStop(0.5, SKY_MID);
  sky.addColorStop(1, SKY_BOTTOM);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, TABLE.width, TABLE.height);

  ctx.save();
  for (const star of STARS) {
    const twinkle = 0.6 + 0.4 * Math.sin(t * 0.0012 + star.x);
    ctx.globalAlpha = star.a * twinkle;
    ctx.fillStyle = "#e0f2fe";
    ctx.beginPath();
    ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  RIBBONS.forEach((ribbon, index) => {
    const gradient = ctx.createLinearGradient(0, ribbon.base - ribbon.amp, 0, ribbon.base + 210);
    gradient.addColorStop(0, `rgba(${ribbon.color}, 0.28)`);
    gradient.addColorStop(0.45, `rgba(${ribbon.color}, 0.12)`);
    gradient.addColorStop(1, `rgba(${ribbon.color}, 0)`);

    ctx.beginPath();
    ctx.moveTo(-20, TABLE.height);
    for (let x = -20; x <= TABLE.width + 20; x += 8) {
      ctx.lineTo(
        x,
        ribbonY(x, ribbon.base, ribbon.amp, t * ribbon.speed * 1000, index * 1.7),
      );
    }
    ctx.lineTo(TABLE.width + 20, TABLE.height);
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.fill();
  });
  ctx.restore();
}

function drawFlipper(ctx: CanvasRenderingContext2D, f: FlipperState): void {
  const sign = f.side === "left" ? 1 : -1;
  const tipX = f.pivot.x + sign * f.length * Math.cos(f.angle);
  const tipY = f.pivot.y + f.length * Math.sin(f.angle);

  const gradient = ctx.createLinearGradient(f.pivot.x, f.pivot.y, tipX, tipY);
  gradient.addColorStop(0, "#f0abfc");
  gradient.addColorStop(1, "#22d3ee");

  ctx.save();
  ctx.lineCap = "round";
  ctx.shadowColor = "rgba(34, 211, 238, 0.75)";
  ctx.shadowBlur = f.pressed ? 22 : 12;
  ctx.strokeStyle = gradient;
  ctx.lineWidth = PHYSICS.flipperRadius * 2;
  ctx.beginPath();
  ctx.moveTo(f.pivot.x, f.pivot.y);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();

  ctx.shadowBlur = 0;
  ctx.fillStyle = "rgba(8, 12, 24, 0.9)";
  ctx.beginPath();
  ctx.arc(f.pivot.x, f.pivot.y, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawTable(ctx: CanvasRenderingContext2D, table: AuroraTable, now: number): void {
  const t = now;
  ctx.clearRect(0, 0, TABLE.width, TABLE.height);
  drawSky(ctx, t);

  // Playfield frame.
  ctx.save();
  ctx.strokeStyle = "rgba(125, 211, 252, 0.18)";
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, TABLE.width - 1, TABLE.height - 1);
  ctx.restore();

  // Static geometry: walls, lane, slingshots.
  ctx.save();
  ctx.lineCap = "round";
  for (const seg of table.segments) {
    const sling = seg.sling;
    ctx.strokeStyle = sling
      ? `rgba(255, ${Math.round(180 + 60 * seg.flash)}, 120, ${0.55 + 0.45 * seg.flash})`
      : "rgba(125, 211, 252, 0.35)";
    ctx.shadowColor = sling ? "rgba(251, 191, 36, 0.8)" : "rgba(56, 189, 248, 0.5)";
    ctx.shadowBlur = (sling ? 14 : 7) + 16 * seg.flash;
    ctx.lineWidth = sling ? 6 : 4;
    ctx.beginPath();
    ctx.moveTo(seg.a.x, seg.a.y);
    ctx.lineTo(seg.b.x, seg.b.y);
    ctx.stroke();
  }
  ctx.restore();

  // Bumpers.
  for (const bumper of table.bumpers) {
    const glow = bumper.flash;
    ctx.save();
    const fill = ctx.createRadialGradient(
      bumper.x - 6,
      bumper.y - 8,
      2,
      bumper.x,
      bumper.y,
      bumper.r,
    );
    fill.addColorStop(0, `rgba(224, 242, 254, ${0.9})`);
    fill.addColorStop(0.45, `rgba(56, 189, 248, ${0.5 + 0.4 * glow})`);
    fill.addColorStop(1, `rgba(12, 24, 48, 0.95)`);
    ctx.fillStyle = fill;
    ctx.strokeStyle = `rgba(165, 243, 252, ${0.55 + 0.45 * glow})`;
    ctx.lineWidth = 2;
    ctx.shadowColor = "rgba(56, 189, 248, 0.9)";
    ctx.shadowBlur = 16 + 26 * glow;
    ctx.beginPath();
    ctx.arc(bumper.x, bumper.y, bumper.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = `rgba(6, 10, 22, ${0.85})`;
    ctx.font = '600 8px ui-monospace, "SFMono-Regular", monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(bumper.label, bumper.x, bumper.y + 0.5);
    ctx.restore();
  }

  // Targets.
  for (const target of table.targets) {
    const lit = target.cooldown === 0 ? 1 : 0.35;
    ctx.save();
    ctx.shadowColor = "rgba(244, 114, 182, 0.85)";
    ctx.shadowBlur = 10 + 22 * target.flash;
    ctx.fillStyle = `rgba(244, 114, 182, ${0.25 * lit + 0.5 * target.flash})`;
    ctx.strokeStyle = `rgba(251, 207, 232, ${0.55 + 0.45 * target.flash})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(target.x, target.y, target.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(253, 242, 248, 0.9)";
    ctx.font = '600 6px ui-monospace, "SFMono-Regular", monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(target.label, target.x, target.y + 0.5);
    ctx.restore();
  }

  // Trail.
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  table.trail.forEach((point, index) => {
    const ratio = (index + 1) / table.trail.length;
    ctx.globalAlpha = ratio * 0.35;
    ctx.fillStyle = "rgba(125, 211, 252, 1)";
    ctx.beginPath();
    ctx.arc(point.x, point.y, PHYSICS.ballRadius * ratio, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();

  // Flippers.
  drawFlipper(ctx, table.flippers.left);
  drawFlipper(ctx, table.flippers.right);

  // Ball, or the parked ball waiting for a launch.
  const ball = table.ball;
  const parked = table.phase !== "playing";
  const bx = parked ? BALL_START.x : ball.x;
  const by = parked ? BALL_START.y : ball.y;
  const pulse = parked ? 0.55 + 0.45 * Math.sin(t * 0.004) : 1;

  ctx.save();
  ctx.shadowColor = "rgba(186, 230, 253, 0.95)";
  ctx.shadowBlur = 18 * pulse;
  const ballFill = ctx.createRadialGradient(bx - 3, by - 3.5, 1, bx, by, PHYSICS.ballRadius);
  ballFill.addColorStop(0, "#ffffff");
  ballFill.addColorStop(0.55, "#bae6fd");
  ballFill.addColorStop(1, "#38bdf8");
  ctx.fillStyle = ballFill;
  ctx.beginPath();
  ctx.arc(bx, by, PHYSICS.ballRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Shooter lane marker.
  ctx.save();
  ctx.strokeStyle = "rgba(251, 191, 36, 0.35)";
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 8]);
  ctx.beginPath();
  ctx.moveTo(BALL_START.x, 588);
  ctx.lineTo(BALL_START.x, 200);
  ctx.stroke();
  ctx.restore();
}

export function tableAspect(): string {
  return `${TABLE.width} / ${TABLE.height}`;
}
