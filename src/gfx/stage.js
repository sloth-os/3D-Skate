/**
 * Stage: everything that is drawn. It owns the renderer (WebGL when the browser has it,
 * the built-in software renderer when it does not), the scene, the current rink, the
 * skater figures, tracings, spray, snow, overlays and the camera.
 */
import * as THREE from 'three';
import { SoftRenderer } from './soft.js';
import { buildWorld, ENVIRONMENTS } from './world.js';
import { SkaterRig } from './rig.js';
import { Trails } from './trails.js';
import { Spray, Snowfall } from './particles.js';
import { CameraRig } from './camera.js';
import { Overlays } from './overlays.js';

export const QUALITY = {
  low: { ratio: 1, soft: 300 },
  medium: { ratio: 1.5, soft: 420 },
  high: { ratio: 2, soft: 560 },
};

/** Can this browser give us a WebGL 2 context? */
export function webglAvailable() {
  try {
    if (typeof document === 'undefined') return false;
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

export class Stage {
  /**
   * @param {HTMLCanvasElement|null} canvas  null renders into memory (tools and tests)
   * @param {{forceSoft?: boolean, quality?: string, world?: string}} opts
   */
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.soft = true;
    this.reason = '';
    if (!opts.forceSoft && canvas) {
      if (webglAvailable()) {
        try {
          this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, stencil: true, powerPreference: 'high-performance' });
          this.soft = false;
        } catch (err) {
          this.reason = String(err?.message || err);
          // A canvas that was asked for WebGL can no longer draw in 2D: swap in a fresh one.
          const fresh = canvas.cloneNode(false);
          canvas.replaceWith(fresh);
          canvas = this.canvas = fresh;
        }
      } else this.reason = 'This browser did not provide WebGL';
    }
    if (this.soft) this.renderer = new SoftRenderer(canvas);
    this.quality = QUALITY[opts.quality] ? opts.quality : 'medium';
    this.softWidth = QUALITY[this.quality].soft;
    this._slow = 0;
    this._fast = 0;
    this.cssW = 1280;
    this.cssH = 720;
    this.dpr = 1;

    this.scene = new THREE.Scene();
    this.cameraRig = new CameraRig();
    this.trails = new Trails(this.soft ? 2600 : 6000);
    this.spray = new Spray(this.soft ? 220 : 500);
    this.overlays = new Overlays();
    this.player = new SkaterRig({ palette: 'player' });
    this.coach = new SkaterRig({ palette: 'coach' });
    this.coach.root.visible = false;
    this.scene.add(this.trails.mesh, this.spray.points, this.overlays.group, this.player.root, this.coach.root);
    this.snow = null;
    this.world = null;
    this.worldId = '';
    this.setWorld(opts.world || 'arena');
  }

  get camera() {
    return this.cameraRig.camera;
  }

  /** Swap the rink. Returns the environment description (ice temperature, bounds...). */
  setWorld(id) {
    if (!ENVIRONMENTS[id]) id = 'arena';
    if (this.worldId === id) return this.world.env;
    if (this.world) {
      this.scene.remove(this.world.group);
      this.world.dispose();
    }
    if (this.snow) {
      this.scene.remove(this.snow.points);
      this.snow.points.geometry.dispose();
      this.snow.points.material.dispose();
      this.snow = null;
    }
    const world = buildWorld(id, { soft: this.soft });
    this.world = world;
    this.worldId = id;
    this.scene.add(world.group);
    this.scene.background = world.background;
    this.scene.fog = world.fog;
    this.scene.userData.sky = world.sky || null;
    if (world.snowfall) {
      this.snow = new Snowfall(this.soft ? 260 : 800, world.snowfall);
      this.scene.add(this.snow.points);
    }
    this.player.setLight(world.light);
    this.coach.setLight(world.light);
    if (this.soft) {
      this.renderer.light.copy(world.light).normalize();
      this.renderer.ambient = world.ambient;
      this.renderer.background.copy(world.background);
      if (world.tint) this.renderer.tint.copy(world.tint);
      else this.renderer.tint.set(1, 1, 1);
    }
    this.trails.clear();
    this.cameraRig.snap();
    return world.env;
  }

  setQuality(q) {
    if (!QUALITY[q]) return;
    this.quality = q;
    this.softWidth = QUALITY[q].soft;
    this.resize(this.cssW, this.cssH, this.dpr);
  }

  resize(w, h, dpr = 1) {
    this.cssW = Math.max(1, w);
    this.cssH = Math.max(1, h);
    this.dpr = dpr;
    this.cameraRig.setAspect(this.cssW / this.cssH);
    if (this.soft) {
      const sw = Math.min(this.softWidth, Math.max(160, this.cssW));
      this.renderer.setSize(sw, (sw * this.cssH) / this.cssW);
    } else {
      this.renderer.setPixelRatio(Math.min(dpr, QUALITY[this.quality].ratio));
      this.renderer.setSize(this.cssW, this.cssH, false);
    }
  }

  /** Advance scenery, particles and weather. */
  update(dt, t, env) {
    this.world.update(dt, t);
    this.spray.update(dt);
    if (this.snow) this.snow.update(dt, t, this.camera, env?.windX || 0, env?.windZ || 0);
  }

  render() {
    if (this.world.overhead) this.world.overhead.visible = this.camera.position.y < 17;
    this.renderer.render(this.scene, this.camera);
    if (this.soft && this.canvas) this._adapt();
  }

  /** The software renderer trades sharpness for frame rate on slow machines. */
  _adapt() {
    const ms = this.renderer.info.ms;
    if (ms > 30) this._slow++;
    else this._slow = Math.max(0, this._slow - 1);
    if (ms < 11) this._fast++;
    else this._fast = 0;
    const top = QUALITY[this.quality].soft;
    if (this._slow > 12 && this.softWidth > 220) {
      this.softWidth = Math.max(220, Math.round(this.softWidth * 0.85));
      this._slow = 0;
      this.resize(this.cssW, this.cssH, this.dpr);
    } else if (this._fast > 90 && this.softWidth < top) {
      this.softWidth = Math.min(top, Math.round(this.softWidth * 1.12));
      this._fast = 0;
      this.resize(this.cssW, this.cssH, this.dpr);
    }
  }

  dispose() {
    this.world?.dispose();
    this.player.dispose();
    this.coach.dispose();
    this.renderer.dispose?.();
  }
}
