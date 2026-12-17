/**
 * The three places to skate: an indoor arena, a mountain lake and a pond under the
 * northern lights. Everything is built from code (no image or model files), so the
 * whole site stays small and works offline.
 *
 * Each environment also changes the physics: ice temperature, surface roughness and
 * wind feed the skating model (see ENVIRONMENTS and src/sim/physics.js).
 */
import * as THREE from 'three';
import { boundsOutline, pondRadius } from '../sim/bounds.js';

export const ENVIRONMENTS = {
  arena: {
    id: 'arena',
    name: 'Arena',
    blurb: 'Indoor rink, 60 by 30 m. Fresh, smooth ice kept near -4.5 °C: the fast, grippy ice figure skaters like.',
    iceTempC: -4.5,
    roughness: 0,
    windX: 0,
    windZ: 0,
    bounds: { type: 'rink', halfL: 30, halfW: 15, cornerR: 8.5 },
  },
  lake: {
    id: 'lake',
    name: 'Mountain lake',
    blurb: 'Natural ice at sunrise. Colder and rougher than a rink, with a steady breeze: more friction, and the wind pushes you.',
    iceTempC: -9,
    roughness: 0.35,
    windX: 1.5,
    windZ: 0.7,
    bounds: { type: 'pond', radius: 34 },
  },
  aurora: {
    id: 'aurora',
    name: 'Aurora pond',
    blurb: 'A small pond on a still polar night. At -16 °C the ice is very hard: there is less melt water to glide on, and the edges hold less lean.',
    iceTempC: -16,
    roughness: 0.15,
    windX: 0,
    windZ: 0,
    bounds: { type: 'pond', radius: 21 },
  },
};

/** Collects coloured triangles and turns them into one BufferGeometry. */
export class GeoBuilder {
  constructor() {
    this.pos = [];
    this.col = [];
    this.idx = [];
  }
  vert(x, y, z, c) {
    this.pos.push(x, y, z);
    this.col.push(c.r, c.g, c.b);
    return this.pos.length / 3 - 1;
  }
  tri(a, b, c) {
    this.idx.push(a, b, c);
  }
  /** Quad from four corners given in order around its edge. */
  quad(p0, p1, p2, p3, c, c2 = c) {
    const a = this.vert(p0[0], p0[1], p0[2], c);
    const b = this.vert(p1[0], p1[1], p1[2], c);
    const d = this.vert(p2[0], p2[1], p2[2], c2);
    const e = this.vert(p3[0], p3[1], p3[2], c2);
    this.idx.push(a, b, d, a, d, e);
  }
  /** Flat rectangle on the ice between two points, `width` wide. */
  strip(x0, z0, x1, z1, width, y, c) {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const l = Math.hypot(dx, dz) || 1;
    const nx = (-dz / l) * (width / 2);
    const nz = (dx / l) * (width / 2);
    this.quad([x0 - nx, y, z0 - nz], [x0 + nx, y, z0 + nz], [x1 + nx, y, z1 + nz], [x1 - nx, y, z1 - nz], c);
  }
  /** Flat ring (or arc) on the ice. */
  ring(cx, cz, r0, r1, y, c, seg = 48, a0 = 0, a1 = Math.PI * 2) {
    for (let i = 0; i < seg; i++) {
      const t0 = a0 + ((a1 - a0) * i) / seg;
      const t1 = a0 + ((a1 - a0) * (i + 1)) / seg;
      this.quad(
        [cx + Math.cos(t0) * r0, y, cz + Math.sin(t0) * r0],
        [cx + Math.cos(t0) * r1, y, cz + Math.sin(t0) * r1],
        [cx + Math.cos(t1) * r1, y, cz + Math.sin(t1) * r1],
        [cx + Math.cos(t1) * r0, y, cz + Math.sin(t1) * r0],
        c,
      );
    }
  }
  disc(cx, cz, r, y, c, seg = 24) {
    const o = this.vert(cx, y, cz, c);
    let prev = this.vert(cx + r, y, cz, c);
    for (let i = 1; i <= seg; i++) {
      const t = (i / seg) * Math.PI * 2;
      const v = this.vert(cx + Math.cos(t) * r, y, cz + Math.sin(t) * r, c);
      this.idx.push(o, v, prev);
      prev = v;
    }
  }
  /** Axis-aligned box. */
  box(cx, cy, cz, sx, sy, sz, c, cTop = c) {
    const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], c);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], c);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], c);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], c);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], cTop);
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], c);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
}

const col = (hex) => new THREE.Color(hex);

/** Deterministic pseudo-random numbers, so every visit builds the same scenery. */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function decalMaterial(opacity = 1) {
  return new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
}

function iceMesh(bounds, color, opacity) {
  const pts = boundsOutline(bounds, 160);
  const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.16, metalness: 0.05, transparent: true, opacity });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ice';
  mesh.renderOrder = 1;
  mesh.receiveShadow = true;
  return mesh;
}

/** A flat floor around the skating area, with a hole where the ice is. */
function floorFrame(outline, halfX, halfZ, color) {
  const shape = new THREE.Shape([new THREE.Vector2(-halfX, -halfZ), new THREE.Vector2(halfX, -halfZ), new THREE.Vector2(halfX, halfZ), new THREE.Vector2(-halfX, halfZ)]);
  shape.holes.push(new THREE.Path(outline.map(([x, z]) => new THREE.Vector2(x, -z)).reverse()));
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.95, side: THREE.DoubleSide }));
  mesh.position.y = -0.01;
  mesh.name = 'floor';
  return mesh;
}

/** The dark water or concrete seen faintly through the ice; reflections sit above it. */
function underIce(color, size = 900) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color }));
  m.position.y = -3.2;
  m.name = 'under-ice';
  return m;
}

function skyDome(stops) {
  // stops: [[height 0..1, colour], ...] from horizon (0) to zenith (1)
  const geo = new THREE.SphereGeometry(900, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.62);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const h = Math.max(0, pos.getY(i) / 900);
    let k = 0;
    while (k < stops.length - 2 && h > stops[k + 1][0]) k++;
    const [h0, c0] = stops[k];
    const [h1, c1] = stops[k + 1];
    const t = Math.min(1, Math.max(0, (h - h0) / (h1 - h0 || 1)));
    c.copy(c0).lerp(c1, t);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  mesh.name = 'sky';
  mesh.userData.sky = true;
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return mesh;
}

/* ------------------------------------------------------------- arena --- */

function buildArena(env, opts) {
  const group = new THREE.Group();
  const { halfL, halfW } = env.bounds;
  const outline = boundsOutline(env.bounds, 96);
  group.add(underIce(0x25323f));
  const ice = iceMesh(env.bounds, 0xeaf5ff, 0.9);
  group.add(ice);

  /* markings under the ice, as on a shared community rink */
  const mk = new GeoBuilder();
  const y = 0.004;
  const red = col(0xd8343f);
  const blue = col(0x2f62c9);
  mk.strip(0, -halfW + 0.2, 0, halfW - 0.2, 0.3, y, red);
  for (const s of [-1, 1]) {
    mk.strip(s * 7.6, -halfW + 0.1, s * 7.6, halfW - 0.1, 0.3, y, blue);
    mk.strip(s * 26, -halfW + 3.2, s * 26, halfW - 3.2, 0.06, y, red);
    for (const zz of [-7, 7]) {
      mk.ring(s * 20, zz, 4.44, 4.5, y, red, 40);
      mk.disc(s * 20, zz, 0.3, y, red, 12);
    }
    // goal crease
    mk.ring(s * 26, 0, 1.75, 1.83, y, red, 16, s > 0 ? Math.PI / 2 : -Math.PI / 2, s > 0 ? (3 * Math.PI) / 2 : Math.PI / 2);
  }
  mk.ring(0, 0, 4.44, 4.5, y, blue, 48);
  mk.disc(0, 0, 0.15, y + 0.001, blue, 12);
  const marks = new THREE.Mesh(mk.build(), decalMaterial(0.5));
  marks.userData.decal = true;
  marks.renderOrder = 2;
  marks.name = 'markings';
  group.add(marks);

  /* boards: kick plate, white boards, coloured rail */
  const bd = new GeoBuilder();
  const kick = col(0xf2c230);
  const white = col(0xf4f7fa);
  const rail = col(0x1d4fa8);
  const n = outline.length;
  for (let i = 0; i < n; i++) {
    const [x0, z0] = outline[i];
    const [x1, z1] = outline[(i + 1) % n];
    bd.quad([x0, 0, z0], [x1, 0, z1], [x1, 0.2, z1], [x0, 0.2, z0], kick);
    bd.quad([x0, 0.2, z0], [x1, 0.2, z1], [x1, 1.02, z1], [x0, 1.02, z0], white);
    bd.quad([x0, 1.02, z0], [x1, 1.02, z1], [x1, 1.1, z1], [x0, 1.1, z0], rail);
    // top of the boards, 12 cm thick
    const k0 = 1 + 0.12 / Math.hypot(x0, z0);
    const k1 = 1 + 0.12 / Math.hypot(x1, z1);
    bd.quad([x0, 1.1, z0], [x1, 1.1, z1], [x1 * k1, 1.1, z1 * k1], [x0 * k0, 1.1, z0 * k0], rail);
  }
  const boards = new THREE.Mesh(bd.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }));
  boards.name = 'boards';
  group.add(boards);

  // glass above the boards
  const gl = new GeoBuilder();
  const glassC = col(0xbfe3ff);
  for (let i = 0; i < n; i++) {
    const [x0, z0] = outline[i];
    const [x1, z1] = outline[(i + 1) % n];
    gl.quad([x0, 1.1, z0], [x1, 1.1, z1], [x1, 2.5, z1], [x0, 2.5, z0], glassC);
  }
  const glass = new THREE.Mesh(gl.build(), new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.1, roughness: 0.1, side: THREE.DoubleSide, depthWrite: false }));
  glass.renderOrder = 7;
  glass.userData.noSoft = true;
  group.add(glass);

  /* floor, stands and walls */
  const st = new GeoBuilder();
  const concrete = col(0x39424e);
  const seatA = col(0x1c3f6e);
  const seatB = col(0x254f86);
  const tiers = 7;
  // The floor is a frame round the rink: nothing may lie under the ice but its reflection.
  group.add(floorFrame(outline, halfL + 20, halfW + 20, 0x39424e));
  const seats = [];
  for (let k = 0; k < tiers; k++) {
    const d = 2.2 + k * 1.15;
    const h = 0.9 + k * 0.62;
    const c = k % 2 ? seatA : seatB;
    // long sides
    for (const s of [-1, 1]) {
      st.box(0, h / 2, s * (halfW + d), 2 * halfL - 6, h, 1.15, c, concrete);
      for (let x = -halfL + 4; x <= halfL - 4; x += 0.62) seats.push([x, h, s * (halfW + d), s]);
    }
    // ends
    for (const s of [-1, 1]) {
      st.box(s * (halfL + d), h / 2, 0, 1.15, h, 2 * halfW - 8, c, concrete);
      for (let z = -halfW + 5; z <= halfW - 5; z += 0.62) seats.push([s * (halfL + d), h, z, 0]);
    }
  }
  const wall = col(0x121b28);
  const wallTop = col(0x0b111a);
  const R = 14;
  const WL = halfL + R;
  const WW = halfW + R;
  const H = 19;
  st.quad([-WL, 0, -WW], [WL, 0, -WW], [WL, H, -WW], [-WL, H, -WW], wall, wallTop);
  st.quad([WL, 0, WW], [-WL, 0, WW], [-WL, H, WW], [WL, H, WW], wall, wallTop);
  st.quad([-WL, 0, WW], [-WL, 0, -WW], [-WL, H, -WW], [-WL, H, WW], wall, wallTop);
  st.quad([WL, 0, -WW], [WL, 0, WW], [WL, H, WW], [WL, H, -WW], wall, wallTop);
  // banners along the long walls
  const flags = [0xd8343f, 0xf4f7fa, 0x2f62c9, 0xf2c230, 0x27a36a, 0xe77b2e];
  for (let i = 0; i < 10; i++) {
    const x = -halfL + 3 + i * 6;
    const c = col(flags[i % flags.length]);
    st.quad([x, 12.4, -WW + 0.15], [x + 2.6, 12.4, -WW + 0.15], [x + 2.6, 15.6, -WW + 0.15], [x, 15.6, -WW + 0.15], c);
    st.quad([x + 2.6, 12.4, WW - 0.15], [x, 12.4, WW - 0.15], [x, 15.6, WW - 0.15], [x + 2.6, 15.6, WW - 0.15], c);
  }
  const shell = new THREE.Mesh(st.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }));
  shell.name = 'arena';
  group.add(shell);

  /* lights in the roof and the score clock */
  const lt = new GeoBuilder();
  const lamp = col(0xffffff);
  for (let i = -3; i <= 3; i++) {
    for (const z of [-8, 0, 8]) lt.box(i * 8.5, 16.8, z, 5.2, 0.12, 1.1, lamp);
  }
  // Everything overhead sits in one group, hidden when the camera looks straight down.
  const overhead = new THREE.Group();
  overhead.name = 'overhead';
  group.add(overhead);
  const roof = new GeoBuilder();
  roof.quad([-WL, H, -WW], [WL, H, -WW], [WL, H, WW], [-WL, H, WW], wallTop);
  overhead.add(new THREE.Mesh(roof.build(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  const lamps = new THREE.Mesh(lt.build(), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
  overhead.add(lamps);
  const clock = new GeoBuilder();
  clock.box(0, 12.6, 0, 4.4, 2.6, 4.4, col(0x10151d));
  const glow = new GeoBuilder();
  const amber = col(0xffb454);
  const cyan = col(0x5ad1ff);
  glow.quad([-1.8, 11.9, 2.22], [1.8, 11.9, 2.22], [1.8, 13.3, 2.22], [-1.8, 13.3, 2.22], cyan);
  glow.quad([1.8, 11.9, -2.22], [-1.8, 11.9, -2.22], [-1.8, 13.3, -2.22], [1.8, 13.3, -2.22], cyan);
  glow.quad([2.22, 11.9, 1.8], [2.22, 11.9, -1.8], [2.22, 13.3, -1.8], [2.22, 13.3, 1.8], amber);
  glow.quad([-2.22, 11.9, -1.8], [-2.22, 11.9, 1.8], [-2.22, 13.3, 1.8], [-2.22, 13.3, -1.8], amber);
  overhead.add(new THREE.Mesh(clock.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })));
  overhead.add(new THREE.Mesh(glow.build(), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide })));

  /* the crowd: one small figure per seat, most seats taken */
  const rand = rng(7);
  const people = seats.filter(() => rand() < (opts.soft ? 0.22 : 0.62));
  const crowd = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.62, 0.3), new THREE.MeshStandardMaterial({ roughness: 0.9 }), people.length);
  const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.24, 0.22), new THREE.MeshStandardMaterial({ roughness: 0.9 }), people.length);
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  const shirts = [0xd8343f, 0xf4f7fa, 0x2f62c9, 0xf2c230, 0x27a36a, 0x7a4fd1, 0xe77b2e, 0x3c4656, 0xd96aa0];
  const skins = [0xf2c6a0, 0xd9a57e, 0xa9744f, 0x7a5236, 0xf7d9c0];
  const base = [];
  people.forEach(([x, h, z], i) => {
    const jx = (rand() - 0.5) * 0.12;
    m.makeTranslation(x + jx, h + 0.31, z);
    crowd.setMatrixAt(i, m);
    crowd.setColorAt(i, c.set(shirts[(rand() * shirts.length) | 0]));
    m.makeTranslation(x + jx, h + 0.76, z);
    heads.setMatrixAt(i, m);
    heads.setColorAt(i, c.set(skins[(rand() * skins.length) | 0]));
    base.push([x + jx, h, z, rand() * Math.PI * 2]);
  });
  crowd.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  heads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  crowd.frustumCulled = false;
  heads.frustumCulled = false;
  group.add(crowd, heads);

  /* lights */
  const hemi = new THREE.HemisphereLight(0xeaf4ff, 0x40506a, 1.7);
  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  key.position.set(10, 30, 14);
  const fill = new THREE.DirectionalLight(0xbfd8ff, 0.5);
  fill.position.set(-14, 20, -12);
  group.add(hemi, key, fill);

  let cheer = 0;
  return {
    group,
    ice,
    overhead,
    background: new THREE.Color(0x0b111a),
    fog: new THREE.Fog(0x0b111a, 70, 190),
    light: new THREE.Vector3(0.25, 1, 0.35).normalize(),
    ambient: 0.66,
    /** Make the crowd jump up for a moment (0..1). */
    cheer(amount = 1) {
      cheer = Math.max(cheer, amount);
    },
    update(dt, t) {
      if (cheer <= 0.001 && !this._dirty) return;
      cheer = Math.max(0, cheer - dt * 0.45);
      this._dirty = cheer > 0.001;
      for (let i = 0; i < base.length; i++) {
        const [x, h, z, ph] = base[i];
        const hop = cheer * Math.max(0, Math.sin(t * 9 + ph)) * 0.22;
        m.makeTranslation(x, h + 0.31 + hop, z);
        crowd.setMatrixAt(i, m);
        m.makeTranslation(x, h + 0.76 + hop, z);
        heads.setMatrixAt(i, m);
      }
      crowd.instanceMatrix.needsUpdate = true;
      heads.instanceMatrix.needsUpdate = true;
    },
  };
}

/* ---------------------------------------------------- natural ponds --- */

function shoreGeometry(bounds, snow, snowShade, groundR) {
  const gb = new GeoBuilder();
  const n = 96;
  const rings = [
    [0, 0, snowShade],
    [0.9, 0.42, snow],
    [2.6, 0.16, snow],
    [groundR, 0.16, snowShade],
  ];
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2;
    const a1 = ((i + 1) / n) * Math.PI * 2;
    const R0 = pondRadius(bounds, a0);
    const R1 = pondRadius(bounds, a1);
    for (let k = 0; k < rings.length - 1; k++) {
      const [d0, h0, c0] = rings[k];
      const [d1, h1, c1] = rings[k + 1];
      const p = (R, d, h, a) => [Math.cos(a) * (R + d), h, Math.sin(a) * (R + d)];
      gb.quad(p(R0, d0, h0, a0), p(R1, d0, h0, a1), p(R1, d1, h1, a1), p(R0, d1, h1, a0), c0, c1);
    }
  }
  return gb.build();
}

function mountains(seed, radius, count, low, high, rock, snow) {
  const gb = new GeoBuilder();
  const rand = rng(seed);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + rand() * 0.2;
    const r = radius * (0.9 + rand() * 0.5);
    const h = low + rand() * (high - low);
    const w = h * (1.1 + rand() * 0.9);
    const cx = Math.cos(a) * r;
    const cz = Math.sin(a) * r;
    const sides = 5;
    const top = gb.vert(cx + (rand() - 0.5) * w * 0.2, h, cz + (rand() - 0.5) * w * 0.2, snow);
    const ringV = [];
    const midV = [];
    for (let s = 0; s < sides; s++) {
      const t = (s / sides) * Math.PI * 2 + rand() * 0.5;
      const rr = w * (0.8 + rand() * 0.4);
      ringV.push(gb.vert(cx + Math.cos(t) * rr, -2, cz + Math.sin(t) * rr, rock));
      midV.push(gb.vert(cx + Math.cos(t) * rr * 0.42, h * 0.6, cz + Math.sin(t) * rr * 0.42, snow));
    }
    for (let s = 0; s < sides; s++) {
      const s1 = (s + 1) % sides;
      gb.tri(top, midV[s1], midV[s]);
      gb.tri(midV[s], midV[s1], ringV[s1]);
      gb.tri(midV[s], ringV[s1], ringV[s]);
    }
  }
  return gb.build();
}

function trees(bounds, seed, count, minD, maxD, leaf, trunkC) {
  const rand = rng(seed);
  const cone = new THREE.ConeGeometry(1, 1, 7);
  cone.translate(0, 0.5, 0);
  const leaves = new THREE.InstancedMesh(cone, new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }), count * 2);
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5, 0.6, 1, 5).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: trunkC, roughness: 1 }), count);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const a = rand() * Math.PI * 2;
    const d = pondRadius(bounds, a) + minD + rand() * (maxD - minD);
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    const h = 4 + rand() * 6;
    const w = h * 0.24;
    m.compose(new THREE.Vector3(x, 0.1, z), q, new THREE.Vector3(0.35, h * 0.3, 0.35));
    trunks.setMatrixAt(i, m);
    m.compose(new THREE.Vector3(x, h * 0.2, z), q, new THREE.Vector3(w, h * 0.55, w));
    leaves.setMatrixAt(i * 2, m);
    m.compose(new THREE.Vector3(x, h * 0.5, z), q, new THREE.Vector3(w * 0.72, h * 0.5, w * 0.72));
    leaves.setMatrixAt(i * 2 + 1, m);
    const shade = 0.75 + rand() * 0.5;
    c.set(leaf).multiplyScalar(shade);
    leaves.setColorAt(i * 2, c);
    c.lerp(new THREE.Color(0xffffff), 0.25);
    leaves.setColorAt(i * 2 + 1, c);
  }
  leaves.frustumCulled = false;
  trunks.frustumCulled = false;
  const g = new THREE.Group();
  g.add(leaves, trunks);
  return g;
}

/** Faint cracks and snow drifts on natural ice. */
function naturalIceMarks(bounds, seed, crack, drift) {
  const gb = new GeoBuilder();
  const rand = rng(seed);
  for (let i = 0; i < 26; i++) {
    let a = rand() * Math.PI * 2;
    const r = rand() * bounds.radius * 0.8;
    let x = Math.cos(a) * r;
    let z = Math.sin(a) * r;
    a = rand() * Math.PI * 2;
    for (let k = 0; k < 6; k++) {
      const len = 1 + rand() * 3;
      const nx = x + Math.cos(a) * len;
      const nz = z + Math.sin(a) * len;
      if (Math.hypot(nx, nz) < bounds.radius * 0.86) gb.strip(x, z, nx, nz, 0.025, 0.004, crack);
      x = nx;
      z = nz;
      a += (rand() - 0.5) * 1.1;
    }
  }
  for (let i = 0; i < 16; i++) {
    const a = rand() * Math.PI * 2;
    const r = bounds.radius * (0.35 + rand() * 0.5);
    gb.disc(Math.cos(a) * r, Math.sin(a) * r, 0.5 + rand() * 1.6, 0.005, drift, 9);
  }
  const mesh = new THREE.Mesh(gb.build(), decalMaterial(0.55));
  mesh.userData.decal = true;
  mesh.renderOrder = 2;
  return mesh;
}

function buildLake(env, opts) {
  const group = new THREE.Group();
  const b = env.bounds;
  group.add(skyDome([[0, col(0xffd9a8)], [0.08, col(0xf6c7a0)], [0.25, col(0x9fc4ea)], [1, col(0x3f7fc9)]]));
  group.add(underIce(0x0c2a45));
  const ice = iceMesh(b, 0xa9cfe8, 0.8);
  group.add(ice);
  group.add(naturalIceMarks(b, 21, col(0xe8f6ff), col(0xffffff)));
  const shore = new THREE.Mesh(shoreGeometry(b, col(0xffffff), col(0xdbe8f5), 420), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  shore.name = 'shore';
  group.add(shore);
  const mts = new THREE.Mesh(mountains(5, 250, 22, 50, 130, col(0x5d6f8a), col(0xf4f8ff)), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true, side: THREE.DoubleSide }));
  group.add(mts);
  group.add(trees(b, 11, opts.soft ? 50 : 150, 4, 60, 0x2c5a3f, 0x4a3524));

  // a cabin with a lit window, and a small jetty frozen into the ice
  const cb = new GeoBuilder();
  const a = 0.9;
  const R = pondRadius(b, a) + 7;
  const cx = Math.cos(a) * R;
  const cz = Math.sin(a) * R;
  cb.box(cx, 1.4, cz, 5, 2.6, 4, col(0x6b4a32));
  const roof = col(0xf4f8ff);
  const r0 = cb.vert(cx - 2.9, 2.7, cz - 2.4, roof), r1 = cb.vert(cx + 2.9, 2.7, cz - 2.4, roof), r2 = cb.vert(cx + 2.9, 2.7, cz + 2.4, roof), r3 = cb.vert(cx - 2.9, 2.7, cz + 2.4, roof);
  const t0 = cb.vert(cx - 2.9, 4.5, cz, roof), t1 = cb.vert(cx + 2.9, 4.5, cz, roof);
  cb.tri(r0, t0, t1); cb.tri(r0, t1, r1); cb.tri(r2, t1, t0); cb.tri(r2, t0, r3); cb.tri(r3, t0, r0); cb.tri(r1, t1, r2);
  const jr = pondRadius(b, 2.6);
  for (let i = 0; i < 6; i++) cb.box(Math.cos(2.6) * (jr - 1 + i * 1.1), 0.3, Math.sin(2.6) * (jr - 1 + i * 1.1), 1, 0.12, 1.6, col(0x7a5a40));
  group.add(new THREE.Mesh(cb.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide })));
  const win = new GeoBuilder();
  const toC = Math.atan2(-cz, -cx);
  win.box(cx + Math.cos(toC) * 2.02, 1.5, cz + Math.sin(toC) * 2.52, 0.9, 0.9, 0.12, col(0xffd27a));
  group.add(new THREE.Mesh(win.build(), new THREE.MeshBasicMaterial({ vertexColors: true })));

  const sunDir = new THREE.Vector3(0.75, 0.3, 0.45).normalize();
  const sun = new THREE.Mesh(new THREE.SphereGeometry(26, 16, 10), new THREE.MeshBasicMaterial({ color: 0xfff1c9, fog: false }));
  sun.position.copy(sunDir).multiplyScalar(820);
  group.add(sun);

  const hemi = new THREE.HemisphereLight(0xcfe6ff, 0xfff0dd, 1.5);
  const key = new THREE.DirectionalLight(0xffe6c2, 2.1);
  key.position.copy(sunDir).multiplyScalar(60);
  group.add(hemi, key);
  return {
    group,
    ice,
    background: new THREE.Color(0x9fc4ea),
    fog: new THREE.Fog(0xe9d9c8, 120, 620),
    light: new THREE.Vector3(0.55, 0.75, 0.35).normalize(),
    ambient: 0.6,
    snowfall: 0.35,
    cheer() {},
    update() {},
  };
}

function buildAurora(env, opts) {
  const group = new THREE.Group();
  const b = env.bounds;
  group.add(skyDome([[0, col(0x0d2a3a)], [0.12, col(0x08182c)], [0.5, col(0x040b1a)], [1, col(0x02040c)]]));
  group.add(underIce(0x03101c));
  const ice = iceMesh(b, 0x4f8ea0, 0.78);
  ice.material.emissive = new THREE.Color(0x0e5a44);
  ice.material.emissiveIntensity = 0.25;
  group.add(ice);
  group.add(naturalIceMarks(b, 33, col(0x9fe8d8), col(0xcfe8f5)));
  const shore = new THREE.Mesh(shoreGeometry(b, col(0x8fa6c4), col(0x5b6f8f), 420), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  group.add(shore);
  group.add(new THREE.Mesh(mountains(9, 260, 18, 40, 100, col(0x0b1422), col(0x2a3a55)), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true, side: THREE.DoubleSide })));
  group.add(trees(b, 17, opts.soft ? 40 : 120, 3, 45, 0x12302a, 0x1e1712));

  // stars
  const rand = rng(3);
  const starN = opts.soft ? 260 : 900;
  const sp = new Float32Array(starN * 3);
  for (let i = 0; i < starN; i++) {
    const a = rand() * Math.PI * 2;
    const e = Math.asin(0.08 + rand() * 0.92);
    sp[i * 3] = Math.cos(a) * Math.cos(e) * 850;
    sp[i * 3 + 1] = Math.sin(e) * 850;
    sp[i * 3 + 2] = Math.sin(a) * Math.cos(e) * 850;
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.9, depthWrite: false }));
  stars.frustumCulled = false;
  stars.renderOrder = -9;
  group.add(stars);

  // the aurora: three curtains of light that sway slowly
  const curtains = [];
  const seg = 40;
  for (let k = 0; k < 3; k++) {
    const geo = new THREE.PlaneGeometry(1, 1, seg, 3);
    const colors = new Float32Array(geo.attributes.position.count * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    mesh.frustumCulled = false;
    mesh.renderOrder = -8;
    group.add(mesh);
    curtains.push({ mesh, a0: -0.9 + k * 0.75, span: 1.5 - k * 0.2, r: 420 + k * 90, h0: 70 + k * 25, h: 190 + k * 40, ph: k * 2.1 });
  }
  const green = col(0x35ff9a);
  const violet = col(0x9a5cff);
  const cTmp = new THREE.Color();
  const sway = (t) => {
    for (const cu of curtains) {
      const pos = cu.mesh.geometry.attributes.position;
      const colr = cu.mesh.geometry.attributes.color;
      for (let j = 0; j <= 3; j++) {
        for (let i = 0; i <= seg; i++) {
          const idx = j * (seg + 1) + i;
          const u = i / seg;
          const v = 1 - j / 3; // PlaneGeometry rows run top to bottom
          const a = cu.a0 + u * cu.span + 0.05 * Math.sin(t * 0.21 + u * 9 + cu.ph);
          const r = cu.r + 26 * Math.sin(t * 0.33 + u * 14 + cu.ph * 2);
          pos.setXYZ(idx, Math.cos(a) * r, cu.h0 + v * cu.h, Math.sin(a) * r);
          const bright = (0.35 + 0.65 * Math.pow(Math.sin(u * Math.PI), 0.7)) * (0.55 + 0.45 * Math.sin(t * 0.7 + u * 21 + cu.ph * 3));
          const edge = v < 0.34 ? v / 0.34 : v > 0.67 ? (1 - v) / 0.33 : 1;
          cTmp.copy(green).lerp(violet, Math.max(0, v - 0.3) * 1.2).multiplyScalar(Math.max(0, bright * edge * 0.55));
          colr.setXYZ(idx, cTmp.r, cTmp.g, cTmp.b);
        }
      }
      pos.needsUpdate = true;
      colr.needsUpdate = true;
    }
  };
  sway(0);

  // lanterns round the shore
  const lan = new GeoBuilder();
  const glowG = new GeoBuilder();
  const post = col(0x2a2018);
  const warm = col(0xffc266);
  const lights = [];
  const count = 10;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + 0.2;
    const R = pondRadius(b, a) + 1.6;
    const x = Math.cos(a) * R;
    const z = Math.sin(a) * R;
    lan.box(x, 1.2, z, 0.1, 2.2, 0.1, post);
    glowG.box(x, 2.45, z, 0.34, 0.4, 0.34, warm);
    if (!opts.soft && i % 2 === 0) {
      const pl = new THREE.PointLight(0xffb35c, 60, 26, 2);
      pl.position.set(x * 0.96, 2.4, z * 0.96);
      lights.push(pl);
    }
  }
  group.add(new THREE.Mesh(lan.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })));
  group.add(new THREE.Mesh(glowG.build(), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })));
  for (const l of lights) group.add(l);

  const moonDir = new THREE.Vector3(-0.5, 0.55, -0.6).normalize();
  const moon = new THREE.Mesh(new THREE.SphereGeometry(16, 16, 10), new THREE.MeshBasicMaterial({ color: 0xe8f0ff, fog: false }));
  moon.position.copy(moonDir).multiplyScalar(820);
  group.add(moon);
  const hemi = new THREE.HemisphereLight(0x5f86c9, 0x1c3a4a, 1.25);
  const key = new THREE.DirectionalLight(0xbfd4ff, 1.1);
  key.position.copy(moonDir).multiplyScalar(60);
  const glowLight = new THREE.DirectionalLight(0x4dffb0, 0.5);
  glowLight.position.set(0.3, 1, 0.9);
  group.add(hemi, key, glowLight);

  return {
    group,
    ice,
    background: new THREE.Color(0x040b1a),
    fog: new THREE.Fog(0x08182c, 80, 520),
    light: new THREE.Vector3(-0.3, 0.9, -0.3).normalize(),
    ambient: 0.7,
    tint: new THREE.Color(0.5, 0.64, 0.95),
    snowfall: 0.12,
    cheer() {},
    update(dt, t) {
      sway(t);
      const pulse = 0.2 + 0.12 * Math.sin(t * 0.7);
      ice.material.emissiveIntensity = pulse;
      glowLight.intensity = 0.35 + 0.3 * Math.sin(t * 0.7);
    },
  };
}

/**
 * @param {keyof ENVIRONMENTS} id
 * @param {{soft?: boolean}} opts  soft = build a lighter scene for the CPU renderer
 */
export function buildWorld(id, opts = {}) {
  const env = ENVIRONMENTS[id] || ENVIRONMENTS.arena;
  const world = id === 'lake' ? buildLake(env, opts) : id === 'aurora' ? buildAurora(env, opts) : buildArena(env, opts);
  world.env = env;
  world.group.name = 'world-' + env.id;
  world.dispose = () => {
    world.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
  };
  return world;
}
