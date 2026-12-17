/**
 * Blade tracings: the marks the skates leave on the ice.
 *
 * Skaters and coaches read tracings to judge edges and turns, so the game draws them
 * for every blade on the ice, coloured by edge: blue for an outside edge, orange for an
 * inside edge, white for a flat or a scrape. The ribbons live in one ring buffer.
 */
import * as THREE from 'three';

export const EDGE_COLORS = {
  O: new THREE.Color(0x2fb8ff),
  I: new THREE.Color(0xff9a2e),
  flat: new THREE.Color(0xf2f8ff),
  scrape: new THREE.Color(0xffffff),
};

export class Trails {
  constructor(capacity = 5000) {
    this.capacity = capacity;
    this.positions = new Float32Array(capacity * 4 * 3);
    this.colors = new Float32Array(capacity * 4 * 3);
    const index = new Uint32Array(capacity * 6);
    for (let i = 0; i < capacity; i++) {
      const v = i * 4;
      index.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
    }
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.positions, 3);
    this.colAttr = new THREE.BufferAttribute(this.colors, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.colAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('color', this.colAttr);
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    this.mesh = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    );
    this.mesh.name = 'tracings';
    this.mesh.frustumCulled = false;
    this.mesh.userData.decal = true;
    this.mesh.renderOrder = 3;
    this.head = 0;
    this.count = 0;
    this.length = 0; // metres of tracing drawn since the last resurfacing
    this.tracks = new Map();
    this.y = 0.007;
  }

  /**
   * Extend the tracing called `key` to (x, z).
   * @param {THREE.Color} color
   * @param {number} width  metres
   */
  add(key, x, z, color, width = 0.03) {
    let tr = this.tracks.get(key);
    if (!tr) {
      tr = { on: false, x: 0, z: 0, lx: 0, lz: 0, rx: 0, rz: 0 };
      this.tracks.set(key, tr);
    }
    if (!tr.on) {
      tr.on = true;
      tr.fresh = true;
      tr.x = x;
      tr.z = z;
      return;
    }
    const dx = x - tr.x;
    const dz = z - tr.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.035) return;
    if (d > 3) {
      // A jump in position (reset or teleport): start a new line.
      tr.x = x;
      tr.z = z;
      tr.fresh = true;
      return;
    }
    const nx = (-dz / d) * (width / 2);
    const nz = (dx / d) * (width / 2);
    const lx = x + nx, lz = z + nz, rx = x - nx, rz = z - nz;
    if (tr.fresh) {
      tr.lx = tr.x + nx;
      tr.lz = tr.z + nz;
      tr.rx = tr.x - nx;
      tr.rz = tr.z - nz;
      tr.fresh = false;
    }
    const i = this.head * 12;
    const p = this.positions;
    const c = this.colors;
    const y = this.y;
    p[i] = tr.lx; p[i + 1] = y; p[i + 2] = tr.lz;
    p[i + 3] = tr.rx; p[i + 4] = y; p[i + 5] = tr.rz;
    p[i + 6] = rx; p[i + 7] = y; p[i + 8] = rz;
    p[i + 9] = lx; p[i + 10] = y; p[i + 11] = lz;
    for (let k = 0; k < 4; k++) {
      c[i + k * 3] = color.r;
      c[i + k * 3 + 1] = color.g;
      c[i + k * 3 + 2] = color.b;
    }
    this._dirty(this.head);
    this.head = (this.head + 1) % this.capacity;
    this.count = Math.min(this.capacity, this.count + 1);
    this.length += d;
    tr.x = x; tr.z = z; tr.lx = lx; tr.lz = lz; tr.rx = rx; tr.rz = rz;
  }

  _dirty(quad) {
    for (const a of [this.posAttr, this.colAttr]) {
      if (a.addUpdateRange) a.addUpdateRange(quad * 12, 12);
      a.needsUpdate = true;
    }
  }

  /** Lift the blade: the next point starts a new line. */
  lift(key) {
    const tr = this.tracks.get(key);
    if (tr) tr.on = false;
  }

  /** Resurface the ice. */
  clear() {
    this.positions.fill(0);
    this.head = 0;
    this.count = 0;
    this.length = 0;
    for (const tr of this.tracks.values()) tr.on = false;
    for (const a of [this.posAttr, this.colAttr]) {
      if (a.clearUpdateRanges) a.clearUpdateRanges();
      a.needsUpdate = true;
    }
  }

  /** Recent points of the tracings as [x, z, edge colour index] for the mini map. */
  forEachQuad(fn) {
    const p = this.positions;
    const c = this.colors;
    const n = this.count;
    const start = (this.head - n + this.capacity) % this.capacity;
    for (let k = 0; k < n; k++) {
      const i = ((start + k) % this.capacity) * 12;
      fn((p[i] + p[i + 3]) / 2, (p[i + 2] + p[i + 5]) / 2, (p[i + 6] + p[i + 9]) / 2, (p[i + 8] + p[i + 11]) / 2, c[i], c[i + 1], c[i + 2]);
    }
  }
}
