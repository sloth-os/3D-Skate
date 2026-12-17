/**
 * Runs one attempt at a lesson: tracks its goals, gathers the numbers the result screen
 * shows, raises coaching tips, and works out the stars at the end.
 */
import { clamp } from '../sim/physics.js';
import { sweptAngle } from './autopilot.js';
import { ScoreSheet } from './scoring.js';

/* ------------------------------------------------------------ goals --- */

const goal = (text, update, extra = {}) => ({ text, progress: 0, done: false, update, ...extra });

export const goals = {
  /** Keep a condition true for a number of seconds (it drains slowly when broken). */
  hold(text, cond, seconds, extra) {
    let acc = 0;
    return goal(text, (ctx) => {
      acc = cond(ctx) ? acc + ctx.dt : Math.max(0, acc - ctx.dt * 0.5);
      return acc / seconds;
    }, extra);
  },
  /** Count matching events. */
  count(text, type, pred, n, extra) {
    let c = 0;
    return goal(text, (ctx) => {
      for (const e of ctx.events) if (e.type === type && (!pred || pred(e, ctx))) c++;
      return c / n;
    }, extra);
  },
  /** Reach a value. */
  reach(text, valueFn, target, extra) {
    let best = 0;
    return goal(text, (ctx) => {
      best = Math.max(best, valueFn(ctx));
      return best / target;
    }, extra);
  },
  /** Travel a distance while a condition holds; breaking it starts the distance again. */
  travel(text, cond, metres, extra = {}) {
    let d = 0;
    return goal(text, (ctx) => {
      if (cond(ctx)) {
        if (d === 0 && extra.onStart) extra.onStart(ctx);
        d += ctx.sim.v * ctx.dt;
      } else d = 0;
      if (d >= metres && extra.onEnd) extra.onEnd(ctx);
      return d / metres;
    }, extra);
  },
  /** Wait for one matching event. */
  event(text, type, pred, extra = {}) {
    return goal(text, (ctx) => {
      for (const e of ctx.events) {
        if (e.type !== type) continue;
        if (!pred || pred(e, ctx)) {
          if (extra.onDone) extra.onDone(e, ctx);
          return 1;
        }
        if (extra.onMiss) extra.onMiss(e, ctx);
      }
      return 0;
    }, extra);
  },
  /** Skate round a circle, inside a lane either side of the line. */
  lap(text, { cx, cz, r, ccw = true, band = 1.5, turns = 1, key = 'lap', minSpeed = 1 }, extra) {
    let angle = 0;
    let px = null;
    let pz = null;
    let errSum = 0;
    let errN = 0;
    let time = 0;
    return goal(text, (ctx) => {
      const s = ctx.sim;
      const dist = Math.hypot(s.x - cx, s.z - cz);
      const err = Math.abs(dist - r);
      if (px !== null && err <= band && s.v >= minSpeed && s.mode === 'skate') {
        // A left (counter-clockwise) turn sweeps the angle about the centre positively.
        const prog = sweptAngle(cx, cz, px, pz, s.x, s.z) * (ccw ? 1 : -1);
        if (prog > 0) {
          angle += prog;
          errSum += err * prog;
          errN += prog;
          time += ctx.dt;
        } else angle = Math.max(0, angle + prog * 2);
      }
      px = s.x;
      pz = s.z;
      const total = turns * 2 * Math.PI;
      ctx.m[key + 'Err'] = errN > 0 ? errSum / errN : 0;
      ctx.m[key + 'Time'] = time;
      ctx.m[key + 'Angle'] = angle;
      return angle / total;
    }, extra);
  },
  /** Cross a series of gate lines (x = gx) heading +x, each on the asked side of its cone. */
  gates(text, list, extra) {
    let i = 0;
    let prevX = null;
    return goal(text, (ctx) => {
      const s = ctx.sim;
      if (prevX !== null && i < list.length) {
        const g = list[i];
        if (prevX < g.x && s.x >= g.x) {
          const off = (s.z - g.z) * g.side;
          if (off > 0.25 && off < 4.5) {
            if (i === 0) ctx.m.gateT0 = ctx.t;
            i++;
            ctx.m.gateT1 = ctx.t;
            ctx.say('gate', { index: i, total: list.length });
          } else if (Math.abs(s.z - g.z) < 4.5) ctx.tip('Wrong side of that cone. Circle back and take it on the marked side.');
        }
      }
      prevX = s.x;
      ctx.m.gateIndex = i;
      return i / list.length;
    }, extra);
  },
  custom: goal,
};

/* ----------------------------------------------------------- runner --- */

const FALL_TIPS = {
  edge: 'The edge let go: you leaned further than this ice can hold. Ease the lean, or slow down first.',
  stop: 'Stiff legs in a hockey stop make the blades chatter. Sink into your knees before you turn the skates.',
  landing: 'A fall on landing nearly always starts with the rotation: land on a whole count, arms open, knee bending.',
  boards: 'Mind the boards. Look where you want to go and start the turn early.',
  balance: 'You ran out of balance. Soft knees give it back: stand a little lower.',
  spin: 'Too much speed into the spin. Slow to a jog before you hook the edge.',
};

export class LessonRunner {
  constructor(lesson, sim, opts = {}) {
    this.lesson = lesson;
    this.sim = sim;
    this.demo = !!opts.demo;
    this.goals = lesson.goals(goals);
    this.index = 0;
    this.done = false;
    this.failed = false;
    this.result = null;
    this.tips = []; // queue for the UI: { text, kind }
    this.notes = []; // feed items: { text, kind }
    this._tipTimes = new Map();
    this.sheet = new ScoreSheet();
    this.ctx = {
      sim,
      t: 0,
      dt: 0,
      events: [],
      input: null,
      m: { falls: 0, minBalance: 1, topSpeed: 0, strokes: 0 },
      sheet: this.sheet,
      lesson,
      tip: (text, key) => this.tip(text, key),
      say: (kind, data) => this.notes.push({ kind, ...data }),
    };
  }

  /** Place the skater at the lesson's start. */
  begin() {
    const st = this.lesson.start || {};
    const sim = this.sim;
    sim.reset(st.x ?? 0, st.z ?? 0, st.dir ?? Math.PI / 2);
    if (st.v) sim.v = st.v;
    if (st.facing) sim.facing = st.facing;
  }

  tip(text, key = text, cooldown = 9) {
    const last = this._tipTimes.get(key);
    if (last !== undefined && this.ctx.t - last < cooldown) return;
    this._tipTimes.set(key, this.ctx.t);
    this.tips.push({ text });
  }

  get current() {
    return this.goals[Math.min(this.index, this.goals.length - 1)];
  }

  get timeLeft() {
    return this.lesson.timeLimit ? Math.max(0, this.lesson.timeLimit - this.ctx.t) : null;
  }

  update(dt, events, input) {
    if (this.done) return;
    const ctx = this.ctx;
    const sim = this.sim;
    ctx.dt = dt;
    ctx.t += dt;
    ctx.events = events;
    ctx.input = input;
    const m = ctx.m;
    m.minBalance = Math.min(m.minBalance, sim.balance);
    m.topSpeed = Math.max(m.topSpeed, sim.v);

    for (const e of events) {
      if (e.type === 'fall') {
        m.falls++;
        this.tip(FALL_TIPS[e.cause] || FALL_TIPS.balance, 'fall-' + e.cause, 4);
      } else if (e.type === 'stroke') m.strokes++;
      const item = this.sheet.score(e);
      if (item) this.notes.push({ kind: 'score', ...item });
    }
    const speedItem = this.sheet.tick(sim);
    if (speedItem && this.lesson.program) this.notes.push({ kind: 'score', ...speedItem });

    if (this.lesson.tips) {
      for (const tp of this.lesson.tips) {
        if (tp.on) {
          for (const e of events) if (e.type === tp.on && tp.when(e, ctx)) this.tip(tp.text, tp.text, tp.cooldown ?? 10);
        } else if (tp.when(ctx)) this.tip(tp.text, tp.text, tp.cooldown ?? 14);
      }
    }

    // Goals run in order; ones marked `parallel` also progress while an earlier goal is open.
    for (let i = 0; i < this.goals.length; i++) {
      const g = this.goals[i];
      if (g.done) continue;
      if (i > this.index && !g.parallel) continue;
      g.progress = clamp(g.update(ctx), 0, 1);
      if (g.progress >= 1) {
        g.done = true;
        this.notes.push({ kind: 'goal', text: g.text });
      }
    }
    while (this.index < this.goals.length && this.goals[this.index].done) this.index++;

    const timeUp = this.lesson.timeLimit && ctx.t >= this.lesson.timeLimit;
    if (this.index >= this.goals.length || timeUp) this._finish();
  }

  _finish() {
    this.done = true;
    const ctx = this.ctx;
    const res = this.lesson.stars(ctx) || { stars: 1, lines: [] };
    const complete = this.lesson.program ? true : this.index >= this.goals.length;
    this.result = {
      complete,
      stars: complete ? clamp(Math.round(res.stars), 0, 3) : 0,
      lines: res.lines || [],
      time: ctx.t,
      falls: ctx.m.falls,
      score: this.lesson.program ? this.sheet.total : null,
      items: this.sheet.items,
      metrics: { ...ctx.m },
    };
  }
}
