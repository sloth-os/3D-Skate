import { describe, it, expect } from 'vitest';
import { SkaterSim, makeInput } from '../src/sim/skater.js';
import { Input } from '../src/input.js';
import { LESSON_BY_ID } from '../src/game/lessons.js';
import { LessonRunner } from '../src/game/runner.js';
import { Script } from '../src/game/autopilot.js';
import { wrapAngle } from '../src/sim/physics.js';

/*
 * The coach steers with smooth, exact inputs. A player has keys that are either down or up.
 * These tests play the steering lessons the way a keyboard does: a simple "player" decides
 * about eight times a second which keys to hold, and the real Input class turns those keys
 * into the lean and knee bend the skater feels.
 */

const DT = 1 / 120;
const REACTION = 0.12;

function play(id, brain, maxSeconds = 90) {
  const lesson = LESSON_BY_ID[id];
  const sim = new SkaterSim({ env: lesson.env });
  const runner = new LessonRunner(lesson, sim);
  runner.begin();
  const input = new Input();
  let wait = 0;
  let t = 0;
  for (; t < maxSeconds && !runner.done; t += DT) {
    if ((wait -= DT) <= 0) {
      wait = REACTION;
      input.held.clear();
      for (const key of brain(sim, runner)) input.held.add(key);
    }
    input.update(DT);
    sim.step(DT, input.state);
    runner.update(DT, sim.drainEvents(), input.state);
  }
  return { runner, sim, t, result: runner.result };
}

/** Which key turns the skater toward a point, looking a little ahead of the current turn. */
function toward(sim, x, z, lead = 0, dead = 0.05) {
  const want = Math.atan2(x - sim.x, z - sim.z);
  const err = wrapAngle(want - (sim.dir + sim.yawRate * lead));
  return err > dead ? ['left'] : err < -dead ? ['right'] : [];
}

/** Follow a circle by chasing a point a little further round it. */
function circle(sim, cx, cz, r, ccw, ahead = 0.55) {
  const a = Math.atan2(sim.x - cx, sim.z - cz) + (ccw ? ahead : -ahead);
  return toward(sim, cx + Math.sin(a) * r, cz + Math.cos(a) * r);
}

/** Skate a counter-clockwise oval well inside the boards. */
function oval(sim) {
  let tx;
  let tz;
  if (Math.abs(sim.x) < 17) {
    const top = sim.z > 0;
    tx = sim.x + (top ? 5 : -5);
    tz = top ? 8.5 : -8.5;
  } else {
    const cx = Math.sign(sim.x) * 17;
    const a = Math.atan2(sim.x - cx, sim.z) + 0.5;
    tx = cx + Math.sin(a) * 8.5;
    tz = Math.cos(a) * 8.5;
  }
  return toward(sim, tx, tz, 0.3, 0.08);
}

/** The coach's own plan for a lesson, pressed out on keys that are only ever down or up. */
function playCoachPlanOnKeys(id, maxSeconds = 120) {
  const lesson = LESSON_BY_ID[id];
  const sim = new SkaterSim({ env: lesson.env });
  const runner = new LessonRunner(lesson, sim);
  runner.begin();
  const script = new Script(lesson.demo());
  const want = makeInput();
  const input = new Input();
  let wait = 0;
  for (let t = 0; t < maxSeconds && !runner.done; t += DT) {
    script.step(sim, want, DT);
    if ((wait -= DT) <= 0) {
      wait = 0.1;
      input.held.delete('left');
      input.held.delete('right');
      input.held.delete('crouch');
      const d = (want.steer || 0) - input.steer;
      if (d > 0.12) input.held.add('left');
      else if (d < -0.12) input.held.add('right');
      if ((want.crouch || 0) > 0.4) input.held.add('crouch');
    }
    for (const k of Object.keys(want)) {
      if (typeof want[k] !== 'boolean') continue;
      if (want[k]) input.held.add(k);
      else input.held.delete(k);
    }
    input.update(DT);
    sim.step(DT, input.state);
    runner.update(DT, sim.drainEvents(), input.state);
  }
  return runner.result;
}

describe('with on/off keys only', () => {
  it('rolling over to the other edge is quicker than leaning in', () => {
    const input = new Input();
    input.held.add('left');
    let t = 0;
    while (input.update(DT).steer < 0.99) t += DT;
    const leanIn = t;
    input.held.clear();
    input.held.add('right');
    t = 0;
    while (input.update(DT).steer > 0) t += DT;
    expect(leanIn).toBeGreaterThan(0.25);
    expect(t).toBeLessThan(leanIn * 0.6);
  });

  it('first glide: ready stance, four strokes, a glide and a dip', () => {
    let held = 0;
    const { result } = play('stance', (sim, runner) => {
      if (runner.index === 0) {
        held += REACTION; // hold S for a moment, let go, and try again if it was not enough
        if (held > 2.4) held = 0;
        return held < 1.6 ? ['crouch'] : [];
      }
      if (runner.index === 1) return ['push'];
      if (runner.index === 2) return oval(sim);
      return [...oval(sim), 'crouch'];
    });
    expect(result?.complete).toBe(true);
    expect(result.falls).toBe(0);
  });

  it('stroking: W and S held together make full strokes and reach 22 km/h', () => {
    const { result } = play('stroking', (sim) => [...oval(sim), 'push', 'crouch']);
    expect(result?.complete).toBe(true);
    expect(result.falls).toBe(0);
  });

  it('glide: build speed, coast, then coast in a deep crouch', () => {
    const { result } = play('glide', (sim, runner) => {
      if (runner.index === 0) return [...oval(sim), 'push'];
      if (runner.index === 1) return oval(sim);
      return [...oval(sim), 'crouch'];
    });
    expect(result?.complete).toBe(true);
    expect(result.falls).toBe(0);
  });

  it('a held turn key in a deep crouch at speed does not throw the skater off the edge', () => {
    const sim = new SkaterSim({ env: { bounds: { type: 'pond', radius: 5000 } } }); // open ice
    const input = new Input();
    input.held.add('push');
    for (let t = 0; t < 6; t += DT) sim.step(DT, input.update(DT));
    sim.drainEvents();
    expect(sim.v).toBeGreaterThan(4.5);
    input.held.clear();
    input.held.add('crouch');
    input.held.add('left');
    const events = [];
    for (let t = 0; t < 5; t += DT) {
      sim.step(DT, input.update(DT));
      events.push(...sim.drainEvents());
    }
    expect(sim.knee).toBeGreaterThan(0.95);
    expect(sim.edgeHeld).toBe(true);
    expect(events.some((e) => e.type === 'slip' || e.type === 'fall')).toBe(false);
  });

  it('edges: both half circles can be held in the lane', () => {
    const { result } = play('edges', (sim, runner) => {
      const keys = circle(sim, 0, 0, 7, runner.index === 0);
      if (sim.v < 4.2) keys.push('push');
      return keys;
    });
    expect(result?.complete).toBe(true);
    expect(result.falls).toBe(0);
  });

  it('slalom: all six cones at an easy pace', () => {
    const cones = [-15, -9, -3, 3, 9, 15].map((x, i) => [x, i % 2 === 0 ? 1 : -1]);
    const { result } = play('slalom', (sim) => {
      const next = cones.find(([x]) => x > sim.x + 1); // change edge a metre before the cone
      const keys = next ? toward(sim, next[0], next[1] * 1.5, 0.3, 0.04) : [];
      if (sim.v < 4) keys.push('push');
      return keys;
    }, 30);
    expect(result?.complete).toBe(true);
    expect(result.falls).toBe(0);
    expect(result.stars).toBeGreaterThanOrEqual(2);
  });

  it('crossovers: six crossing strokes and a lap', () => {
    const { result } = play('crossovers', (sim) => [...circle(sim, 0, 0, 7, true), 'push']);
    expect(result?.complete).toBe(true);
    expect(result.falls).toBe(0);
  });

  it.each(['snowplow', 'hockey-stop', 'turns', 'spin', 'waltz', 'axel', 'program'])('%s: the coach\u2019s plan works when pressed out on keys', (id) => {
    const result = playCoachPlanOnKeys(id);
    expect(result?.complete).toBe(true);
    expect(result.falls).toBe(0);
    expect(result.stars).toBeGreaterThanOrEqual(2);
  });

  it('figure eight: both circles, changing edge at the centre', () => {
    const { result } = play('figure-eight', (sim, runner) => {
      const first = runner.index === 0;
      const keys = circle(sim, first ? 5 : -5, 0, 5, first, 0.5);
      if (sim.v < 2.6) keys.push('push');
      return keys;
    });
    expect(result?.complete).toBe(true);
    expect(result.falls).toBe(0);
  });
});
