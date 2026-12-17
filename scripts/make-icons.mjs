/**
 * Draws the app icon as SVG and renders the PNG sizes a PWA needs.
 * Run with "npm run icons"; the PNGs are committed so a normal build does not need this.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { Resvg } from '@resvg/resvg-js';

const out = fileURLToPath(new URL('../public/icons', import.meta.url));
mkdirSync(out, { recursive: true });

/** @param {boolean} maskable  full-bleed background with the art inside the safe zone */
function svg(maskable) {
  const r = maskable ? 0 : 112;
  const s = maskable ? 0.74 : 0.92; // art scale
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <radialGradient id="bg" cx="50%" cy="38%" r="75%">
      <stop offset="0" stop-color="#1c5fa8"/>
      <stop offset="0.55" stop-color="#0e2f5c"/>
      <stop offset="1" stop-color="#07111f"/>
    </radialGradient>
    <linearGradient id="ice" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#e9f6ff"/>
      <stop offset="1" stop-color="#9fd0f5"/>
    </linearGradient>
    <linearGradient id="boot" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffffff"/>
      <stop offset="1" stop-color="#cfe2f3"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="${r}" fill="url(#bg)"/>
  <g transform="translate(256 256) scale(${s}) translate(-256 -256)">
    <!-- a figure eight traced on the ice: two edges, two colours -->
    <ellipse cx="256" cy="396" rx="190" ry="70" fill="url(#ice)" opacity="0.16"/>
    <path d="M256 396 C 190 354, 92 364, 92 404 C 92 448, 196 452, 256 396" fill="none" stroke="#5ad1ff" stroke-width="10" stroke-linecap="round"/>
    <path d="M256 396 C 322 438, 420 428, 420 388 C 420 344, 316 340, 256 396" fill="none" stroke="#ffb454" stroke-width="10" stroke-linecap="round"/>
    <!-- figure skate -->
    <g transform="translate(256 200) rotate(-9) translate(-256 -214)">
      <path d="M176 86 h92 c8 0 14 6 14 14 v92 c40 10 84 22 100 52 c8 16 2 34 -18 34 H176 c-12 0 -20 -8 -20 -20 V106 c0 -12 8 -20 20 -20 z" fill="url(#boot)"/>
      <path d="M156 222 H330" stroke="#0e2f5c" stroke-width="8" opacity="0.25"/>
      <g stroke="#0e2f5c" stroke-width="7" stroke-linecap="round" opacity="0.7">
        <path d="M232 118 h50"/><path d="M232 146 h50"/><path d="M232 174 h50"/>
      </g>
      <!-- blade holders and the blade with its toe pick and rocker -->
      <path d="M192 278 v28 M340 278 v28" stroke="#dbe9f6" stroke-width="16" stroke-linecap="round"/>
      <path d="M150 308 Q 266 320 384 308 l 8 -18 l 12 3 l -6 30 Q 266 336 146 324 z" fill="#f4fbff"/>
    </g>
    <!-- ice spray -->
    <g fill="#ffffff" opacity="0.9">
      <circle cx="118" cy="300" r="7"/><circle cx="92" cy="276" r="5"/><circle cx="140" cy="268" r="4"/><circle cx="70" cy="312" r="4"/>
    </g>
  </g>
</svg>`;
}

function png(source, size) {
  return new Resvg(source, { fitTo: { mode: 'width', value: size } }).render().asPng();
}

const plain = svg(false);
const mask = svg(true);
writeFileSync(join(out, 'favicon.svg'), plain);
writeFileSync(join(out, 'icon-192.png'), png(plain, 192));
writeFileSync(join(out, 'icon-512.png'), png(plain, 512));
writeFileSync(join(out, 'maskable-512.png'), png(mask, 512));
writeFileSync(join(out, 'apple-touch-icon.png'), png(mask, 180));
console.log('icons written to public/icons');
