/**
 * Pure physics helpers for the skating simulation.
 *
 * Every number here is tied to a measurement or a standard formula described in
 * docs/RESEARCH.md. Nothing in this file touches the DOM or three.js, so it runs
 * in Node for the unit tests.
 */

export const G = 9.81; // m/s^2
export const DEG = Math.PI / 180;
export const TAU = Math.PI * 2;

export const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Move `current` toward `target` by at most `maxDelta`. */
export const approach = (current, target, maxDelta) =>
  Math.abs(target - current) <= maxDelta ? target : current + Math.sign(target - current) * maxDelta;
/** Wrap an angle to (-PI, PI]. */
export const wrapAngle = (a) => {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
};

/** The skater the simulation is tuned for. */
export const SKATER = Object.freeze({
  mass: 60, // kg
  height: 1.68, // m
});

/* ------------------------------------------------------------------ ice --- */

/**
 * Blade hollow presets. A deeper hollow (smaller radius) bites more and glides less.
 * Typical grind radii are 3/8 in to 1 in.
 */
export const HOLLOWS = Object.freeze({
  deep: { label: 'Deep hollow (3/8 in)', grip: 3 * DEG, friction: 1.15 },
  standard: { label: 'Standard hollow (1/2 in)', grip: 0, friction: 1.0 },
  shallow: { label: 'Shallow hollow (1 in)', grip: -4 * DEG, friction: 0.9 },
});

/**
 * Ice hardness in MPa as a function of ice temperature (van Leeuwen 2017, after
 * Pourier et al.): p_H = 14.7 - 0.6 T, with T in deg C. Colder ice is harder.
 */
export function iceHardness(tempC) {
  return 14.7 - 0.6 * tempC;
}

/**
 * Kinetic friction coefficient of a hollow-ground blade gliding along its length.
 *
 * Measured values sit between about 0.003 and 0.010. Speed skates average 0.0046 on
 * straights with a minimum for ice at roughly -6 to -9 C (de Koning et al. 1992);
 * hockey blades average about 0.0071 at -5 C (Federolf et al. 2008). We use a shallow
 * U-shaped curve around -7 C that rises on colder ice (less melt water) and on warm,
 * wet ice (the blade ploughs into soft ice).
 *
 * @param {{iceTempC:number, roughness?:number, hollow?:keyof HOLLOWS}} env
 */
export function iceFriction(env) {
  const t = env.iceTempC;
  const base = 0.006;
  const d = (t + 7) / 9;
  const hollow = HOLLOWS[env.hollow || 'standard'] || HOLLOWS.standard;
  const rough = (env.roughness || 0) * 0.007;
  return (base * (1 + d * d) + rough) * hollow.friction;
}

/**
 * Largest lean from vertical (rad) that the edge holds before it skids.
 * Softer (warmer) ice lets the edge bite deeper; hard cold ice and rough natural
 * ice hold less. Short-track racers reach 55-60 degrees on prepared ice.
 */
export function gripAngle(env) {
  const hollow = HOLLOWS[env.hollow || 'standard'] || HOLLOWS.standard;
  const hardness = iceHardness(env.iceTempC);
  let a = 50 * DEG - 1.4 * DEG * (hardness - 17.7);
  // Above about -1.5 C a visible water film makes the surface greasy.
  if (env.iceTempC > -1.5) a -= (env.iceTempC + 1.5) * 6 * DEG;
  a -= (env.roughness || 0) * 9 * DEG;
  a += hollow.grip;
  return clamp(a, 28 * DEG, 56 * DEG);
}

/* ------------------------------------------------------------------ air --- */

/**
 * Air drag constant k in F = k v^2 (kg/m).
 * van Ingen Schenau (1982) measured k = 0.0205 * height * cbrt(mass) for a racing
 * crouch (knee angle 110 deg, trunk horizontal). An upright skater presents about twice
 * the area. `crouch` is 0 (standing tall) to 1 (deep knee bend, trunk forward).
 */
export function dragK(crouch, height = SKATER.height, mass = SKATER.mass) {
  const racing = 0.0205 * height * Math.cbrt(mass);
  const upright = racing * 2.5;
  return lerp(upright, racing * 1.2, clamp(crouch, 0, 1));
}

/* ---------------------------------------------------------------- curves --- */

/** Lean from vertical (rad) needed to hold a circle of radius r at speed v. */
export function leanForTurn(v, r) {
  return Math.atan2(v * v, r * G);
}

/** Radius (m) of the circle a skater carves at speed v with lean `lean` (rad). */
export function radiusForLean(v, lean) {
  const t = Math.tan(Math.abs(lean));
  return t < 1e-6 ? Infinity : (v * v) / (G * t);
}

/* ----------------------------------------------------------------- jumps --- */

/** Peak height (m) of the centre of mass for a vertical take-off speed (m/s). */
export const jumpHeight = (vz) => (vz * vz) / (2 * G);
/** Time in the air (s) for a vertical take-off speed (m/s), take-off and landing level. */
export const airTime = (vz) => (2 * vz) / G;

/**
 * Peak landing load as a multiple of body weight, from the vertical landing speed and
 * the distance over which the landing knee absorbs it. Skating studies estimate about
 * 5 to 8 body weights for multi-revolution jumps.
 */
export function landingLoad(vz, knee) {
  const absorb = 0.03 + 0.14 * clamp(knee, 0, 1); // m of travel in ankle, knee and hip
  return 1 + (vz * vz) / (2 * absorb * G);
}

/* --------------------------------------------------------------- inertia --- */

/**
 * Moment of inertia about the vertical axis (kg m^2) for the standard positions.
 * The values come from the segment model in src/gfx/biomech.js applied to the
 * rig's poses (see tests/biomech.test.js), and agree with measurements: about
 * 3.2 open and 2.0 half-closed at take-off for a triple Lutz (King 2001).
 */
export const INERTIA = Object.freeze({
  open: 3.2, // upright, arms and free leg out
  tucked: 0.95, // scratch spin or air position, everything on the axis
  sit: 2.3, // sit spin, free leg extended forward
  camel: 4.4, // camel spin, body and free leg horizontal
});

/**
 * Moment of inertia for a blend of positions.
 * @param {number} armExt 0 = arms and free leg pulled in, 1 = fully open
 * @param {number} sit 0..1 sit-spin depth
 * @param {number} camel 0..1 camel position
 */
export function spinInertia(armExt, sit = 0, camel = 0) {
  const a = clamp(armExt, 0, 1);
  // r^2 scaling: inertia grows with the square of the arm radius.
  const upright = lerp(INERTIA.tucked, INERTIA.open, a * a);
  const sitI = lerp(INERTIA.sit * 0.74, INERTIA.sit, a * a);
  const camelI = lerp(INERTIA.camel * 0.86, INERTIA.camel, a * a);
  let i = lerp(upright, sitI, clamp(sit, 0, 1));
  i = lerp(i, camelI, clamp(camel, 0, 1));
  return i;
}

/* ----------------------------------------------------------------- units --- */

export const toKmh = (v) => v * 3.6;
export const toMph = (v) => v * 2.2369;
export const toRps = (omega) => Math.abs(omega) / TAU;
