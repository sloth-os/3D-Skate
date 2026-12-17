/**
 * SkaterRig: draws a skater from the joints of a PoseSolver.
 *
 * The figure is made of simple solids (tapered limbs, joint spheres, a torso, a head,
 * boots and blades) placed between joints every frame. Three copies share the work:
 * the skater, a mirror image seen through the ice, and a flat shadow on the ice that
 * leaves the feet in a jump, which is the best height cue there is.
 */
import * as THREE from 'three';
import { JOINT_NAMES } from '../sim/pose.js';

export const PALETTES = {
  player: { top: 0x1fb6c9, legs: 0x1b2a4a, skin: 0xf2c6a0, hair: 0x4a2c1a, glove: 0xf4f7fb, boot: 0xffffff, blade: 0xc8d4e0, accent: 0xffb454 },
  coach: { top: 0xe8505b, legs: 0x23262e, skin: 0xd9a57e, hair: 0x15151a, glove: 0x23262e, boot: 0x23262e, blade: 0xc8d4e0, accent: 0xffffff },
  ghost: { top: 0x9fd0f5, legs: 0x9fd0f5, skin: 0x9fd0f5, hair: 0x9fd0f5, glove: 0x9fd0f5, boot: 0x9fd0f5, blade: 0x9fd0f5, accent: 0x9fd0f5 },
};

const UP = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _d = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _heat = new THREE.Color();

/** Activity 0..1 as a colour: calm blue, working yellow, hard red. */
export function heatColor(v, out = _heat) {
  const t = Math.min(1, Math.max(0, v));
  if (t < 0.5) return out.setRGB(0.1 + 1.5 * t, 0.35 + 1.1 * t, 0.9 - 1.4 * t);
  return out.setRGB(0.85 + 0.3 * (t - 0.5), 0.9 - 1.5 * (t - 0.5), 0.2 - 0.3 * (t - 0.5));
}

// Unit geometries, shared by every rig.
let GEO = null;
function geometries() {
  if (GEO) return GEO;
  const cyl = (top, bottom, seg = 8) => new THREE.CylinderGeometry(top, bottom, 1, seg, 1, false);
  GEO = {
    sphere: new THREE.SphereGeometry(1, 12, 8),
    limb: cyl(0.78, 1),
    even: cyl(1, 1),
    torso: cyl(1, 0.8, 10),
    box: new THREE.BoxGeometry(1, 1, 1),
    hair: new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.55),
  };
  return GEO;
}

/**
 * Parts list: [name, geometry, material key, kind, ...args]
 *   bone:   from joint a to joint b with radius r
 *   ball:   sphere at joint with radius r
 */
const BONES = [
  ['thighL', 'limb', 'thighL', 'hipL', 'kneeL', 0.074],
  ['thighR', 'limb', 'thighR', 'hipR', 'kneeR', 0.074],
  ['shankL', 'limb', 'shankL', 'kneeL', 'ankleL', 0.054],
  ['shankR', 'limb', 'shankR', 'kneeR', 'ankleR', 0.054],
  ['upperArmL', 'limb', 'armL', 'shoulderL', 'elbowL', 0.043],
  ['upperArmR', 'limb', 'armR', 'shoulderR', 'elbowR', 0.043],
  ['forearmL', 'limb', 'armL', 'elbowL', 'wristL', 0.035],
  ['forearmR', 'limb', 'armR', 'elbowR', 'wristR', 0.035],
  ['neck', 'even', 'skin', 'chest', 'head', 0.04],
];
const BALLS = [
  ['hipBallL', 'hipL', 'hipL', 0.08],
  ['hipBallR', 'hipR', 'hipR', 0.08],
  ['kneeBallL', 'thighL', 'kneeL', 0.056],
  ['kneeBallR', 'thighR', 'kneeR', 0.056],
  ['shoulderBallL', 'armL', 'shoulderL', 0.052],
  ['shoulderBallR', 'armR', 'shoulderR', 0.052],
  ['elbowBallL', 'armL', 'elbowL', 0.036],
  ['elbowBallR', 'armR', 'elbowR', 0.036],
  ['handBallL', 'glove', 'handL', 0.042],
  ['handBallR', 'glove', 'handR', 0.042],
];

export class SkaterRig {
  /**
   * @param {object} opts
   * @param {keyof PALETTES|object} [opts.palette]
   * @param {boolean} [opts.mirror]  draw the reflection under the ice
   * @param {boolean} [opts.shadow]  draw the flat shadow on the ice
   * @param {number} [opts.opacity]  below 1 draws a see-through "ghost"
   */
  constructor(opts = {}) {
    const pal = typeof opts.palette === 'object' ? opts.palette : PALETTES[opts.palette || 'player'];
    this.palette = pal;
    this.opacity = opts.opacity ?? 1;
    const ghost = this.opacity < 1;
    const mat = (color, extra = {}) =>
      new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0, transparent: ghost, opacity: this.opacity, depthWrite: !ghost, ...extra });
    this.materials = {
      torso: mat(pal.top),
      armL: mat(pal.top),
      armR: mat(pal.top),
      hipL: mat(pal.legs),
      hipR: mat(pal.legs),
      pelvis: mat(pal.legs),
      thighL: mat(pal.legs),
      thighR: mat(pal.legs),
      shankL: mat(pal.legs),
      shankR: mat(pal.legs),
      skin: mat(pal.skin),
      hair: mat(pal.hair),
      glove: mat(pal.glove),
      boot: mat(pal.boot, { roughness: 0.5 }),
      blade: mat(pal.blade, { roughness: 0.25, metalness: 0.6 }),
      accent: mat(pal.accent),
      dark: mat(0x1a1a22),
    };
    this._base = {};
    for (const k in this.materials) this._base[k] = this.materials[k].color.clone();
    this.shadowMaterial = new THREE.MeshBasicMaterial({
      color: 0x04162b,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      // Each pixel is darkened once, however many body parts overlap there.
      stencilWrite: true,
      stencilRef: 1,
      stencilFunc: THREE.NotEqualStencilFunc,
      stencilZPass: THREE.ReplaceStencilOp,
    });

    this.group = new THREE.Group();
    this.group.name = 'skater';
    this.sets = [this._build(this.group, null)];
    this.mirror = null;
    this.shadow = null;
    if (opts.mirror !== false && !ghost) {
      this.mirror = new THREE.Group();
      this.mirror.name = 'skater-reflection';
      this.mirror.scale.y = -1;
      this.sets.push(this._build(this.mirror, null));
    }
    if (opts.shadow !== false && !ghost) {
      this.shadow = new THREE.Group();
      this.shadow.name = 'skater-shadow';
      this.shadow.matrixAutoUpdate = false;
      this.shadow.renderOrder = 4;
      const set = this._build(this.shadow, this.shadowMaterial);
      for (const m of set) {
        m.userData.decal = true;
        m.userData.once = true;
        m.renderOrder = 4;
      }
      this.sets.push(set);
      this.setLight(new THREE.Vector3(0.25, 1, 0.35));
    }
    this.root = new THREE.Group();
    this.root.add(this.group);
    if (this.mirror) this.root.add(this.mirror);
    if (this.shadow) this.root.add(this.shadow);
    this._w = {};
    for (const n of JOINT_NAMES) this._w[n] = new THREE.Vector3();
    this._arr = {};
    this.com = new THREE.Vector3();
  }

  /** Direction toward the light; the flat shadow is cast along it onto the ice. */
  setLight(dir) {
    if (!this.shadow) return;
    const h = 0.006;
    const kx = dir.x / dir.y;
    const kz = dir.z / dir.y;
    // (x, y, z) -> (x - kx (y - h), h, z - kz (y - h))
    this.shadow.matrix.set(1, -kx, 0, kx * h, 0, 0, 0, h, 0, -kz, 1, kz * h, 0, 0, 0, 1);
    this.shadow.matrixWorldNeedsUpdate = true;
  }

  _build(parent, override) {
    const G = geometries();
    const M = this.materials;
    const list = [];
    const add = (geo, matKey) => {
      const mesh = new THREE.Mesh(G[geo], override || M[matKey]);
      mesh.frustumCulled = false;
      parent.add(mesh);
      list.push(mesh);
      return mesh;
    };
    for (const b of BONES) add(b[1], b[2]);
    for (const b of BALLS) add('sphere', b[1]);
    // torso, pelvis, head, hair, bun, nose, eyes x2
    add('torso', 'torso');
    add('sphere', 'pelvis');
    add('sphere', 'skin');
    add('hair', 'hair');
    add('sphere', 'hair');
    add('sphere', 'skin');
    add('sphere', 'dark');
    add('sphere', 'dark');
    // per foot: boot, toe cap, cuff, blade, two blade posts
    for (let f = 0; f < 2; f++) {
      add('box', 'boot');
      add('sphere', 'boot');
      add('even', 'boot');
      add('box', 'blade');
      add('box', 'blade');
      add('box', 'blade');
    }
    return list;
  }

  _place(i, pos, quat, scale) {
    for (const set of this.sets) {
      const m = set[i];
      m.position.copy(pos);
      m.quaternion.copy(quat);
      m.scale.copy(scale);
    }
  }

  _bone(i, a, b, r) {
    _d.subVectors(b, a);
    const len = _d.length() || 1e-6;
    _a.addVectors(a, b).multiplyScalar(0.5);
    _q.setFromUnitVectors(UP, _d.multiplyScalar(1 / len));
    this._place(i, _a, _q, _s.set(r, len, r));
  }

  _basis(i, pos, x, y, z, sx, sy, sz) {
    _m.makeBasis(x, y, z);
    _q.setFromRotationMatrix(_m);
    this._place(i, pos, _q, _s.set(sx, sy, sz));
  }

  /**
   * @param {import('../sim/pose.js').PoseSolver} solver
   * @param {object|null} heat  muscle activity map from biomech.muscleActivity, or null
   */
  update(solver, heat = null) {
    const W = this._w;
    solver.worldJoints(this._arr);
    for (const n of JOINT_NAMES) {
      const p = this._arr[n];
      W[n].set(p[0], p[1], p[2]);
    }
    const sk = solver.sk;
    let i = 0;
    for (const b of BONES) this._bone(i++, W[b[3]], W[b[4]], b[5]);
    for (const b of BALLS) {
      _q.identity();
      this._place(i++, W[b[2]], _q, _s.setScalar(b[3]));
    }

    // Body axes in world space.
    const o = solver.toWorld([0, 0, 0]);
    const dirW = (v, out) => {
      const p = solver.toWorld(v);
      return out.set(p[0] - o[0], p[1] - o[1], p[2] - o[2]).normalize();
    };
    const up = dirW(solver.trunkDir, new THREE.Vector3());
    const left = dirW(solver.left, new THREE.Vector3());
    const fwd = new THREE.Vector3().crossVectors(left, up).normalize();

    // torso: pelvis to the shoulder line
    _b.copy(W.chest).addScaledVector(up, 0.02);
    _a.addVectors(W.pelvis, _b).multiplyScalar(0.5);
    const tl = _b.distanceTo(W.pelvis) + 0.06;
    this._basis(i++, _a, left, up, fwd, sk.shoulderHalf * 1.02, tl, 0.105);
    // pelvis
    _a.copy(W.pelvis).addScaledVector(up, -0.02);
    _x.subVectors(W.hipL, W.hipR).normalize();
    _z.crossVectors(_x, up).normalize();
    _y.crossVectors(_z, _x).normalize();
    this._basis(i++, _a, _x, _y, _z, sk.hipHalf + 0.075, 0.105, 0.11);

    // head
    const hUp = dirW(solver.headUp, new THREE.Vector3());
    const hFwd = dirW(solver.headDir, new THREE.Vector3());
    const hLeft = new THREE.Vector3().crossVectors(hUp, hFwd).normalize();
    hFwd.crossVectors(hLeft, hUp).normalize();
    const r = sk.headR;
    this._basis(i++, W.head, hLeft, hUp, hFwd, r * 0.92, r * 1.08, r);
    // hair cap, tipped back so the face shows
    _y.copy(hUp).multiplyScalar(0.9).addScaledVector(hFwd, -0.45).normalize();
    _z.crossVectors(hLeft, _y).normalize();
    _a.copy(W.head).addScaledVector(hUp, r * 0.06);
    this._basis(i++, _a, hLeft, _y, _z, r * 0.98, r * 1.14, r * 1.06);
    // bun
    _a.copy(W.head).addScaledVector(hFwd, -r * 0.95).addScaledVector(hUp, r * 0.55);
    this._basis(i++, _a, hLeft, hUp, hFwd, r * 0.42, r * 0.42, r * 0.42);
    // nose and eyes
    _a.copy(W.head).addScaledVector(hFwd, r * 0.98).addScaledVector(hUp, -r * 0.1);
    this._basis(i++, _a, hLeft, hUp, hFwd, r * 0.13, r * 0.13, r * 0.16);
    for (const s of [1, -1]) {
      _a.copy(W.head).addScaledVector(hFwd, r * 0.86).addScaledVector(hUp, r * 0.18).addScaledVector(hLeft, s * r * 0.36);
      this._basis(i++, _a, hLeft, hUp, hFwd, r * 0.1, r * 0.13, r * 0.08);
    }

    // feet
    for (const side of ['L', 'R']) {
      const heel = W['heel' + side];
      const toe = W['toe' + side];
      const ankle = W['ankle' + side];
      const knee = W['knee' + side];
      _z.subVectors(toe, heel);
      const bl = _z.length() || 1e-6;
      _z.multiplyScalar(1 / bl);
      _a.addVectors(heel, toe).multiplyScalar(0.5);
      _y.subVectors(ankle, _a);
      _y.addScaledVector(_z, -_y.dot(_z)).normalize();
      _x.crossVectors(_y, _z).normalize();
      const mid = _a.clone();
      const bladeH = 0.05;
      const bootH = sk.ankleH - bladeH + 0.015;
      // boot
      _b.copy(mid).addScaledVector(_y, bladeH + bootH / 2).addScaledVector(_z, -bl * 0.04);
      this._basis(i++, _b, _x, _y, _z, 0.082, bootH, bl * 0.8);
      // rounded toe
      _b.copy(mid).addScaledVector(_y, bladeH + bootH * 0.42).addScaledVector(_z, bl * 0.36);
      this._basis(i++, _b, _x, _y, _z, 0.041, bootH * 0.42, bl * 0.14);
      // cuff: up the shin from the ankle
      _d.subVectors(knee, ankle).normalize();
      _b.copy(ankle).addScaledVector(_d, 0.05);
      _q.setFromUnitVectors(UP, _d);
      this._place(i++, _b, _q, _s.set(0.052, 0.17, 0.052));
      // blade: a thin runner with two posts; the toe curls up to the pick
      _b.copy(mid).addScaledVector(_y, 0.011);
      this._basis(i++, _b, _x, _y, _z, 0.007, 0.022, bl);
      _b.copy(mid).addScaledVector(_y, 0.034).addScaledVector(_z, bl * 0.27);
      this._basis(i++, _b, _x, _y, _z, 0.012, 0.034, bl * 0.2);
      _b.copy(mid).addScaledVector(_y, 0.034).addScaledVector(_z, -bl * 0.3);
      this._basis(i++, _b, _x, _y, _z, 0.012, 0.034, bl * 0.14);
    }

    this._heat(heat);
  }

  /** Tint the limbs by how hard their muscles work (biomechanics view). */
  _heat(heat) {
    const M = this.materials;
    const set = (key, v) => {
      const m = M[key];
      if (!heat) {
        if (m.emissiveIntensity !== 0) {
          m.emissive.setRGB(0, 0, 0);
          m.emissiveIntensity = 0;
          m.color.copy(this._base[key]);
        }
        return;
      }
      heatColor(v, m.emissive);
      m.emissiveIntensity = 0.25 + 0.75 * v;
      m.color.setRGB(0.16, 0.18, 0.24);
    };
    const h = heat || {};
    const mx = Math.max;
    set('thighL', mx(h.quadL || 0, h.hamstringL || 0, (h.adductorL || 0) * 0.85));
    set('thighR', mx(h.quadR || 0, h.hamstringR || 0, (h.adductorR || 0) * 0.85));
    set('shankL', h.calfL || 0);
    set('shankR', h.calfR || 0);
    set('hipL', mx(h.gluteL || 0, h.abductorL || 0));
    set('hipR', mx(h.gluteR || 0, h.abductorR || 0));
    set('pelvis', mx(h.gluteL || 0, h.gluteR || 0) * 0.8);
    set('torso', h.core || 0);
    set('armL', h.arms || 0);
    set('armR', h.arms || 0);
  }

  setVisible(v) {
    this.root.visible = v;
  }

  dispose() {
    for (const k in this.materials) this.materials[k].dispose();
    this.shadowMaterial.dispose();
  }
}
