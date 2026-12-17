import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { SoftRenderer } from '../src/gfx/soft.js';
import { Stage } from '../src/gfx/stage.js';
import { ENVIRONMENTS } from '../src/gfx/world.js';

const px = (r, x, y) => {
  const i = (y * r.width + x) * 4;
  return [r.color[i], r.color[i + 1], r.color[i + 2]];
};

const quad = (color, z, opts = {}) => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color, ...opts }));
  m.position.z = z;
  return m;
};

const view = () => {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  camera.position.set(0, 0, 5);
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();
  const r = new SoftRenderer(null);
  r.setSize(64, 64);
  return { scene, camera, r };
};

describe('software renderer', () => {
  it('fills a triangle and leaves the background alone', () => {
    const { scene, camera, r } = view();
    scene.add(quad(0xff0000, 0));
    r.render(scene, camera);
    const [cr, cg, cb] = px(r, 32, 32);
    expect(cr).toBeGreaterThan(240);
    expect(cg).toBeLessThan(10);
    expect(cb).toBeLessThan(10);
    expect(px(r, 2, 2)).toEqual([0, 0, 0]);
    expect(r.info.triangles).toBe(2);
  });

  it('draws the nearer surface in front whatever the order in the scene', () => {
    for (const order of [0, 1]) {
      const { scene, camera, r } = view();
      const near = quad(0x00ff00, 1);
      const far = quad(0xff0000, -1);
      scene.add(...(order ? [near, far] : [far, near]));
      r.render(scene, camera);
      const [cr, cg] = px(r, 32, 32);
      expect(cg).toBeGreaterThan(240);
      expect(cr).toBeLessThan(10);
    }
  });

  it('blends see-through surfaces over what is behind', () => {
    const { scene, camera, r } = view();
    scene.add(quad(0xffffff, 0, { transparent: true, opacity: 0.5 }));
    r.render(scene, camera);
    const [v] = px(r, 32, 32);
    expect(v).toBeGreaterThan(90);
    expect(v).toBeLessThan(200);
  });

  it('skips what is behind the camera without failing', () => {
    const { scene, camera, r } = view();
    scene.add(quad(0xff0000, 20));
    const crossing = quad(0x0000ff, 0);
    crossing.rotation.x = Math.PI / 2; // lies along the view axis, through the near plane
    crossing.scale.set(1, 20, 1);
    crossing.material.side = THREE.DoubleSide;
    scene.add(crossing);
    expect(() => r.render(scene, camera)).not.toThrow();
  });

  it('lights surfaces by the angle to the light', () => {
    const { scene, camera, r } = view();
    r.light.set(0, 0, 1);
    r.ambient = 0.2;
    const facing = new THREE.Mesh(new THREE.PlaneGeometry(1, 2), new THREE.MeshLambertMaterial({ color: 0xffffff }));
    facing.position.x = -0.6;
    const tilted = facing.clone();
    tilted.position.x = 0.6;
    tilted.rotation.y = 1.2;
    scene.add(facing, tilted);
    r.render(scene, camera);
    expect(px(r, 24, 32)[0]).toBeGreaterThan(px(r, 40, 32)[0] + 30);
  });
});

describe('stage', () => {
  it('builds every rink and draws it with the software renderer', () => {
    const stage = new Stage(null, { forceSoft: true });
    expect(stage.soft).toBe(true);
    stage.resize(160, 90, 1);
    for (const id of Object.keys(ENVIRONMENTS)) {
      const env = stage.setWorld(id);
      expect(env.id).toBe(id);
      stage.update(1 / 60, 1, env);
      stage.render();
      expect(stage.renderer.info.triangles).toBeGreaterThan(800);
      // the picture is not one flat colour
      const c = stage.renderer.color;
      let differ = 0;
      for (let i = 4; i < c.length; i += 4 * 97) if (c[i] !== c[0] || c[i + 1] !== c[1] || c[i + 2] !== c[2]) differ++;
      expect(differ).toBeGreaterThan(20);
    }
    stage.dispose();
  });
});
