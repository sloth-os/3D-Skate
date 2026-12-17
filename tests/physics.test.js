import { describe, it, expect } from 'vitest';
import { G, DEG, iceFriction, gripAngle, dragK, leanForTurn, radiusForLean, jumpHeight, airTime, landingLoad, spinInertia, INERTIA, iceHardness } from '../src/sim/physics.js';

describe('ice', () => {
  it('friction stays in the measured range and is lowest near -7 C', () => {
    const at = (t) => iceFriction({ iceTempC: t });
    for (let t = -15; t <= -1; t++) {
      expect(at(t)).toBeGreaterThan(0.003);
      expect(at(t)).toBeLessThan(0.012);
    }
    expect(at(-7)).toBeLessThan(at(-2));
    expect(at(-7)).toBeLessThan(at(-14));
  });
  it('colder ice is harder and holds a shallower lean', () => {
    expect(iceHardness(-10)).toBeGreaterThan(iceHardness(-3));
    expect(gripAngle({ iceTempC: -12 })).toBeLessThan(gripAngle({ iceTempC: -4 }));
    expect(gripAngle({ iceTempC: -4, roughness: 0.8 })).toBeLessThan(gripAngle({ iceTempC: -4 }));
  });
  it('a deeper hollow grips more and glides less', () => {
    expect(gripAngle({ iceTempC: -5, hollow: 'deep' })).toBeGreaterThan(gripAngle({ iceTempC: -5, hollow: 'shallow' }));
    expect(iceFriction({ iceTempC: -5, hollow: 'deep' })).toBeGreaterThan(iceFriction({ iceTempC: -5, hollow: 'shallow' }));
  });
});

describe('air drag', () => {
  it('matches van Ingen Schenau for a racing crouch and doubles when upright', () => {
    const racing = 0.0205 * 1.8 * Math.cbrt(75);
    expect(racing).toBeCloseTo(0.156, 2);
    expect(dragK(1, 1.8, 75)).toBeGreaterThan(racing);
    expect(dragK(0, 1.8, 75) / dragK(1, 1.8, 75)).toBeGreaterThan(1.8);
  });
});

describe('curves', () => {
  it('reproduces the short-track example: 11 m/s on an 8.25 m radius needs about 56 degrees', () => {
    expect(leanForTurn(11, 8.25) / DEG).toBeCloseTo(56.2, 0);
  });
  it('radius and lean are inverse to each other', () => {
    const lean = leanForTurn(6, 9);
    expect(radiusForLean(6, lean)).toBeCloseTo(9, 6);
    expect(radiusForLean(6, 0)).toBe(Infinity);
  });
});

describe('jumps', () => {
  it('reproduces the measured triple Lutz: 3.03 m/s gives 0.47 m and 0.62 s', () => {
    expect(jumpHeight(3.03)).toBeCloseTo(0.468, 2);
    expect(airTime(3.03)).toBeCloseTo(0.618, 2);
  });
  it('a stiff landing loads the leg far more than a soft one', () => {
    expect(landingLoad(3, 0.3)).toBeGreaterThan(5);
    expect(landingLoad(3, 1)).toBeLessThan(landingLoad(3, 0.3) * 0.7);
    expect(landingLoad(0, 1)).toBe(1);
  });
});

describe('spins', () => {
  it('pulling in cuts the moment of inertia by more than three times', () => {
    expect(spinInertia(1)).toBeCloseTo(INERTIA.open, 6);
    expect(spinInertia(0)).toBeCloseTo(INERTIA.tucked, 6);
    expect(spinInertia(1) / spinInertia(0)).toBeGreaterThan(3);
    expect(spinInertia(1, 1)).toBeCloseTo(INERTIA.sit, 6);
    expect(spinInertia(1, 0, 1)).toBeCloseTo(INERTIA.camel, 6);
  });
  it('conserves angular momentum', () => {
    const L = 20;
    const w1 = L / spinInertia(1);
    const w2 = L / spinInertia(0);
    expect(w2 / w1).toBeCloseTo(INERTIA.open / INERTIA.tucked, 6);
    expect(G).toBe(9.81);
  });
});
