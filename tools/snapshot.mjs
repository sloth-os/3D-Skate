// Dev tool: draws the skeleton as a stick figure into PNG files, so poses can be checked
// without a browser. Usage: node tools/snapshot.mjs <outDir>
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { SkaterSim, makeInput } from '../src/sim/skater.js';
import { PoseSolver } from '../src/sim/pose.js';
import { centreOfMass } from '../src/sim/biomech.js';

function crc32(buf) {
  let c;
  let crc = ~0;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return ~crc >>> 0;
}
function png(w, h, rgba) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const BONES = [
  ['pelvis', 'chest', [90, 200, 255]], ['chest', 'neck', [90, 200, 255]], ['neck', 'head', [255, 220, 180]],
  ['shoulderL', 'elbowL', [255, 90, 90]], ['elbowL', 'wristL', [255, 90, 90]], ['wristL', 'handL', [255, 160, 160]],
  ['shoulderR', 'elbowR', [90, 220, 120]], ['elbowR', 'wristR', [90, 220, 120]], ['wristR', 'handR', [160, 255, 180]],
  ['shoulderL', 'shoulderR', [90, 200, 255]], ['hipL', 'hipR', [90, 200, 255]],
  ['hipL', 'kneeL', [255, 90, 90]], ['kneeL', 'ankleL', [255, 90, 90]], ['heelL', 'toeL', [255, 255, 255]], ['ankleL', 'heelL', [255, 160, 160]],
  ['hipR', 'kneeR', [90, 220, 120]], ['kneeR', 'ankleR', [90, 220, 120]], ['heelR', 'toeR', [255, 255, 255]], ['ankleR', 'heelR', [160, 255, 180]],
];

/** Draw front (looking along -Z of the body), side (from the body's left) and top views. */
export function drawPose(pose, title = '') {
  const W = 660;
  const Hh = 260;
  const buf = Buffer.alloc(W * Hh * 4);
  for (let i = 0; i < W * Hh; i++) {
    buf[i * 4] = 18;
    buf[i * 4 + 1] = 24;
    buf[i * 4 + 2] = 38;
    buf[i * 4 + 3] = 255;
  }
  const px = (x, y, c) => {
    x |= 0;
    y |= 0;
    if (x < 0 || y < 0 || x >= W || y >= Hh) return;
    const i = (y * W + x) * 4;
    buf[i] = c[0];
    buf[i + 1] = c[1];
    buf[i + 2] = c[2];
  };
  const line = (x0, y0, x1, y1, c, t = 2) => {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0)) + 1;
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n;
      const y = y0 + ((y1 - y0) * i) / n;
      for (let a = -t; a <= t; a++) for (let b = -t; b <= t; b++) if (a * a + b * b <= t * t) px(x + a, y + b, c);
    }
  };
  const S = 105; // pixels per metre
  // Views in the "yaw frame": world rotated so the body faces +Z, lean kept.
  const r = pose.root;
  const wj = pose.worldJoints();
  const cy = Math.cos(-r.yaw);
  const sy = Math.sin(-r.yaw);
  const J = {};
  for (const n in wj) {
    const p = [wj[n][0] - r.x, wj[n][1], wj[n][2] - r.z];
    J[n] = [p[0] * cy + p[2] * sy, p[1], -p[0] * sy + p[2] * cy];
  }
  const com = centreOfMass(J);
  const views = [
    { ox: 110, oy: 235, f: (p) => [-p[0], p[1]], label: 'front' }, // seen from the front: body left appears on the right of the picture? mirror so L is on picture-right
    { ox: 330, oy: 235, f: (p) => [p[2], p[1]], label: 'side' },
    { ox: 550, oy: 130, f: (p) => [-p[0], p[2]], label: 'top' },
  ];
  for (const v of views) {
    if (v.label !== 'top') line(v.ox - 100, v.oy, v.ox + 100, v.oy, [70, 90, 120], 0);
    for (const [a, b, c] of BONES) {
      const pa = v.f(J[a]);
      const pb = v.f(J[b]);
      line(v.ox + pa[0] * S, v.oy - pa[1] * S, v.ox + pb[0] * S, v.oy - pb[1] * S, c, 2);
    }
    const h = v.f(J.head);
    for (let a = 0; a < 40; a++) px(v.ox + h[0] * S + Math.cos(a) * 10, v.oy - h[1] * S + Math.sin(a) * 10, [255, 220, 180]);
    const cm = v.f(com);
    for (let a = -3; a <= 3; a++) {
      px(v.ox + cm[0] * S + a, v.oy - cm[1] * S, [255, 255, 0]);
      px(v.ox + cm[0] * S, v.oy - cm[1] * S + a, [255, 255, 0]);
    }
  }
  void title;
  return { w: W, h: Hh, buf };
}

/** Stack several drawings into one PNG. */
export function montage(tiles) {
  const w = tiles[0].w;
  const h = tiles.reduce((a, t) => a + t.h, 0);
  return png(w, h, Buffer.concat(tiles.map((t) => t.buf)));
}

function settle(sim, pose, seconds, fn) {
  const input = makeInput();
  const dt = 1 / 120;
  for (let t = 0; t < seconds; t += dt) {
    const stop = fn ? fn(input, sim, t) : false;
    sim.step(dt, input);
    pose.update(sim, dt);
    if (stop === true) return;
  }
}

if (process.argv[1] && process.argv[1].endsWith('snapshot.mjs')) {
  const out = process.argv[2] || '/tmp/poses';
  mkdirSync(out, { recursive: true });
  const far = { bounds: { type: 'pond', radius: 5000 } };
  const shots = {
    '01-stand': (i) => { i.crouch = 0; },
    '02-crouch': (i) => { i.crouch = 1; },
    '03-push': (i, s, t) => { i.crouch = 0.6; i.push = true; return t > 1.2 && s.stroke.phase === 'push' && s.stroke.p > 0.8; },
    '04-recover': (i, s, t) => { i.crouch = 0.6; i.push = true; return t > 1.2 && s.stroke.phase === 'recover' && s.stroke.p < 0.5; },
    '05-curve-left': (i) => { i.steer = 0.8; i.crouch = 0.5; },
    '06-cross-over': (i, s, t) => { i.steer = 0.8; i.crouch = 0.6; i.push = true; return t > 2 && s.stroke.cross && !s.stroke.under && s.stroke.phase === 'recover' && s.stroke.p < 0.3; },
    '07-cross-under': (i, s, t) => { i.steer = 0.8; i.crouch = 0.6; i.push = true; return t > 2 && s.stroke.cross && s.stroke.under && s.stroke.phase === 'push' && s.stroke.p > 0.8; },
    '08-snowplow': (i, s, t) => { i.plow = t > 0.5; i.crouch = 0.6; return t > 1.2; },
    '09-hockey-stop': (i, s, t) => { i.hockey = t > 0.5; i.crouch = 0.8; return t > 0.9; },
    '10-one-foot-L': (i) => { i.footL = true; i.crouch = 0.4; },
    '11-jump-load': (i, s, t) => { i.steer = 0.6; i.crouch = 0.5; i.jump = t > 1; return t > 1.45; },
    '12-air-tucked': (i, s, t) => { i.steer = t < 1.5 ? 0.6 : 0; i.crouch = 0.5; i.jump = t > 1 && t < 1.5; i.tuck = true; return s.mode === 'air' && s.jump.airTime > 0.3; },
    '13-landing': (i, s, t) => { i.steer = t < 1.5 ? 0.6 : 0; i.crouch = 0.7; i.jump = t > 1 && t < 1.5; i.tuck = true; return t > 1.6 && s.mode === 'skate' && s.landHold > 0 && s.landHold < 0.8; },
    '14-spin-open': (i, s, t) => { i.spin = t > 0.2 && t < 0.3; return s.mode === 'spin' && s.spin.time > 0.8; },
    '15-spin-scratch': (i, s, t) => { i.spin = t > 0.2 && t < 0.3; i.tuck = true; return s.mode === 'spin' && s.spin.time > 1.5; },
    '16-spin-sit': (i, s, t) => { i.spin = t > 0.2 && t < 0.3; i.crouch = 1; return s.mode === 'spin' && s.spin.time > 1.8; },
    '17-spin-camel': (i, s, t) => { i.spin = t > 0.2 && t < 0.3; i.push = t > 0.4; return s.mode === 'spin' && s.spin.time > 2; },
    '18-backward-ccut': (i, s, t) => { i.crouch = 0.5; i.push = true; return t > 1 && s.stroke.phase === 'push' && s.stroke.p > 0.8; },
    '19-fall': (i, s, t) => { if (t > 0.3 && s.mode !== 'fall') s._startFall('balance'); return s.mode === 'fall' && s.fall.t > 0.8; },
    '20-three-turn': (i, s, t) => { i.steer = 0.6; i.footL = true; i.crouch = 0.5; i.three = t > 1 && t < 1.1; return s.turn.active && s.turn.p > 0.35; },
  };
  const tiles = [];
  const names = [];
  for (const [name, fn] of Object.entries(shots)) {
    const sim = new SkaterSim({ env: far });
    sim.reset(0, 0, 0);
    sim.v = name.includes('spin') ? 3 : 5;
    if (name.includes('backward')) sim.facing = -1;
    const pose = new PoseSolver(sim.height);
    settle(sim, pose, 4, fn);
    tiles.push(drawPose(pose));
    names.push(name);
  }
  for (let i = 0; i < tiles.length; i += 5) {
    writeFileSync(`${out}/sheet-${i / 5 + 1}.png`, montage(tiles.slice(i, i + 5)));
    console.log(`sheet-${i / 5 + 1}:`, names.slice(i, i + 5).join(', '));
  }
}
