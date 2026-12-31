// Draws the guide: a ball on a table, and a phone that goes around it. Everything
// is plain grey, and the table is only light, without an edge. It is a small
// drawing on a 2D canvas on purpose: it has to be there while the rest still loads.

import { ease, FIRST_FROM, SECOND_FROM, type Pose, type Trip } from './motion';

type Point = [number, number, number];

const TAU = Math.PI * 2;
/** The drawing is made for a page this wide. `MIDDLE` is the height that should be in the middle of the room for it. */
export const WIDE = 390;
export const TALL = 330;
const MIDDLE = 348;
/** Where the table's own middle is, the pixels of one length, and how far away the eye is. */
export const CENTER_X = 195;
export const CENTER_Y = 338;
const UNIT = 53;
const EYE = 9;
/** The eye looks down by this much. */
const LEAN = 0.47;
const COS = Math.cos(LEAN);
const SIN = Math.sin(LEAN);
const BALL = 0.8;
/** The phone's distance from the ball, and its height. */
export const FAR = 2.25;
export const HIGH = 0.42;
const DOTS = 260;
const DOT = 1.25;
const FLOOR_TOP = 230;
const FLOOR_TALL = 280;

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const cross = (a: Point, b: Point): Point => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const add = (a: Point, b: Point, by: number): Point => [a[0] + b[0] * by, a[1] + b[1] * by, a[2] + b[2] * by];
const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Point): Point => {
  const length = Math.hypot(...a);
  return [a[0] / length, a[1] / length, a[2] / length];
};
const sheet = (width: number, height: number) => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d')!;
  return { canvas, g, pixels: g.createImageData(width, height) };
};

/** Where a point shows, and how much larger than in the middle. */
export function spot([x, y, z]: Point): Point {
  const near = y * SIN + z * COS;
  const size = EYE / (EYE - near);
  return [CENTER_X + x * size * UNIT, CENTER_Y - (y * COS - z * SIN) * size * UNIT, size];
}

function makeFloor(): HTMLCanvasElement {
  const { canvas, g, pixels } = sheet(2 * WIDE, 2 * FLOOR_TALL);
  const soft = (v: number, full: number, end: number) => 1 - ease(full, end, Math.abs(v));
  let seed = 7;
  for (let row = 0, i = 0; row < canvas.height; row++) {
    for (let column = 0; column < canvas.width; column++, i += 4) {
      // Which place on the table shows here.
      const right = (column / 2 - CENTER_X) / UNIT;
      const up = (CENTER_Y - row / 2 - FLOOR_TOP) / UNIT;
      const z = (up * (EYE + SIN) + COS * EYE) / (up * COS - SIN * EYE);
      const near = z * COS - SIN;
      if (near > EYE - 1 || !Number.isFinite(z)) continue;
      const x = (right * (EYE - near)) / EYE;
      seed = (seed * 16807) % 2147483647; // A little grain, or the light would show steps.
      const light = soft(x, 1.5, 3.45) * soft(z, 1, 2.8) * (0.11 + 0.04 * clamp((z + 2) / 4)) * (0.94 + (0.12 * (seed % 100)) / 100);
      pixels.data.fill(255, i, i + 3);
      pixels.data[i + 3] = 255 * light;
    }
  }
  g.putImageData(pixels, 0, 0);
  return canvas;
}

/** Matte, and lit from the upper left. */
function makeBall(size: number): HTMLCanvasElement {
  const { canvas, g, pixels } = sheet(size, size);
  const half = size / 2;
  for (let row = 0, i = 0; row < size; row++) {
    for (let column = 0; column < size; column++, i += 4) {
      const x = (column + 0.5 - half) / (half - 1);
      const y = (half - row - 0.5) / (half - 1);
      const far = x * x + y * y;
      const z = Math.sqrt(Math.max(0, 1 - far));
      pixels.data.fill(255 * 0.66 * (0.26 + 0.74 * Math.max(0, x * -0.42 + y * 0.62 + z * 0.66)) + (((row * 7 + column * 13) % 5) - 2) * 0.4, i, i + 3);
      pixels.data[i + 3] = 255 * clamp((1 - Math.sqrt(far)) * (half - 1) + 0.5);
    }
  }
  g.putImageData(pixels, 0, 0);
  return canvas;
}

/** Evenly all over the ball. `late` makes them come one after the other. */
const SPOTS = Array.from({ length: DOTS }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / DOTS;
  const wide = Math.sqrt(1 - y * y);
  const turn = i * 2.399963;
  return { x: Math.sin(turn) * wide, y, z: Math.cos(turn) * wide, late: ((i * 7919) % 97) / 97 };
});

/** How well a phone saw this place that went `turned` around the ball. */
function seen(x: number, y: number, z: number, from: number, turned: number): number {
  if (turned <= 0) return 0;
  const past = (((Math.atan2(x, z) - from) % TAU) + TAU) % TAU;
  const off = past <= turned ? 0 : Math.min(past - turned, TAU - past);
  return (y * 0.42 + Math.hypot(x, z) * 0.907 * Math.cos(off)) * Math.min(1, turned * 3);
}

/** Looks at the middle of the table, from where it is on its way around. */
export function drawPhone(g: CanvasRenderingContext2D, { from, turned, phone }: Trip) {
  if (phone <= 0) return;
  const at = from + turned;
  const middle: Point = [Math.sin(at) * FAR, HIGH, Math.cos(at) * FAR];
  const ahead = unit([-middle[0], -middle[1] * 0.75, -middle[2]]);
  const right = unit(cross(ahead, [0, 1, 0]));
  const up = cross(right, ahead);
  const isBack = dot(add([0, EYE * SIN, EYE * COS], middle, -1), ahead) > 0;
  const fill = (center: Point, wide: number, tall: number, round: number, colour: string) => {
    g.beginPath();
    for (let corner = 0; corner < 4; corner++) {
      for (let n = 0; n <= 8; n++) {
        const turn = ((corner + n / 8) * Math.PI) / 2;
        const x = (corner === 0 || corner === 3 ? 1 : -1) * (wide - round) + Math.cos(turn) * round;
        const y = (corner < 2 ? 1 : -1) * (tall - round) + Math.sin(turn) * round;
        const [left, top] = spot(add(add(center, right, x), up, y));
        g.lineTo(left, top);
      }
    }
    g.fillStyle = colour;
    g.fill();
  };
  g.save();
  g.globalAlpha = phone;
  const front = isBack ? 0.045 : -0.045;
  // From its far side to its near one, which gives it an edge.
  for (let i = 0; i <= 8; i++) fill(add(middle, ahead, front * (i / 4 - 1)), 0.32, 0.64, 0.11, i < 8 ? '#8e8e8e' : isBack ? '#e4e4e4' : '#f0f0f0');
  const face = add(middle, ahead, front);
  if (isBack) fill(add(add(face, right, -0.165), up, 0.47), 0.1, 0.1, 0.099, '#0c0c0c');
  else fill(face, 0.275, 0.595, 0.08, '#0c0c0c');
  g.restore();
}

export function startScene(canvas: HTMLCanvasElement) {
  const g = canvas.getContext('2d')!;
  const floor = makeFloor();
  const ball = makeBall(320);

  const drawShadow = ({ lift, ball: there }: Pose) => {
    const near = 1 / (1 + lift * 1.1);
    const dab = (x: number, z: number, size: number, dark: number) => {
      const [left, top, larger] = spot([x, -1, z]);
      const reach = size * UNIT * larger;
      const light = g.createRadialGradient(0, 0, 0, 0, 0, reach);
      light.addColorStop(0, `rgba(0,0,0,${dark})`);
      light.addColorStop(0.45, `rgba(0,0,0,${dark * 0.62})`);
      light.addColorStop(1, 'rgba(0,0,0,0)');
      g.save();
      g.globalAlpha *= there;
      g.translate(left, top);
      g.scale(1, SIN * 1.02);
      g.fillStyle = light;
      g.beginPath();
      g.arc(0, 0, reach, 0, TAU);
      g.fill();
      g.restore();
    };
    dab(0.46 + lift * 0.5, 0.25, 1.3 + lift * 0.5, 0.75 * near);
    dab(0.05, 0.02, 0.72 + lift * 0.6, 0.92 * near * near);
  };

  /** As in the scan itself: white dots wherever the phone has looked. */
  const drawBall = ({ lift, tip, first, second, dots, ball: there }: Pose) => {
    const high = lift + BALL - 1;
    const [left, top, larger] = spot([0, high, 0]);
    const reach = UNIT * BALL * larger;
    const cos = Math.cos(tip);
    const sin = Math.sin(tip);
    g.save();
    g.globalAlpha = there;
    g.drawImage(ball, left - reach, top - reach, 2 * reach, 2 * reach);
    g.beginPath();
    g.arc(left, top, reach, 0, TAU);
    g.clip();
    g.fillStyle = '#fff';
    for (const { x, y, z, late } of SPOTS) {
      const up = y * cos + z * sin;
      const out = z * cos - y * sin;
      const facing = up * SIN + out * COS - 0.1;
      if (facing <= 0) continue;
      const enough = 0.4 + late * 0.12;
      const lit = (how: number) => ease(enough, enough + 0.12, how);
      const on = Math.max(lit(seen(x, y, z, FIRST_FROM, first)) * dots, lit(seen(x, up, out, SECOND_FROM, second)));
      if (on < 0.01) continue;
      const [across, down, size] = spot([x * BALL, up * BALL + high, out * BALL]);
      const wide = DOT * size * (1 + 0.55 * Math.sin(Math.PI * on));
      const flat = clamp(0.35 + 0.78 * facing); // Dots at the side are seen from the side.
      const lean = Math.atan2(down - top, across - left);
      const paint = (larger: number, alpha: number) => {
        g.globalAlpha = there * on * ease(0, 0.35, facing) * alpha;
        g.beginPath();
        g.ellipse(across, down, wide * larger * flat, wide * larger, lean, 0, TAU);
        g.fill();
      };
      paint(1.9, 0.28);
      paint(1, 1);
    }
    g.restore();
  };

  /** The way the phone has come, either the part behind the ball or the one in front of it. */
  const drawLine = ({ from, turned, line }: Trip, behind: boolean) => {
    if (turned <= 0 || line <= 0) return;
    const parts = Math.max(2, Math.ceil(turned * 26));
    let isOpen = false;
    g.save();
    g.globalAlpha = line;
    g.beginPath();
    for (let i = 0; i <= parts; i++) {
      const at = from + (turned * i) / parts;
      if (Math.cos(at) < 0 !== behind) {
        isOpen = false;
        continue;
      }
      const [left, top] = spot([Math.sin(at) * (FAR - 0.02), HIGH + 0.38, Math.cos(at) * (FAR - 0.02)]);
      if (isOpen) g.lineTo(left, top);
      else g.moveTo(left, top);
      isOpen = true;
    }
    g.lineCap = g.lineJoin = 'round';
    g.lineWidth = 2;
    g.strokeStyle = '#ededed';
    g.stroke();
    g.restore();
  };
  const isBehind = ({ from, turned }: Trip) => Math.cos(from + turned) < -0.05;

  return {
    /** Everything is in pixels of the canvas. `middle` is where the drawing's own middle goes. */
    draw(pose: Pose, scale: number, middle: number) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.setTransform(scale, 0, 0, scale, canvas.width / 2 - CENTER_X * scale, middle - MIDDLE * scale);
      g.globalAlpha = pose.table;
      g.drawImage(floor, 0, FLOOR_TOP, WIDE, FLOOR_TALL);
      drawShadow(pose);
      g.globalAlpha = 1;
      for (const trip of pose.trips) drawLine(trip, true);
      for (const trip of pose.trips) if (isBehind(trip)) drawPhone(g, trip);
      drawBall(pose);
      for (const trip of pose.trips) drawLine(trip, false);
      for (const trip of pose.trips) if (!isBehind(trip)) drawPhone(g, trip);
    },
  };
}
