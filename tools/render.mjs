// Draw the real game scene without a GPU and save it as a PNG.
//
//   node tools/render.mjs --world arena --lesson waltz --t 4.2 --cam chase --out /tmp/shot.png
//
// Options: --world arena|lake|aurora, --lesson <id> (the coach skates it), --t seconds,
// --cam chase|side|front|orbit|top, --w/--h pixels, --vectors, --body, --heat, --zoom n
import fs from 'node:fs';
import { png } from './png.mjs';
import { Stage } from '../src/gfx/stage.js';
import { Actor } from '../src/actor.js';
import { LESSON_BY_ID } from '../src/game/lessons.js';
import { LessonRunner } from '../src/game/runner.js';
import { Script } from '../src/game/autopilot.js';

export function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const k = argv[i].slice(2);
    const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
    out[k] = v;
  }
  return out;
}

/** Run the coach through `lesson` for `t` seconds on `stage` and leave the scene posed. */
export function pose(stage, lessonId, t, opts = {}) {
  const lesson = LESSON_BY_ID[lessonId];
  const actor = new Actor(stage, stage.player, 'p', { env: stage.world.env });
  const runner = new LessonRunner(lesson, actor.sim, { demo: true });
  runner.begin();
  actor.settle();
  stage.overlays.setProps(lesson.props || []);
  const script = new Script(lesson.demo());
  const dt = 1 / 120;
  stage.cameraRig.mode = opts.cam || 'chase';
  stage.cameraRig.zoom = Number(opts.zoom || 1);
  stage.cameraRig.snap();
  let time = 0;
  for (; time < t && !runner.done; time += dt) {
    script.step(actor.sim, actor.input, dt);
    const ev = actor.step(dt);
    runner.update(dt, ev, actor.input);
    stage.update(dt, time, actor.sim.env);
    if (Math.round(time / dt) % 2 === 0) {
      actor.measure();
      stage.overlays.showVectors = !!opts.vectors;
      stage.overlays.showBody = !!opts.body;
      stage.overlays.update(actor.sim, actor.bio, actor.W, dt * 2);
      stage.cameraRig.update(actor.sim, dt * 2, actor.sim.env.bounds, actor.bio.comHeight);
    }
  }
  actor.present(!!opts.heat);
  return { actor, runner, time };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const a = parseArgs(process.argv.slice(2));
  const W = Number(a.w || 640);
  const H = Number(a.h || 360);
  const stage = new Stage(null, { forceSoft: true, world: a.world || 'arena' });
  stage.renderer.setSize(W, H);
  stage.cameraRig.setAspect(W / H);
  const { actor, time } = pose(stage, a.lesson || 'stroking', Number(a.t || 3), a);
  const t0 = performance.now();
  stage.render();
  const ms = performance.now() - t0;
  const out = a.out || '/tmp/shot.png';
  fs.writeFileSync(out, png(W, H, stage.renderer.color));
  const s = actor.sim;
  console.log(`${out}: t=${time.toFixed(2)}s mode=${s.mode} v=${s.v.toFixed(1)} lean=${((s.lean * 180) / Math.PI).toFixed(0)}deg ${stage.renderer.info.triangles} triangles, ${ms.toFixed(0)} ms`);
}
