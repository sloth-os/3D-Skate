import { describe, it, expect } from 'vitest';
import { SkaterSim, makeInput } from '../src/sim/skater.js';
import { LESSONS } from '../src/game/lessons.js';
import { LessonRunner } from '../src/game/runner.js';
import { Script } from '../src/game/autopilot.js';

const DT = 1 / 120;

/** Let the coach skate a lesson, exactly as the game does. */
export function runDemo(lesson, maxSeconds = 120) {
  const sim = new SkaterSim({ env: lesson.env });
  const runner = new LessonRunner(lesson, sim, { demo: true });
  runner.begin();
  const script = new Script(lesson.demo());
  const input = makeInput();
  const log = [];
  for (let t = 0; t < maxSeconds && !runner.done; t += DT) {
    script.step(sim, input, DT);
    sim.step(DT, input);
    const ev = sim.drainEvents();
    log.push(...ev);
    runner.update(DT, ev, input);
  }
  return { sim, runner, script, log };
}

describe('lessons', () => {
  it('there are fourteen, each with a full briefing', () => {
    expect(LESSONS.length).toBe(14);
    for (const l of LESSONS) {
      for (const tab of ['technique', 'physics', 'body', 'footwork']) {
        expect(l.brief[tab].length, `${l.id} ${tab}`).toBeGreaterThan(0);
      }
      expect(l.keys.length).toBeGreaterThan(0);
      expect(new Set(LESSONS.map((x) => x.id)).size).toBe(14);
    }
  });

  for (const lesson of LESSONS) {
    it(`the coach can complete "${lesson.title}" and earn stars`, () => {
      const { runner, log } = runDemo(lesson);
      const info = `goals ${runner.goals.map((g) => g.progress.toFixed(2)).join(',')} t=${runner.ctx.t.toFixed(1)} ev=${log.map((e) => e.type + (e.name ? ':' + e.name : '') + (e.landing ? ':' + e.landing : '')).filter((s) => !s.startsWith('stroke')).join(' ')}`;
      expect(runner.done, info).toBe(true);
      expect(runner.result.complete, info).toBe(true);
      expect(runner.result.stars, info + ' ' + runner.result.lines.join(' | ')).toBeGreaterThanOrEqual(2);
      expect(runner.result.falls, info).toBe(0);
    });
  }
});
