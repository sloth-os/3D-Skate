import * as THREE from 'three';

// First deployment check: is WebGL available, and does the build pipeline work?
const text = document.getElementById('boot-text');
try {
  const canvas = document.getElementById('view');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1b33);
  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, 2, 6);
  camera.lookAt(0, 0.5, 0);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x224466, 2));
  const mesh = new THREE.Mesh(new THREE.TorusKnotGeometry(1, 0.3, 120, 16), new THREE.MeshStandardMaterial({ color: 0x5ad1ff }));
  mesh.position.y = 1;
  scene.add(mesh);
  renderer.setAnimationLoop((t) => {
    mesh.rotation.y = t / 1000;
    renderer.render(scene, camera);
  });
  const gl = renderer.getContext();
  text.textContent = `WebGL ready (${gl.getParameter(gl.VERSION)}). The rink is being built.`;
} catch (err) {
  text.textContent = 'WebGL is not available: ' + err.message;
}
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js').then(
    () => { text.textContent += ' Offline cache installed.'; },
    (e) => { text.textContent += ' Service worker failed: ' + e.message; },
  );
}
