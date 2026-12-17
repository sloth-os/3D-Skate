/**
 * Body pose of the skater, worked out from the state of the skating model.
 *
 * This file is plain maths with no rendering, so the same skeleton drives the 3D figure,
 * the biomechanics read-outs (joint angles, centre of mass) and the blade tracings, and
 * it can be tested in Node.
 *
 * Local frame of the body: origin on the ice under the skater, +Y up, +Z the way the
 * chest faces, +X the skater's LEFT. The root transform then turns the body to its
 * world heading and leans it onto its edge.
 */
import { DEG, clamp, lerp, smoothstep, G } from './physics.js';

/* ------------------------------------------------------------ vectors --- */

export const v3 = (x = 0, y = 0, z = 0) => [x, y, z];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const rotY = (p, a) => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c];
};
/** Rotate p about a unit axis by angle a (Rodrigues). */
const rotAxis = (p, axis, a) => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const d = dot(axis, p);
  const cr = cross(axis, p);
  return [p[0] * c + cr[0] * s + axis[0] * d * (1 - c), p[1] * c + cr[1] * s + axis[1] * d * (1 - c), p[2] * c + cr[2] * s + axis[2] * d * (1 - c)];
};
export const vec = { add, sub, mul, dot, cross, len, norm, mix, rotY, rotAxis };

/* ----------------------------------------------------------- skeleton --- */

/** Segment lengths from body height, after Winter's anthropometric proportions. */
export function makeSkeleton(height = 1.68) {
  const H = height;
  return {
    H,
    thigh: 0.245 * H,
    shank: 0.246 * H,
    ankleH: 0.039 * H + 0.062, // ankle joint above the ice: foot + boot sole + blade
    footLen: 0.152 * H,
    bladeLen: 0.152 * H + 0.03,
    hipHalf: 0.055 * H,
    trunk: 0.288 * H,
    shoulderHalf: 0.118 * H,
    neck: 0.052 * H,
    head: 0.075 * H, // neck top to head centre
    headR: 0.063 * H,
    upperArm: 0.172 * H,
    forearm: 0.146 * H,
    hand: 0.06 * H,
    stance: 0.068 * H, // half the distance between the feet when gliding on two feet
  };
}

/** Solve a two-bone chain: returns the middle joint (knee or elbow). */
export function solveTwoBone(root, target, l1, l2, pole) {
  let d = sub(target, root);
  let dist = len(d);
  const maxReach = (l1 + l2) * 0.999;
  const minReach = Math.abs(l1 - l2) + 0.02;
  let end = target;
  if (dist > maxReach) {
    end = add(root, mul(d, maxReach / dist));
    dist = maxReach;
  } else if (dist < minReach) {
    const dir = dist > 1e-6 ? mul(d, 1 / dist) : [0, -1, 0];
    end = add(root, mul(dir, minReach));
    dist = minReach;
  }
  d = sub(end, root);
  const dir = mul(d, 1 / dist);
  const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  // Bend toward the pole, but square to the root-to-target line.
  let bend = sub(pole, mul(dir, dot(pole, dir)));
  if (len(bend) < 1e-4) bend = sub([0.3, 0.2, 1], mul(dir, dot([0.3, 0.2, 1], dir)));
  bend = norm(bend);
  return { mid: add(add(root, mul(dir, a)), mul(bend, h)), end };
}

/* ----------------------------------------------------- pose controls --- */

function blankControls(sk) {
  const standY = sk.ankleH + (sk.thigh + sk.shank) * 0.985;
  return {
    pelvis: [0, standY, 0],
    pelvisYaw: 0,
    trunkPitch: 6 * DEG,
    trunkRoll: 0,
    trunkTwist: 0,
    footL: [sk.stance, 0, 0],
    footR: [-sk.stance, 0, 0],
    footLYaw: 0,
    footRYaw: 0,
    footLPitch: 0,
    footRPitch: 0,
    liftL: 0, // 0 = blade on the ice, 1 = clearly in the air
    liftR: 0,
    handL: [0.17, -0.42, 0.14], // wrist, relative to the shoulder
    handR: [-0.17, -0.42, 0.14],
    kneeL: [0.25, 0.1, 1], // knee pole: where the knee points
    kneeR: [-0.25, 0.1, 1],
    headYaw: 0,
    headPitch: 0,
    back: 0, // lean away from the direction of travel (rad)
  };
}

const CONTROL_RATES = {
  pelvis: 13,
  pelvisYaw: 10,
  trunkPitch: 10,
  trunkRoll: 10,
  trunkTwist: 10,
  footL: 17,
  footR: 17,
  footLYaw: 15,
  footRYaw: 15,
  footLPitch: 15,
  footRPitch: 15,
  liftL: 20,
  liftR: 20,
  handL: 9,
  handR: 9,
  kneeL: 10,
  kneeR: 10,
  headYaw: 6,
  headPitch: 6,
  back: 8,
};

/** Swap left and right: used for clockwise skaters, whose elements mirror. */
function mirrorControls(c) {
  const fx = (p) => [-p[0], p[1], p[2]];
  return {
    ...c,
    pelvis: fx(c.pelvis),
    pelvisYaw: -c.pelvisYaw,
    trunkRoll: -c.trunkRoll,
    trunkTwist: -c.trunkTwist,
    footL: fx(c.footR),
    footR: fx(c.footL),
    footLYaw: -c.footRYaw,
    footRYaw: -c.footLYaw,
    footLPitch: c.footRPitch,
    footRPitch: c.footLPitch,
    liftL: c.liftR,
    liftR: c.liftL,
    handL: fx(c.handR),
    handR: fx(c.handL),
    kneeL: fx(c.kneeR),
    kneeR: fx(c.kneeL),
    headYaw: -c.headYaw,
  };
}

/**
 * The pose the body is trying to reach for the current state of the skating model.
 * Everything here is a target; PoseSolver eases toward it.
 */
export function poseTargets(sim, sk) {
  const c = blankControls(sk);
  const leg = sk.thigh + sk.shank;
  const k = sim.knee;
  const fwd = sim.facing; // travel is toward +Z (1) or -Z (-1) of the body
  const st = sk.stance;
  const s = sim.stroke;
  const wob = Math.max(0, 0.55 - sim.balance) * 1.6; // flailing when balance runs low
  const t = sim.time;

  const sgn = (side) => (side === 'L' ? 1 : -1);
  const other = (side) => (side === 'L' ? 'R' : 'L');

  /* ---- fallen ---- */
  if (sim.mode === 'fall') {
    const f = sim.fall;
    if (!f.gettingUp || f.upT < 0.3) {
      // Sitting slide: the safe way down is onto one hip with the chin tucked.
      c.pelvis = [0.05, 0.17, -0.1];
      c.trunkPitch = -32 * DEG;
      c.trunkRoll = 10 * DEG;
      c.footL = [0.17, 0, 0.6];
      c.footR = [-0.15, 0, 0.5];
      c.kneeL = [0.2, 1, 0.3];
      c.kneeR = [-0.2, 1, 0.3];
      c.handL = [0.24, -0.5, -0.2];
      c.handR = [-0.2, -0.46, -0.24];
      c.headPitch = 20 * DEG;
    } else if (f.upT < 0.75) {
      // Up through a kneel: one skate planted, hands on that knee.
      c.pelvis = [0, 0.47, -0.02];
      c.trunkPitch = 28 * DEG;
      c.footL = [0.13, 0, 0.26];
      c.footR = [-0.12, 0.03, -0.3];
      c.liftR = 0.3;
      c.footRPitch = 60 * DEG;
      c.kneeR = [-0.1, -0.6, 1];
      c.handL = [0.02, -0.4, 0.34];
      c.handR = [-0.3, -0.42, 0.36];
    } else {
      c.pelvis = [0, sk.ankleH + leg * 0.78, -0.06];
      c.trunkPitch = 22 * DEG;
      c.handL = [0.3, -0.32, 0.22];
      c.handR = [-0.3, -0.32, 0.22];
    }
    return c;
  }

  /* ---- in the air ---- */
  if (sim.mode === 'air') {
    const tuck = 1 - sim.armExt;
    const j = sim.jump;
    c.pelvis = [0, sk.ankleH + leg * lerp(0.95, 0.985, tuck), 0];
    c.trunkPitch = lerp(10, 3, tuck) * DEG;
    // Open: reaching for the ice with the landing (right) foot, free leg behind, arms wide.
    // Tucked: ankles crossed, arms folded to the chest, everything close to the axis.
    c.footR = mix([-0.05, 0, 0.0], [-0.015, 0.02, -0.03], tuck);
    c.footL = mix([0.13, 0.2, -0.42], [0.02, 0.05, 0.05], tuck);
    c.liftL = 1;
    c.liftR = 1;
    c.footLPitch = c.footRPitch = 38 * DEG;
    c.footLYaw = lerp(0.25, 0.1, tuck);
    c.handL = mix([0.52, -0.06, 0.1], [-0.07, -0.2, 0.17], tuck);
    c.handR = mix([-0.52, -0.06, 0.1], [0.07, -0.26, 0.17], tuck);
    c.headYaw = 12 * DEG * tuck;
    const rise = clamp(j.airTime / 0.14, 0, 1);
    if (rise < 1 && j.takeoffFacing > 0) {
      // Forward take-off: the free knee drives up and through.
      c.footR = mix([-0.1, 0.42, 0.36], c.footR, rise);
      c.kneeR = [-0.2, 0.3, 1];
    }
    return j.rot < 0 ? mirrorControls(c) : c;
  }

  /* ---- spinning ---- */
  if (sim.mode === 'spin') {
    const sp = sim.spin;
    const open = sim.armExt;
    const sit = sp.sit;
    const cam = sp.camel;
    // Skating foot (left for a counter-clockwise spin) sits under the centre of mass.
    const up = sk.ankleH + leg * 0.97;
    const sitY = sk.ankleH + sk.shank * 0.9;
    let pelY = lerp(up, sitY, sit);
    pelY = lerp(pelY, sk.ankleH + leg * 0.985, cam);
    c.pelvis = [0.0, pelY, lerp(0, -0.1, sit)];
    c.footL = [0.0, 0, 0];
    c.footLYaw = 0;
    c.kneeL = [0.15, 0, 1];
    // Free leg: out to the side, then crossed in front and pressed down as the arms come in.
    let free = mix([-0.1, 0.1, 0.16], [-0.36, 0.34, 0.28], open);
    let freePitch = 25 * DEG;
    free = mix(free, [-0.12, sitY - 0.14, 0.62], sit);
    free = mix(free, [-0.06, pelY - sk.ankleH + 0.02, -0.76], cam);
    c.footR = free;
    c.liftR = 1;
    c.footRPitch = lerp(freePitch, 50 * DEG, cam);
    c.kneeR = mix([-0.6, 0.2, 1], [-0.2, -1, 0.2], cam);
    c.trunkPitch = lerp(lerp(4, 42, sit), 84, cam) * DEG;
    let hl = mix([-0.05, -0.24, 0.17], [0.54, -0.04, 0.1], open);
    let hr = mix([0.05, -0.3, 0.17], [-0.54, -0.04, 0.1], open);
    hl = mix(hl, mix([0.02, -0.28, 0.4], [0.3, -0.3, 0.42], open), sit);
    hr = mix(hr, mix([-0.02, -0.28, 0.4], [-0.3, -0.3, 0.42], open), sit);
    hl = mix(hl, mix([0.2, -0.1, -0.3], [0.56, 0.02, -0.08], open), cam);
    hr = mix(hr, mix([-0.2, -0.1, -0.3], [-0.56, 0.02, -0.08], open), cam);
    c.handL = hl;
    c.handR = hr;
    c.headPitch = -cam * 40 * DEG;
    return sp.rot < 0 ? mirrorControls(c) : c;
  }

  /* ---- skating ---- */
  // Hip height from the knee bend. The curve is steep at the deep end because a leg
  // shortens slowly at first: 25 degrees of knee bend lowers the hips by only 2%.
  let pelY = sk.ankleH + leg * (1 - 0.36 * Math.pow(k, 2.2)) - 0.012;
  let pelZ = (fwd > 0 ? -0.02 - 0.17 * k : -0.02 - 0.1 * k);
  let pelX = 0;
  c.trunkPitch = (fwd > 0 ? 6 + 46 * k : 5 + 30 * k) * DEG;
  let fl = [st, 0, 0.02 * k];
  let fr = [-st, 0, 0.02 * k];
  let yl = 0;
  let yr = 0;
  let liftL = 0;
  let liftR = 0;
  let pitchL = 0;
  let pitchR = 0;
  let swing = 0; // + = left hand forward

  const insideSign = sim.lean > 0 === fwd > 0 ? 1 : -1; // body side nearer the centre of the curve
  const insideFoot = insideSign > 0 ? 'L' : 'R';
  const outsideFoot = other(insideFoot);

  const place = (side, p, yaw, lift, pitch = 0) => {
    if (side === 'L') {
      fl = p;
      yl = yaw;
      liftL = lift;
      pitchL = pitch;
    } else {
      fr = p;
      yr = yaw;
      liftR = lift;
      pitchR = pitch;
    }
  };
  const home = (side) => [sgn(side) * st, 0, 0.02 * k];

  const pushing = s.phase === 'push';
  const recovering = s.phase === 'recover';
  if (pushing || recovering) {
    const sd = sgn(s.side);
    const e = smoothstep(0, 1, s.p);
    const rec = recovering ? 1 - s.p : 0; // 0..1 through the recovery
    const liftArc = recovering ? Math.sin(Math.PI * clamp(rec, 0, 1)) : 0;
    swing = -sd * e * (0.1 + 0.2 * Math.min(1, sim.v / 8));
    if (s.cross) {
      const crossed = [insideSign * (st + 0.07), 0, fwd * 0.15]; // outside foot set down across the inside foot
      if (!s.under) {
        // Outside leg strokes out and back, then swings across in front.
        const out = [-insideSign * (st + 0.46 * e), 0, -fwd * 0.3 * e];
        if (pushing) place(outsideFoot, out, -insideSign * 30 * DEG * e * fwd, 0);
        else {
          const p = mix([-insideSign * (st + 0.46), 0, -fwd * 0.3], crossed, smoothstep(0, 1, rec));
          p[1] = 0.13 * liftArc;
          place(outsideFoot, p, 0, liftArc > 0.05 ? 1 : 0, 10 * DEG * liftArc);
        }
        pelX = insideSign * 0.05 * e;
      } else {
        // Under-push: the inside leg drives under the body toward the outside of the circle.
        const under = [insideSign * st * (1 - e) - insideSign * 0.3 * e, 0, -fwd * 0.3 * e];
        if (pushing) {
          place(insideFoot, under, 0, 0);
          place(outsideFoot, crossed, 0, 0);
        } else {
          const p = mix([-insideSign * 0.3, 0, -fwd * 0.3], home(insideFoot), smoothstep(0, 1, rec));
          p[1] = 0.12 * liftArc;
          place(insideFoot, p, 0, liftArc > 0.05 ? 1 : 0, 10 * DEG * liftArc);
          place(outsideFoot, mix(crossed, home(outsideFoot), smoothstep(0, 1, rec)), 0, 0);
        }
        pelX = insideSign * 0.03;
      }
    } else if (fwd > 0) {
      // Forward stroke: the blade turns out and the leg pushes to the side and back.
      const p = [sd * (st + 0.5 * e), 0, -0.36 * e];
      if (recovering) p[1] = 0.12 * liftArc;
      place(s.side, p, sd * (s.alpha || 0.7) * 0.8 * e, recovering && liftArc > 0.05 ? 1 : 0, recovering ? 18 * DEG * liftArc : 0);
      pelX = -sd * 0.07 * e;
      c.trunkRoll = -sd * 4 * DEG * e;
    } else {
      // Backward C-cut: the heel turns out, the blade carves a "C" and returns. Both blades stay down.
      const p = [sd * (st + 0.34 * e), 0, 0.26 * e];
      place(s.side, p, -sd * 28 * DEG * e, 0);
      pelX = -sd * 0.05 * e;
    }
  } else if (s.phase === 'ready' && s.cross && !s.under && sim._inputPush && Math.abs(sim.lean) > 10 * DEG) {
    place(outsideFoot, [insideSign * (st + 0.07), 0, fwd * 0.15], 0, 0);
  }

  /* one-foot glides */
  const strokeBusy = pushing || recovering;
  if (!strokeBusy && sim.glideFoot !== 'both' && !sim.turn.active) {
    const free = other(sim.glideFoot);
    const sd = sgn(free);
    if (sim.landHold > 0) {
      // Landing position: free leg stretched behind, arms wide to stop the rotation.
      const h = clamp(sim.landHold / 0.4, 0, 1);
      place(free, [sd * 0.14, 0.24 + 0.1 * h, -0.58], sd * 0.5, 1, 45 * DEG);
      c.handL = [0.5, -0.1, 0.1];
      c.handR = [-0.5, -0.1, 0.1];
      c.trunkPitch = 16 * DEG;
      pelX = -sd * 0.07;
    } else {
      place(free, [sd * 0.09, 0.17, -fwd * 0.27], sd * 0.2, 1, 22 * DEG);
      pelX = -sd * 0.07;
      c.handL = [0.34, -0.3, 0.12];
      c.handR = [-0.34, -0.3, 0.12];
    }
    // Skating foot comes under the body.
    place(sim.glideFoot, [sgn(sim.glideFoot) * st * 0.45, 0, 0], 0, 0);
  }

  /* snowplow: toes in, heels out, knees bent, pressing the inside edges */
  const plow = sim.stop.plow;
  if (plow > 0) {
    fl = mix(fl, [st + 0.2, 0, 0.08], plow);
    fr = mix(fr, [-st - 0.2, 0, 0.08], plow);
    yl = lerp(yl, -27 * DEG, plow);
    yr = lerp(yr, 27 * DEG, plow);
    pelZ -= 0.07 * plow;
    c.handL = mix(c.handL, [0.3, -0.26, 0.3], plow);
    c.handR = mix(c.handR, [-0.3, -0.26, 0.3], plow);
    c.kneeL = [-0.1, 0.1, 1];
    c.kneeR = [0.1, 0.1, 1];
  }

  /* hockey stop: body side-on to travel, both blades scraping, leaning away */
  const hs = sim.stop.hockey;
  if (hs > 0) {
    // The body is turned 90 degrees; travel is toward -X * side in body terms.
    const lead = -sim.stop.side; // sign of X of the leading (downstream) foot
    fl = mix(fl, [st + 0.1, 0, lead > 0 ? 0.1 : -0.06], hs);
    fr = mix(fr, [-st - 0.1, 0, lead < 0 ? 0.1 : -0.06], hs);
    yl = lerp(yl, 0, hs);
    yr = lerp(yr, 0, hs);
    c.handL = mix(c.handL, [0.36, -0.22, 0.26], hs);
    c.handR = mix(c.handR, [-0.36, -0.22, 0.26], hs);
    c.trunkPitch = lerp(c.trunkPitch, (10 + 22 * k) * DEG, hs);
    pelX += -lead * 0.03 * hs;
  }
  const decel = (sim.forces.stop || 0) / sim.mass;
  c.back = Math.atan2(decel, G) * 0.85;

  /* turns */
  const tr = sim.turn;
  if (tr.active) {
    const startFoot = tr.foot && tr.foot !== 'both' ? tr.foot : tr.dirSign > 0 === (sim.facing > 0 !== tr.applied) ? 'L' : 'R';
    const w = Math.sin(Math.PI * tr.p);
    c.trunkTwist = tr.dirSign * 30 * DEG * Math.sin(Math.PI * clamp(tr.p * 1.4, 0, 1)) * (tr.applied ? -0.4 : 1);
    c.handL = [0.44, -0.16, 0.08];
    c.handR = [-0.44, -0.16, 0.08];
    if (tr.kind === 'three') {
      const free = other(startFoot);
      place(startFoot, [sgn(startFoot) * st * 0.4, 0, 0], 0, 0);
      place(free, [sgn(free) * 0.07, 0.1 + 0.03 * w, -0.14], sgn(free) * 0.3, 1, 20 * DEG);
      pelY += 0.02 * w; // rise through the turn, sink out of it
    } else {
      const second = other(startFoot);
      if (tr.p < 0.5) {
        place(startFoot, [sgn(startFoot) * st * 0.5, 0, 0.02], 0, 0);
        place(second, [sgn(second) * 0.1, 0.07, -0.1], sgn(second) * 70 * DEG * w, 1, 10 * DEG);
      } else {
        place(second, [sgn(second) * st * 0.5, 0, 0], 0, 0);
        place(startFoot, [sgn(startFoot) * 0.12, 0.1, -0.2], sgn(startFoot) * 0.3, 1, 20 * DEG);
      }
    }
  }

  /* loading a jump */
  const j = sim.jump;
  if (j.loading) {
    const L = j.load;
    c.handL = [0.24, -0.36, lerp(0.1, -0.34, L)];
    c.handR = [-0.24, -0.36, lerp(0.1, -0.34, L)];
    c.trunkPitch += 8 * DEG * L;
    if (!strokeBusy && !tr.active) {
      if (fwd > 0) {
        // Forward take-off: step onto the outside edge, free leg drawn back to swing through.
        const skate = Math.abs(sim.lean) > 4 * DEG ? insideFoot : sim.rotationDir > 0 ? 'L' : 'R';
        const free = other(skate);
        place(skate, [sgn(skate) * st * 0.5, 0, 0.04], 0, 0);
        place(free, [sgn(free) * 0.12, 0.1 + 0.08 * L, -0.2 - 0.3 * L], 0, 1, 25 * DEG);
      } else if (sim._inputPush) {
        // Toe jump: reach back and plant the toe pick.
        const free = sim.rotationDir > 0 ? 'L' : 'R';
        place(free, [sgn(free) * 0.1, 0.04, -0.2 - 0.36 * L], 0, 0.4, 55 * DEG);
      }
    }
  }

  /* arms */
  if (c.handL[0] === 0.17 && c.handR[0] === -0.17) {
    const lift = 0.06 * Math.abs(swing) / 0.3;
    c.handL = [0.2, -0.42 + lift, 0.14 + swing];
    c.handR = [-0.2, -0.42 + lift, 0.14 - swing];
    if (k > 0.75 && !strokeBusy) {
      // Tucked glide: forearms resting forward, small frontal area.
      c.handL = [0.1, -0.3, 0.36];
      c.handR = [-0.1, -0.3, 0.36];
    }
    const edge = clamp(Math.abs(sim.lean) / (30 * DEG), 0, 1);
    if (edge > 0.2) {
      // On a deep edge the arms open for balance, inside arm leading.
      c.handL = mix(c.handL, [0.42, -0.2, 0.16 + 0.12 * insideSign], edge * 0.8);
      c.handR = mix(c.handR, [-0.42, -0.2, 0.16 - 0.12 * insideSign], edge * 0.8);
    }
  }
  if (wob > 0) {
    c.handL = add(c.handL, [0.12 * wob, 0.3 * wob * (0.6 + 0.4 * Math.sin(t * 13)), 0.14 * wob * Math.sin(t * 9)]);
    c.handR = add(c.handR, [-0.12 * wob, 0.3 * wob * (0.6 + 0.4 * Math.sin(t * 11 + 1)), 0.14 * wob * Math.sin(t * 10 + 2)]);
    c.trunkRoll += 0.12 * wob * Math.sin(t * 7);
    c.trunkPitch += 0.08 * wob * Math.sin(t * 5 + 1);
  }

  c.pelvis = [pelX, pelY, pelZ];
  c.footL = fl;
  c.footR = fr;
  c.footLYaw = yl;
  c.footRYaw = yr;
  c.liftL = liftL;
  c.liftR = liftR;
  c.footLPitch = pitchL;
  c.footRPitch = pitchR;
  // Look where you are going: into the curve, and over the shoulder when skating backward.
  c.headYaw = clamp(sim.lean * 0.8, -0.5, 0.5) * fwd + (fwd < 0 ? (sim.lean >= 0 ? -1 : 1) * 55 * DEG : 0);
  c.headPitch = -c.trunkPitch * 0.55;
  return c;
}

/* --------------------------------------------------------------- solver --- */

const JOINT_NAMES = [
  'pelvis', 'chest', 'neck', 'head',
  'shoulderL', 'elbowL', 'wristL', 'handL',
  'shoulderR', 'elbowR', 'wristR', 'handR',
  'hipL', 'kneeL', 'ankleL', 'heelL', 'toeL',
  'hipR', 'kneeR', 'ankleR', 'heelR', 'toeR',
];

export class PoseSolver {
  constructor(height = 1.68) {
    this.sk = makeSkeleton(height);
    this.c = blankControls(this.sk);
    this.joints = {};
    for (const n of JOINT_NAMES) this.joints[n] = [0, 0, 0];
    this.root = { x: 0, y: 0, z: 0, yaw: 0, lean: 0, back: 0, fx: 0, fz: 1 };
    this.left = [1, 0, 0];
    this.headDir = [0, 0, 1];
    this.grounded = { L: true, R: true };
    this._first = true;
  }

  /** Jump straight to the target pose (after a reset). */
  snap() {
    this._first = true;
  }

  update(sim, dt) {
    const target = poseTargets(sim, this.sk);
    const c = this.c;
    for (const key in CONTROL_RATES) {
      const a = this._first ? 1 : 1 - Math.exp(-CONTROL_RATES[key] * dt);
      const tv = target[key];
      if (Array.isArray(tv)) {
        const cv = c[key];
        cv[0] += (tv[0] - cv[0]) * a;
        cv[1] += (tv[1] - cv[1]) * a;
        cv[2] += (tv[2] - cv[2]) * a;
      } else c[key] += (tv - c[key]) * a;
    }
    this._first = false;

    const r = this.root;
    r.x = sim.x;
    r.y = sim.y;
    r.z = sim.z;
    r.yaw = sim.bodyYaw;
    r.lean = sim.mode === 'fall' ? sim.lean * 0.3 : sim.lean;
    r.back = c.back;
    r.fx = sim.fx;
    r.fz = sim.fz;
    this._solve();
    return this.joints;
  }

  /** World "up" as seen from the body frame: grounded feet must stay on this plane. */
  _localUp() {
    const r = this.root;
    const fwd = [r.fx, 0, r.fz];
    const left = [r.fz, 0, -r.fx];
    // Inverse of the root rotation applied to the world up vector.
    let u = [0, 1, 0];
    u = rotAxis(u, fwd, r.lean);
    u = rotAxis(u, left, r.back);
    return rotY(u, -r.yaw);
  }

  _solve() {
    const sk = this.sk;
    const c = this.c;
    const J = this.joints;
    const up = this._localUp();

    const pelvis = c.pelvis;
    const hipL = add(pelvis, rotY([sk.hipHalf, 0, 0], c.pelvisYaw));
    const hipR = add(pelvis, rotY([-sk.hipHalf, 0, 0], c.pelvisYaw));

    const foot = (p) => {
      // Height of the ice under this point in body coordinates: the body leans, the ice does not.
      const ground = -(p[0] * up[0] + p[2] * up[2]) / Math.max(0.3, up[1]);
      return [p[0], ground + p[1], p[2]];
    };

    const reach = (sk.thigh + sk.shank) * 0.998;
    const legSide = (hip, target, yaw, pitch, pole, names) => {
      let sole = foot(target);
      let ankleTarget = add(sole, [0, sk.ankleH, 0]);
      if (target[1] < 0.02 && len(sub(ankleTarget, hip)) > reach) {
        // A blade on the ice stays on the ice: a leg that cannot reach its mark slides in
        // toward the hip instead of lifting. Straighter knees give a shorter stride.
        let lo = 0;
        let hi = 1;
        for (let i = 0; i < 10; i++) {
          const m = (lo + hi) / 2;
          const p = [hip[0] + (target[0] - hip[0]) * m, target[1], hip[2] + (target[2] - hip[2]) * m];
          if (len(sub(add(foot(p), [0, sk.ankleH, 0]), hip)) > reach) hi = m;
          else lo = m;
        }
        sole = foot([hip[0] + (target[0] - hip[0]) * lo, target[1], hip[2] + (target[2] - hip[2]) * lo]);
        ankleTarget = add(sole, [0, sk.ankleH, 0]);
      }
      const { mid, end } = solveTwoBone(hip, ankleTarget, sk.thigh, sk.shank, pole);
      const ankle = end;
      const base = sub(ankle, [0, sk.ankleH, 0]);
      const cp = Math.cos(pitch);
      const sp = Math.sin(pitch);
      const f = [Math.sin(yaw) * cp, -sp, Math.cos(yaw) * cp];
      // The blade pivots about a point under the ankle.
      const heel = add(base, mul(f, -sk.bladeLen * 0.4));
      const toe = add(base, mul(f, sk.bladeLen * 0.6));
      if (pitch > 0.01) {
        // Pointed toe: keep the ankle where it is and swing the blade down around it.
        const drop = sk.bladeLen * 0.6 * sp;
        heel[1] += drop * 0.5;
        toe[1] += drop * 0.5;
      }
      J[names[0]] = hip;
      J[names[1]] = mid;
      J[names[2]] = ankle;
      J[names[3]] = heel;
      J[names[4]] = toe;
    };
    legSide(hipL, c.footL, c.footLYaw, c.footLPitch, c.kneeL, ['hipL', 'kneeL', 'ankleL', 'heelL', 'toeL']);
    legSide(hipR, c.footR, c.footRYaw, c.footRPitch, c.kneeR, ['hipR', 'kneeR', 'ankleR', 'heelR', 'toeR']);
    this.grounded.L = c.liftL < 0.5;
    this.grounded.R = c.liftR < 0.5;

    const a = c.trunkPitch;
    const rr = c.trunkRoll;
    const trunkDir = [Math.sin(rr), Math.cos(rr) * Math.cos(a), Math.cos(rr) * Math.sin(a)];
    const chest = add(pelvis, mul(trunkDir, sk.trunk));
    let left = [Math.cos(c.trunkTwist), 0, -Math.sin(c.trunkTwist)];
    left = norm(sub(left, mul(trunkDir, dot(left, trunkDir))));
    this.left = left;
    this.trunkDir = trunkDir;
    const shL = add(chest, mul(left, sk.shoulderHalf));
    const shR = add(chest, mul(left, -sk.shoulderHalf));
    const neck = add(chest, mul(trunkDir, sk.neck));
    const headUp = norm(mix(trunkDir, [0, 1, 0], 0.55));
    const head = add(neck, mul(headUp, sk.head));
    const hy = c.headYaw + c.trunkTwist * 0.5;
    this.headDir = norm([Math.sin(hy), -Math.sin(c.headPitch + a * 0.45), Math.cos(hy)]);
    this.headUp = headUp;

    const arm = (sh, off, side, names) => {
      const target = add(sh, off);
      const pole = [side * 0.5, -1, -0.7];
      const { mid, end } = solveTwoBone(sh, target, sk.upperArm, sk.forearm, pole);
      const dir = norm(sub(end, mid));
      J[names[0]] = sh;
      J[names[1]] = mid;
      J[names[2]] = end;
      J[names[3]] = add(end, mul(dir, sk.hand));
    };
    arm(shL, c.handL, 1, ['shoulderL', 'elbowL', 'wristL', 'handL']);
    arm(shR, c.handR, -1, ['shoulderR', 'elbowR', 'wristR', 'handR']);

    J.pelvis = pelvis;
    J.chest = chest;
    J.neck = neck;
    J.head = head;
  }

  /** Body-frame point to world coordinates. */
  toWorld(p) {
    const r = this.root;
    const fwd = [r.fx, 0, r.fz];
    const left = [r.fz, 0, -r.fx];
    let w = rotY(p, r.yaw);
    w = rotAxis(w, left, -r.back);
    w = rotAxis(w, fwd, -r.lean);
    return [w[0] + r.x, w[1] + r.y, w[2] + r.z];
  }

  /** All joints in world coordinates. */
  worldJoints(out = {}) {
    for (const n of JOINT_NAMES) out[n] = this.toWorld(this.joints[n]);
    return out;
  }
}

export { JOINT_NAMES };
