/**
 * Actor: one skater on the ice. It joins the physics (SkaterSim), the body (PoseSolver),
 * the measurements (biomech) and the picture (SkaterRig, tracings, spray).
 */
import { SkaterSim, makeInput } from './sim/skater.js';
import { PoseSolver } from './sim/pose.js';
import { analyse, muscleActivity } from './sim/biomech.js';
import { EDGE_COLORS } from './gfx/trails.js';

export class Actor {
  /**
   * @param {import('./gfx/stage.js').Stage} stage
   * @param {import('./gfx/rig.js').SkaterRig} rig
   * @param {string} key   name for this skater's tracings
   * @param {object} opts  SkaterSim options
   */
  constructor(stage, rig, key, opts = {}) {
    this.stage = stage;
    this.rig = rig;
    this.key = key;
    this.sim = new SkaterSim(opts);
    this.solver = new PoseSolver(this.sim.height);
    this.input = makeInput();
    this.W = {};
    this.bio = null;
    this.muscles = null;
    this.traces = true;
    this.place(0, 0, Math.PI / 2);
  }

  /** Put the skater somewhere, standing still. */
  place(x, z, dir, extra = {}) {
    this.sim.reset(x, z, dir);
    if (extra.v) this.sim.v = extra.v;
    if (extra.facing) this.sim.facing = extra.facing;
    this.settle();
  }

  /** Bring the body and the tracings in line with the sim after it was moved. */
  settle() {
    this.solver.snap();
    this.solver.update(this.sim, 1 / 120);
    this.stage.trails.lift(this.key + 'L');
    this.stage.trails.lift(this.key + 'R');
    this.measure();
  }

  /** One physics step with the current input. Returns the events it caused. */
  step(dt) {
    const sim = this.sim;
    sim.step(dt, this.input);
    this.solver.update(sim, dt);
    const events = sim.drainEvents();
    if (events.length) this._effects(events);
    this._trace();
    return events;
  }

  measure() {
    this.solver.worldJoints(this.W);
    this.bio = analyse(this.sim, this.W, this.solver.grounded);
    this.muscles = muscleActivity(this.sim);
    return this.bio;
  }

  /** Update the figure for this frame. */
  present(heat = false) {
    this.measure();
    this.rig.update(this.solver, heat ? this.muscles : null);
  }

  _trace() {
    const sim = this.sim;
    const trails = this.stage.trails;
    const g = this.solver.grounded;
    if (!this.traces || sim.mode === 'fall' || sim.mode === 'air') {
      trails.lift(this.key + 'L');
      trails.lift(this.key + 'R');
      return;
    }
    const e = sim.edges();
    const scraping = sim.stop.hockey > 0.25 || sim.stop.plow > 0.25 || sim.slipping;
    const W = this.solver.worldJoints(this._tw || (this._tw = {}));
    for (const side of ['L', 'R']) {
      const key = this.key + side;
      if (!g[side] || e[side] === 'air') {
        trails.lift(key);
        continue;
      }
      const heel = W['heel' + side];
      const toe = W['toe' + side];
      // The blade touches near its middle; in a spin just behind the toe pick.
      const k = sim.mode === 'spin' ? 0.8 : 0.5;
      const x = heel[0] + (toe[0] - heel[0]) * k;
      const z = heel[2] + (toe[2] - heel[2]) * k;
      const color = scraping ? EDGE_COLORS.scrape : EDGE_COLORS[e[side]] || EDGE_COLORS.flat;
      trails.add(key, x, z, color, scraping ? 0.16 : 0.035);
    }
    // Snow thrown up while the blades scrape sideways.
    if (scraping && sim.v > 0.8 && sim.mode === 'skate') {
      this._sprayT = (this._sprayT || 0) + 1;
      if (this._sprayT % 3 === 0) {
        const s = sim.stop.hockey > 0.25 ? sim.stop.side : 0;
        this.stage.spray.burst(sim.x + sim.fx * 0.25, 0.03, sim.z + sim.fz * 0.25, sim.fx + sim.fz * s * 0.3, sim.fz - sim.fx * s * 0.3, 1 + sim.v * 0.45, sim.stop.hockey > 0.25 ? 5 : 2, 0.55);
      }
    }
  }

  _effects(events) {
    const sim = this.sim;
    const spray = this.stage.spray;
    for (const ev of events) {
      if (ev.type === 'stroke') spray.burst(sim.x - sim.fx * 0.3, 0.02, sim.z - sim.fz * 0.3, -sim.fx, -sim.fz, 1.4, 5, 1.1);
      else if (ev.type === 'takeoff') spray.burst(sim.x, 0.02, sim.z, -sim.fx, -sim.fz, 2, ev.toe ? 14 : 8, 1.4);
      else if (ev.type === 'jump') spray.burst(sim.x, 0.02, sim.z, sim.fx, sim.fz, 2.6, 22, 2.2);
      else if (ev.type === 'fall') spray.burst(sim.x, 0.05, sim.z, sim.fx, sim.fz, 2.2, 30, 3.1);
      else if (ev.type === 'boards') spray.burst(sim.x, 0.3, sim.z, -sim.fx, -sim.fz, 1.5, 10, 2);
    }
  }
}
