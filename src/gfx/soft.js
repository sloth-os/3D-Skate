/**
 * SoftRenderer: a small software rasteriser for the game's scene graph.
 *
 * It draws the same three.js scene as the WebGL renderer, on the CPU, into a low
 * resolution image: flat-shaded triangles with a depth buffer, lines and points. The
 * game switches to it automatically when the browser cannot create a WebGL context
 * (old devices, remote desktops, locked-down browsers), so the Academy still works
 * everywhere. Tests and tools also use it to draw the scene without a GPU.
 *
 * What it understands: Mesh and InstancedMesh with a `color`, optional vertex colours,
 * `emissive`, `opacity` / `transparent`, `side`, `depthWrite`, `renderOrder`; LineSegments,
 * Line and LineLoop; Points. Textures and custom shaders are ignored.
 *
 * Per-object hints in `userData`:
 *   decal:  draw on top of the surface it lies on (ice markings, tracings)
 *   once:   blend each pixel only once per frame (flat shadows made of several parts)
 *   noSoft: skip the object here (decoration that is too costly on the CPU)
 */
import * as THREE from 'three';

const NEAR_W = 0.05;
const DECAL_BIAS = 0.06; // metres

const _mvp = new THREE.Matrix4();
const _vp = new THREE.Matrix4();
const _world = new THREE.Matrix4();
const _inst = new THREE.Matrix4();
const _color = new THREE.Color();
const _instColor = new THREE.Color();

export class SoftRenderer {
  /** @param {HTMLCanvasElement|null} canvas  null draws into memory only (Node) */
  constructor(canvas = null) {
    this.isSoft = true;
    this.canvas = canvas;
    this.ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
    this.width = 0;
    this.height = 0;
    this.light = new THREE.Vector3(0.35, 1, 0.45).normalize();
    this.ambient = 0.62;
    /** Colour of the light, multiplied into every lit surface (a night scene is blue). */
    this.tint = new THREE.Color(1, 1, 1);
    this.background = new THREE.Color(0x0b1b33);
    this.info = { triangles: 0, ms: 0 };
    this._clip = new Float32Array(4 * 4096);
    this._wpos = new Float32Array(3 * 4096);
    this._queue = [];
    this._additive = false;
    this._noDepth = false;
    this._fogOn = true;
    this._fogInv = 0;
    this.setSize(320, 180);
  }

  setSize(w, h) {
    w = Math.max(16, Math.round(w));
    h = Math.max(16, Math.round(h));
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.color = new Uint8ClampedArray(w * h * 4);
    this.depth = new Float32Array(w * h);
    this.mask = new Uint8Array(w * h);
    if (this.canvas) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.image = this.ctx && typeof ImageData !== 'undefined' ? new ImageData(this.color, w, h) : null;
  }

  /** Top and bottom colours of a vertical sky gradient, or null for a flat background. */
  _sky(scene) {
    const sky = scene.userData.sky;
    if (sky) return sky;
    if (scene.background && scene.background.isColor) return { top: scene.background, bottom: scene.background };
    return { top: this.background, bottom: this.background };
  }

  _clear(scene) {
    const { color, depth, mask, width: W, height: H } = this;
    const sky = this._sky(scene);
    const t = sky.top;
    const b = sky.bottom;
    for (let y = 0; y < H; y++) {
      const k = H > 1 ? y / (H - 1) : 0;
      // The renderer works in sRGB bytes; colours are stored linear in three.js.
      const r = lin2srgb(t.r + (b.r - t.r) * k);
      const g = lin2srgb(t.g + (b.g - t.g) * k);
      const bl = lin2srgb(t.b + (b.b - t.b) * k);
      let i = y * W * 4;
      for (let x = 0; x < W; x++, i += 4) {
        color[i] = r;
        color[i + 1] = g;
        color[i + 2] = bl;
        color[i + 3] = 255;
      }
    }
    depth.fill(0);
    mask.fill(0);
  }

  render(scene, camera) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    scene.updateMatrixWorld();
    if (camera.parent === null) camera.updateMatrixWorld();
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    _vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this._clear(scene);
    this.info.triangles = 0;

    const fog = scene.fog;
    if (fog && fog.isFog) {
      this._fogNear = fog.near;
      this._fogInv = 1 / Math.max(1e-3, fog.far - fog.near);
      this._fogMax = 1;
    } else if (fog && fog.isFogExp2) {
      // Approximate the exponential curve with a ramp that reaches 86% at 2 / density.
      this._fogNear = 0;
      this._fogInv = fog.density / 2;
      this._fogMax = 0.92;
    } else this._fogInv = 0;
    if (fog) {
      this._fogR = lin2srgb(fog.color.r);
      this._fogG = lin2srgb(fog.color.g);
      this._fogB = lin2srgb(fog.color.b);
    }

    const queue = this._queue;
    queue.length = 0;
    scene.traverseVisible((o) => {
      if (o.userData.noSoft) return;
      const mat = o.material;
      if (!mat || !o.geometry || !o.geometry.attributes.position) return;
      if (!(o.isMesh || o.isLine || o.isPoints)) return;
      if (mat.visible === false) return;
      queue.push(o);
    });
    // Opaque first, then transparent in renderOrder (the scene sets explicit orders).
    const rank = (o) => (o.userData.sky ? -1 : o.material.depthTest === false ? 2 : o.material.transparent || o.userData.decal ? 1 : 0);
    queue.sort((a, b) => rank(a) - rank(b) || a.renderOrder - b.renderOrder);

    for (const o of queue) {
      if (o.isInstancedMesh) {
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, _inst);
          _world.multiplyMatrices(o.matrixWorld, _inst);
          let tint = null;
          if (o.instanceColor) {
            _instColor.fromBufferAttribute(o.instanceColor, i);
            tint = _instColor;
          }
          this._drawMesh(o, _world, tint);
        }
      } else if (o.isMesh) this._drawMesh(o, o.matrixWorld, null);
      else if (o.isLine) this._drawLines(o);
      else if (o.isPoints) this._drawPoints(o);
    }

    if (this.ctx && this.image) this.ctx.putImageData(this.image, 0, 0);
    if (t0) this.info.ms = performance.now() - t0;
  }

  _transform(geometry, world) {
    const pos = geometry.attributes.position;
    const n = pos.count;
    if (this._clip.length < n * 4) {
      this._clip = new Float32Array(n * 4 * 2);
      this._wpos = new Float32Array(n * 3 * 2);
    }
    const clip = this._clip;
    const wp = this._wpos;
    _mvp.multiplyMatrices(_vp, world);
    const e = _mvp.elements;
    const w = world.elements;
    const arr = pos.array;
    const stride = pos.isInterleavedBufferAttribute ? pos.data.stride : 3;
    const off = pos.isInterleavedBufferAttribute ? pos.offset : 0;
    const src = pos.isInterleavedBufferAttribute ? pos.data.array : arr;
    for (let i = 0; i < n; i++) {
      const x = src[i * stride + off];
      const y = src[i * stride + off + 1];
      const z = src[i * stride + off + 2];
      clip[i * 4] = e[0] * x + e[4] * y + e[8] * z + e[12];
      clip[i * 4 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      clip[i * 4 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      clip[i * 4 + 3] = e[3] * x + e[7] * y + e[11] * z + e[15];
      wp[i * 3] = w[0] * x + w[4] * y + w[8] * z + w[12];
      wp[i * 3 + 1] = w[1] * x + w[5] * y + w[9] * z + w[13];
      wp[i * 3 + 2] = w[2] * x + w[6] * y + w[10] * z + w[14];
    }
    return n;
  }

  _drawMesh(o, world, tint) {
    const g = o.geometry;
    const mat = o.material;
    const n = this._transform(g, world);
    const clip = this._clip;
    const wp = this._wpos;
    const index = g.index ? g.index.array : null;
    const range = g.drawRange;
    const total = index ? index.length : n;
    const start = Math.max(0, range.start);
    const end = Math.min(total, range.count === Infinity ? total : range.start + range.count);
    const colors = mat.vertexColors && g.attributes.color ? g.attributes.color : null;
    const cArr = colors ? colors.array : null;
    const cSize = colors ? colors.itemSize : 3;
    const lit = !mat.isMeshBasicMaterial;
    const side = mat.side;
    const flip = world.determinant() < 0;
    const opacity = mat.transparent ? mat.opacity : 1;
    if (opacity <= 0.003) return;
    const decal = !!o.userData.decal;
    const once = !!o.userData.once;
    const zwrite = mat.depthWrite !== false && !decal;
    this._additive = mat.blending === THREE.AdditiveBlending;
    this._fogOn = mat.fog !== false;
    this._noDepth = mat.depthTest === false;
    const base = mat.color || _color.set(0xffffff);
    let br = base.r;
    let bg = base.g;
    let bb = base.b;
    if (tint) {
      br *= tint.r;
      bg *= tint.g;
      bb *= tint.b;
    }
    const em = mat.emissive;
    const ei = em ? (mat.emissiveIntensity ?? 1) : 0;
    const L = this.light;
    const amb = this.ambient;
    const lt = this.tint;
    const W = this.width;
    const H = this.height;
    const hw = W / 2;
    const hh = H / 2;

    for (let t = start; t + 2 < end; t += 3) {
      const a = index ? index[t] : t;
      const b = index ? index[t + 1] : t + 1;
      const c = index ? index[t + 2] : t + 2;
      const wa = clip[a * 4 + 3];
      const wb = clip[b * 4 + 3];
      const wc = clip[c * 4 + 3];
      if (wa < NEAR_W && wb < NEAR_W && wc < NEAR_W) continue;

      // World-space face normal for flat shading.
      const ax = wp[a * 3];
      const ay = wp[a * 3 + 1];
      const az = wp[a * 3 + 2];
      const ux = wp[b * 3] - ax;
      const uy = wp[b * 3 + 1] - ay;
      const uz = wp[b * 3 + 2] - az;
      const vx = wp[c * 3] - ax;
      const vy = wp[c * 3 + 1] - ay;
      const vz = wp[c * 3 + 2] - az;
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const nl = Math.hypot(nx, ny, nz);
      if (nl < 1e-12) continue;

      let r = br;
      let gg = bg;
      let bl = bb;
      if (cArr) {
        r *= (cArr[a * cSize] + cArr[b * cSize] + cArr[c * cSize]) / 3;
        gg *= (cArr[a * cSize + 1] + cArr[b * cSize + 1] + cArr[c * cSize + 1]) / 3;
        bl *= (cArr[a * cSize + 2] + cArr[b * cSize + 2] + cArr[c * cSize + 2]) / 3;
      }
      if (lit) {
        nx /= nl;
        ny /= nl;
        nz /= nl;
        let d = nx * L.x + ny * L.y + nz * L.z;
        if (flip) d = -d;
        if (side === THREE.DoubleSide) d = Math.abs(d);
        else if (side === THREE.BackSide) d = -d;
        const k = amb + (1 - amb) * Math.max(0, d);
        r *= k * lt.r;
        gg *= k * lt.g;
        bl *= k * lt.b;
        if (ei > 0) {
          r += em.r * ei;
          gg += em.g * ei;
          bl += em.b * ei;
        }
      }
      const R = lin2srgb(r);
      const G = lin2srgb(gg);
      const B = lin2srgb(bl);

      if (wa >= NEAR_W && wb >= NEAR_W && wc >= NEAR_W) {
        const ia = 1 / wa;
        const ib = 1 / wb;
        const ic = 1 / wc;
        this._tri(
          hw + clip[a * 4] * ia * hw, hh - clip[a * 4 + 1] * ia * hh, ia,
          hw + clip[b * 4] * ib * hw, hh - clip[b * 4 + 1] * ib * hh, ib,
          hw + clip[c * 4] * ic * hw, hh - clip[c * 4 + 1] * ic * hh, ic,
          R, G, B, opacity, side, flip, zwrite, decal, once,
        );
      } else {
        // Clip against the near plane: 1 or 2 vertices are behind the camera.
        const poly = clipNear(clip, a, b, c);
        for (let k = 1; k + 1 < poly.length / 3; k++) {
          this._tri(
            hw + poly[0] * hw, hh - poly[1] * hh, poly[2],
            hw + poly[k * 3] * hw, hh - poly[k * 3 + 1] * hh, poly[k * 3 + 2],
            hw + poly[k * 3 + 3] * hw, hh - poly[k * 3 + 4] * hh, poly[k * 3 + 5],
            R, G, B, opacity, side, flip, zwrite, decal, once,
          );
        }
      }
    }
  }

  /** Fill one screen-space triangle. Depth is 1/w: larger is nearer. */
  _tri(x0, y0, i0, x1, y1, i1, x2, y2, i2, R, G, B, opacity, side, flip, zwrite, decal, once) {
    const W = this.width;
    const H = this.height;
    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (area === 0 || !Number.isFinite(area)) return;
    // Screen y points down, so a front face (counter-clockwise in NDC) has negative area here.
    if (side !== THREE.DoubleSide) {
      const front = area < 0 !== flip;
      if (side === THREE.FrontSide ? !front : front) return;
    }
    // Depth plane: iw = A x + B y + C.
    const A = ((i1 - i0) * (y2 - y0) - (i2 - i0) * (y1 - y0)) / area;
    const Bc = ((i2 - i0) * (x1 - x0) - (i1 - i0) * (x2 - x0)) / area;
    const C = i0 - A * x0 - Bc * y0;

    // Sort by y.
    let ax = x0, ay = y0, bx = x1, by = y1, cx = x2, cy = y2;
    if (ay > by) { let t = ax; ax = bx; bx = t; t = ay; ay = by; by = t; }
    if (by > cy) { let t = bx; bx = cx; cx = t; t = by; by = cy; cy = t; }
    if (ay > by) { let t = ax; ax = bx; bx = t; t = ay; ay = by; by = t; }
    const yStart = Math.max(0, Math.ceil(ay - 0.5));
    const yEnd = Math.min(H - 1, Math.floor(cy - 0.5));
    if (yStart > yEnd) return;
    const dLong = cy - ay > 1e-9 ? (cx - ax) / (cy - ay) : 0;
    const dTop = by - ay > 1e-9 ? (bx - ax) / (by - ay) : 0;
    const dBot = cy - by > 1e-9 ? (cx - bx) / (cy - by) : 0;
    const color = this.color;
    const depth = this.depth;
    const mask = this.mask;
    const fogInv = this._fogOn ? this._fogInv : 0;
    const additive = this._additive;
    const noDepth = this._noDepth;
    const fogNear = this._fogNear;
    const fogMax = this._fogMax;
    const fr = this._fogR;
    const fg = this._fogG;
    const fb = this._fogB;
    const opaque = opacity >= 0.995;
    this.info.triangles++;

    for (let y = yStart; y <= yEnd; y++) {
      const py = y + 0.5;
      let xl = ax + (py - ay) * dLong;
      let xr = py < by ? ax + (py - ay) * dTop : bx + (py - by) * dBot;
      if (xl > xr) { const t = xl; xl = xr; xr = t; }
      let xs = Math.ceil(xl - 0.5);
      let xe = Math.floor(xr - 0.5);
      if (xs < 0) xs = 0;
      if (xe > W - 1) xe = W - 1;
      if (xs > xe) continue;
      let iw = A * (xs + 0.5) + Bc * py + C;
      let p = y * W + xs;
      for (let x = xs; x <= xe; x++, p++, iw += A) {
        if (iw <= 0) continue;
        const d = depth[p];
        if (!noDepth && (decal ? iw < d / (1 + DECAL_BIAS * d) : iw <= d)) continue;
        if (once) {
          if (mask[p]) continue;
          mask[p] = 1;
        }
        let r = R;
        let g = G;
        let b = B;
        if (fogInv > 0) {
          let f = (1 / iw - fogNear) * fogInv;
          if (f > 0) {
            if (f > fogMax) f = fogMax;
            r += (fr - r) * f;
            g += (fg - g) * f;
            b += (fb - b) * f;
          }
        }
        const q = p * 4;
        if (additive) {
          color[q] += r * opacity;
          color[q + 1] += g * opacity;
          color[q + 2] += b * opacity;
        } else if (opaque) {
          color[q] = r;
          color[q + 1] = g;
          color[q + 2] = b;
        } else {
          color[q] += (r - color[q]) * opacity;
          color[q + 1] += (g - color[q + 1]) * opacity;
          color[q + 2] += (b - color[q + 2]) * opacity;
        }
        if (zwrite) depth[p] = iw;
      }
    }
  }

  _drawLines(o) {
    const g = o.geometry;
    const mat = o.material;
    const n = this._transform(g, o.matrixWorld);
    const clip = this._clip;
    const index = g.index ? g.index.array : null;
    const range = g.drawRange;
    const total = index ? index.length : n;
    const end = Math.min(total, range.count === Infinity ? total : range.start + range.count);
    const step = o.isLineSegments ? 2 : 1;
    const c = mat.color || _color.set(0xffffff);
    const R = lin2srgb(c.r);
    const G = lin2srgb(c.g);
    const B = lin2srgb(c.b);
    const opacity = mat.transparent ? mat.opacity : 1;
    if (opacity <= 0.003) return;
    const hw = this.width / 2;
    const hh = this.height / 2;
    const seg = (a, b) => {
      let wa = clip[a * 4 + 3];
      let wb = clip[b * 4 + 3];
      if (wa < NEAR_W && wb < NEAR_W) return;
      let xa = clip[a * 4], ya = clip[a * 4 + 1];
      let xb = clip[b * 4], yb = clip[b * 4 + 1];
      if (wa < NEAR_W || wb < NEAR_W) {
        const t = (NEAR_W - wa) / (wb - wa);
        const x = xa + (xb - xa) * t;
        const y = ya + (yb - ya) * t;
        if (wa < NEAR_W) { xa = x; ya = y; wa = NEAR_W; } else { xb = x; yb = y; wb = NEAR_W; }
      }
      this._line(hw + (xa / wa) * hw, hh - (ya / wa) * hh, 1 / wa, hw + (xb / wb) * hw, hh - (yb / wb) * hh, 1 / wb, R, G, B, opacity, mat.depthTest !== false);
    };
    for (let i = Math.max(0, range.start); i + 1 < end; i += step) {
      seg(index ? index[i] : i, index ? index[i + 1] : i + 1);
    }
    if (o.isLineLoop && end - range.start > 2) seg(index ? index[end - 1] : end - 1, index ? index[range.start] : range.start);
  }

  _line(x0, y0, i0, x1, y1, i1, R, G, B, opacity, depthTest) {
    const W = this.width;
    const H = this.height;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const steps = Math.min(4 * (W + H), Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
    if (!Number.isFinite(steps)) return;
    const color = this.color;
    const depth = this.depth;
    for (let s = 0; s <= steps; s++) {
      const t = steps ? s / steps : 0;
      const x = Math.round(x0 + dx * t - 0.5);
      const y = Math.round(y0 + dy * t - 0.5);
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const iw = i0 + (i1 - i0) * t;
      const p = y * W + x;
      const d = depth[p];
      if (depthTest && iw < d / (1 + DECAL_BIAS * d)) continue;
      const q = p * 4;
      color[q] += (R - color[q]) * opacity;
      color[q + 1] += (G - color[q + 1]) * opacity;
      color[q + 2] += (B - color[q + 2]) * opacity;
    }
  }

  _drawPoints(o) {
    const g = o.geometry;
    const mat = o.material;
    const n = this._transform(g, o.matrixWorld);
    const clip = this._clip;
    const range = g.drawRange;
    const end = Math.min(n, range.count === Infinity ? n : range.start + range.count);
    const colors = mat.vertexColors && g.attributes.color ? g.attributes.color.array : null;
    const c = mat.color || _color.set(0xffffff);
    const opacity = mat.transparent ? mat.opacity : 1;
    const W = this.width;
    const H = this.height;
    const hw = W / 2;
    const hh = H / 2;
    const color = this.color;
    const depth = this.depth;
    // PointsMaterial size is in world units when sizeAttenuation is on.
    const focal = hh; // pixels per unit at w = 1 for a 90 degree fov; close enough for sparkles
    for (let i = Math.max(0, range.start); i < end; i++) {
      const w = clip[i * 4 + 3];
      if (w < NEAR_W) continue;
      const iw = 1 / w;
      const sx = hw + clip[i * 4] * iw * hw;
      const sy = hh - clip[i * 4 + 1] * iw * hh;
      const size = mat.sizeAttenuation === false ? mat.size * 0.5 : Math.max(1, mat.size * focal * iw * 1.6);
      const half = Math.min(6, size / 2);
      const x0 = Math.max(0, Math.round(sx - half));
      const x1 = Math.min(W - 1, Math.round(sx + half) - 1);
      const y0 = Math.max(0, Math.round(sy - half));
      const y1 = Math.min(H - 1, Math.round(sy + half) - 1);
      let r = c.r;
      let gg = c.g;
      let b = c.b;
      if (colors) {
        r *= colors[i * 3];
        gg *= colors[i * 3 + 1];
        b *= colors[i * 3 + 2];
      }
      const R = lin2srgb(r);
      const G = lin2srgb(gg);
      const B = lin2srgb(b);
      for (let y = y0; y <= Math.max(y0, y1); y++) {
        for (let x = x0; x <= Math.max(x0, x1); x++) {
          if (x < 0 || y < 0 || x >= W || y >= H) continue;
          const p = y * W + x;
          if (iw <= depth[p]) continue;
          const q = p * 4;
          color[q] += (R - color[q]) * opacity;
          color[q + 1] += (G - color[q + 1]) * opacity;
          color[q + 2] += (B - color[q + 2]) * opacity;
        }
      }
    }
  }

  /* The parts of the WebGLRenderer interface the game calls. */
  setPixelRatio() {}
  setAnimationLoop() {}
  dispose() {}
}

const _poly = new Float32Array(3 * 6);
/** Sutherland-Hodgman against w >= NEAR_W. Returns [x/w, y/w, 1/w, ...] for 3 or 4 vertices. */
function clipNear(clip, a, b, c) {
  const idx = [a, b, c];
  let n = 0;
  for (let i = 0; i < 3; i++) {
    const p = idx[i];
    const q = idx[(i + 1) % 3];
    const wp = clip[p * 4 + 3];
    const wq = clip[q * 4 + 3];
    const pin = wp >= NEAR_W;
    const qin = wq >= NEAR_W;
    if (pin) {
      _poly[n++] = clip[p * 4] / wp;
      _poly[n++] = clip[p * 4 + 1] / wp;
      _poly[n++] = 1 / wp;
    }
    if (pin !== qin) {
      const t = (NEAR_W - wp) / (wq - wp);
      const x = clip[p * 4] + (clip[q * 4] - clip[p * 4]) * t;
      const y = clip[p * 4 + 1] + (clip[q * 4 + 1] - clip[p * 4 + 1]) * t;
      _poly[n++] = x / NEAR_W;
      _poly[n++] = y / NEAR_W;
      _poly[n++] = 1 / NEAR_W;
    }
  }
  return _poly.subarray(0, n);
}

/** Linear colour value (0..1) to an sRGB byte. */
const LUT = new Uint8Array(1025);
for (let i = 0; i <= 1024; i++) {
  const v = i / 1024;
  LUT[i] = Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
}
function lin2srgb(v) {
  return LUT[v <= 0 ? 0 : v >= 1 ? 1024 : (v * 1024) | 0];
}
