import { describe, it, expect } from 'vitest';
import { SkaterSim, makeInput } from '../src/sim/skater.js';
import { PoseSolver, JOINT_NAMES, vec } from '../src/sim/pose.js';
import { centreOfMass, inertiaAboutVertical, jointAngles, muscleActivity, analyse } from '../src/sim/biomech.js';
import { DEG } from '../src/sim/physics.js';

const settle = (sim, solver, input, seconds) => {
  const dt = 1 / 120;
  for (let t = 0; t < seconds; t += dt) {
    sim.step(dt, input);
    sim.drainEvents();
    solver.update(sim, dt);
  }
  return solver.worldJoints();
};

const setup = (fn) => {
  const sim = new SkaterSim();
  sim.reset(0, 0, Math.PI / 2);
  const solver = new PoseSolver(sim.height);
  const input = makeInput();
  fn?.(sim, input);
  return { sim, solver, input };
};

describe('skeleton pose', () => {
  it('keeps every bone at its own length in every pose', () => {
    const cases = [
      (s, i) => { i.crouch = 1; },
      (s, i) => { s.v = 6; i.steer = 1; },
      (s, i) => { s.v = 5; i.push = true; },
      (s, i) => { s.v = 5; i.footL = true; },
      (s, i) => { s.v = 6; i.hockey = true; },
    ];
    for (const c of cases) {
      const { sim, solver, input } = setup(c);
      for (let k = 0; k < 6; k++) {
        const j = settle(sim, solver, input, 0.25);
        const sk = solver.sk;
        for (const side of ['L', 'R']) {
          expect(vec.len(vec.sub(j['knee' + side], j['hip' + side]))).toBeCloseTo(sk.thigh, 3);
          expect(vec.len(vec.sub(j['ankle' + side], j['knee' + side]))).toBeCloseTo(sk.shank, 3);
          expect(vec.len(vec.sub(j['elbow' + side], j['shoulder' + side]))).toBeCloseTo(sk.upperArm, 3);
          expect(vec.len(vec.sub(j['wrist' + side], j['elbow' + side]))).toBeCloseTo(sk.forearm, 3);
        }
        for (const n of JOINT_NAMES) for (const v of j[n]) expect(Number.isFinite(v)).toBe(true);
      }
    }
  });

  it('stands on the ice: blades at ice level, head near full height', () => {
    const { sim, solver, input } = setup();
    const j = settle(sim, solver, input, 1);
    for (const n of ['heelL', 'toeL', 'heelR', 'toeR']) expect(Math.abs(j[n][1])).toBeLessThan(0.03);
    expect(j.head[1] + solver.sk.headR).toBeGreaterThan(sim.height * 0.9);
    expect(j.head[1] + solver.sk.headR).toBeLessThan(sim.height * 1.06);
    expect(solver.grounded).toEqual({ L: true, R: true });
  });

  it('bending the knees lowers the centre of mass and closes the knee angle', () => {
    const a = setup();
    const up = settle(a.sim, a.solver, a.input, 1);
    const b = setup((s, i) => { i.crouch = 1; });
    const down = settle(b.sim, b.solver, b.input, 1.5);
    const comUp = centreOfMass(up)[1];
    const comDown = centreOfMass(down)[1];
    expect(comUp).toBeGreaterThan(0.5 * a.sim.height);
    expect(comUp).toBeLessThan(0.62 * a.sim.height);
    expect(comDown).toBeLessThan(comUp - 0.12);
    expect(jointAngles(down).kneeL).toBeGreaterThan(jointAngles(up).kneeL + 30);
  });

  it('leans the whole body into a curve', () => {
    const { sim, solver, input } = setup((s, i) => { s.v = 7; i.steer = 1; });
    const j = settle(sim, solver, input, 1.2);
    expect(sim.lean).toBeGreaterThan(15 * DEG);
    const com = centreOfMass(j);
    const mid = vec.mul(vec.add(j.ankleL, j.ankleR), 0.5);
    // travel-left of the feet: the centre of mass hangs inside the circle
    const left = [sim.fz, 0, -sim.fx];
    expect(vec.dot(vec.sub(com, mid), left)).toBeGreaterThan(0.15);
  });

  it('lifts one foot for a one-foot glide', () => {
    const { sim, solver, input } = setup((s, i) => { s.v = 5; i.footL = true; });
    const j = settle(sim, solver, input, 1.2);
    expect(solver.grounded.L).toBe(true);
    expect(solver.grounded.R).toBe(false);
    expect(j.ankleR[1]).toBeGreaterThan(j.ankleL[1] + 0.1);
  });
});

describe('biomechanics', () => {
  it('arms out gives more moment of inertia than arms in', () => {
    const { sim, solver, input } = setup();
    const open = settle(sim, solver, input, 1);
    const closed = structuredClone(open);
    for (const side of ['L', 'R']) for (const n of ['elbow', 'wrist', 'hand']) closed[n + side] = [...closed.chest];
    const com = centreOfMass(open);
    expect(inertiaAboutVertical(open, 60, com)).toBeGreaterThan(inertiaAboutVertical(closed, 60, com) * 1.2);
  });

  it('muscle activity stays between 0 and 1 and rises with work', () => {
    const rest = setup();
    settle(rest.sim, rest.solver, rest.input, 1);
    const mRest = muscleActivity(rest.sim);
    const work = setup((s, i) => { s.v = 4; i.push = true; i.crouch = 0.6; });
    let peak = 0;
    for (let k = 0; k < 40; k++) {
      settle(work.sim, work.solver, work.input, 0.05);
      const m = muscleActivity(work.sim);
      for (const v of Object.values(m)) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
      peak = Math.max(peak, m.quadL, m.quadR);
    }
    expect(peak).toBeGreaterThan(Math.max(mRest.quadL, mRest.quadR) + 0.2);
  });

  it('the balance point sits between the blades when standing and moves inward in a turn', () => {
    const a = setup();
    const j = settle(a.sim, a.solver, a.input, 1);
    const still = analyse(a.sim, j, a.solver.grounded);
    expect(still.margin).toBeLessThan(0.12);
    expect(still.comHeight).toBeGreaterThan(0.8);
    const b = setup((s, i) => { s.v = 7; i.steer = 1; });
    const jb = settle(b.sim, b.solver, b.input, 1.2);
    const turn = analyse(b.sim, jb, b.solver.grounded);
    // sideways acceleration close to v * yawRate
    expect(Math.hypot(...turn.accel)).toBeGreaterThan(1.5);
    // a balanced lean brings the balance point back under the blades
    expect(turn.margin).toBeLessThan(0.25);
  });
});
