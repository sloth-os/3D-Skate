/**
 * Controls: keyboard, touch and gamepad all fill the same input the skating model reads.
 * Lean and knee bend ramp smoothly, the way weight shifts on the ice.
 */
import { makeInput } from './sim/skater.js';
import { approach, clamp } from './sim/physics.js';

/** Knee bend (0..1) of the ready stance, and how long the key is held before sinking deeper. */
export const READY_BEND = 0.66;
export const DEEP_AFTER = 1.5;

/** Held keys that map straight onto the skater. */
const HOLD = {
  KeyW: 'push', ArrowUp: 'push',
  KeyS: 'crouch', ArrowDown: 'crouch',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  Space: 'jump',
  ShiftLeft: 'tuck', ShiftRight: 'tuck',
  KeyR: 'spin', KeyQ: 'three', KeyE: 'mohawk',
  KeyF: 'hockey', KeyX: 'plow',
  KeyZ: 'footL', KeyC: 'footR',
};

/** Keys that fire once. */
const TAP = {
  KeyV: 'camera', KeyB: 'heat', KeyP: 'vectors', KeyT: 'trails', KeyL: 'slowmo', KeyM: 'mute',
  KeyH: 'help', KeyN: 'resurface', Escape: 'pause', Enter: 'confirm',
};

export const TOUCH_BUTTONS = [
  { id: 'push', label: 'Push', big: true },
  { id: 'jump', label: 'Jump', big: true },
  { id: 'crouch', label: 'Bend' },
  { id: 'tuck', label: 'Tuck' },
  { id: 'spin', label: 'Spin' },
  { id: 'three', label: '3-turn' },
  { id: 'mohawk', label: 'Mohawk' },
  { id: 'hockey', label: 'Stop' },
  { id: 'plow', label: 'Plow' },
  { id: 'footL', label: 'L foot' },
  { id: 'footR', label: 'R foot' },
];

export class Input {
  /** @param {(action: string) => void} onAction  one-shot actions (camera, pause...) */
  constructor(onAction = () => {}) {
    this.onAction = onAction;
    this.held = new Set();
    this.touch = new Set();
    this.touchSteer = 0;
    this.pad = { steer: 0, held: new Set(), last: new Set() };
    this.state = makeInput();
    this.steer = 0;
    this.crouch = 0;
    this.crouchT = 0;
    this.enabled = true;
    this.used = { keyboard: false, touch: false, gamepad: false };
    this._onKeyDown = (e) => this._key(e, true);
    this._onKeyUp = (e) => this._key(e, false);
    this._onBlur = () => {
      this.held.clear();
      this.touch.clear();
      this.touchSteer = 0;
    };
  }

  attach(target = window) {
    target.addEventListener('keydown', this._onKeyDown);
    target.addEventListener('keyup', this._onKeyUp);
    target.addEventListener('blur', this._onBlur);
  }

  _key(e, down) {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const hold = HOLD[e.code];
    if (hold) {
      if (this.enabled) e.preventDefault();
      if (down) this.held.add(hold);
      else this.held.delete(hold);
      this.used.keyboard = true;
      return;
    }
    const tap = TAP[e.code];
    if (tap && down && !e.repeat) {
      // A focused button or link answers Enter by itself. Acting here as well would press
      // two buttons with one key: the one on this screen and the one on the next.
      if (e.code === 'Enter' && t && (t.tagName === 'BUTTON' || t.tagName === 'A')) return;
      e.preventDefault();
      this.onAction(tap);
    }
  }

  /** Build the on-screen controls inside `root` and wire them up. */
  mountTouch(root) {
    root.innerHTML = `
      <div class="pad" data-pad aria-label="Lean left or right"><div class="pad-knob" data-knob></div><span>lean</span></div>
      <div class="tbtns">${TOUCH_BUTTONS.map((b) => `<button type="button" class="tbtn${b.big ? ' big' : ''}" data-hold="${b.id}">${b.label}</button>`).join('')}</div>`;
    const pad = root.querySelector('[data-pad]');
    const knob = root.querySelector('[data-knob]');
    const setSteer = (e) => {
      const r = pad.getBoundingClientRect();
      const k = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1);
      this.touchSteer = -k; // dragging left leans left (+1)
      knob.style.transform = `translateX(${k * (r.width / 2 - 26)}px)`;
    };
    pad.addEventListener('pointerdown', (e) => {
      pad.setPointerCapture(e.pointerId);
      this.used.touch = true;
      setSteer(e);
      e.preventDefault();
    });
    pad.addEventListener('pointermove', (e) => {
      if (pad.hasPointerCapture(e.pointerId)) setSteer(e);
    });
    const release = () => {
      this.touchSteer = 0;
      knob.style.transform = '';
    };
    pad.addEventListener('pointerup', release);
    pad.addEventListener('pointercancel', release);
    for (const btn of root.querySelectorAll('[data-hold]')) {
      const id = btn.dataset.hold;
      const on = (e) => {
        this.touch.add(id);
        this.used.touch = true;
        btn.classList.add('on');
        btn.setPointerCapture?.(e.pointerId);
        e.preventDefault();
      };
      const off = () => {
        this.touch.delete(id);
        btn.classList.remove('on');
      };
      btn.addEventListener('pointerdown', on);
      btn.addEventListener('pointerup', off);
      btn.addEventListener('pointercancel', off);
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }

  _gamepad() {
    const pad = this.pad;
    pad.steer = 0;
    pad.last = pad.held;
    pad.held = new Set();
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp || !gp.connected) continue;
      const x = gp.axes[0] || 0;
      if (Math.abs(x) > 0.15) pad.steer = -x;
      const b = (i) => !!gp.buttons[i]?.pressed;
      const trig = (i) => gp.buttons[i]?.value || 0;
      if (b(0)) pad.held.add('push');
      if (b(1)) pad.held.add('jump');
      if (b(2)) pad.held.add('tuck');
      if (b(3)) pad.held.add('spin');
      if (b(4)) pad.held.add('three');
      if (b(5)) pad.held.add('mohawk');
      if (trig(6) > 0.3 || (gp.axes[1] || 0) > 0.5) pad.held.add('crouch');
      if (trig(7) > 0.3) pad.held.add('hockey');
      if (b(14)) pad.held.add('footL');
      if (b(15)) pad.held.add('footR');
      if (b(13)) pad.held.add('plow');
      if (b(9)) pad.held.add('start');
      if (b(8)) pad.held.add('select');
      if (pad.held.size) this.used.gamepad = true;
      break;
    }
    if (pad.held.has('start') && !pad.last.has('start')) this.onAction('pause');
    if (pad.held.has('select') && !pad.last.has('select')) this.onAction('camera');
  }

  has(name) {
    return this.held.has(name) || this.touch.has(name) || this.pad.held.has(name);
  }

  /** Any control pressed right now (used to wake the audio and skip intros). */
  get any() {
    return this.held.size > 0 || this.touch.size > 0 || this.pad.held.size > 0;
  }

  /** Fill `out` (a makeInput object) for this frame. */
  update(dt, out = this.state) {
    this._gamepad();
    if (!this.enabled) {
      for (const k in out) out[k] = typeof out[k] === 'number' ? 0 : false;
      this.steer = 0;
      this.crouch = 0;
      return out;
    }
    let target = (this.has('left') ? 1 : 0) - (this.has('right') ? 1 : 0);
    const analog = Math.abs(this.touchSteer) > 0.02 ? this.touchSteer : this.pad.steer;
    if (analog) target = clamp(target + analog, -1, 1);
    // Leaning in takes a moment; coming back up is a little quicker.
    // Keys are on or off, so the lean is eased in. Coming back to upright, and above all
    // rolling over to the other edge, is quicker than leaning in: it keeps a slalom snappy.
    const reversing = target !== 0 && this.steer * target < 0;
    this.steer = approach(this.steer, target, (reversing ? 8 : target === 0 ? 5 : 3.4) * dt);
    // One key, two depths: holding the key bends the knees to the ready stance, and keeping
    // it held sinks into a deep bend. A trigger or stick gives the depth directly.
    if (this.has('crouch')) {
      this.crouchT += dt;
      const deep = this.crouchT > DEEP_AFTER;
      this.crouch = approach(this.crouch, deep ? 1 : READY_BEND, (deep ? 0.9 : 3.2) * dt);
    } else {
      this.crouchT = 0;
      this.crouch = approach(this.crouch, 0, 4 * dt);
    }
    out.steer = this.steer;
    out.crouch = this.crouch;
    out.push = this.has('push');
    out.jump = this.has('jump');
    out.tuck = this.has('tuck');
    out.spin = this.has('spin');
    out.three = this.has('three');
    out.mohawk = this.has('mohawk');
    out.hockey = this.has('hockey');
    out.plow = this.has('plow');
    out.footL = this.has('footL');
    out.footR = this.has('footR');
    return out;
  }
}
