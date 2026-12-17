import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createWorker } from '../scripts/sw-harness.mjs';

const template = readFileSync(new URL('../src/sw.js', import.meta.url), 'utf8');
const base = 'https://example.test/3D-Skate/';
const site = { 'index.html': '<html>game</html>', 'assets/app.js': 'js', 'assets/app.css': 'css', 'manifest.webmanifest': '{}' };

const build = (version, files = site) => {
  const source = template
    .replace("const VERSION = 'dev';", `const VERSION = ${JSON.stringify(version)};`)
    .replace('const PRECACHE = [];', `const PRECACHE = ${JSON.stringify(['./', ...Object.keys(files).map((f) => './' + f)])};`);
  const read = (url) => {
    const u = new URL(url);
    if (!u.href.startsWith(base)) return null;
    const p = u.pathname.slice(new URL(base).pathname.length) || 'index.html';
    return files[p] ?? null;
  };
  return createWorker(source, { scriptUrl: base + 'sw.js', read });
};

describe('service worker', () => {
  it('saves every file at install and serves the game with the network off', async () => {
    const w = build('v1');
    await w.install();
    await w.activate();
    w.setOnline(false);
    expect((await w.fetch(base, { mode: 'navigate' })).body).toBe('<html>game</html>');
    expect((await w.fetch(base + '?mode=free', { mode: 'navigate' })).ok).toBe(true);
    expect((await w.fetch(base + 'some/deep/link', { mode: 'navigate' })).body).toBe('<html>game</html>');
    for (const f of Object.keys(site)) expect((await w.fetch(base + f)).body).toBe(site[f]);
  });

  it('reports how much is cached', async () => {
    const w = build('v2');
    await w.install();
    let reply;
    await w.message('status', [{ postMessage: (m) => { reply = m; } }]);
    await new Promise((r) => setTimeout(r, 5));
    expect(reply).toMatchObject({ version: 'v2', total: 5, cached: 5 });
  });

  it('a new version clears the old cache only when it takes over', async () => {
    const w1 = build('old');
    await w1.install();
    await w1.activate();
    expect([...w1.stores.keys()]).toEqual(['3d-skate-old']);
    const source = template.replace("const VERSION = 'dev';", "const VERSION = 'new';").replace('const PRECACHE = [];', "const PRECACHE = ['./'];");
    // the same cache storage, as in one browser
    const w2 = createWorker(source, { scriptUrl: base + 'sw.js', read: () => '<html>new</html>' });
    for (const [k, v] of w1.stores) w2.stores.set(k, v);
    await w2.install();
    expect([...w2.stores.keys()].sort()).toEqual(['3d-skate-new', '3d-skate-old']);
    await w2.activate();
    expect([...w2.stores.keys()]).toEqual(['3d-skate-new']);
  });

  it('waits for the player before replacing a running version', async () => {
    const w = build('v3');
    await w.install();
    expect(w.state.skipped).toBeUndefined();
    await w.message('skip-waiting');
    expect(w.state.skipped).toBe(true);
  });

  it('leaves other sites and non-GET requests alone', async () => {
    const w = build('v4');
    await w.install();
    await w.activate();
    expect(await w.fetch('https://elsewhere.test/x.js')).toBeUndefined();
    expect(await w.fetch(base + 'assets/app.js', { method: 'POST' })).toBeUndefined();
  });
});
