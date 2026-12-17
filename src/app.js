/**
 * The game: screens, the lesson and free-skate sessions, and the frame loop that joins
 * the controls, the skating model, the picture, the sound and the on-screen panels.
 */
import { Stage } from './gfx/stage.js';
import { ENVIRONMENTS } from './gfx/world.js';
import { CAMERA_MODES, CAMERA_NAMES } from './gfx/camera.js';
import { Actor } from './actor.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { Pwa } from './pwa.js';
import { Hud } from './ui/hud.js';
import { Menus, lessonUnlocked } from './ui/menus.js';
import { LESSONS, LESSON_BY_ID } from './game/lessons.js';
import { LessonRunner } from './game/runner.js';
import { ScoreSheet } from './game/scoring.js';
import { Script } from './game/autopilot.js';
import { loadState, saveState, recordResult, freshState } from './storage.js';
import { DEFAULT_ENV } from './sim/skater.js';
import { DEG, TAU, toKmh, toMph, clamp } from './sim/physics.js';

const STEP = 1 / 120;
const FREE_KEYS = [['A / D', 'Lean'], ['W', 'Push'], ['Space', 'Jump'], ['R', 'Spin'], ['Q / E', 'Turns'], ['F', 'Stop'], ['V', 'Camera'], ['I', 'Ice lab']];

const envFor = (id) => {
  const e = ENVIRONMENTS[id] || ENVIRONMENTS.arena;
  return { ...DEFAULT_ENV, id: e.id, iceTempC: e.iceTempC, roughness: e.roughness, windX: e.windX, windZ: e.windZ, bounds: { ...e.bounds }, hollow: 'standard' };
};

export class App {
  /**
   * @param {object} o
   * @param {HTMLCanvasElement} o.canvas
   * @param {HTMLElement} o.hud
   * @param {HTMLElement} o.ui
   * @param {HTMLElement} [o.touch]
   * @param {boolean} [o.forceSoft]   always use the software renderer
   * @param {boolean} [o.register]    register the service worker
   * @param {Storage} [o.storage]
   */
  constructor(o) {
    this.storage = o.storage ?? globalThis.localStorage;
    this.state = loadState(this.storage);
    const s = this.state.settings;
    this.stage = new Stage(o.canvas, { forceSoft: o.forceSoft, quality: s.quality, world: 'arena' });
    this.canvas = this.stage.canvas;
    this.sound = new Sound();
    this.sound.enabled = s.sound;
    this.sound.volume = s.volume;
    this.hud = new Hud(o.hud);
    this.hud.units = s.units;
    this.menus = new Menus(o.ui, (a, arg) => this.act(a, arg), (k, v) => this.set(k, v));
    this.input = new Input((a) => this.act(a));
    this.touchRoot = o.touch || null;
    this.pwa = new Pwa((ev, data) => this._pwa(ev, data));
    this.register = !!o.register;
    this.version = '';

    this.view = { vectors: false, body: false, heat: false, trails: true, slowmo: false, camera: 'chase' };
    this.env = envFor('arena');
    this.mode = 'boot';
    this.paused = false;
    this.back = [];
    this.lesson = null;
    this.runner = null;
    this.script = null;
    this.sheet = null;
    this.tab = 'technique';
    this.time = 0;
    this.acc = 0;
    this.last = 0;
    this.endTimer = 0;
    this.cheer = 0;
    this.labOpen = false;
    this.player = null;
    this.coach = null;
    this.active = null;
    this._makeActors();
  }

  /* ------------------------------------------------------------ setup --- */

  _makeActors() {
    const s = this.state.settings;
    const opts = { env: this.env, mass: s.mass, height: s.height, rotationDir: s.rotationDir, landingAssist: s.landingAssist, edgeAssist: s.edgeAssist };
    this.player = new Actor(this.stage, this.stage.player, 'p', opts);
    this.coach = new Actor(this.stage, this.stage.coach, 'c', { env: this.env });
    this.player.sim.env = this.env;
    this.coach.sim.env = this.env;
  }

  start() {
    const w = globalThis.window;
    this.input.attach(w);
    w.addEventListener('keydown', (e) => {
      if (e.code === 'KeyI' && !e.repeat && !e.ctrlKey && !e.metaKey) this.act('lab');
      this.sound.unlock();
    });
    w.addEventListener('pointerdown', () => this.sound.unlock(), { passive: true });
    w.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && (this.mode === 'play' || this.mode === 'free') && !this.paused) this.act('pause');
      if (document.hidden) this.sound.silence();
    });
    const coarse = w.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in w;
    if (this.touchRoot && coarse) {
      this.input.mountTouch(this.touchRoot);
      this.touchRoot.dataset.ready = '1';
    }
    this.resize();
    this.pwa.init({ register: this.register });
    const want = new URLSearchParams(w.location.search).get('mode');
    if (want === 'free') this.startFree();
    else {
      this.showTitle();
      if (want === 'academy') this.act('academy');
    }
    const loop = (now) => {
      this.frame(now);
      this._raf = w.requestAnimationFrame(loop);
    };
    this._raf = w.requestAnimationFrame(loop);
  }

  resize() {
    const w = globalThis.window;
    this.stage.resize(w.innerWidth, w.innerHeight, w.devicePixelRatio || 1);
  }

  get info() {
    return {
      soft: this.stage.soft,
      reason: this.stage.reason,
      online: this.pwa.online,
      offlineReady: this.pwa.offlineReady,
      canInstall: this.pwa.canInstall,
      swSupported: this.pwa.supported,
      version: this.version,
    };
  }

  save() {
    saveState(this.state, this.storage);
  }

  fmtSpeed = (v) => (this.state.settings.units === 'imperial' ? `${toMph(v).toFixed(1)} mph` : `${toKmh(v).toFixed(1)} km/h`);

  _pwa(ev, data) {
    if (ev === 'update') this.menus.toast('A new version is ready.', { label: 'Reload', run: () => this.pwa.applyUpdate(data) });
    else if (ev === 'offline-ready') {
      this.version = data?.version || '';
      if (!this.state.offlineNoted) {
        // Say it once, the first time. After that the chip on the title screen is enough.
        this.menus.toast('Saved on this device: 3D Skate now works offline.');
        this.state.offlineNoted = true;
        this.save();
      }
      if (this.mode === 'title') this.showTitle();
    } else if (ev === 'installable' || ev === 'installed') {
      if (this.mode === 'title') this.showTitle();
    } else if (ev === 'offline') this.menus.toast('You are offline. The game keeps working.');
  }

  /* ---------------------------------------------------------- screens --- */

  /** The coach skates a program behind the menus. */
  _attract() {
    if (this.scene === 'attract') return;
    this.scene = 'attract';
    this.stage.setWorld('arena');
    this.env = envFor('arena');
    this._makeActors();
    this.stage.overlays.setProps([]);
    this.stage.overlays.hideAll();
    this.stage.player.root.visible = false;
    this.stage.coach.root.visible = true;
    this.stage.trails.clear();
    this.active = this.coach;
    this._attractRestart();
    this.hud.show(false);
    this._touch(false);
    this.input.enabled = false;
    this.paused = false;
    this.labOpen = false;
    this.sound.silence();
  }

  _attractRestart() {
    const prog = LESSON_BY_ID.program;
    this.coach.place(prog.start.x, prog.start.z, prog.start.dir);
    this.script = new Script(prog.demo());
    this.attractT = 0;
    this.stage.trails.clear();
  }

  showTitle() {
    this._attract();
    this.mode = 'title';
    this.back = [];
    this.menus.title(this.state, this.info);
  }

  _touch(on) {
    if (this.touchRoot) this.touchRoot.hidden = !(on && this.touchRoot.dataset.ready);
  }

  /** Open a page that has a Back button, remembering how to return. */
  _page(name, open) {
    const from = this.mode;
    const wasPaused = this.paused;
    this.back.push(() => {
      this.mode = from;
      if (from === 'title') this.showTitle();
      else if (from === 'academy') this.act('academy');
      else if (from === 'brief') this.menus.brief(this.lesson, this.state, this.tab);
      else if (from === 'result') this.menus.result(this.lesson, this.runner.result, this.state, this.fmtSpeed);
      else if (wasPaused) this.menus.pause({ lesson: this.session === 'lesson' ? this.lesson : null });
      else {
        this.menus.hide();
        this.paused = false;
      }
    });
    if ((from === 'play' || from === 'free') && !this.paused) this.paused = true;
    this.mode = name;
    open();
  }

  /* --------------------------------------------------------- sessions --- */

  _session(worldId, envOverride) {
    this.scene = 'session';
    this.stage.setWorld(worldId);
    this.env = envOverride || envFor(worldId);
    this._makeActors();
    this.stage.trails.clear();
    this.stage.overlays.hideAll();
    this.hud.clear();
    this.hud.show(true);
    this.menus.hide();
    this.paused = false;
    this.endTimer = 0;
    this.acc = 0;
    this.back = [];
    this.labOpen = false;
  }

  startLesson(lesson) {
    this.session = 'lesson';
    this.lesson = lesson;
    this._session('arena');
    this.runner = new LessonRunner(lesson, this.player.sim);
    this.runner.begin();
    this.player.settle();
    this.script = null;
    this.sheet = null;
    this.active = this.player;
    this.stage.player.root.visible = true;
    this.stage.coach.root.visible = false;
    this.stage.overlays.setProps(lesson.props || []);
    this.view.camera = lesson.camera || 'chase';
    this.stage.cameraRig.mode = this.view.camera;
    this.stage.cameraRig.snap();
    this.hud.setTitle(`${LESSONS.indexOf(lesson) + 1} · ${lesson.title}`);
    this.hud.setKeys(lesson.keys);
    this.hud.setCaption(lesson.tagline);
    this.captionT = 5;
    this.input.enabled = true;
    this._touch(true);
    this.mode = 'play';
  }

  startDemo(lesson) {
    this.session = 'lesson';
    this.lesson = lesson;
    this._session('arena');
    this.runner = new LessonRunner(lesson, this.coach.sim, { demo: true });
    this.runner.begin();
    this.coach.settle();
    this.script = new Script(lesson.demo());
    this.sheet = null;
    this.active = this.coach;
    this.stage.player.root.visible = false;
    this.stage.coach.root.visible = true;
    this.stage.overlays.setProps(lesson.props || []);
    this.view.camera = lesson.camera || 'chase';
    this.stage.cameraRig.mode = this.view.camera;
    this.stage.cameraRig.snap();
    this.hud.setTitle(`Coach · ${lesson.title}`);
    this.hud.setKeys([['Esc', 'Stop watching'], ['V', 'Camera'], ['L', 'Slow motion'], ['P', 'Forces'], ['B', 'Muscles']]);
    this.input.enabled = false;
    this._touch(false);
    this.mode = 'demo';
  }

  startFree() {
    this.session = 'free';
    this.lesson = null;
    const world = this.state.settings.world;
    this._session(world);
    this.runner = null;
    this.script = null;
    this.sheet = new ScoreSheet();
    this.active = this.player;
    const b = this.env.bounds;
    this.player.place(b.type === 'rink' ? -12 : 0, 0, Math.PI / 2);
    this.stage.player.root.visible = true;
    this.stage.coach.root.visible = false;
    this.stage.overlays.setProps([]);
    this.stage.cameraRig.mode = this.view.camera = 'chase';
    this.stage.cameraRig.snap();
    this.hud.setTitle(`Free skate · ${ENVIRONMENTS[world].name}`);
    this.hud.setKeys(FREE_KEYS);
    this.hud.setCaption('The ice is yours. Press I for the ice lab: change the rink, the ice and what you see.');
    this.captionT = 7;
    this.free = { challenges: this._challenges(), best: this.state.free.best || 0 };
    this.input.enabled = true;
    this._touch(true);
    this.mode = 'free';
  }

  /** Small goals that give free skating a direction. */
  _challenges() {
    const c = (text, test) => ({ text, progress: 0, done: false, test });
    return [
      c('Reach 25 km/h', (sim) => sim.v / 6.94),
      c('Hold an edge leaning 30° or more', (sim) => (sim.mode === 'skate' && !sim.slipping ? Math.abs(sim.lean) / (30 * DEG) : 0)),
      c('Land a clean jump', (sim, ev) => (ev.some((e) => e.type === 'jump' && e.landing === 'clean' && e.target >= 0.5) ? 1 : 0)),
      c('Spin for 6 turns', (sim, ev) => Math.max(sim.mode === 'spin' ? sim.spin.angle / TAU / 6 : 0, ev.some((e) => e.type === 'spin' && e.revs >= 6) ? 1 : 0)),
      c('Hockey stop from speed in under 4 m', (sim, ev) => (ev.some((e) => e.type === 'stop' && e.kind === 'hockey' && e.v0 >= 5 && e.distance < 4) ? 1 : 0)),
    ];
  }

  /* ----------------------------------------------------------- actions --- */

  act(a, arg) {
    const inSession = this.mode === 'play' || this.mode === 'free' || this.mode === 'demo';
    if (a !== 'pause' && a !== 'confirm') this.sound.click();
    switch (a) {
      case 'title':
        this.showTitle();
        break;
      case 'academy':
        this._attract();
        this.mode = 'academy';
        this.back = [];
        this.menus.academy(this.state);
        break;
      case 'lesson': {
        const lesson = LESSON_BY_ID[arg];
        if (!lesson || !lessonUnlocked(this.state, LESSONS.indexOf(lesson))) break;
        this._attract();
        this.lesson = lesson;
        this.tab = 'technique';
        this.mode = 'brief';
        this.back = [];
        this.menus.brief(lesson, this.state, this.tab);
        break;
      }
      case 'briefing':
        this._attract();
        this.mode = 'brief';
        this.menus.brief(this.lesson, this.state, this.tab);
        break;
      case 'tab':
        this.tab = arg;
        this.menus.brief(this.lesson, this.state, this.tab);
        break;
      case 'start':
        if (this.lesson) this.startLesson(this.lesson);
        break;
      case 'demo':
        if (this.lesson) this.startDemo(this.lesson);
        break;
      case 'free':
        this.startFree();
        break;
      case 'science':
        this._page('science', () => this.menus.science());
        break;
      case 'settings':
        this._page('settings', () => this.menus.settings(this.state, this.info));
        break;
      case 'help':
        if (this.mode === 'help') this.act('back');
        else this._page('help', () => this.menus.help());
        break;
      case 'back': {
        const fn = this.back.pop();
        if (fn) fn();
        else this.showTitle();
        break;
      }
      case 'pause':
        if (this.mode === 'demo') {
          this.act('briefing');
        } else if (this.mode === 'play' || this.mode === 'free') {
          if (this.labOpen) this.act('lab-close');
          else if (this.paused) this.act('resume');
          else {
            this.paused = true;
            this.sound.silence();
            this.menus.pause({ lesson: this.session === 'lesson' ? this.lesson : null });
          }
        } else if (this.back.length) this.act('back');
        break;
      case 'resume':
        this.paused = false;
        this.menus.hide();
        break;
      case 'lab':
        if (this.mode !== 'free' || this.paused) break;
        if (this.labOpen) this.act('lab-close');
        else {
          this.labOpen = true;
          this.menus.lab(this.env, this.view, this.state);
        }
        break;
      case 'lab-close':
        this.labOpen = false;
        this.menus.hide();
        break;
      case 'resurface':
        if (inSession) {
          this.stage.trails.clear();
          this.hud.feed('Fresh ice');
        }
        break;
      case 'camera':
        if (!inSession) break;
        this.view.camera = CAMERA_MODES[(CAMERA_MODES.indexOf(this.view.camera) + 1) % CAMERA_MODES.length];
        this.stage.cameraRig.mode = this.view.camera;
        this.hud.feed(`Camera: ${CAMERA_NAMES[this.view.camera]}`);
        if (this.labOpen) this.menus.lab(this.env, this.view, this.state);
        break;
      case 'heat':
      case 'vectors':
      case 'trails':
      case 'slowmo':
        if (!inSession) break;
        this.set(`view.${a}`, !this.view[a]);
        this.hud.feed({ heat: 'Muscles at work', vectors: 'Force arrows', trails: 'Blade tracings', slowmo: 'Slow motion' }[a] + (this.view[a] ? ' on' : ' off'));
        if (this.labOpen) this.menus.lab(this.env, this.view, this.state);
        break;
      case 'mute':
        this.set('sound', !this.state.settings.sound);
        this.menus.toast(this.state.settings.sound ? 'Sound on' : 'Sound off');
        break;
      case 'install':
        this.pwa.install().then((r) => {
          if (r === 'unavailable') this.menus.toast('Use your browser menu: "Install app" or "Add to Home Screen".');
          else if (this.mode === 'title') this.showTitle();
        });
        break;
      case 'reset':
        if (globalThis.confirm?.('Erase all stars, best results and settings on this device?')) {
          this.state = freshState();
          this.save();
          this.menus.toast('Progress erased.');
          this.showTitle();
        }
        break;
      case 'confirm':
        if (this.mode === 'title' || this.mode === 'brief' || this.mode === 'result') this.menus.root.querySelector('[autofocus]')?.click();
        break;
      default:
    }
  }

  /** A setting or view switch changed. */
  set(key, value) {
    const s = this.state.settings;
    if (key.startsWith('view.')) {
      const k = key.slice(5);
      this.view[k] = value;
      if (k === 'vectors') this.view.body = value || this.view.body;
      if (k === 'trails') {
        this.player.traces = value;
        this.stage.trails.mesh.visible = value;
      }
      return;
    }
    if (key.startsWith('env.')) {
      this.env[key.slice(4)] = value;
      this.menus.labReadout(this.env);
      return;
    }
    s[key] = value;
    if (key === 'units') this.hud.units = value;
    else if (key === 'quality') this.stage.setQuality(value);
    else if (key === 'sound') this.sound.setEnabled(value);
    else if (key === 'volume') this.sound.setVolume(value);
    else if (key === 'rotationDir') this.player.sim.rotationDir = value;
    else if (key === 'landingAssist') this.player.sim.landingAssist = value;
    else if (key === 'edgeAssist') this.player.sim.edgeAssist = value;
    else if (key === 'world' && this.mode === 'free') {
      this.save();
      this.startFree();
      this.labOpen = true;
      this.menus.lab(this.env, this.view, this.state);
      return;
    }
    this.save();
  }

  /* -------------------------------------------------------------- loop --- */

  frame(now) {
    const dtReal = clamp((now - (this.last || now)) / 1000, 0, 0.1);
    this.last = now;
    if (!this.paused && this.mode !== 'boot') {
      this.acc += dtReal * (this.view.slowmo && this.scene === 'session' ? 0.25 : 1);
      let n = 0;
      while (this.acc >= STEP && n < 14) {
        this.tick(STEP);
        this.acc -= STEP;
        n++;
      }
      if (n === 14) this.acc = 0;
    }
    this.present(dtReal);
    this.stage.render();
  }

  tick(dt) {
    this.time += dt;
    const actor = this.active;
    if (!actor) return;
    let events;
    if (this.scene === 'attract') {
      this.attractT += dt;
      this.script.step(actor.sim, actor.input, dt);
      events = actor.step(dt);
      if (this.script.done || this.attractT > 80 || events.some((e) => e.type === 'fall')) this._attractRestart();
      for (const e of events) if (e.type === 'jump' && e.landing === 'clean') this.stage.world.cheer(0.6);
    } else if (this.mode === 'play' || this.mode === 'result') {
      this.input.update(dt, actor.input);
      if (this.mode === 'result') for (const k in actor.input) actor.input[k] = typeof actor.input[k] === 'number' ? 0 : false;
      events = actor.step(dt);
      if (this.mode === 'play') {
        this.runner.update(dt, events, actor.input);
        this._drainRunner();
        if (this.runner.done && !this.endTimer) this.endTimer = 1.6;
      }
      this._events(events, true);
    } else if (this.mode === 'demo') {
      this.script.step(actor.sim, actor.input, dt);
      events = actor.step(dt);
      this.runner.update(dt, events, actor.input);
      this._drainRunner(true);
      this.hud.setCaption(this.script.caption);
      this._events(events, false);
      if ((this.runner.done || this.script.done) && !this.endTimer) this.endTimer = 2.2;
    } else if (this.mode === 'free') {
      this.input.update(dt, actor.input);
      events = actor.step(dt);
      for (const e of events) {
        const item = this.sheet.score(e);
        if (item && item.points) this.hud.feed(`${item.label} ${item.points > 0 ? '+' : ''}${item.points.toFixed(1)}`, item.points > 0 ? 'good' : 'bad');
      }
      this.sheet.tick(actor.sim);
      for (const c of this.free.challenges) {
        if (c.done) continue;
        c.progress = clamp(c.test(actor.sim, events), 0, 1);
        if (c.progress >= 1) {
          c.done = true;
          this.hud.feed(`Done: ${c.text}`, 'good');
          this.sound.goal();
        }
      }
      this._events(events, true);
    } else {
      // A page is open over a session: keep the world alive but the skater still.
      return;
    }
    this.stage.update(dt, this.time, this.env);
    if (this.captionT > 0 && (this.captionT -= dt) <= 0 && this.mode !== 'demo') this.hud.setCaption('');
    if (this.endTimer > 0 && (this.endTimer -= dt) <= 0) {
      this.endTimer = 0;
      if (this.mode === 'play') this._finish();
      else if (this.mode === 'demo') {
        this.act('briefing');
        this.menus.toast('Your turn: press Start lesson.');
      }
    }
  }

  _drainRunner(demo = false) {
    const r = this.runner;
    for (const n of r.notes.splice(0)) {
      if (n.kind === 'goal') {
        this.hud.feed(`Goal: ${n.text}`, 'good');
        if (!demo) this.sound.goal();
      } else if (n.kind === 'score') this.hud.feed(`${n.label} ${n.points > 0 ? '+' : ''}${n.points.toFixed(1)}`, n.points >= 0 ? 'good' : 'bad');
      else if (n.kind === 'gate') {
        this.hud.feed(`Cone ${n.index} of ${n.total}`, 'good');
        if (!demo) this.sound.good();
      }
    }
    for (const t of r.tips.splice(0)) if (!demo) this.hud.tip(t.text);
  }

  /** Pop-ups, sound and crowd for what just happened on the ice. */
  _events(events, mine) {
    for (const e of events) {
      this.sound.event(e);
      switch (e.type) {
        case 'jump': {
          const good = e.landing === 'clean';
          const how = good ? 'clean' : e.landing === 'fall' ? 'fall' : e.landing;
          this.hud.banner(`${e.name} · ${how} · ${e.height.toFixed(2)} m · ${e.revs.toFixed(2)} turns in ${e.airTime.toFixed(2)} s`, good ? 'good' : 'warn', 3.4);
          if (good && e.target >= 1) {
            this.cheer = 1;
            this.stage.world.cheer(Math.min(1, 0.4 + e.target * 0.3));
            this.sound.cheer(Math.min(1, 0.4 + e.target * 0.3));
          }
          break;
        }
        case 'spin':
          this.hud.banner(`Spin · ${e.revs.toFixed(1)} turns · top speed ${e.maxRps.toFixed(1)} rev/s${e.valid ? '' : ' · under 3 turns does not count'}`, e.valid ? 'good' : 'warn', 3.2);
          if (e.valid && e.revs >= 6) {
            this.stage.world.cheer(0.6);
            this.sound.cheer(0.5);
          }
          break;
        case 'turn':
          this.hud.feed(`${e.name}: now skating ${e.to}`);
          break;
        case 'stop':
          this.hud.feed(`${e.kind === 'hockey' ? 'Hockey stop' : 'Snowplow stop'} from ${this.fmtSpeed(e.v0)} in ${e.distance.toFixed(1)} m`);
          break;
        case 'fall':
          this.hud.banner(mine ? 'Down! Get up and go again.' : 'The coach fell.', 'bad', 2.4);
          break;
        case 'slip':
          this.hud.feed('The edge is skidding: too much lean for this ice', 'bad');
          break;
        case 'boards':
          if (e.speed > 1.5) this.hud.feed('Into the boards', 'bad');
          break;
        default:
      }
    }
  }

  _finish() {
    const result = this.runner.result;
    recordResult(this.state, this.lesson.id, result);
    this.save();
    this.mode = 'result';
    this.input.enabled = false;
    this._touch(false);
    this.sound.silence();
    if (result.stars > 0) {
      this.sound.stars(result.stars);
      this.stage.world.cheer(result.stars / 3);
      if (result.stars === 3) this.sound.cheer(1);
    } else this.sound.bad();
    this.menus.result(this.lesson, result, this.state, this.fmtSpeed);
  }

  present(dt) {
    const actor = this.active;
    if (!actor) return;
    const stage = this.stage;
    const session = this.scene === 'session';
    actor.present(session && this.view.heat);
    const ov = stage.overlays;
    ov.showVectors = session && this.view.vectors;
    ov.showBody = session && (this.view.body || this.view.vectors);
    ov.showPath = session;
    if (session) ov.update(actor.sim, actor.bio, actor.W, dt);
    const bounds = this.env.bounds;
    if (session) stage.cameraRig.update(actor.sim, dt, bounds, actor.bio.comHeight);
    else stage.cameraRig.flyby(this.time, actor.sim, bounds, this.mode !== 'title' && this.mode !== 'boot');
    this.cheer = Math.max(0, this.cheer - dt * 0.4);
    if (session && !this.paused) {
      this.sound.update(actor.sim, this.env.id === 'arena' ? 0.35 + this.cheer : 0);
      this.hud.update({
        sim: actor.sim,
        bio: actor.bio,
        muscles: actor.muscles,
        runner: this.runner,
        goals: this.mode === 'free' ? this.free.challenges : null,
        env: this.env,
        dt,
        trails: stage.trails,
        props: this.lesson?.props,
      });
      if (this.mode === 'free') this.hud.el.timer.textContent = `${this.sheet.total.toFixed(1)} points`;
    }
  }
}
