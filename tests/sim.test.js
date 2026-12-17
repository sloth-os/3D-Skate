import { describe, it, expect } from 'vitest';
import { SkaterSim, makeInput, landingTargets, DEFAULT_ENV } from '../src/sim/skater.js';
import { G, DEG, TAU, spinInertia, radiusForLean } from '../src/sim/physics.js';

const DT = 1 / 120;

/** Run the sim for `seconds`, asking `fn(sim, t)` for the input each step. */
function run(sim, seconds, fn, events = []) {
  const input = makeInput();
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) {
    if (fn) fn(input, sim, i * DT);
    sim.step(DT, input);
    events.push(...sim.drainEvents());
  }
  return events;
}

function cruise(sim, v, opts = {}) {
  sim.reset(opts.x ?? -20, opts.z ?? 0, opts.dir ?? Math.PI / 2);
  sim.v = v;
  if (opts.backward) sim.facing = -1;
}

describe('stroking and gliding', () => {
  it('starts from rest and reaches a realistic top speed', () => {
    const sim = new SkaterSim({ env: { bounds: { type: 'pond', radius: 5000 } } });
    let t5 = null;
    run(sim, 40, (inp, s, t) => {
      inp.push = true;
      inp.crouch = 0.5;
      if (t5 === null && s.v >= 5) t5 = t;
    });
    expect(t5).toBeGreaterThan(2);
    expect(t5).toBeLessThan(8);
    // Recreational to strong club skater: 30 to 40 km/h.
    expect(sim.v).toBeGreaterThan(8);
    expect(sim.v).toBeLessThan(11.5);
  });

  it('deeper knees give more speed than stiff legs', () => {
    const top = (crouch) => {
      const sim = new SkaterSim({ env: { bounds: { type: 'pond', radius: 5000 } } });
      run(sim, 30, (inp) => {
        inp.push = true;
        inp.crouch = crouch;
      });
      return sim.v;
    };
    expect(top(1)).toBeGreaterThan(top(0.5));
    expect(top(0.5)).toBeGreaterThan(top(0));
  });

  it('glides a long way: ice friction is tiny', () => {
    const sim = new SkaterSim({ env: { bounds: { type: 'pond', radius: 5000 } } });
    cruise(sim, 5, { x: 0 });
    run(sim, 10);
    expect(sim.v).toBeGreaterThan(3);
    expect(sim.v).toBeLessThan(4.5);
    expect(sim.stats.distance).toBeGreaterThan(38);
  });

  it('a head wind slows the glide, a tail wind helps', () => {
    const after = (windX) => {
      const sim = new SkaterSim({ env: { windX, bounds: { type: 'pond', radius: 5000 } } });
      cruise(sim, 6, { x: 0 }); // travelling toward +x
      run(sim, 6);
      return sim.v;
    };
    expect(after(-6)).toBeLessThan(after(0));
    expect(after(6)).toBeGreaterThan(after(0));
  });

  it('rough ice is slower than fresh ice', () => {
    const after = (roughness) => {
      const sim = new SkaterSim({ env: { roughness, bounds: { type: 'pond', radius: 5000 } } });
      cruise(sim, 6, { x: 0 });
      run(sim, 6, (inp) => (inp.crouch = 1));
      return sim.v;
    };
    expect(after(0.8)).toBeLessThan(after(0));
  });
});

describe('edges', () => {
  it('a held lean carves the circle that the lean formula predicts', () => {
    const sim = new SkaterSim({ env: { bounds: { type: 'pond', radius: 5000 } } });
    cruise(sim, 6, { x: 0 });
    const pts = [];
    run(sim, 6, (inp, s, t) => {
      inp.steer = 0.6;
      inp.push = t < 4;
      inp.crouch = 0.3;
      if (t > 3) pts.push([s.x, s.z, s.v, s.lean]);
    });
    // Fit the radius from heading change: r = v / yawRate.
    const r = sim.v / sim.yawRate;
    expect(r).toBeCloseTo(radiusForLean(sim.v, sim.lean), 1);
    expect(r).toBeCloseTo((sim.v * sim.v) / (G * Math.tan(sim.lean)), 1);
    expect(sim.lean).toBeGreaterThan(10 * DEG);
    // Positive lean = turning left = left foot on its outside edge when skating forward.
    expect(sim.edges().L).toBe('O');
    expect(sim.edges().R).toBe('I');
  });

  it('names the edge from foot, direction and lean', () => {
    const sim = new SkaterSim();
    cruise(sim, 4);
    run(sim, 1.5, (inp) => {
      inp.steer = 0.7;
      inp.footL = true;
      inp.crouch = 0.5;
    });
    expect(sim.edgeCode()).toBe('LFO');
    run(sim, 1.5, (inp) => {
      inp.steer = -0.7;
      inp.footL = true;
      inp.crouch = 0.5;
    });
    expect(sim.edgeCode()).toBe('LFI');
  });

  it('edge assist holds the lean just inside the grip of the ice', () => {
    const env = { iceTempC: -0.3, roughness: 0.8, hollow: 'shallow', bounds: { type: 'pond', radius: 5000 } };
    const sim = new SkaterSim({ env });
    cruise(sim, 9, { x: 0 });
    const ev = run(sim, 4, (inp) => {
      inp.steer = 1;
      inp.crouch = 1;
    });
    expect(ev.some((e) => e.type === 'slip' || e.type === 'fall')).toBe(false);
    expect(sim.edgeHeld).toBe(true);
    expect(sim.gripMargin / DEG).toBeGreaterThan(1.5);
    expect(sim.gripMargin / DEG).toBeLessThan(3);
    // Softer, rougher ice holds less lean, so the same key press now draws a wider curve.
    const good = new SkaterSim();
    cruise(good, 9, { x: 0 });
    run(good, 4, (inp) => {
      inp.steer = 1;
      inp.crouch = 1;
    });
    expect(Math.abs(good.lean)).toBeGreaterThan(Math.abs(sim.lean) + 5 * DEG);
  });

  it('leaning past the grip of soft, wet ice slips and falls', () => {
    const sim = new SkaterSim({ edgeAssist: false, env: { iceTempC: -0.3, roughness: 0.8, hollow: 'shallow', bounds: { type: 'pond', radius: 5000 } } });
    cruise(sim, 9, { x: 0 });
    const ev = run(sim, 4, (inp) => {
      inp.steer = 1;
      inp.crouch = 1;
    });
    expect(ev.some((e) => e.type === 'slip')).toBe(true);
    expect(ev.some((e) => e.type === 'fall' && e.cause === 'edge')).toBe(true);
  });

  it('crossovers stroke with the outside leg and under-push with the inside leg', () => {
    const sim = new SkaterSim({ env: { bounds: { type: 'pond', radius: 5000 } } });
    cruise(sim, 5, { x: 0 });
    const ev = run(sim, 6, (inp) => {
      inp.steer = 0.8;
      inp.push = true;
      inp.crouch = 0.6;
    });
    const cross = ev.filter((e) => e.type === 'stroke' && e.cross);
    expect(cross.length).toBeGreaterThan(4);
    for (const s of cross) expect(s.side).toBe(s.under ? 'L' : 'R'); // left turn: left leg is inside
    expect(sim.v).toBeGreaterThan(5);
  });
});

describe('stops', () => {
  const stopDistance = (kind, crouch, v0 = 7) => {
    const sim = new SkaterSim({ env: { bounds: { type: 'pond', radius: 5000 } } });
    cruise(sim, v0, { x: 0 });
    const ev = run(sim, 9, (inp) => {
      inp[kind] = true;
      inp.crouch = crouch;
    });
    return { stop: ev.find((e) => e.type === 'stop'), fell: ev.some((e) => e.type === 'fall'), sim };
  };

  it('a hockey stop is much shorter than a snowplow', () => {
    const h = stopDistance('hockey', 0.7);
    const p = stopDistance('plow', 0.7);
    expect(h.stop.distance).toBeLessThan(p.stop.distance * 0.6);
    expect(h.stop.distance).toBeGreaterThan(2.5);
    expect(h.stop.distance).toBeLessThan(6);
    expect(h.fell).toBe(false);
  });

  it('bending the knees shortens every stop', () => {
    expect(stopDistance('plow', 1).stop.distance).toBeLessThan(stopDistance('plow', 0).stop.distance);
  });

  it('a hockey stop at speed on stiff legs ends on the ice', () => {
    const r = stopDistance('hockey', 0, 9);
    expect(r.fell).toBe(true);
  });
});

describe('turns', () => {
  it('a three-turn goes from forward to backward on one foot and keeps the curve', () => {
    const sim = new SkaterSim({ env: { bounds: { type: 'pond', radius: 5000 } } });
    cruise(sim, 4, { x: 0 });
    run(sim, 1.2, (inp) => {
      inp.steer = 0.6;
      inp.footL = true;
      inp.crouch = 0.6;
    });
    const yawBefore = sim.yawRate;
    const ev = run(sim, 0.8, (inp, s, t) => {
      inp.steer = 0.6;
      inp.footL = true;
      inp.crouch = 0.6;
      inp.three = t < 0.1;
    });
    const turn = ev.find((e) => e.type === 'turn');
    expect(turn.name).toMatch(/three-turn/);
    expect(turn.edgeIn).toBe('LFO');
    expect(turn.edgeOut).toBe('LBI'); // same foot, same curve, other edge
    expect(sim.facing).toBe(-1);
    expect(Math.sign(sim.yawRate)).toBe(Math.sign(yawBefore));
  });

  it('a mohawk changes foot and direction and costs less speed and balance', () => {
    const sim = new SkaterSim({ env: { bounds: { type: 'pond', radius: 5000 } } });
    cruise(sim, 4, { x: 0 });
    const ev = run(sim, 1, (inp, s, t) => {
      inp.crouch = 0.6;
      inp.mohawk = t < 0.1;
    });
    expect(ev.find((e) => e.type === 'turn').kind).toBe('mohawk');
    expect(sim.facing).toBe(-1);
    expect(sim.v).toBeGreaterThan(3.7);
  });

  it('backward strokes are weaker than forward strokes', () => {
    const gain = (backward) => {
      const sim = new SkaterSim({ env: { bounds: { type: 'pond', radius: 5000 } } });
      cruise(sim, 2, { x: 0, backward });
      run(sim, 5, (inp) => {
        inp.push = true;
        inp.crouch = 0.5;
      });
      return sim.v;
    };
    expect(gain(true)).toBeLessThan(gain(false));
    expect(gain(true)).toBeGreaterThan(3);
  });
});

describe('jumps', () => {
  function jump(sim, { load = 1, lean = 0, tuck = 0, crouchLand = 0.8, toe = false, backward = false, v = 5 } = {}) {
    cruise(sim, v, { x: -10, backward });
    const tLoad = 1.0;
    const hold = load * 0.5;
    return run(sim, 5, (inp, s, t) => {
      inp.steer = t < tLoad + hold + 0.02 ? lean : 0;
      inp.crouch = t < tLoad ? 0.5 : crouchLand;
      inp.jump = t >= tLoad && t < tLoad + hold;
      inp.push = toe && t >= tLoad + hold - 0.15 && t < tLoad + hold + 0.05;
      const tAir = t - (tLoad + hold);
      inp.tuck = tAir > 0 && tAir < tuck;
    });
  }
  const far = { bounds: { type: 'pond', radius: 5000 } };

  it('flight follows projectile motion', () => {
    const sim = new SkaterSim({ env: far });
    const ev = jump(sim, { load: 1 });
    const j = ev.find((e) => e.type === 'jump');
    expect(j.height).toBeCloseTo((j.vz0 * j.vz0) / (2 * G), 1);
    expect(j.airTime).toBeCloseTo((2 * j.vz0) / G, 1);
    expect(j.height).toBeGreaterThan(0.35);
    expect(j.height).toBeLessThan(0.7); // elite jumps are about 0.5 to 0.65 m
  });

  it('a small straight hop is a bunny hop and lands forward', () => {
    const sim = new SkaterSim({ env: far });
    const j = jump(sim, { load: 0.2 }).find((e) => e.type === 'jump');
    expect(j.name).toBe('Bunny hop');
    expect(j.landing).toBe('clean');
    expect(sim.facing).toBe(1);
  });

  it('a waltz jump takes off forward from a curve and lands backward', () => {
    const sim = new SkaterSim({ env: far });
    const j = jump(sim, { load: 0.6, lean: 0.6 }).find((e) => e.type === 'jump');
    expect(j.name).toBe('Waltz jump');
    expect(j.target).toBe(0.5);
    expect(j.landing).toBe('clean');
    expect(sim.facing).toBe(-1);
  });

  it('rotation comes from the take-off edge: no curve, little rotation', () => {
    const a = new SkaterSim({ env: far, landingAssist: false });
    const b = new SkaterSim({ env: far, landingAssist: false });
    const straight = jump(a, { load: 1, lean: 0 }).find((e) => e.type === 'jump');
    const curved = jump(b, { load: 1, lean: 0.6 }).find((e) => e.type === 'jump');
    expect(curved.L).toBeGreaterThan(straight.L * 1.8);
  });

  it('pulling in spins faster in the air and angular momentum stays fixed', () => {
    const sim = new SkaterSim({ env: far, landingAssist: false });
    cruise(sim, 5, { x: -10 });
    const samples = [];
    run(sim, 2.2, (inp, s, t) => {
      inp.steer = t < 1.52 ? 0.6 : 0;
      inp.crouch = 0.7;
      inp.jump = t >= 1 && t < 1.5;
      inp.tuck = t > 1.5;
      if (s.mode === 'air' && s.jump.omega > 0) samples.push([s.jump.omega, spinInertia(s.armExt), s.jump.L]);
    });
    expect(samples.length).toBeGreaterThan(20);
    const first = samples[0];
    const fastest = samples.reduce((a, b) => (b[0] > a[0] ? b : a));
    expect(fastest[0]).toBeGreaterThan(first[0] * 2.2);
    for (const [omega, I, L] of samples) expect(omega * I).toBeCloseTo(L, 6);
    // Elite triple-jump rotation is about 4.5 to 5.5 rev/s.
    expect(fastest[0] / TAU).toBeGreaterThan(4);
    expect(fastest[0] / TAU).toBeLessThan(6);
  });

  it('with the landing assist a full-power Axel family jump lands clean', () => {
    const sim = new SkaterSim({ env: far });
    const j = jump(sim, { load: 1, lean: 0.6, tuck: 9 }).find((e) => e.type === 'jump');
    expect(j.name).toBe('Double Axel');
    expect(j.landing).toBe('clean');
    expect(j.assisted).toBe(true);
    expect(sim.mode).toBe('skate');
  });

  it('a short tuck gives a single Axel', () => {
    const sim = new SkaterSim({ env: far });
    const j = jump(sim, { load: 0.85, lean: 0.6, tuck: 0.05 }).find((e) => e.type === 'jump');
    expect(j.name).toBe('Axel');
    expect(j.landing).toBe('clean');
  });

  it('without the assist, opening at the wrong time falls', () => {
    const sim = new SkaterSim({ env: far, landingAssist: false });
    const ev = jump(sim, { load: 1, lean: 0.6, tuck: 9 });
    const j = ev.find((e) => e.type === 'jump');
    expect(j.landing).toBe('fall');
    expect(ev.some((e) => e.type === 'fall' && e.cause === 'landing')).toBe(true);
  });

  it('landing on a stiff leg is harder on the body than a deep knee bend', () => {
    const soft = jump(new SkaterSim({ env: far }), { load: 1, lean: 0.6, tuck: 9, crouchLand: 1 }).find((e) => e.type === 'jump');
    const stiff = jump(new SkaterSim({ env: far }), { load: 1, lean: 0.6, tuck: 9, crouchLand: 0 }).find((e) => e.type === 'jump');
    expect(stiff.load).toBeGreaterThan(soft.load * 1.5);
    expect(stiff.landing).toBe('stiff');
    expect(soft.load).toBeGreaterThan(2);
    expect(stiff.load).toBeLessThan(12);
  });

  it('backward take-offs give the edge and toe jumps', () => {
    const names = new Set();
    for (const lean of [-0.6, 0.6]) {
      for (const toe of [false, true]) {
        const sim = new SkaterSim({ env: far });
        const j = jump(sim, { load: 1, lean, toe, backward: true, tuck: 0.12 }).find((e) => e.type === 'jump');
        names.add(j.name.replace(/^(Double|Triple|Half) /i, '').replace(/^./, (c) => c.toUpperCase()));
        expect(['clean', 'stiff']).toContain(j.landing);
        expect(landingTargets(false)).toContain(j.target);
      }
    }
    expect(names.size).toBeGreaterThanOrEqual(3);
  });
});

describe('spins', () => {
  const far = { bounds: { type: 'pond', radius: 5000 } };
  function spin(v, tuckFrom = 1, seconds = 22) {
    const sim = new SkaterSim({ env: far });
    cruise(sim, v, { x: 0 });
    const samples = [];
    let wasSpin = false;
    let exit = null;
    const ev = run(sim, seconds, (inp, s, t) => {
      inp.spin = t > 0.2 && t < 0.3;
      inp.tuck = t > tuckFrom;
      if (s.mode === 'spin' && s.spin.omega > 0) samples.push([s.spin.omega, s.spin.inertia, s.spin.L]);
      if (wasSpin && s.mode === 'skate' && !exit) exit = { v: s.v, facing: s.facing };
      wasSpin = s.mode === 'spin';
    });
    return { sim, ev, samples, exit, result: ev.find((e) => e.type === 'spin') };
  }

  it('pulling the arms in speeds the spin up: omega = L / I', () => {
    const { samples, result } = spin(3.2);
    // L leaks away slowly to friction, so compare within one step of that loss.
    for (const [omega, I, L] of samples) expect(Math.abs(omega * I - L)).toBeLessThan(0.05);
    const open = samples[20][0];
    const max = Math.max(...samples.map((s) => s[0]));
    expect(max).toBeGreaterThan(open * 2);
    expect(result.valid).toBe(true);
    expect(result.revs).toBeGreaterThan(8);
    expect(result.maxRps).toBeGreaterThan(2);
    expect(result.maxRps).toBeLessThan(5.8); // elite spins reach about 5 to 6 rev/s
  });

  it('entering too fast makes the spin travel', () => {
    const slow = spin(3).result;
    const fast = spin(7).result;
    expect(slow.travel).toBeLessThan(0.05);
    expect(fast.travel).toBeGreaterThan(0.5);
  });

  it('leaves the spin gliding backward', () => {
    const { sim, exit } = spin(3, 1, 24);
    expect(sim.mode).toBe('skate');
    expect(exit.facing).toBe(-1);
    expect(exit.v).toBeGreaterThan(0.5);
  });
});

describe('rink', () => {
  it('keeps the skater inside the boards', () => {
    const sim = new SkaterSim();
    sim.reset(0, 0, Math.PI / 2);
    run(sim, 30, (inp) => {
      inp.push = true;
      inp.crouch = 0.4;
    });
    const b = DEFAULT_ENV.bounds;
    expect(Math.abs(sim.x)).toBeLessThanOrEqual(b.halfL);
    expect(Math.abs(sim.z)).toBeLessThanOrEqual(b.halfW);
  });

  it('hitting the boards at speed is a fall', () => {
    const sim = new SkaterSim();
    sim.reset(20, 0, Math.PI / 2);
    sim.v = 8;
    const ev = run(sim, 3);
    expect(ev.some((e) => e.type === 'boards')).toBe(true);
    expect(ev.some((e) => e.type === 'fall' && e.cause === 'boards')).toBe(true);
  });

  it('gets up again after a fall', () => {
    const sim = new SkaterSim();
    sim.reset(20, 0, Math.PI / 2);
    sim.v = 8;
    const ev = run(sim, 9);
    expect(ev.some((e) => e.type === 'getup')).toBe(true);
    expect(sim.mode).toBe('skate');
  });
});
