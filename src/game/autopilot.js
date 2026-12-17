/**
 * The "coach": small steering controllers and a script runner. Coach demos drive the
 * same skating model with the same inputs a player has, so everything the coach does
 * is something the player can do.
 */
import { G, DEG, clamp, wrapAngle } from '../sim/physics.js';

/** The deepest lean the model allows right now (mirrors SkaterSim). */
export function leanLimit(sim) {
  const capKnee = (22 + 33 * sim.knee) * DEG;
  const capSpeed = Math.atan2(sim.v * sim.v, G * 1.1);
  return Math.min(capKnee, Math.max(capSpeed, 3 * DEG));
}

/** Steer input that gives the wanted yaw rate (rad/s, + = left). */
export function steerForYawRate(sim, yawRate) {
  if (sim.v < 1.2) return clamp(yawRate / 2.4, -1, 1);
  const lean = Math.atan((yawRate * Math.max(sim.v, 1)) / G);
  return clamp(lean / leanLimit(sim), -1, 1);
}

export function steerToHeading(sim, heading, gain = 2.4, feedForward = 0) {
  const err = wrapAngle(heading - sim.dir);
  return steerForYawRate(sim, feedForward + clamp(err * gain, -2.2, 2.2));
}

export function steerToPoint(sim, x, z, gain = 2.4) {
  return steerToHeading(sim, Math.atan2(x - sim.x, z - sim.z), gain);
}

/** Follow a circle. ccw = true means turning left with the centre on the left. */
export function steerCircle(sim, cx, cz, r, ccw = true) {
  const dx = sim.x - cx;
  const dz = sim.z - cz;
  const dist = Math.hypot(dx, dz) || 1e-6;
  const ux = dx / dist;
  const uz = dz / dist;
  const sign = ccw ? 1 : -1;
  const tangent = ccw ? Math.atan2(uz, -ux) : Math.atan2(-uz, ux);
  const e = dist - r; // + = outside the circle
  const heading = tangent + sign * Math.atan(0.55 * e);
  return steerToHeading(sim, heading, 2.6, (sign * sim.v) / r);
}

/** Lap the rink on a stadium-shaped path. */
export function steerOval(sim, { halfL = 12, r = 8.5, ccw = true } = {}) {
  const sign = ccw ? 1 : -1;
  if (Math.abs(sim.x) <= halfL) {
    const top = sim.z > 0;
    const heading = top === ccw ? Math.PI / 2 : -Math.PI / 2;
    const e = Math.abs(sim.z) - r;
    return steerToHeading(sim, heading + sign * Math.atan(0.4 * e), 2.4);
  }
  return steerCircle(sim, Math.sign(sim.x) * halfL, 0, r, ccw);
}

/** Signed angle swept around a centre between two frames (+ = counter-clockwise turn to the left). */
export function sweptAngle(cx, cz, x0, z0, x1, z1) {
  const a0 = Math.atan2(x0 - cx, z0 - cz);
  const a1 = Math.atan2(x1 - cx, z1 - cz);
  return wrapAngle(a1 - a0);
}

/**
 * Runs a list of phases. Each phase: { say, input(sim, inp, ph), until(sim, ph), max }.
 * `ph` carries `t` (seconds in the phase) and anything the phase wants to remember.
 */
export class Script {
  constructor(phases) {
    this.phases = phases;
    this.i = 0;
    this.ph = { t: 0 };
    this.done = phases.length === 0;
    this.caption = phases[0]?.say || '';
  }

  step(sim, input, dt) {
    for (const k in input) input[k] = typeof input[k] === 'number' ? 0 : false;
    if (this.done) return;
    let p = this.phases[this.i];
    // A phase may end the moment it starts; allow a few hand-overs per step.
    for (let guard = 0; guard < 4; guard++) {
      const over = (p.until && p.until(sim, this.ph)) || this.ph.t >= (p.max ?? 12);
      if (!over) break;
      this.i++;
      this.ph = { t: 0 };
      if (this.i >= this.phases.length) {
        this.done = true;
        return;
      }
      p = this.phases[this.i];
    }
    this.caption = p.say ?? this.caption;
    if (p.input) p.input(sim, input, this.ph);
    this.ph.t += dt;
  }
}
