/**
 * SkaterSim: the skating model behind the game.
 *
 * It is a reduced-order model of one skater on ice. The skater glides along the blade
 * (tiny friction), steers by leaning onto an edge (tan(lean) = v^2 / (r g)), speeds up
 * with strokes that push sideways against the edge, scrapes to stop, turns between
 * forward and backward, spins (L = I * omega) and jumps (projectile flight).
 *
 * The class has no rendering in it, so tests and scripted demos can run it in Node.
 */
import {
  G,
  DEG,
  TAU,
  clamp,
  lerp,
  approach,
  smoothstep,
  wrapAngle,
  SKATER,
  iceFriction,
  gripAngle,
  dragK,
  spinInertia,
  landingLoad,
  radiusForLean,
} from './physics.js';
import { boundsInfo } from './bounds.js';
import { jumpName, turnName } from './naming.js';

export const TUNE = Object.freeze({
  baseKnee: 0.28, // relaxed "soft knees"
  minRadius: 1.1, // tightest circle the blade rocker carves (m)
  pushPeak: 0.42, // peak in-plane push force as a fraction of body weight
  legSpeed: 2.2, // how fast the leg can extend sideways (m/s); caps push power at speed
  recoverTime: 0.3, // s to bring the free foot back under the hip
  crossRecoverTime: 0.16, // crossovers chain pushes with almost no pause
  spinArm: 0.115, // m; converts entry speed to angular momentum (L = m v d)
  fallFriction: 1.3, // m/s^2 deceleration of a body sliding on ice
});

export function makeInput() {
  return {
    steer: 0, // -1 (right) .. +1 (left), relative to the direction of travel
    push: false, // stroke
    crouch: 0, // 0..1 knee bend
    plow: false, // snowplow stop
    hockey: false, // hockey stop
    jump: false, // hold to load, release to take off
    tuck: false, // pull arms and free leg in (spins and jumps)
    spin: false, // enter / exit a spin
    three: false, // three-turn (one foot)
    mohawk: false, // mohawk (step from one foot to the other)
    footL: false, // glide on the left foot
    footR: false, // glide on the right foot
  };
}

export const DEFAULT_ENV = Object.freeze({
  id: 'arena',
  iceTempC: -4.5,
  roughness: 0,
  hollow: 'standard',
  windX: 0,
  windZ: 0,
  bounds: { type: 'rink', halfL: 30, halfW: 15, cornerR: 8.5 },
});

export class SkaterSim {
  constructor(opts = {}) {
    this.mass = opts.mass ?? SKATER.mass;
    this.height = opts.height ?? SKATER.height;
    /** +1 = rotates counter-clockwise (most skaters), -1 = clockwise. */
    this.rotationDir = opts.rotationDir ?? 1;
    /** Auto "check out" of jumps: opens the arms at the right moment. */
    this.landingAssist = opts.landingAssist ?? true;
    // Edge assist: a key is either down or up, so a held key would always ask for the deepest
    // lean. With the assist on, the lean stops just inside what this ice can hold.
    this.edgeAssist = opts.edgeAssist ?? true;
    this.edgeHeld = false;
    this.env = { ...DEFAULT_ENV, ...(opts.env || {}) };
    this.events = [];
    this._seed = 12345;
    this.reset(0, 0, 0);
  }

  reset(x = 0, z = 0, dir = 0) {
    this.time = 0;
    this.x = x;
    this.z = z;
    this.y = 0;
    this.vy = 0;
    this.dir = dir; // direction of travel; unit vector is (sin dir, cos dir)
    this.v = 0;
    this.facing = 1; // +1 skating forward, -1 backward
    this.lean = 0; // rad, + = toward the skater's travel-left
    this.leanVel = 0;
    this.yawRate = 0;
    this.yawOffset = 0; // body yaw relative to (travel direction + facing)
    this.knee = TUNE.baseKnee;
    this.balance = 1;
    this.armExt = 1;
    this.mode = 'skate'; // 'skate' | 'spin' | 'air' | 'fall'
    this.glideFoot = 'both';
    this.slipping = false;
    this.gripMargin = 1;
    this.stroke = { phase: 'ready', t: 0, dur: 0.5, side: 'R', knee: 0, impulse: 0, cross: false, alpha: 0, count: 0, p: 0 };
    this.stop = { hockey: 0, plow: 0, side: 1 };
    this.turn = { active: false, t: 0, dur: 0.4, p: 0, kind: 'three', dirSign: 1, applied: false, name: '' };
    this.jump = { loading: false, load: 0, L: 0, omega: 0, angle: 0, rot: 1, takeoffFacing: 1, toe: false, peak: 0, airTime: 0, vz0: 0, v0: 0, maxOmega: 0, foot: null, counter: false, bodyYaw0: 0, edge: '' };
    this.spin = { L: 0, omega: 0, angle: 0, rot: 1, sit: 0, camel: 0, time: 0, maxOmega: 0, cx: 0, cz: 0, dvx: 0, dvz: 0, travel: 0, entrySpeed: 0, bodyYaw0: 0, positions: {}, inertia: 3.2, position: 'upright' };
    this.fall = { t: 0, cause: '', gettingUp: false };
    this.landOffset = 0;
    this.landHold = 0; // s left of the held landing position
    this.landFoot = 'R';
    this.landLean = 0;
    this.forces = { push: 0, friction: 0, drag: 0, lateral: 0, normal: this.mass * G, stop: 0, mu: 0, k: 0 };
    this.stats = { distance: 0, strokes: 0, falls: 0, topSpeed: 0, jumps: 0, spins: 0 };
    this._prev = makeInput();
    this._stopRec = null;
    this._inputPush = false;
    this.events.length = 0;
  }

  /* ---------------------------------------------------------- derived --- */

  get fx() {
    return Math.sin(this.dir);
  }
  get fz() {
    return Math.cos(this.dir);
  }
  /** Yaw of the body in world space (three.js rotation.y). */
  get bodyYaw() {
    if (this.mode === 'air') return this.jump.bodyYaw0 + this.jump.rot * this.jump.angle;
    if (this.mode === 'spin') return this.spin.bodyYaw0 + this.spin.rot * this.spin.angle;
    return this.dir + (this.facing < 0 ? Math.PI : 0) + this.yawOffset;
  }
  get turnRadius() {
    return radiusForLean(this.v, this.lean);
  }
  get lateralAccel() {
    return this.v * this.yawRate;
  }
  get grounded() {
    return this.mode === 'skate' || this.mode === 'spin';
  }
  get kineticEnergy() {
    return 0.5 * this.mass * this.v * this.v;
  }
  get inertia() {
    if (this.mode === 'spin') return this.spin.inertia;
    return spinInertia(this.armExt);
  }

  /**
   * Which edge each blade is on: 'O' outside, 'I' inside, 'flat', or 'air' for a lifted foot.
   * The outside edge is on the foot nearer the centre of the curve.
   */
  edges() {
    const out = { L: 'flat', R: 'flat', dir: this.facing > 0 ? 'F' : 'B' };
    const thr = 3 * DEG;
    if (Math.abs(this.lean) > thr) {
      // Lean is toward travel-left when positive. Skating backward the body is turned
      // round, so travel-left is the body's right.
      const leftSideIn = this.lean > 0 === this.facing > 0;
      out.L = leftSideIn ? 'O' : 'I';
      out.R = leftSideIn ? 'I' : 'O';
    }
    if (this.mode === 'air') {
      out.L = out.R = 'air';
    } else if (this.glideFoot === 'L') out.R = 'air';
    else if (this.glideFoot === 'R') out.L = 'air';
    return out;
  }

  /** Edge code of the skating foot, for example "LFO" = left forward outside. */
  edgeCode() {
    const e = this.edges();
    const foot = this.glideFoot === 'both' ? null : this.glideFoot;
    if (!foot) {
      if (e.L === 'flat') return `2-foot ${e.dir === 'F' ? 'forward' : 'backward'}`;
      return `L${e.dir}${e.L} + R${e.dir}${e.R}`;
    }
    const edge = e[foot];
    return `${foot}${e.dir}${edge === 'flat' ? '' : edge}`;
  }

  /** Where the weight sits: share on the left foot (0..1) and along the blade (-1 heel .. +1 toe). */
  support() {
    let left = 0.5;
    if (this.glideFoot === 'L') left = 1;
    else if (this.glideFoot === 'R') left = 0;
    if (this.stroke.phase === 'push') {
      // Weight moves from the pushing foot onto the gliding foot through the stroke.
      const onGlide = 0.5 + 0.5 * this.stroke.p;
      left = this.stroke.side === 'L' ? 1 - onGlide : onGlide;
    }
    let fore = this.facing > 0 ? -0.3 : 0.3; // forward: mid-to-heel; backward: mid-to-toe
    if (this.mode === 'spin') fore = 0.75; // the "sweet spot" behind the toe pick
    if (this.jump.loading) fore = lerp(fore, 0.6, this.jump.load);
    if (this.stop.plow > 0.5 || this.stop.hockey > 0.5) fore = 0;
    return { left, fore };
  }

  _rand() {
    // Small deterministic generator so tests and demos replay exactly.
    this._seed = (this._seed * 1664525 + 1013904223) >>> 0;
    return this._seed / 4294967296;
  }

  _emit(type, data = {}) {
    this.events.push({ type, t: this.time, ...data });
  }

  /** Take and clear the events raised since the last call. */
  drainEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }

  /* -------------------------------------------------------------- step --- */

  step(dt, input) {
    dt = Math.min(dt, 1 / 30);
    this.time += dt;
    const prev = this._prev;
    const pressed = (k) => !!input[k] && !prev[k];
    this._inputPush = !!input.push;
    switch (this.mode) {
      case 'skate':
        this._stepSkate(dt, input, pressed);
        break;
      case 'air':
        this._stepAir(dt, input);
        break;
      case 'spin':
        this._stepSpin(dt, input, pressed);
        break;
      case 'fall':
        this._stepFall(dt);
        break;
    }
    this.stats.topSpeed = Math.max(this.stats.topSpeed, this.v);
    for (const k in prev) prev[k] = input[k];
  }

  _stepSkate(dt, input, pressed) {
    const m = this.mass;
    const env = this.env;
    const T = TUNE;

    /* knees */
    let kneeTarget = lerp(T.baseKnee, 1, clamp(input.crouch || 0, 0, 1));
    if (this.jump.loading) kneeTarget = Math.max(kneeTarget, lerp(0.5, 1, this.jump.load));
    this.knee = approach(this.knee, kneeTarget, (kneeTarget > this.knee ? 3.4 : 4.2) * dt);

    /* lean: the player asks for a lean, the body follows like a damped spring */
    const capKnee = (22 + 33 * this.knee) * DEG; // deeper knees allow deeper edges
    const capSpeed = Math.atan2(this.v * this.v, G * T.minRadius); // cannot out-lean the speed
    const leanLimit = Math.min(capKnee, Math.max(capSpeed, 3 * DEG));
    let leanTarget = clamp(input.steer || 0, -1, 1) * leanLimit;
    if (this.stop.hockey > 0.2) leanTarget *= 0.25;
    const grip = gripAngle(env);
    const safeLean = Math.max(grip - 2 * DEG, 10 * DEG);
    this.edgeHeld = this.edgeAssist && Math.abs(leanTarget) > safeLean;
    if (this.edgeHeld) leanTarget = Math.sign(leanTarget) * safeLean;
    const w = 7.5;
    this.leanVel += (w * w * (leanTarget - this.lean) - 2 * w * this.leanVel) * dt;
    this.lean += this.leanVel * dt;

    /* steering: a balanced lean carves a circle of radius v^2 / (g tan lean) */
    let yawRate = (G * Math.tan(this.lean)) / Math.max(this.v, 1.0);
    if (this.v < 1.6) yawRate += clamp(input.steer || 0, -1, 1) * 2.4 * (1 - this.v / 1.6);
    yawRate = clamp(yawRate, -4.5, 4.5);
    this.yawRate = yawRate;
    this.dir = wrapAngle(this.dir + yawRate * dt);
    const aLat = this.v * yawRate;

    /* does the edge hold? */
    this.gripMargin = grip - Math.abs(this.lean);
    const wasSlipping = this.slipping;
    this.slipping = this.gripMargin < 0;
    if (this.slipping) {
      this.balance -= (0.6 + (-this.gripMargin / DEG) * 0.25) * dt;
      if (!wasSlipping) this._emit('slip', { lean: this.lean, grip });
    }

    /* stops */
    const wantHockey = !!input.hockey && (this.v > 0.6 || this.stop.hockey > 0);
    const wantPlow = !!input.plow && !wantHockey;
    if (wantHockey && this.stop.hockey === 0) {
      const s = input.steer || 0;
      this.stop.side = Math.abs(s) > 0.2 ? Math.sign(s) : this.rotationDir;
    }
    this.stop.hockey = approach(this.stop.hockey, wantHockey ? 1 : 0, dt / 0.16);
    this.stop.plow = approach(this.stop.plow, wantPlow ? 1 : 0, dt / 0.25);
    let aStop = 0;
    if (this.stop.hockey > 0) {
      const bite = 0.85 + 0.15 * (grip / (50 * DEG));
      aStop += this.stop.hockey * (3.0 + 4.0 * this.knee) * bite;
      // Stiff legs cannot absorb the scrape: the blades chatter and the skater tips over.
      const stiff = Math.max(0, 0.5 - this.knee);
      this.balance -= this.stop.hockey * stiff * this.v * 0.5 * dt;
    }
    if (this.stop.plow > 0) aStop += this.stop.plow * (1.0 + 1.5 * this.knee);
    if (this.v < 0.05) aStop = 0;
    const stopping = this.stop.hockey > 0.5 || this.stop.plow > 0.5;
    if (stopping && !this._stopRec && this.v > 0.8) {
      this._stopRec = { kind: this.stop.hockey > 0.5 ? 'hockey' : 'snowplow', v0: this.v, x: this.x, z: this.z, t: this.time, knee: this.knee };
    }

    /* strokes */
    const s = this.stroke;
    const canPush = !!input.push && this.stop.hockey < 0.05 && this.stop.plow < 0.05 && !this.turn.active && !this.jump.loading;
    let fPush = 0;
    if (s.phase === 'ready' && canPush) {
      s.phase = 'push';
      s.t = 0;
      s.side = s.side === 'L' ? 'R' : 'L';
      s.cross = Math.abs(this.lean) > 10 * DEG && this.v > 1.5;
      if (s.cross) {
        // Crossovers alternate the outside-leg stroke and the inside-leg under-push.
        s.under = !s.under;
        const inside = this.lean > 0 === this.facing > 0 ? 'L' : 'R';
        s.side = s.under ? inside : inside === 'L' ? 'R' : 'L';
      } else s.under = false;
      s.knee = this.knee;
      s.dur = lerp(0.42, 0.62, this.knee); // a deeper knee bend gives a longer push
      s.impulse = 0;
      s.v0 = this.v;
    }
    if (s.phase === 'push') {
      s.t += dt;
      const p = clamp(s.t / s.dur, 0, 1);
      s.p = p;
      const shape = Math.pow(Math.sin(Math.PI * p), 0.8);
      // The push is perpendicular to the blade. The blade is turned out by alpha, so
      // the forward share is sin(alpha). The faster you go, the less the blade can be
      // turned out, because the leg can only extend sideways so fast.
      const sinMax = lerp(0.9, 0.72, smoothstep(1, 3, this.v));
      const sinAlpha = Math.min(sinMax, T.legSpeed / Math.max(this.v, 0.1));
      s.alpha = Math.asin(sinAlpha);
      const startBoost = 1 + 0.6 * Math.max(0, 1 - this.v / 3);
      const kneePower = 0.5 + 0.65 * s.knee;
      fPush = T.pushPeak * m * G * shape * sinAlpha * startBoost * kneePower * (this.facing < 0 ? 0.8 : 1);
      s.impulse += fPush * dt;
      const cut = !canPush && p < 0.85;
      if (p >= 1 || cut) {
        s.phase = 'recover';
        s.t = 0;
        s.recDur = s.cross ? T.crossRecoverTime : T.recoverTime;
        s.count++;
        this.stats.strokes++;
        this._emit('stroke', { side: s.side, completion: cut ? p : 1, knee: s.knee, gain: s.impulse / m, cross: s.cross, under: !!s.under, speed: this.v });
      }
    } else if (s.phase === 'recover') {
      s.t += dt;
      s.p = 1 - clamp(s.t / s.recDur, 0, 1);
      if (s.t >= s.recDur) {
        s.phase = 'ready';
        s.p = 0;
      }
    }
    if (s.phase === 'push' || s.phase === 'recover') this.glideFoot = s.side === 'L' ? 'R' : 'L';
    else if (input.footL && !input.footR) this.glideFoot = 'L';
    else if (input.footR && !input.footL) this.glideFoot = 'R';
    else if (this.landHold > 0) this.glideFoot = this.landFoot;
    else this.glideFoot = 'both';
    if (this.landHold > 0) {
      this.landHold -= dt;
      // Hold the landing edge: a gentle curve the way the jump turned.
      if (Math.abs(input.steer || 0) < 0.1) this.lean = approach(this.lean, this.landLean, 2 * dt);
      if (s.phase !== 'ready' || input.footL || input.footR || this.stop.hockey > 0 || this.stop.plow > 0) this.landHold = 0;
    }

    /* forces along the direction of travel */
    const mu = iceFriction(env) * (1 + Math.abs(aLat) / G); // curves cost a little more
    const fFric = this.v > 0.01 ? mu * m * G : 0;
    const windAlong = (env.windX || 0) * this.fx + (env.windZ || 0) * this.fz;
    const vRel = this.v - windAlong;
    const k = dragK(this.knee, this.height, m);
    const fDrag = k * Math.abs(vRel) * vRel;
    const dv = (fPush - fFric - fDrag) / m - aStop;
    this.v = Math.max(0, this.v + dv * dt);
    if (this.v < 0.03 && fPush === 0) this.v = 0;
    const f = this.forces;
    f.push = fPush;
    f.friction = fFric;
    f.drag = fDrag;
    f.lateral = m * aLat;
    f.stop = m * aStop;
    f.mu = mu;
    f.k = k;

    /* move */
    const step = this.v * dt;
    this.x += this.fx * step;
    this.z += this.fz * step;
    this.stats.distance += step;

    if (this._stopRec) {
      if (this.v === 0) {
        const r = this._stopRec;
        this._emit('stop', { kind: r.kind, v0: r.v0, distance: Math.hypot(this.x - r.x, this.z - r.z), duration: this.time - r.t, knee: r.knee });
        this._stopRec = null;
      } else if (!stopping) this._stopRec = null;
    }

    /* turns between forward and backward */
    const tr = this.turn;
    if ((pressed('three') || pressed('mohawk')) && !tr.active && this.stop.hockey < 0.1 && !this.jump.loading) {
      tr.active = true;
      tr.t = 0;
      tr.p = 0;
      tr.applied = false;
      tr.kind = pressed('three') ? 'three' : 'mohawk';
      tr.dur = tr.kind === 'three' ? 0.42 : 0.55;
      // A three-turn rotates into the circle it is skated on.
      tr.dirSign = Math.abs(this.lean) > 3 * DEG ? Math.sign(this.lean) : this.rotationDir;
      tr.edgeIn = this.edgeCode();
      tr.onCurve = Math.abs(this.lean) > 4 * DEG;
      tr.foot = this.glideFoot;
    }
    let turnOffset = 0;
    if (tr.active) {
      tr.t += dt;
      tr.p = clamp(tr.t / tr.dur, 0, 1);
      const e = smoothstep(0, 1, tr.p);
      if (!tr.applied && tr.p >= 0.5) {
        tr.applied = true;
        this.facing = -this.facing;
        const stiff = 1 - this.knee;
        this.balance -= tr.kind === 'three' ? 0.05 + 0.3 * stiff : 0.03 + 0.18 * stiff;
        this.v *= tr.kind === 'three' ? 0.97 : 0.985;
      }
      turnOffset = tr.dirSign * Math.PI * (tr.applied ? e - 1 : e);
      if (tr.p >= 1) {
        tr.active = false;
        turnOffset = 0;
        tr.name = turnName(tr.kind, tr.foot, tr.onCurve, tr.edgeIn);
        this._emit('turn', { kind: tr.kind, name: tr.name, edgeIn: tr.edgeIn, edgeOut: this.edgeCode(), to: this.facing > 0 ? 'forward' : 'backward', onCurve: tr.onCurve, speed: this.v });
      }
    }

    /* body yaw offset: hockey stop pivot + turn + settling after a landing */
    this.landOffset = approach(this.landOffset, 0, 5 * dt);
    this.yawOffset = this.stop.side * (Math.PI / 2) * smoothstep(0, 1, this.stop.hockey) + turnOffset + this.landOffset;

    /* balance */
    let drain = (env.roughness || 0) * (this.v / 8) * (1 - 0.8 * this.knee) * 0.45 * (0.6 + 0.8 * this._rand());
    if (this.glideFoot !== 'both' && s.phase === 'ready') drain += Math.max(0, 0.3 - this.knee) * 0.5;
    drain += Math.max(0, Math.abs(this.leanVel) - 2.2) * 0.1 * (this.v / 6);
    if (this.stop.hockey < 0.3 && !this.slipping) this.balance += (0.22 + 0.5 * this.knee) * dt;
    this.balance = clamp(this.balance - drain * dt, -1, 1);
    this.armExt = approach(this.armExt, 1, 3 * dt);

    /* jump: hold to sink into the knee, release to spring */
    const j = this.jump;
    if (pressed('jump') && !j.loading && !tr.active && this.stop.hockey < 0.1) {
      j.loading = true;
      j.load = 0;
    }
    if (j.loading) {
      if (input.jump) j.load = Math.min(1, j.load + dt / 0.5);
      else {
        j.loading = false;
        if (j.load > 0.08) this._takeoff();
        if (this.mode === 'air') return;
      }
    }

    /* spin */
    if (pressed('spin') && this.stop.hockey < 0.1 && !j.loading && !tr.active) {
      this._enterSpin();
      return;
    }

    this._applyBounds();
    if (this.balance <= 0) this._startFall(this.slipping ? 'edge' : this.stop.hockey > 0.3 ? 'stop' : 'balance');
  }

  /* ------------------------------------------------------------- jumps --- */

  _takeoff() {
    const j = this.jump;
    const load = j.load;
    const v0 = this.v;
    let vz = 1.7 + 1.75 * Math.pow(load, 0.8) * (0.72 + 0.28 * this.knee);
    // Toe-pick jumps plant the free toe and vault: some forward speed becomes height.
    const toe = this.facing < 0 && this._inputPush;
    if (toe) {
      vz += 0.055 * v0;
      this.v *= 0.72;
    } else this.v *= 0.95 - 0.12 * load;
    vz = Math.min(vz, 3.6);
    let rot = this.rotationDir;
    if (this.facing > 0 && Math.abs(this.lean) > 6 * DEG) rot = Math.sign(this.lean);
    // Counter-rotated take-off: the edge curves one way, the jump turns the other (Lutz).
    const counter = this.facing < 0 && Math.abs(this.lean) > 4 * DEG && Math.sign(this.lean) !== rot;
    const curve = Math.min(1, Math.abs(this.lean) / (15 * DEG));
    // Angular momentum is made on the ice: by the curve of the take-off edge and the
    // swing of the arms and free leg. A straight take-off has little to turn with.
    j.L = Math.pow(load, 1.3) * (10 + 19 * curve) * (toe ? 1.06 : 1) * (counter ? 0.94 : 1);
    j.rot = rot;
    j.toe = toe;
    j.counter = counter;
    j.angle = 0;
    j.omega = 0;
    j.maxOmega = 0;
    j.peak = 0;
    j.airTime = 0;
    j.vz0 = vz;
    j.v0 = v0;
    j.takeoffFacing = this.facing;
    j.foot = this.glideFoot === 'both' ? null : this.glideFoot;
    j.edge = this.edgeCode();
    j.bodyYaw0 = this.dir + (this.facing < 0 ? Math.PI : 0) + this.yawOffset;
    j.assisted = false;
    this.mode = 'air';
    this.vy = vz;
    this.y = 0;
    this.armExt = 0.85;
    this.stroke.phase = 'ready';
    this.stroke.p = 0;
    this.glideFoot = 'both';
    this._emit('takeoff', { vz, v0, load, toe });
  }

  _stepAir(dt, input) {
    const j = this.jump;
    let wantTuck = !!input.tuck;
    // Time left in the air: solve y + vy t - g t^2 / 2 = 0.
    const tRemain = (this.vy + Math.sqrt(Math.max(0, this.vy * this.vy + 2 * G * this.y))) / G;
    if (this.landingAssist) {
      // The assist pulls in and checks out so that the jump lands on a whole rotation
      // count. Holding tuck asks for the biggest jump still possible; otherwise it
      // settles for the nearest one above what the take-off already gives.
      const targets = landingTargets(j.takeoffFacing > 0);
      const openNow = this._predictRevs(0);
      const best = this._predictRevs(Math.max(0, tRemain - 0.17));
      let goal = 0;
      for (const t of targets) if (t <= best + 0.06) goal = t;
      if (!input.tuck) {
        for (const t of targets) {
          if (t >= openNow - 0.12 && t <= best + 0.06) {
            goal = t;
            break;
          }
        }
      }
      const assistTuck = openNow < goal - 0.02 && tRemain > 0.08;
      if (assistTuck !== wantTuck) j.assisted = true;
      wantTuck = assistTuck;
    }
    this.armExt = approach(this.armExt, wantTuck ? 0 : 1, dt * 7);
    const I = spinInertia(this.armExt);
    j.omega = j.L / I; // angular momentum is fixed once the blade leaves the ice
    j.angle += j.omega * dt;
    j.maxOmega = Math.max(j.maxOmega, j.omega);
    this.vy -= G * dt;
    this.y += this.vy * dt;
    j.peak = Math.max(j.peak, this.y);
    j.airTime += dt;
    const step = this.v * dt;
    this.x += this.fx * step;
    this.z += this.fz * step;
    this.stats.distance += step;
    this._applyBounds();
    if (this.mode !== 'air') return;
    if (this.y <= 0 && this.vy < 0) this._land(input);
  }

  /**
   * Revolutions at landing if the skater stays tucked for `tuckFor` more seconds and
   * then opens out. Used by the landing assist.
   */
  _predictRevs(tuckFor) {
    const j = this.jump;
    let arm = this.armExt;
    let y = this.y;
    let vy = this.vy;
    let angle = j.angle;
    const h = 1 / 240;
    for (let t = 0; t < 2; t += h) {
      arm = approach(arm, t < tuckFor ? 0 : 1, h * 7);
      angle += (j.L / spinInertia(arm)) * h;
      vy -= G * h;
      y += vy * h;
      if (y <= 0 && vy < 0) break;
    }
    return angle / TAU;
  }

  _land(input) {
    const j = this.jump;
    const revs = j.angle / TAU;
    const fwd = j.takeoffFacing > 0;
    const targets = landingTargets(fwd);
    let target = targets[0];
    for (const t of targets) if (Math.abs(revs - t) < Math.abs(revs - target)) target = t;
    const err = revs - target;
    const absorb = clamp(0.3 + 0.7 * (input.crouch || 0), 0, 1);
    const vzLand = -this.vy;
    const load = landingLoad(vzLand, absorb);
    const open = this.armExt > 0.6;
    const half = Math.round(target * 2) % 2 === 1; // half-revolution jumps change direction
    const airBodyYaw = this.bodyYaw;

    let cost = (1 - absorb) * 0.3 * (vzLand / 3);
    let landing = 'clean';
    const aerr = Math.abs(err);
    if (aerr <= 0.12) cost += 0.08;
    else if (aerr <= 0.25) {
      cost += 0.4;
      landing = err < 0 ? 'under-rotated' : 'over-rotated';
    } else if (aerr <= 0.4) {
      cost += 0.8;
      landing = 'downgraded';
    } else {
      cost += 2;
      landing = 'fall';
    }
    if (!open && target >= 0.5) {
      cost += 0.6; // still spinning: nothing stops the rotation
      if (landing === 'clean') landing = 'unchecked';
    }
    if (target >= 0.5 && absorb < 0.5 && landing === 'clean') landing = 'stiff';

    this.y = 0;
    this.vy = 0;
    this.mode = 'skate';
    this.facing = half ? -j.takeoffFacing : j.takeoffFacing;
    this.v *= 0.93;
    this.knee = Math.max(this.knee, absorb * 0.9);
    this.balance -= cost;
    // Landing edge: back outside, which keeps curving the way the jump rotated.
    if (target >= 0.5) {
      this.landFoot = j.rot > 0 ? 'R' : 'L';
      this.landLean = j.rot * 7 * DEG;
      this.lean = this.landLean;
      this.glideFoot = this.landFoot;
      this.landHold = 1.1;
    }
    this.leanVel = 0;
    this.landOffset = clamp(wrapAngle(airBodyYaw - (this.dir + (this.facing < 0 ? Math.PI : 0))), -1.6, 1.6);
    this.yawOffset = this.landOffset;
    const fell = this.balance <= 0;
    if (fell) landing = 'fall';
    const name = jumpName({ fwd, target, toe: j.toe, counter: j.counter, foot: j.foot, rot: j.rot });
    this.stats.jumps++;
    this._emit('jump', {
      name,
      revs,
      target,
      err,
      height: j.peak,
      airTime: j.airTime,
      vz0: j.vz0,
      v0: j.v0,
      maxRps: j.maxOmega / TAU,
      L: j.L,
      landing,
      load,
      toe: j.toe,
      edge: j.edge,
      assisted: !!j.assisted,
      absorbed: absorb,
    });
    if (fell) this._startFall('landing');
  }

  /* ------------------------------------------------------------- spins --- */

  _enterSpin() {
    const sp = this.spin;
    const v = this.v;
    sp.rot = this.rotationDir;
    sp.entrySpeed = v;
    // The entry edge hooks into a tight circle: linear momentum about the pivot
    // becomes angular momentum, L = m v d.
    sp.L = clamp(this.mass * v * TUNE.spinArm, 9, 34) * (0.82 + 0.18 * this.knee);
    sp.angle = 0;
    sp.time = 0;
    sp.maxOmega = 0;
    sp.sit = 0;
    sp.camel = 0;
    sp.positions = {};
    sp.travel = 0;
    sp.cx = this.x;
    sp.cz = this.z;
    // Entering too fast: the spin "travels" instead of staying on one spot.
    const excess = Math.max(0, v - 3.8);
    sp.dvx = this.fx * excess * 0.28;
    sp.dvz = this.fz * excess * 0.28;
    this.balance -= excess * 0.12;
    sp.bodyYaw0 = this.dir + (this.facing < 0 ? Math.PI : 0) + this.yawOffset;
    this.v = 0;
    this.lean = 0;
    this.leanVel = 0;
    this.yawRate = 0;
    this.yawOffset = 0;
    this.stop.hockey = 0;
    this.stop.plow = 0;
    this.stroke.phase = 'ready';
    this.stroke.p = 0;
    this.glideFoot = sp.rot > 0 ? 'L' : 'R';
    this.mode = 'spin';
    this.armExt = 1;
    this._emit('spin-start', { entrySpeed: v, L: sp.L });
    if (this.balance <= 0) this._startFall('spin');
  }

  _stepSpin(dt, input, pressed) {
    const sp = this.spin;
    sp.time += dt;
    this.armExt = approach(this.armExt, input.tuck ? 0 : 1, 3.5 * dt);
    sp.sit = approach(sp.sit, (input.crouch || 0) > 0.5 ? 1 : 0, 2.2 * dt);
    sp.camel = approach(sp.camel, input.push && sp.sit < 0.3 ? 1 : 0, 1.8 * dt);
    this.knee = lerp(0.2, 1, sp.sit);
    sp.inertia = spinInertia(this.armExt, sp.sit, sp.camel);
    sp.omega = sp.L / sp.inertia;
    const dAngle = sp.omega * dt;
    sp.angle += dAngle;
    sp.maxOmega = Math.max(sp.maxOmega, sp.omega);
    // The blade pivots on the ice and the body stirs the air: a slow loss of L.
    sp.L -= (0.9 + 0.06 * sp.L) * dt;
    sp.position = sp.camel > 0.5 ? 'camel' : sp.sit > 0.5 ? 'sit' : this.armExt < 0.35 ? 'scratch' : 'upright';
    sp.positions[sp.position] = (sp.positions[sp.position] || 0) + dAngle / TAU;
    // travelling
    sp.cx += sp.dvx * dt;
    sp.cz += sp.dvz * dt;
    sp.travel += Math.hypot(sp.dvx, sp.dvz) * dt;
    const decay = Math.exp(-0.7 * dt);
    sp.dvx *= decay;
    sp.dvz *= decay;
    // The spinning blade draws small circles around the centre.
    const a = sp.rot * sp.angle;
    this.x = sp.cx + 0.06 * Math.cos(a);
    this.z = sp.cz + 0.06 * Math.sin(a);
    this.balance = clamp(this.balance + 0.25 * dt, -1, 1);
    this.forces.push = this.forces.drag = this.forces.friction = this.forces.lateral = this.forces.stop = 0;

    const tooSlow = sp.omega < 0.3 * TAU && sp.time > 1.0;
    if ((pressed('spin') && sp.time > 0.25) || pressed('jump') || tooSlow || sp.L <= 1) this._exitSpin();
  }

  _exitSpin() {
    const sp = this.spin;
    const revs = sp.angle / TAU;
    const bodyYaw = this.bodyYaw;
    this.mode = 'skate';
    // Exit on a back outside edge, gliding away backward.
    this.facing = -1;
    this.dir = wrapAngle(bodyYaw - Math.PI);
    this.v = 0.9 + 0.035 * Math.max(0, sp.L);
    this.lean = 0;
    this.leanVel = 0;
    this.yawOffset = 0;
    this.landOffset = 0;
    this.glideFoot = 'both';
    this.knee = Math.max(this.knee, 0.4);
    this.stats.spins++;
    this._emit('spin', {
      revs,
      maxRps: sp.maxOmega / TAU,
      duration: sp.time,
      positions: { ...sp.positions },
      travel: sp.travel,
      entrySpeed: sp.entrySpeed,
      valid: revs >= 3,
    });
  }

  /* ------------------------------------------------------------- falls --- */

  _startFall(cause) {
    if (this.mode === 'fall') return;
    this.mode = 'fall';
    this.fall.t = 0;
    this.fall.cause = cause;
    this.fall.gettingUp = false;
    this.y = 0;
    this.vy = 0;
    this.stop.hockey = 0;
    this.stop.plow = 0;
    this.jump.loading = false;
    this.turn.active = false;
    this.stroke.phase = 'ready';
    this.stroke.p = 0;
    this.slipping = false;
    this._stopRec = null;
    this.landHold = 0;
    this.stats.falls++;
    this._emit('fall', { cause, speed: this.v });
  }

  _stepFall(dt) {
    const f = this.fall;
    f.t += dt;
    this.v = Math.max(0, this.v - TUNE.fallFriction * dt);
    const step = this.v * dt;
    this.x += this.fx * step;
    this.z += this.fz * step;
    this.lean = approach(this.lean, 0, 2 * dt);
    this.forces.push = this.forces.drag = this.forces.lateral = this.forces.stop = 0;
    this.forces.friction = this.v > 0 ? this.mass * TUNE.fallFriction : 0;
    this._applyBounds();
    if (!f.gettingUp && f.t > 1.3 && this.v < 0.4) {
      f.gettingUp = true;
      f.upT = 0;
      this.v = 0;
    }
    if (f.gettingUp) {
      f.upT += dt;
      if (f.upT >= 1.1) {
        this.mode = 'skate';
        this.facing = 1;
        this.yawOffset = 0;
        this.landOffset = 0;
        this.lean = 0;
        this.leanVel = 0;
        this.balance = 0.75;
        this.knee = 0.5;
        this.glideFoot = 'both';
        this._emit('getup', {});
      }
    }
  }

  /* ------------------------------------------------------------ bounds --- */

  _applyBounds() {
    const b = boundsInfo(this.env.bounds, this.x, this.z);
    const margin = 0.45;
    if (b.dist >= margin) return;
    // Push back inside along the inward normal.
    const pen = margin - b.dist;
    this.x += b.nx * pen;
    this.z += b.nz * pen;
    const vn = -(this.fx * b.nx + this.fz * b.nz) * this.v; // speed into the wall
    if (vn <= 0) return;
    if (this.env.bounds.type === 'pond') {
      // Snow bank: soft, slows you right down.
      this.v *= 0.5;
    }
    if (vn > 3.2 && this.mode !== 'fall') {
      this.v *= 0.3;
      this.dir = wrapAngle(this.dir + Math.PI);
      this._emit('boards', { speed: vn });
      this._startFall('boards');
      return;
    }
    // Deflect along the wall, keeping only the tangential part of the velocity.
    const tx = -b.nz;
    const tz = b.nx;
    const vt = (this.fx * tx + this.fz * tz) * this.v;
    if (Math.abs(vt) > 0.05) {
      this.dir = Math.atan2(tx * Math.sign(vt), tz * Math.sign(vt));
      this.v = Math.abs(vt) * 0.96;
    } else {
      this.v = 0;
    }
    if (vn > 1.2) this._emit('boards', { speed: vn });
  }
}

/** Rotation counts a jump can land on, by take-off direction. */
export function landingTargets(forwardTakeoff) {
  return forwardTakeoff ? [0, 0.5, 1.5, 2.5, 3.5, 4.5] : [0, 0.5, 1, 2, 3, 4];
}
