/**
 * Biomechanics read-outs from the skeleton: centre of mass, joint angles, moment of
 * inertia, base of support and a rough picture of which muscles are working.
 *
 * Segment masses are Dempster's fractions of body mass (via Winter, "Biomechanics and
 * Motor Control of Human Movement"); each skate adds about a kilogram at the foot.
 */
import { DEG, G, clamp } from './physics.js';
import { vec } from './pose.js';

const { add, sub, mul, dot, norm, mix } = vec;

/** [name, proximal joint, distal joint, mass fraction, centre of mass along the segment, radius (m)] */
export const SEGMENTS = [
  ['head', 'neck', 'head', 0.081, 1.0, 0.1],
  ['trunk', 'pelvis', 'chest', 0.497, 0.5, 0.14],
  ['upperArmL', 'shoulderL', 'elbowL', 0.028, 0.436, 0.045],
  ['forearmL', 'elbowL', 'wristL', 0.016, 0.43, 0.035],
  ['handL', 'wristL', 'handL', 0.006, 0.5, 0.03],
  ['upperArmR', 'shoulderR', 'elbowR', 0.028, 0.436, 0.045],
  ['forearmR', 'elbowR', 'wristR', 0.016, 0.43, 0.035],
  ['handR', 'wristR', 'handR', 0.006, 0.5, 0.03],
  ['thighL', 'hipL', 'kneeL', 0.1, 0.433, 0.075],
  ['shankL', 'kneeL', 'ankleL', 0.0465, 0.433, 0.05],
  ['footL', 'heelL', 'toeL', 0.0145 + 0.016, 0.45, 0.04],
  ['thighR', 'hipR', 'kneeR', 0.1, 0.433, 0.075],
  ['shankR', 'kneeR', 'ankleR', 0.0465, 0.433, 0.05],
  ['footR', 'heelR', 'toeR', 0.0145 + 0.016, 0.45, 0.04],
];
const TOTAL = SEGMENTS.reduce((s, g) => s + g[3], 0);

/** Centre of mass of the whole body from joint positions (any frame). */
export function centreOfMass(joints) {
  let c = [0, 0, 0];
  for (const [, a, b, m, f] of SEGMENTS) c = add(c, mul(mix(joints[a], joints[b], f), m / TOTAL));
  return c;
}

/**
 * Moment of inertia (kg m^2) about a vertical axis through `axisPoint`.
 * Each segment is a rod with some thickness: I = m d^2 + m L^2 sin^2 / 12 + m r^2 / 2.
 */
export function inertiaAboutVertical(joints, mass, axisPoint) {
  let I = 0;
  for (const [, a, b, m, f, r] of SEGMENTS) {
    const ms = (m / TOTAL) * mass;
    const pa = joints[a];
    const pb = joints[b];
    const c = mix(pa, pb, f);
    const dx = c[0] - axisPoint[0];
    const dz = c[2] - axisPoint[2];
    const seg = sub(pb, pa);
    const horiz2 = seg[0] * seg[0] + seg[2] * seg[2]; // (L sin)^2
    I += ms * (dx * dx + dz * dz) + (ms * horiz2) / 12 + (ms * r * r) / 2;
  }
  return I;
}

const angleBetween = (a, b) => Math.acos(clamp(dot(norm(a), norm(b)), -1, 1));

/** Joint angles in degrees. Flexion is 0 for a straight joint. */
export function jointAngles(j) {
  const knee = (hip, kneeP, ankle) => 180 - angleBetween(sub(hip, kneeP), sub(ankle, kneeP)) / DEG;
  const hipFlex = (hip, kneeP) => 180 - angleBetween(sub(j.chest, j.pelvis), sub(kneeP, hip)) / DEG;
  const ankleFlex = (kneeP, ankle, heel, toe) => 90 - angleBetween(sub(kneeP, ankle), sub(toe, heel)) / DEG;
  const trunk = sub(j.chest, j.pelvis);
  const abd = (sh, el) => angleBetween(sub(el, sh), mul(trunk, -1)) / DEG;
  return {
    kneeL: knee(j.hipL, j.kneeL, j.ankleL),
    kneeR: knee(j.hipR, j.kneeR, j.ankleR),
    hipL: hipFlex(j.hipL, j.kneeL),
    hipR: hipFlex(j.hipR, j.kneeR),
    ankleL: ankleFlex(j.kneeL, j.ankleL, j.heelL, j.toeL),
    ankleR: ankleFlex(j.kneeR, j.ankleR, j.heelR, j.toeR),
    trunk: angleBetween(trunk, [0, 1, 0]) / DEG,
    armL: abd(j.shoulderL, j.elbowL),
    armR: abd(j.shoulderR, j.elbowR),
  };
}

/**
 * Where the body's weight "lands" on the ice. Standing still that is straight below the
 * centre of mass. In a curve or a stop the body also needs a sideways force, so the
 * line of the combined force is tilted: balance means that line meets the blade.
 */
export function balancePoint(com, accel) {
  // accel: horizontal acceleration of the skater [ax, az] in world axes (m/s^2).
  const h = com[1];
  return [com[0] - (accel[0] / G) * h, 0, com[2] - (accel[1] / G) * h];
}

/** Distance from point p to the segment a-b, on the ice plane. */
export function distToSegmentXZ(p, a, b) {
  const abx = b[0] - a[0];
  const abz = b[2] - a[2];
  const l2 = abx * abx + abz * abz || 1e-9;
  const t = clamp(((p[0] - a[0]) * abx + (p[2] - a[2]) * abz) / l2, 0, 1);
  return Math.hypot(p[0] - (a[0] + abx * t), p[2] - (a[2] + abz * t));
}

/**
 * A rough 0..1 estimate of how hard each muscle group is working, from what the skater
 * is doing. It is a teaching picture, not an EMG measurement: quadriceps hold the knee
 * bend and extend the knee in the push, the gluteals extend and abduct the hip, the
 * adductors pull the leg back under the body, the calf finishes the push off the toe.
 */
export function muscleActivity(sim) {
  const k = sim.knee;
  const s = sim.stroke;
  const out = { quadL: 0, quadR: 0, gluteL: 0, gluteR: 0, abductorL: 0, abductorR: 0, adductorL: 0, adductorR: 0, hamstringL: 0, hamstringR: 0, calfL: 0, calfR: 0, core: 0.15, arms: 0.1 };
  const both = (name, v) => {
    out[name + 'L'] = Math.max(out[name + 'L'], v);
    out[name + 'R'] = Math.max(out[name + 'R'], v);
  };
  const one = (name, side, v) => {
    out[name + side] = Math.max(out[name + side], v);
  };
  if (sim.mode === 'fall') {
    out.core = 0.3;
    return out;
  }
  if (sim.mode === 'air') {
    const tuck = 1 - sim.armExt;
    out.core = 0.75;
    out.arms = 0.35 + 0.6 * tuck;
    both('adductor', 0.3 + 0.6 * tuck);
    both('quad', 0.3);
    both('calf', 0.4);
    return out;
  }
  if (sim.mode === 'spin') {
    const sp = sim.spin;
    const skate = sp.rot > 0 ? 'L' : 'R';
    const free = skate === 'L' ? 'R' : 'L';
    const tuck = 1 - sim.armExt;
    out.core = 0.6 + 0.2 * sp.camel;
    out.arms = 0.3 + 0.6 * tuck;
    one('quad', skate, 0.3 + 0.6 * sp.sit);
    one('glute', skate, 0.3 + 0.4 * sp.sit);
    one('calf', skate, 0.55);
    one('adductor', free, 0.25 + 0.55 * tuck);
    one('glute', free, 0.7 * sp.camel);
    one('hamstring', free, 0.7 * sp.camel);
    one('quad', free, 0.6 * sp.sit);
    return out;
  }
  // Holding the knee bend is isometric work for the quadriceps and gluteals.
  both('quad', 0.12 + 0.55 * k);
  both('glute', 0.1 + 0.3 * k);
  out.core = 0.15 + 0.5 * Math.min(1, Math.abs(sim.lean) / (40 * DEG)) + 0.2 * k;
  if (sim.facing < 0) both('hamstring', 0.3);
  if (s.phase === 'push') {
    const shape = Math.sin(Math.PI * s.p);
    const push = s.side;
    const glide = push === 'L' ? 'R' : 'L';
    one('quad', push, 0.45 + 0.5 * shape);
    one('glute', push, 0.4 + 0.55 * shape);
    if (s.under) one('adductor', push, 0.4 + 0.5 * shape);
    else one('abductor', push, 0.35 + 0.55 * shape);
    one('calf', push, s.p > 0.6 ? 0.85 : 0.3);
    one('quad', glide, 0.4 + 0.45 * k);
    one('abductor', glide, 0.45);
  } else if (s.phase === 'recover') {
    one('adductor', s.side, 0.6);
    one('hamstring', s.side, 0.45);
    one('abductor', s.side === 'L' ? 'R' : 'L', 0.45);
  } else if (sim.glideFoot !== 'both') {
    one('abductor', sim.glideFoot, 0.5);
    one('glute', sim.glideFoot === 'L' ? 'R' : 'L', 0.4);
  }
  if (sim.stop.plow > 0.1) both('adductor', 0.3 + 0.5 * sim.stop.plow);
  if (sim.stop.hockey > 0.1) {
    both('quad', 0.5 + 0.5 * sim.stop.hockey * k);
    both('abductor', 0.5 * sim.stop.hockey);
    out.core = Math.max(out.core, 0.7 * sim.stop.hockey);
  }
  if (sim.jump.loading) {
    both('quad', 0.5 + 0.5 * sim.jump.load);
    both('glute', 0.5 + 0.5 * sim.jump.load);
    both('calf', 0.3 + 0.5 * sim.jump.load);
    out.arms = 0.5;
  }
  if (sim.landHold > 0.7) {
    // Landing: the quadriceps work eccentrically to absorb several times body weight.
    one('quad', sim.landFoot, 1);
    one('glute', sim.landFoot, 0.85);
    one('calf', sim.landFoot, 0.7);
    out.core = Math.max(out.core, 0.8);
  }
  if (sim.turn.active) out.core = Math.max(out.core, 0.7);
  return out;
}

/** Everything the biomechanics panel shows, from world-space joints. */
export function analyse(sim, worldJoints, grounded) {
  const com = centreOfMass(worldJoints);
  const angles = jointAngles(worldJoints);
  // Horizontal acceleration in world axes: centripetal (toward travel-left for +yawRate)
  // plus speeding up or slowing down along the path.
  const aLat = sim.mode === 'skate' ? sim.v * sim.yawRate : 0;
  const f = sim.forces;
  const aLong = sim.mode === 'skate' ? (f.push - f.friction - f.drag - f.stop) / sim.mass : 0;
  const lx = sim.fz;
  const lz = -sim.fx;
  const accel = [lx * aLat + sim.fx * aLong, lz * aLat + sim.fz * aLong];
  const bp = balancePoint(com, accel);
  const blades = [];
  if (grounded.L) blades.push([worldJoints.heelL, worldJoints.toeL]);
  if (grounded.R) blades.push([worldJoints.heelR, worldJoints.toeR]);
  let margin = Infinity;
  if (blades.length === 2) {
    // Between two blades the support is the strip joining them.
    const midA = mix(blades[0][0], blades[0][1], 0.5);
    const midB = mix(blades[1][0], blades[1][1], 0.5);
    margin = Math.min(distToSegmentXZ(bp, midA, midB), distToSegmentXZ(bp, ...blades[0]), distToSegmentXZ(bp, ...blades[1]));
  } else if (blades.length === 1) margin = distToSegmentXZ(bp, ...blades[0]);
  return { com, angles, balancePoint: bp, blades, margin, accel, comHeight: com[1] - sim.y };
}


