/**
 * Teaching overlays drawn in the 3D scene: force arrows, the centre of mass and its
 * balance point, the base of support, the path the current edge will carve, the arc of
 * the last jump, and the props that mark out a lesson (circles, cones, zones).
 */
import * as THREE from 'three';
import { G } from '../sim/physics.js';
import { GeoBuilder } from './world.js';

export const VECTOR_COLORS = {
  velocity: 0x4ade80,
  gravity: 0xe5e7eb,
  ground: 0x38bdf8,
  centripetal: 0xf472b6,
  push: 0xfacc15,
  resist: 0xf87171,
};

const UP = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();
const _q = new THREE.Quaternion();

class Arrow {
  constructor(color) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false });
    this.shaft = new THREE.Mesh(Arrow.shaftGeo(), mat);
    this.head = new THREE.Mesh(Arrow.headGeo(), mat);
    this.group = new THREE.Group();
    this.group.add(this.shaft, this.head);
    this.shaft.renderOrder = this.head.renderOrder = 8;
    this.shaft.frustumCulled = this.head.frustumCulled = false;
    this.group.visible = false;
  }
  static shaftGeo() {
    return (Arrow._s ||= new THREE.CylinderGeometry(1, 1, 1, 6).translate(0, 0.5, 0));
  }
  static headGeo() {
    return (Arrow._h ||= new THREE.ConeGeometry(1, 1, 8).translate(0, 0.5, 0));
  }
  /** Draw from `from` along (dx, dy, dz) metres. Hidden when shorter than 4 cm. */
  set(from, dx, dy, dz) {
    const len = Math.hypot(dx, dy, dz);
    if (!(len > 0.04)) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;
    _dir.set(dx / len, dy / len, dz / len);
    _q.setFromUnitVectors(UP, _dir);
    const headLen = Math.min(0.16, len * 0.4);
    this.group.position.copy(from);
    this.group.quaternion.copy(_q);
    this.shaft.scale.set(0.018, len - headLen, 0.018);
    this.head.position.set(0, len - headLen, 0);
    this.head.scale.set(0.05, headLen, 0.05);
  }
}

export class Overlays {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'overlays';
    this.showVectors = false;
    this.showBody = false;
    this.showPath = true;

    this.arrows = {};
    for (const k in VECTOR_COLORS) {
      this.arrows[k] = new Arrow(VECTOR_COLORS[k]);
      this.group.add(this.arrows[k].group);
    }

    // centre of mass: a ball, a plumb line to the ice, the point where the load lands
    const flat = (color, opacity = 0.9) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
    this.com = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8), flat(0xfde047));
    this.com.renderOrder = 9;
    this.plumb = this._line(2, 0xfde047, 0.8);
    this.balance = new THREE.Mesh(new THREE.RingGeometry(0.05, 0.085, 20).rotateX(-Math.PI / 2), flat(0xfde047));
    this.balance.renderOrder = 9;
    this.support = this._line(4, 0x38bdf8, 0.95);
    this.bodyGroup = new THREE.Group();
    this.bodyGroup.add(this.com, this.plumb, this.balance, this.support);
    this.group.add(this.bodyGroup);

    // the curve the current lean will carve
    this.pathN = 28;
    this.path = this._line(this.pathN, 0xffffff, 0.55, true);
    this.group.add(this.path);

    // arc of the last jump
    this.arcMax = 90;
    this.arc = this._line(this.arcMax, 0xfde047, 0.95, true);
    this.arc.visible = false;
    this.arcN = 0;
    this.arcTtl = 0;
    this.group.add(this.arc);

    this.props = new THREE.Group();
    this.props.name = 'lesson-props';
    this.group.add(this.props);
  }

  _line(n, color, opacity, strip = false) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false });
    const line = strip ? new THREE.Line(geo, mat) : new THREE.LineSegments(geo, mat);
    line.frustumCulled = false;
    line.renderOrder = 8;
    return line;
  }

  /**
   * @param {object} sim
   * @param {object} bio   result of biomech.analyse
   * @param {object} W     world joints as arrays
   * @param {number} dt
   */
  update(sim, bio, W, dt) {
    const m = sim.mass;
    const com = bio.com;
    const comV = _v1.set(com[0], com[1], com[2]);
    const fx = sim.fx;
    const fz = sim.fz;
    const lx = fz; // travel-left
    const lz = -fx;
    const A = this.arrows;
    const on = this.showVectors;
    const SCALE = 0.9; // metres of arrow for one body weight
    for (const k in A) if (!on) A[k].group.visible = false;
    if (on) {
      A.velocity.set(comV, fx * sim.v * 0.22, sim.mode === 'air' ? sim.vy * 0.22 : 0, fz * sim.v * 0.22);
      A.gravity.set(comV, 0, -SCALE, 0);
      const grounded = sim.mode === 'skate' || sim.mode === 'spin';
      // Ground reaction: from the blades through the centre of mass, along the lean line.
      const foot = _v2.set(0, 0, 0);
      let nFeet = 0;
      for (const b of bio.blades) {
        foot.x += (b[0][0] + b[1][0]) / 2;
        foot.z += (b[0][2] + b[1][2]) / 2;
        nFeet++;
      }
      if (grounded && nFeet) {
        foot.multiplyScalar(1 / nFeet);
        foot.y = 0.02;
        const aLat = sim.mode === 'skate' ? sim.v * sim.yawRate : 0;
        const fN = sim.forces.normal / (m * G);
        A.ground.set(foot, (lx * aLat) / G * SCALE, fN * SCALE, (lz * aLat) / G * SCALE);
        A.centripetal.set(comV, (lx * aLat) / G * SCALE, 0, (lz * aLat) / G * SCALE);
        const f = sim.forces;
        const push = (f.push / (m * G)) * SCALE * 2.2;
        A.push.set(foot, fx * push, 0, fz * push);
        const res = ((f.friction + f.drag + f.stop) / (m * G)) * SCALE * 1.4;
        A.resist.set(foot, -fx * res, 0, -fz * res);
      } else {
        A.ground.group.visible = false;
        A.centripetal.group.visible = false;
        A.push.group.visible = false;
        A.resist.group.visible = false;
      }
    }

    this.bodyGroup.visible = this.showBody;
    if (this.showBody) {
      this.com.position.copy(comV);
      const pp = this.plumb.geometry.attributes.position;
      pp.setXYZ(0, com[0], com[1], com[2]);
      pp.setXYZ(1, bio.balancePoint[0], 0.012, bio.balancePoint[2]);
      pp.needsUpdate = true;
      this.balance.position.set(bio.balancePoint[0], 0.012, bio.balancePoint[2]);
      const sp = this.support.geometry.attributes.position;
      for (let i = 0; i < 2; i++) {
        const b = bio.blades[i];
        if (b) {
          sp.setXYZ(i * 2, b[0][0], 0.014, b[0][2]);
          sp.setXYZ(i * 2 + 1, b[1][0], 0.014, b[1][2]);
        } else {
          sp.setXYZ(i * 2, 0, -5, 0);
          sp.setXYZ(i * 2 + 1, 0, -5, 0);
        }
      }
      sp.needsUpdate = true;
    }

    // Path the edge will carve over the next two and a half seconds.
    const showPath = this.showPath && sim.mode === 'skate' && sim.v > 1.2 && Math.abs(sim.yawRate) > 0.08;
    this.path.visible = showPath;
    if (showPath) {
      const p = this.path.geometry.attributes.position;
      let x = sim.x;
      let z = sim.z;
      let d = sim.dir;
      const step = 2.5 / (this.pathN - 1);
      for (let i = 0; i < this.pathN; i++) {
        p.setXYZ(i, x, 0.02, z);
        d += sim.yawRate * step;
        x += Math.sin(d) * sim.v * step;
        z += Math.cos(d) * sim.v * step;
      }
      p.needsUpdate = true;
    }

    // Jump arc: record the centre of mass in the air, keep the curve for a few seconds.
    if (sim.mode === 'air') {
      if (!this._inAir) {
        this._inAir = true;
        this.arcN = 0;
      }
      if (this.arcN < this.arcMax) {
        const p = this.arc.geometry.attributes.position;
        p.setXYZ(this.arcN++, com[0], com[1], com[2]);
        p.needsUpdate = true;
        this.arc.geometry.setDrawRange(0, this.arcN);
      }
      this.arc.visible = true;
      this.arcTtl = 5;
    } else {
      this._inAir = false;
      if (this.arcTtl > 0) {
        this.arcTtl -= dt;
        if (this.arcTtl <= 0) this.arc.visible = false;
      }
    }
  }

  hideAll() {
    for (const k in this.arrows) this.arrows[k].group.visible = false;
    this.bodyGroup.visible = false;
    this.path.visible = false;
    this.arc.visible = false;
  }

  /** Build the markers for a lesson: [{type:'circle'|'cone'|'zone', ...}] */
  setProps(list = []) {
    for (const c of [...this.props.children]) {
      this.props.remove(c);
      c.geometry?.dispose();
      c.material?.dispose();
    }
    if (!list.length) return;
    const gb = new GeoBuilder();
    const solid = new GeoBuilder();
    const lane = new THREE.Color(0x3b82f6);
    const line = new THREE.Color(0x1d4ed8);
    const zone = new THREE.Color(0x22c55e);
    const orange = new THREE.Color(0xff6a1a);
    const white = new THREE.Color(0xffffff);
    let hasSolid = false;
    for (const p of list) {
      if (p.type === 'circle') {
        const band = p.band ?? 1.5;
        gb.ring(p.x, p.z, p.r - band / 2, p.r + band / 2, 0.005, lane.clone().multiplyScalar(0.55), 72);
        gb.ring(p.x, p.z, p.r - 0.05, p.r + 0.05, 0.006, line, 72);
        gb.disc(p.x, p.z, 0.12, 0.006, line, 12);
      } else if (p.type === 'zone') {
        const x0 = p.x - p.w / 2, x1 = p.x + p.w / 2, z0 = p.z - p.d / 2, z1 = p.z + p.d / 2;
        gb.quad([x0, 0.005, z0], [x0, 0.005, z1], [x1, 0.005, z1], [x1, 0.005, z0], zone.clone().multiplyScalar(0.5));
        gb.strip(x0, z0, x0, z1, 0.12, 0.006, zone);
        gb.strip(x1, z0, x1, z1, 0.12, 0.006, zone);
        gb.strip(x0, z0, x1, z0, 0.12, 0.006, zone);
        gb.strip(x0, z1, x1, z1, 0.12, 0.006, zone);
      } else if (p.type === 'cone') {
        hasSolid = true;
        // a traffic cone: square base, body, white stripe
        solid.box(p.x, 0.02, p.z, 0.34, 0.04, 0.34, orange);
        const seg = 8;
        const rings = [[0.04, 0.13, orange], [0.22, 0.085, white], [0.3, 0.07, orange], [0.5, 0.02, orange]];
        for (let k = 0; k < rings.length - 1; k++) {
          const [y0, r0, c0] = rings[k];
          const [y1, r1] = rings[k + 1];
          for (let i = 0; i < seg; i++) {
            const a0 = (i / seg) * Math.PI * 2;
            const a1 = ((i + 1) / seg) * Math.PI * 2;
            solid.quad(
              [p.x + Math.cos(a0) * r0, y0, p.z + Math.sin(a0) * r0],
              [p.x + Math.cos(a1) * r0, y0, p.z + Math.sin(a1) * r0],
              [p.x + Math.cos(a1) * r1, y1, p.z + Math.sin(a1) * r1],
              [p.x + Math.cos(a0) * r1, y1, p.z + Math.sin(a0) * r1],
              c0,
            );
          }
        }
        // an arrow on the ice showing which side to pass
        const s = p.side || 1;
        gb.strip(p.x - 0.9, p.z + s * 1.25, p.x + 0.5, p.z + s * 1.25, 0.14, 0.006, zone);
        const tip = gb.vert(p.x + 0.95, 0.006, p.z + s * 1.25, zone);
        const b0 = gb.vert(p.x + 0.45, 0.006, p.z + s * 1.25 - 0.3, zone);
        const b1 = gb.vert(p.x + 0.45, 0.006, p.z + s * 1.25 + 0.3, zone);
        gb.tri(tip, b0, b1);
      }
    }
    const decal = new THREE.Mesh(gb.build(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -1.5 }));
    decal.userData.decal = true;
    decal.renderOrder = 2.5;
    this.props.add(decal);
    if (hasSolid) {
      const mesh = new THREE.Mesh(solid.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }));
      this.props.add(mesh);
    }
  }
}

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
