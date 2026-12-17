import './style.css';
import { App } from './app.js';

const boot = document.getElementById('boot');
try {
  const params = new URLSearchParams(window.location.search);
  const app = new App({
    canvas: document.getElementById('view'),
    hud: document.getElementById('hud'),
    ui: document.getElementById('ui'),
    touch: document.getElementById('touch'),
    // ?renderer=soft tries the built-in compatibility renderer on any machine
    forceSoft: params.get('renderer') === 'soft',
    register: import.meta.env.PROD,
  });
  app.start();
  window.skate = app; // for curious people with the console open
  boot.classList.add('gone');
  setTimeout(() => boot.remove(), 700);
} catch (err) {
  console.error(err);
  document.getElementById('boot-text').textContent = `Sorry, the game could not start: ${err?.message || err}`;
}
