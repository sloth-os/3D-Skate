/**
 * Checks the built site in dist/ before it is published:
 *   1. the page only loads files that ship with it (no CDN, no external fonts),
 *   2. the web app manifest is installable (name, start_url, display, PNG icons),
 *   3. the service worker precaches every file, and
 *   4. with the network switched off, the page and every file still load.
 */
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWorker } from './sw-harness.mjs';

const dist = fileURLToPath(new URL('../dist', import.meta.url));
const problems = [];
const ok = [];
const check = (cond, good, bad) => (cond ? ok.push(good) : problems.push(bad || good));

function walk(dir, out = []) {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(relative(dist, p).split(sep).join('/'));
  }
  return out;
}

if (!existsSync(join(dist, 'index.html'))) {
  console.error('verify-dist: dist/index.html is missing. Run "npm run build" first.');
  process.exit(1);
}
const files = walk(dist);
const html = readFileSync(join(dist, 'index.html'), 'utf8');

/* 1. only local files */
const refs = [...html.matchAll(/\b(?:src|href)\s*=\s*"([^"]+)"/g)].map((m) => m[1]);
const external = refs.filter((r) => /^(?:https?:)?\/\//.test(r));
check(external.length === 0, 'index.html loads nothing from other sites', `index.html loads external files: ${external.join(', ')}`);
const absolute = refs.filter((r) => r.startsWith('/'));
check(absolute.length === 0, 'all links are relative (works under /<repo>/)', `root-absolute links would break under a sub-path: ${absolute.join(', ')}`);
for (const r of refs) {
  if (/^(?:https?:)?\/\//.test(r) || r.startsWith('#') || r.startsWith('data:') || r.startsWith('mailto:')) continue;
  const clean = r.replace(/^\.\//, '').split(/[?#]/)[0];
  if (clean === '') continue;
  check(files.includes(clean), `found ${clean}`, `index.html points to a missing file: ${r}`);
}
const code = files.filter((f) => /\.(?:js|css)$/.test(f) && f !== 'sw.js');
for (const f of code) {
  const text = readFileSync(join(dist, f), 'utf8');
  const cdn = text.match(/https?:\/\/(?:[a-z0-9.-]*(?:unpkg\.com|jsdelivr\.net|cdnjs\.cloudflare\.com|googleapis\.com|gstatic\.com))/i);
  check(!cdn, `${f} has no CDN links`, `${f} refers to a CDN: ${cdn && cdn[0]}`);
}

/* 2. manifest */
const manifestRef = (html.match(/<link[^>]+rel="manifest"[^>]+href="([^"]+)"/) || [])[1];
check(!!manifestRef, 'index.html links a web app manifest', 'index.html has no <link rel="manifest">');
if (manifestRef) {
  const mPath = manifestRef.replace(/^\.\//, '');
  const manifest = JSON.parse(readFileSync(join(dist, mPath), 'utf8'));
  check(!!manifest.name && !!manifest.short_name, 'manifest has name and short_name');
  check(['standalone', 'fullscreen', 'minimal-ui'].includes(manifest.display), 'manifest display mode is installable');
  check(typeof manifest.start_url === 'string' && !manifest.start_url.startsWith('/'), 'manifest start_url is relative', 'manifest start_url must be relative');
  const startFile = new URL(manifest.start_url, 'https://x.test/app/' + mPath).pathname.replace('/app/', '') || 'index.html';
  check(files.includes(startFile === '' ? 'index.html' : startFile), 'manifest start_url exists in the build', `start_url ${manifest.start_url} is not in the build`);
  const sizes = new Set();
  for (const icon of manifest.icons || []) {
    const p = new URL(icon.src, 'https://x.test/app/' + mPath).pathname.replace('/app/', '');
    if (!files.includes(p)) {
      problems.push(`manifest icon is missing: ${icon.src}`);
      continue;
    }
    if (p.endsWith('.png')) {
      const buf = readFileSync(join(dist, p));
      const w = buf.readUInt32BE(16);
      const h = buf.readUInt32BE(20);
      check(`${w}x${h}` === icon.sizes, `icon ${p} is ${icon.sizes}`, `icon ${p} is ${w}x${h} but the manifest says ${icon.sizes}`);
      sizes.add(`${icon.sizes}:${icon.purpose || 'any'}`);
    }
  }
  check(sizes.has('192x192:any') && sizes.has('512x512:any'), 'manifest has 192 and 512 px PNG icons', 'manifest needs 192x192 and 512x512 PNG icons');
  check([...sizes].some((s) => s.endsWith(':maskable')), 'manifest has a maskable icon', 'manifest needs a maskable icon');
}

/* 3. service worker precache */
check(files.includes('sw.js'), 'sw.js is in the build', 'dist/sw.js is missing');
if (files.includes('sw.js')) {
  const sw = readFileSync(join(dist, 'sw.js'), 'utf8');
  const list = JSON.parse((sw.match(/const PRECACHE = (\[[\s\S]*?\]);/) || [])[1] || '[]');
  const version = (sw.match(/const VERSION = "([0-9a-f]+)";/) || [])[1];
  check(!!version, `service worker version ${version}`, 'service worker has no build version');
  const listed = new Set(list.map((u) => u.replace(/^\.\//, '')));
  const missing = files.filter((f) => f !== 'sw.js' && !f.endsWith('.map') && !listed.has(f));
  check(missing.length === 0, `all ${files.length - 1} files are precached`, `not precached: ${missing.join(', ')}`);
  const ghosts = [...listed].filter((f) => f !== '' && !files.includes(f));
  check(ghosts.length === 0, 'precache list has no missing files', `precache lists files that do not exist: ${ghosts.join(', ')}`);

  /* 4. offline run */
  const base = 'https://example.github.io/3D-Skate/';
  const read = (url) => {
    const u = new URL(url);
    if (!u.href.startsWith(base)) return null;
    let p = u.pathname.slice(new URL(base).pathname.length);
    if (p === '') p = 'index.html';
    return files.includes(p) ? readFileSync(join(dist, p)) : null;
  };
  const worker = createWorker(sw, { scriptUrl: base + 'sw.js', read });
  try {
    await worker.install();
    await worker.activate();
    worker.setOnline(false);
    const page = await worker.fetch(base, { mode: 'navigate' });
    check(page && page.ok, 'offline: the page loads', 'offline: the page did not load');
    const deep = await worker.fetch(base + 'index.html?mode=free', { mode: 'navigate' });
    check(deep && deep.ok, 'offline: start_url with a query loads', 'offline: start_url with a query did not load');
    let bad = 0;
    for (const f of files) {
      if (f === 'sw.js' || f.endsWith('.map')) continue;
      const res = await worker.fetch(base + f);
      if (!res || !res.ok) {
        bad++;
        problems.push(`offline: ${f} did not load from the cache`);
      }
    }
    check(bad === 0, `offline: all ${files.length - 1} files load with the network off`);
  } catch (err) {
    problems.push('service worker failed in the offline run: ' + err.message);
  }
}

for (const line of ok) console.log('  ok  ' + line);
if (problems.length) {
  for (const line of problems) console.error('  FAIL ' + line);
  console.error(`verify-dist: ${problems.length} problem(s)`);
  process.exit(1);
}
console.log(`verify-dist: ${ok.length} checks passed`);
