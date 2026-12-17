/**
 * Camera work: a few ways to watch the skater, all smoothed so the view never snaps.
 */
import * as THREE from 'three';
import { wrapAngle, clamp } from '../sim/physics.js';

export const CAMERA_MODES = ['chase', 'side', 'front', 'orbit', 'top'];
export const CAMERA_NAMES = { chase: 'Follow', side: 'Side-on', front: 'Front', orbit: 'Orbit', top: 'Overhead' };

export class CameraRig {
  constructor(aspect = 16 / 9) {
    this.camera = new THREE.PerspectiveCamera(52, aspect, 0.15, 2600);
    this.mode = 'chase';
    this.heading = Math.PI / 2;
    this.pos = new THREE.Vector3(0, 3, -8);
    this.look = new THREE.Vector3(0, 1, 0);
    this._want = new THREE.Vector3();
    this._wantLook = new THREE.Vector3();
    this.orbit = 0;
    this.zoom = 1;
    this.baseFov = 52;
    this._first = true;
  }

  setAspect(aspect) {
    this.camera.aspect = aspect;
    // On a tall phone screen widen the view so the skater stays in frame.
    this.baseFov = aspect < 1 ? 68 : 52;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
  }

  next() {
    this.mode = CAMERA_MODES[(CAMERA_MODES.indexOf(this.mode) + 1) % CAMERA_MODES.length];
    return this.mode;
  }

  /** Jump straight to the wanted view on the next update. */
  snap() {
    this._first = true;
  }

  /**
   * @param {object} sim    the skater to watch
   * @param {number} dt
   * @param {object} bounds skating area, to keep the camera sensible near the boards
   * @param {number} [comY] height of the centre of mass
   */
  update(sim, dt, bounds, comY = 1) {
    const want = this._want;
    const look = this._wantLook;
    // The heading follows the direction of travel, but lazily, and not at all in spins.
    if (sim.v > 0.4 && sim.mode !== 'spin') {
      const err = wrapAngle(sim.dir - this.heading);
      this.heading = wrapAngle(this.heading + err * Math.min(1, dt * 2.2));
    }
    const hx = Math.sin(this.heading);
    const hz = Math.cos(this.heading);
    const y = sim.y || 0;
    const z = this.zoom;
    this.orbit += dt * 0.25;
    switch (this.mode) {
      case 'side': {
        // A broadcast position above the stands, with a long lens.
        const off = bounds.type === 'rink' ? -(bounds.halfW + 9.5) : -Math.max(14, Math.abs(sim.z) + 12);
        want.set(sim.x * 0.82, 7.8, bounds.type === 'rink' ? off : sim.z + off);
        look.set(sim.x, 1.0 + y * 0.7, sim.z);
        break;
      }
      case 'front':
        want.set(sim.x + hx * 4.6 * z, 1.5 + y * 0.5, sim.z + hz * 4.6 * z);
        look.set(sim.x, 0.95 + y * 0.8, sim.z);
        break;
      case 'orbit':
        want.set(sim.x + Math.sin(this.orbit) * 5.2 * z, 2.1 + y * 0.5, sim.z + Math.cos(this.orbit) * 5.2 * z);
        look.set(sim.x, 0.95 + y * 0.8, sim.z);
        break;
      case 'top':
        want.set(sim.x * 0.5, 30 * z, sim.z * 0.5 + 9);
        look.set(sim.x * 0.5, 0, sim.z * 0.5);
        break;
      default: {
        const back = (4.2 + Math.min(3, sim.v * 0.18)) * z;
        want.set(sim.x - hx * back, 1.95 + sim.v * 0.04 + y * 0.6, sim.z - hz * back);
        look.set(sim.x + hx * 1.6, 0.95 + y * 0.8 + (comY - 1) * 0.3, sim.z + hz * 1.6);
      }
    }
    if (bounds.type === 'rink' && this.mode !== 'side' && this.mode !== 'top') {
      want.x = clamp(want.x, -(bounds.halfL + 1.2), bounds.halfL + 1.2);
      want.z = clamp(want.z, -(bounds.halfW + 1.2), bounds.halfW + 1.2);
    }
    const k = this._first ? 1 : 1 - Math.exp(-dt * (this.mode === 'top' ? 2 : 4.5));
    const kl = this._first ? 1 : 1 - Math.exp(-dt * 9);
    this._first = false;
    this.pos.lerp(want, k);
    this.look.lerp(look, kl);
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
    this._lens(this.mode === 'side' ? 0.5 : 1);
  }

  _lens(k) {
    const fov = this.baseFov * k;
    if (Math.abs(fov - this.camera.fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }

  /** A slow sweep of the whole rink for menus. */
  flyby(t, target, bounds) {
    const R = bounds.type === 'rink' ? bounds.halfL + 4 : bounds.radius + 8;
    const Rz = bounds.type === 'rink' ? bounds.halfW + 9 : bounds.radius + 8;
    this._want.set(Math.sin(t * 0.07) * R, 9 + 2 * Math.sin(t * 0.11), Math.cos(t * 0.07) * Rz);
    this._wantLook.set(target.x * 0.6, 1, target.z * 0.6);
    const k = this._first ? 1 : 0.04;
    this._first = false;
    this.pos.lerp(this._want, k);
    this.look.lerp(this._wantLook, k * 2);
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
    this._lens(1);
  }
}
