/**
 * Ice spray (shaved ice thrown up by stops, pushes and landings) and falling snow.
 */
import * as THREE from 'three';

export class Spray {
  constructor(capacity = 500) {
    this.n = capacity;
    this.pos = new Float32Array(capacity * 3).fill(-999);
    this.vel = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    const geo = new THREE.BufferGeometry();
    this.attr = new THREE.BufferAttribute(this.pos, 3);
    this.attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.attr);
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.055, sizeAttenuation: true, transparent: true, opacity: 0.9, depthWrite: false }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    this.points.name = 'ice-spray';
    this.next = 0;
    this._seed = 99;
  }

  _r() {
    this._seed = (this._seed * 1664525 + 1013904223) >>> 0;
    return this._seed / 4294967296;
  }

  /**
   * Throw `count` crystals from (x, y, z), mostly along (dx, dz).
   * @param {number} speed  m/s
   */
  burst(x, y, z, dx, dz, speed, count, spread = 0.6) {
    for (let k = 0; k < count; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.n;
      const a = (this._r() - 0.5) * 2 * spread;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const sp = speed * (0.35 + 0.65 * this._r());
      this.pos[i * 3] = x + (this._r() - 0.5) * 0.15;
      this.pos[i * 3 + 1] = y + this._r() * 0.05;
      this.pos[i * 3 + 2] = z + (this._r() - 0.5) * 0.15;
      this.vel[i * 3] = (dx * c - dz * s) * sp;
      this.vel[i * 3 + 1] = 0.6 + this._r() * 1.8 * Math.min(1, speed / 3);
      this.vel[i * 3 + 2] = (dx * s + dz * c) * sp;
      this.life[i] = 0.5 + this._r() * 0.6;
    }
  }

  update(dt) {
    let any = false;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      any = true;
      this.life[i] -= dt;
      const j = i * 3;
      this.vel[j + 1] -= 9.81 * dt;
      this.vel[j] *= 1 - 1.5 * dt;
      this.vel[j + 2] *= 1 - 1.5 * dt;
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += this.vel[j + 2] * dt;
      if (this.pos[j + 1] < 0.01) {
        this.pos[j + 1] = 0.01;
        this.vel[j] = this.vel[j + 2] = 0;
        this.vel[j + 1] = 0;
      }
      if (this.life[i] <= 0) this.pos[j + 1] = -999;
    }
    if (any || this._wasAny) this.attr.needsUpdate = true;
    this._wasAny = any;
  }
}

/** Snow drifting down around the camera. `amount` 0..1 sets how many flakes show. */
export class Snowfall {
  constructor(count = 700, amount = 0.3) {
    this.n = count;
    this.box = 44;
    this.pos = new Float32Array(count * 3);
    this.seed = new Float32Array(count);
    let s = 4242;
    const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < count; i++) {
      this.pos[i * 3] = (r() - 0.5) * this.box;
      this.pos[i * 3 + 1] = r() * 18;
      this.pos[i * 3 + 2] = (r() - 0.5) * this.box;
      this.seed[i] = r() * 6.28;
    }
    const geo = new THREE.BufferGeometry();
    this.attr = new THREE.BufferAttribute(this.pos, 3);
    this.attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.attr);
    geo.setDrawRange(0, Math.round(count * amount));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.07, sizeAttenuation: true, transparent: true, opacity: 0.85, depthWrite: false }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    this.points.name = 'snow';
  }

  update(dt, t, camera, windX = 0, windZ = 0) {
    const half = this.box / 2;
    const cx = camera.position.x;
    const cz = camera.position.z;
    for (let i = 0; i < this.n; i++) {
      const j = i * 3;
      this.pos[j] += (windX * 0.8 + Math.sin(t * 0.8 + this.seed[i]) * 0.25) * dt;
      this.pos[j + 1] -= (0.9 + (this.seed[i] % 1) * 0.5) * dt;
      this.pos[j + 2] += (windZ * 0.8 + Math.cos(t * 0.7 + this.seed[i]) * 0.25) * dt;
      if (this.pos[j + 1] < 0) this.pos[j + 1] += 18;
      // keep the cloud of flakes centred on the camera
      if (this.pos[j] < cx - half) this.pos[j] += this.box;
      else if (this.pos[j] > cx + half) this.pos[j] -= this.box;
      if (this.pos[j + 2] < cz - half) this.pos[j + 2] += this.box;
      else if (this.pos[j + 2] > cz + half) this.pos[j + 2] -= this.box;
    }
    this.attr.needsUpdate = true;
  }
}
