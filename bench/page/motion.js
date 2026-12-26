// How the camera, the object and the hand move in each kind of scan.
import * as THREE from 'three';
import { randomFrom } from './random.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const Y = V(0, 1, 0), RAD = Math.PI / 180;
export const MOTION_NAMES = ['around', 'turned', 'flipped', 'sloppy', 'steps', 'spun', 'turning', 'late', 'front'];
const ease = (t) => THREE.MathUtils.smoothstep(t, 0, 1);

/**
 * Returns the moments to photograph and where everything is at any time.
 * A segment is a stretch in which the object lies still in one position.
 */
export function planScan(object, motion, made, lens) {
  const random = randomFrom(`${object} ${motion}`), between = (a, b) => a + (b - a) * random();
  const phase = Array.from({ length: 40 }, () => random() * Math.PI * 2);
  const wave = (k, t, seconds) => Math.sin((t * 2 * Math.PI) / seconds + phase[k]);

  const yaw0 = between(-0.6, 0.6), upright = new THREE.Quaternion();
  const resting = (yaw, base = upright, x = between(-0.012, 0.012), z = between(-0.012, 0.012)) => {
    const q = new THREE.Quaternion().setFromAxisAngle(Y, yaw).multiply(base);
    return { q, p: V(x, made.restHeight(q), z) };
  };

  // Segments: how many pictures, for how long, and the camera's path. p runs from 0 to 1.
  const segments = [];
  const turn = (seg, n, seconds, from, to, up, pose, more = {}) => segments.push({ seg, n, seconds, from, to, up, pose, gap: 0, ...more });
  if (motion === 'around') {
    turn(0, 60, 46, -20, 700, (p) => 24 + 31 * ease((p - 0.44) / 0.12), resting(yaw0));
  } else if (motion === 'flipped') {
    turn(0, 40, 31, 10, 370, (p) => 36 + 9 * Math.sin(p * 9), resting(yaw0));
    turn(1, 40, 31, 0, 360, (p) => 38 + 9 * Math.sin(p * 7 + 2), resting(yaw0 + 0.5, made.flip), { gap: 6 });
  } else if (motion === 'late') {
    // A long scan of an object that lies still, and its underside at the very end.
    turn(0, 66, 50, -20, 700, (p) => 24 + 31 * ease((p - 0.44) / 0.12), resting(yaw0));
    turn(1, 24, 18, 0, 200, (p) => 38 + 9 * Math.sin(p * 5 + 2), resting(yaw0 + 0.5, made.flip), { gap: 6 });
  } else if (motion === 'spun') {
    // The person stands still and turns the object a bit at a time, all the way round.
    let yaw = yaw0;
    for (let k = 0; k < 9; k++) {
      turn(k, 3, 1.8, 8 * Math.sin(k * 1.9), 8 * Math.sin(k * 1.9 + 1.9), (p) => 38 + 3 * Math.sin(p * 2 + k), resting(yaw), { gap: k ? 1.8 : 0 });
      yaw += between(38, 58) * RAD;
    }
  } else if (motion === 'front') {
    // On the wall behind the desk: from side to side, first from above, then from below.
    turn(0, 45, 32, -48, 48, (p) => 10 + 20 * Math.sin(p * 10), { q: upright, p: V(0.045, 0.56, -0.778) });
  } else if (motion === 'steps') {
    // Turned a little by hand again and again, with a few pictures from about the same place each time.
    for (let k = 0; k < 13; k++) {
      const from = between(-14, 0);
      turn(k, 3, 2, from, from + 14, (p) => 34 + 8 * Math.sin(k) + 3 * p, resting(yaw0 + (k * 29 + between(-4, 4)) * RAD), { gap: k ? 1.5 : 0 });
    }
  } else if (motion === 'turning') {
    // The phone stays where it is, more or less, and every picture shows the object turned further.
    for (let k = 0; k < 48; k++) turn(k, 1, 0.8, 0, 0, () => 30 + 6 * Math.sin(k / 7), resting(yaw0 + k * 8 * RAD, upright, 0, 0));
  } else {
    const sloppy = motion === 'sloppy', counts = sloppy ? [13, 12, 12, 13] : [15, 15, 15, 15];
    let yaw = yaw0;
    counts.forEach((n, k) => {
      const side = k % 2 ? 1 : -1, span = between(54, 64), tilt = [36, 47, 29, 54][k];
      turn(k, n, sloppy ? 8 : 11, side * span, -side * span, (p) => tilt + 7 * Math.sin(p * 5 + k), resting(yaw), {
        gap: k ? (sloppy ? between(3, 7) : between(2, 3)) : 0,
        skip: sloppy && k % 2 === 1 ? [0.35, 0.62] : undefined,
      });
      yaw += between(82, 98) * RAD;
    });
  }

  // Lay the segments out in time, with the hand's moments before or between them.
  const frames = [], marks = [];
  let clock = 0;
  const sloppy = motion === 'sloppy', HAND_SECONDS = 4;
  if (sloppy) {
    const first = segments[0], q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, -0.9, 0.35)).multiply(first.pose.q);
    marks.push({ from: 0, to: HAND_SECONDS, a: { q, p: V(0.05, first.pose.p.y + 0.075, 0.03) }, b: first.pose, leave: 0.75 });
    for (let i = 0; i < 8; i++) frames.push({ t: 0.25 + (i / 8) * HAND_SECONDS, seg: i < 6 ? -1 : 0, hand: true, segment: 0, p: (i / 8) * 0.04 });
    clock = HAND_SECONDS;
  }
  segments.forEach((s, k) => {
    if (s.gap && sloppy && k === 2) {
      const from = clock + 0.4, to = clock + s.gap - 0.6;
      marks.push({ from, to, a: segments[1].pose, b: s.pose, leave: 0.9 });
      for (const f of [0.35, 0.6]) frames.push({ t: from + (to - from) * f, seg: -1, hand: true, segment: k - 1 });
    }
    if (s.gap && motion === 'spun') {
      const from = clock + 0.1, to = clock + s.gap - 0.1;
      marks.push({ from, to, a: segments[k - 1].pose, b: s.pose, leave: 0.85 });
      for (const f of [0.2, 0.5, 0.8]) frames.push({ t: from + (to - from) * f, seg: -1, hand: true, segment: k - 1 });
    }
    clock += s.gap;
    s.start = clock;
    const speed = phase[k % phase.length] / 7, wobble = between(0.35, 0.6);
    s.progress = (t) => { const u = THREE.MathUtils.clamp((t - s.start) / s.seconds, -0.05, 1.05); return u + (wobble / (4 * Math.PI)) * Math.sin(u * 4 * Math.PI + speed * 7) - (wobble / (4 * Math.PI)) * Math.sin(speed * 7); };
    for (let i = 0; i < s.n; i++) {
      let u = (i + 0.5 + between(-0.3, 0.3)) / s.n;
      if (s.skip) u = u < 0.5 ? (u / 0.5) * s.skip[0] : s.skip[1] + ((u - 0.5) / 0.5) * (1 - s.skip[1]);
      frames.push({ t: s.start + u * s.seconds, seg: s.seg, segment: k });
    }
    clock += s.seconds;
  });
  frames.sort((a, b) => a.t - b.t);

  // Some pictures are smeared by a jerk of the hand: this many pixels in this direction while the shutter is open.
  for (const f of frames) {
    const chance = sloppy ? 0.32 : 0.14, a = random() * Math.PI * 2;
    const smear = random() < chance ? between(9, sloppy ? 38 : 24) : between(0, 1.6);
    f.smear = [Math.cos(a) * smear, Math.sin(a) * smear];
  }

  // Close enough to fill a quarter to a half of the picture's width.
  const width = 2 * Math.tan(lens.horizontal / 2), wide = (made.size.x + made.size.z + Math.max(made.size.x, made.size.z)) / 3;
  const base = motion === 'front' ? made.size.x / (0.5 * width) : THREE.MathUtils.clamp(wide / (0.4 * width), 0.265, 0.33);

  const segmentAt = (t) => { let k = 0; while (k + 1 < segments.length && t >= segments[k + 1].start - segments[k + 1].gap / 2) k++; return k; };

  /** Camera to room, with three.js axes: x right, y up, z backwards. */
  function cameraAt(t) {
    const s = segments[segmentAt(t)], p = s.progress(Math.max(t, s.start - 0.3));
    const az = (s.from + (s.to - s.from) * p + 2.5 * wave(0, t, 3.1)) * RAD, up = (s.up(p) + 2.2 * wave(1, t, 4.3)) * RAD;
    const far = base * (1 + 0.07 * wave(2, t, 9.7) + 0.03 * wave(3, t, 3.7));
    const shake = (k) => 0.0011 * wave(k, t, 0.83) + 0.00035 * wave(k + 1, t, 0.17);
    const middle = s.pose.p;
    const position = V(Math.sin(az) * Math.cos(up) * far + shake(4), Math.sin(up) * far + shake(6), Math.cos(az) * Math.cos(up) * far + shake(8)).add(middle);
    // Follows the object while the hand is still bringing it in.
    const aim = marks.length && t < marks[0].to ? middle.clone().lerp(objectAt(t).p, 0.7) : middle;
    const look = new THREE.Matrix4().lookAt(position, aim, Y), q = new THREE.Quaternion().setFromRotationMatrix(look);
    // Where the object sits in the picture, as a share of its width and of its height.
    const x = 0.1 * wave(10, t, 11.3) + 0.07 * wave(11, t, 5.9), y = 0.075 * wave(12, t, 13.1) + 0.05 * wave(13, t, 6.7);
    const roll = (5 * wave(14, t, 12.7) + 2 * wave(15, t, 4.1)) * RAD, tremble = (k) => (0.0011 * wave(k, t, 0.31) + 0.0004 * wave(k + 1, t, 0.12));
    q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.atan(y * 2 * Math.tan(lens.vertical / 2)) + tremble(16), Math.atan(x * width) + tremble(18), roll, 'YXZ')));
    return { p: position, q };
  }

  function objectAt(t) {
    for (const m of marks) {
      if (t < m.from || t > m.to) continue;
      const f = ease((t - m.from) / (m.to - m.from) / m.leave);
      const lift = marks.indexOf(m) > 0 ? 0.018 * Math.sin(Math.PI * f) : 0;
      return { q: m.a.q.clone().slerp(m.b.q, f), p: m.a.p.clone().lerp(m.b.p, f).add(V(0, lift, 0)) };
    }
    return segments[segmentAt(t)].pose;
  }

  /** Null when the hand is out of the picture. */
  function handAt(t) {
    for (const m of marks) {
      if (t < m.from || t > m.to) continue;
      const f = (t - m.from) / (m.to - m.from), away = ease((f - m.leave) / (1 - m.leave)) * 0.8;
      // The thumb ends up on the side of the person holding the phone, partly in front of the object.
      const o = objectAt(t), s = segments[segmentAt(t)], facing = (t < s.start ? s.from : s.to) * RAD;
      return { p: o.p.clone().add(V(0.13 * Math.cos(facing) * away, 0.05 * away, -0.13 * Math.sin(facing) * away)), yaw: facing - 0.5 + Math.PI / 2 + 0.3 * f, open: away };
    }
    return null;
  }

  return { frames, cameraAt, objectAt, handAt, poses: segments.map((s) => s.pose), base };
}
