// @vitest-environment jsdom
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { LESSONS, LESSON_BY_ID } from '../src/game/lessons.js';
import { Script } from '../src/game/autopilot.js';

/**
 * Drives the whole game in a simulated page: menus, a coach demonstration, a lesson
 * played to its result, free skating and the ice lab. The software renderer draws a
 * few real frames; the rest are skipped to keep the test quick.
 */
let app;
let frames = 0;
let now = 0;
let renders = true;

const ui = () => document.getElementById('ui');
const hud = () => document.getElementById('hud');
const run = (seconds) => {
  // 10 pictures a second: the game still takes its 120 physics steps a second
  const n = Math.max(1, Math.round(seconds * 10));
  for (let i = 0; i < n; i++) {
    now += 100;
    app.frame(now);
  }
};
const key = (type, code) => window.dispatchEvent(new window.KeyboardEvent(type, { code, key: code, bubbles: true }));
const tap = (code) => { key('keydown', code); key('keyup', code); };

beforeAll(async () => {
  const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
  document.body.innerHTML = /<body[^>]*>([\s\S]*)<\/body>/.exec(html)[1].replace(/<script[\s\S]*?<\/script>/g, '');
  window.matchMedia ||= () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  globalThis.ImageData = class {
    constructor(data, width, height) { Object.assign(this, { data, width, height }); }
  };
  const ctx = new Proxy({}, {
    get: (t, p) => (p === 'putImageData' ? () => { frames++; } : p === 'measureText' ? () => ({ width: 10 }) : p in t ? t[p] : () => {}),
    set: (t, p, v) => { t[p] = v; return true; },
  });
  window.HTMLCanvasElement.prototype.getContext = (kind) => (kind === '2d' ? ctx : null);
  window.localStorage.clear();
  const { App } = await import('../src/app.js');
  app = new App({ canvas: document.getElementById('view'), hud: hud(), ui: ui(), touch: document.getElementById('touch'), register: false });
  app.start();
  window.cancelAnimationFrame(app._raf); // the test drives the frames itself
  const render = app.stage.render.bind(app.stage);
  app.stage.render = () => { if (renders) render(); };
});

describe('the game, end to end', () => {
  it('falls back to the software renderer when WebGL is missing and draws the title', () => {
    expect(app.stage.soft).toBe(true);
    run(0.5);
    expect(frames).toBeGreaterThanOrEqual(4);
    expect(app.mode).toBe('title');
    expect(ui().textContent).toMatch(/3D\sSkate/);
    expect(hud().hidden).toBe(true);
    renders = false;
  });

  it('Enter presses one button, not two', () => {
    // On a focused button the browser itself turns Enter into a click, so the game must
    // leave that key alone. Otherwise the title would open the briefing and start the lesson.
    const start = ui().querySelector('[autofocus]');
    expect(start.dataset.act).toBe('lesson');
    start.dispatchEvent(new window.KeyboardEvent('keydown', { code: 'Enter', key: 'Enter', bubbles: true }));
    expect(app.mode).toBe('title');
    // With nothing focused, Enter chooses the highlighted button.
    tap('Enter');
    expect(app.mode).toBe('brief');
    ui().querySelector('[data-act="title"], [data-act="academy"]').click();
    app.act('title');
    expect(app.mode).toBe('title');
  });

  it('lists 14 lessons with only the first open', () => {
    ui().querySelector('[data-act="academy"]').click();
    expect(app.mode).toBe('academy');
    expect(ui().querySelectorAll('.card').length).toBe(14);
    expect(ui().querySelectorAll('.card.locked').length).toBe(13);
    ui().querySelectorAll('.card')[3].click(); // locked: nothing happens
    expect(app.mode).toBe('academy');
  });

  it('shows a briefing with technique, physics, body, footwork and controls', () => {
    ui().querySelector('.card').click();
    expect(app.mode).toBe('brief');
    expect(ui().querySelector('h2').textContent).toBe(LESSONS[0].title);
    for (const tab of ['physics', 'body', 'footwork', 'controls', 'technique']) {
      ui().querySelector(`[data-act="tab"][data-arg="${tab}"]`).click();
      expect(ui().querySelector('.tab.on').dataset.arg).toBe(tab);
      expect(ui().querySelector('.tab-body').textContent.length).toBeGreaterThan(60);
    }
  });

  it('the coach demonstrates the lesson, then hands back', () => {
    ui().querySelector('[data-act="demo"]').click();
    expect(app.mode).toBe('demo');
    expect(hud().hidden).toBe(false);
    run(3);
    expect(hud().querySelector('.caption').textContent.length).toBeGreaterThan(5);
    run(60);
    expect(app.mode).toBe('brief');
  });

  it('a lesson reacts to the keyboard, pauses and resumes', () => {
    ui().querySelector('[data-act="start"]').click();
    expect(app.mode).toBe('play');
    run(0.2);
    expect(hud().querySelectorAll('.goals li').length).toBeGreaterThan(1);
    // one key, two depths: the ready stance first, then a deep bend
    key('keydown', 'KeyS');
    run(1.4);
    expect(app.player.sim.knee).toBeGreaterThan(0.5);
    expect(app.player.sim.knee).toBeLessThan(0.86);
    run(0.4);
    expect(hud().querySelectorAll('.goals li.done').length).toBe(1);
    run(2);
    expect(app.player.sim.knee).toBeGreaterThan(0.9);
    key('keyup', 'KeyS');
    run(1);
    expect(app.player.sim.knee).toBeLessThan(0.4);
    key('keydown', 'KeyW');
    run(4);
    key('keyup', 'KeyW');
    expect(app.player.sim.v).toBeGreaterThan(2);
    expect(parseFloat(hud().querySelector('.physics .big b').textContent)).toBeGreaterThan(7);
    tap('Escape');
    expect(app.paused).toBe(true);
    const x = app.player.sim.x;
    run(1);
    expect(app.player.sim.x).toBe(x);
    ui().querySelector('[data-act="help"]').click();
    expect(ui().className).toContain('screen-help');
    ui().querySelector('[data-act="back"]').click();
    expect(ui().className).toContain('screen-pause');
    tap('Escape');
    expect(app.paused).toBe(false);
    for (const k of ['KeyV', 'KeyB', 'KeyP', 'KeyT', 'KeyL']) tap(k);
    run(0.5);
    expect(app.view.heat && app.view.vectors && app.view.slowmo).toBe(true);
    expect(app.view.trails).toBe(false);
    for (const k of ['KeyB', 'KeyP', 'KeyT', 'KeyL']) tap(k);
  });

  it('finishing a lesson gives stars, saves them and opens the next lesson', () => {
    const lesson = LESSON_BY_ID.stance;
    app.act('lesson', lesson.id);
    app.act('start');
    const script = new Script(lesson.demo());
    const real = app.input.update.bind(app.input);
    app.input.update = (dt, out) => script.step(app.player.sim, out, dt);
    for (let i = 0; i < 10 * 120 && app.mode === 'play'; i++) run(0.1);
    app.input.update = real;
    expect(app.mode).toBe('result');
    expect(app.runner.result.stars).toBeGreaterThanOrEqual(1);
    expect(ui().querySelectorAll('.big-stars .star.on').length).toBe(app.runner.result.stars);
    expect(JSON.parse(window.localStorage.getItem('3d-skate:v1')).stars.stance).toBe(app.runner.result.stars);
    app.act('academy');
    expect(ui().querySelectorAll('.card.locked').length).toBe(12);
  });

  it('free skating: jump, ice lab, other rinks, ice settings', () => {
    app.act('title');
    ui().querySelector('[data-act="free"]').click();
    expect(app.mode).toBe('free');
    key('keydown', 'KeyW');
    run(5);
    key('keyup', 'KeyW');
    key('keydown', 'Space');
    run(0.5);
    key('keyup', 'Space');
    run(2);
    expect(hud().querySelector('.feed').textContent).toMatch(/jump|Bunny|Waltz|hop/i);
    tap('KeyI');
    expect(ui().querySelector('.lab')).toBeTruthy();
    const rink = ui().querySelector('select[data-set="world"]');
    rink.value = 'lake';
    rink.dispatchEvent(new window.Event('change', { bubbles: true }));
    run(0.3);
    expect(app.stage.world.env.id).toBe('lake');
    expect(app.env.bounds.type).toBe('pond');
    expect(app.env.iceTempC).toBe(-9);
    const temp = ui().querySelector('input[data-set="env.iceTempC"]');
    temp.value = '-1';
    temp.dispatchEvent(new window.Event('input', { bubbles: true }));
    expect(app.env.iceTempC).toBe(-1);
    expect(app.player.sim.env).toBe(app.env);
    tap('KeyI');
    expect(ui().querySelector('.lab')).toBeFalsy();
    rink.value = 'arena';
    app.set('world', 'arena');
  });

  it('science page answers its sliders; settings change the game', () => {
    app.act('title');
    ui().querySelector('[data-act="science"]').click();
    expect(ui().querySelectorAll('.sci').length).toBe(6);
    const before = ui().querySelector('.sci .result').textContent;
    const slider = ui().querySelector('.sci input[type="range"]');
    slider.value = slider.max;
    slider.dispatchEvent(new window.Event('input', { bubbles: true }));
    expect(ui().querySelector('.sci .result').textContent).not.toBe(before);
    ui().querySelector('[data-act="back"]').click();
    expect(app.mode).toBe('title');
    ui().querySelector('[data-act="settings"]').click();
    const units = ui().querySelector('select[data-set="units"]');
    units.value = 'imperial';
    units.dispatchEvent(new window.Event('change', { bubbles: true }));
    expect(app.fmtSpeed(10)).toBe('22.4 mph');
    expect(JSON.parse(window.localStorage.getItem('3d-skate:v1')).settings.units).toBe('imperial');
  });

  it('opens straight into free skating from the home-screen shortcut', async () => {
    window.history.replaceState(null, '', '?mode=free');
    const { App } = await import('../src/app.js');
    const second = new App({ canvas: document.createElement('canvas'), hud: document.createElement('div'), ui: document.createElement('div'), register: false });
    second.start();
    window.cancelAnimationFrame(second._raf);
    expect(second.mode).toBe('free');
    window.history.replaceState(null, '', '.');
  });
});
