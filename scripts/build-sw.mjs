/**
 * Post-build step: writes dist/sw.js with the list of every built file (the precache
 * manifest) and a version hash, so each deployment gets a fresh offline cache.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = join(root, 'dist');

function walk(dir, out = []) {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const files = walk(dist)
  .map((p) => relative(dist, p).split(sep).join('/'))
  .filter((f) => f !== 'sw.js' && !f.endsWith('.map') && !f.startsWith('.'));

const hash = createHash('sha256');
for (const f of files) {
  hash.update(f);
  hash.update(readFileSync(join(dist, f)));
}
const template = readFileSync(join(root, 'src', 'sw.js'), 'utf8');
hash.update(template);
const version = hash.digest('hex').slice(0, 12);

// "./" is the page itself (https://host/repo/), the rest are files next to it.
const precache = ['./', ...files.map((f) => './' + f)];

let out = template;
const swap = (needle, value) => {
  if (!out.includes(needle)) throw new Error(`build-sw: "${needle}" not found in src/sw.js`);
  out = out.replace(needle, value);
};
swap("const VERSION = 'dev';", `const VERSION = ${JSON.stringify(version)};`);
swap('const PRECACHE = [];', `const PRECACHE = ${JSON.stringify(precache, null, 2)};`);
writeFileSync(join(dist, 'sw.js'), out);

const bytes = files.reduce((n, f) => n + statSync(join(dist, f)).size, 0);
console.log(`service worker: version ${version}, ${precache.length} files precached, ${(bytes / 1024).toFixed(0)} kB`);
