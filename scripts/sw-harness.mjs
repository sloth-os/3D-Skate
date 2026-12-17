/**
 * Runs the service worker in Node with a fake network and a fake Cache Storage, so the
 * build and the tests can prove that the site loads with the network switched off.
 */
import vm from 'node:vm';

class FakeResponse {
  constructor(body, init = {}) {
    this.body = body;
    this.status = init.status ?? 200;
    this.ok = this.status >= 200 && this.status < 300;
    this.type = init.type ?? 'basic';
    this.headers = init.headers || {};
  }
  clone() {
    return new FakeResponse(this.body, { status: this.status, type: this.type, headers: this.headers });
  }
}

class FakeRequest {
  constructor(url, init = {}) {
    this.url = typeof url === 'string' ? url : url.url;
    this.method = init.method || 'GET';
    this.mode = init.mode || 'cors';
    this.cache = init.cache || 'default';
  }
}

const strip = (u) => {
  const x = new URL(u);
  x.search = '';
  x.hash = '';
  return x.href;
};

class FakeCache {
  constructor(net) {
    this.map = new Map();
    this.net = net;
  }
  async addAll(reqs) {
    // Like the real thing: all or nothing.
    const got = [];
    for (const r of reqs) {
      const req = typeof r === 'string' ? new FakeRequest(r) : r;
      const res = await this.net(req);
      if (!res.ok) throw new TypeError('addAll failed for ' + req.url);
      got.push([req.url, res]);
    }
    for (const [u, res] of got) this.map.set(u, res);
  }
  async put(req, res) {
    this.map.set(typeof req === 'string' ? req : req.url, res);
  }
  async match(req, opts = {}) {
    const url = typeof req === 'string' ? req : req.url;
    if (this.map.has(url)) return this.map.get(url).clone();
    if (opts.ignoreSearch) {
      const want = strip(url);
      for (const [k, v] of this.map) if (strip(k) === want) return v.clone();
    }
    return undefined;
  }
  async keys() {
    return [...this.map.keys()].map((u) => new FakeRequest(u));
  }
}

/**
 * @param {string} source  service worker source code
 * @param {object} opts
 * @param {string} opts.scriptUrl  where the worker is served from
 * @param {(url: string) => (string|Uint8Array|null)} opts.read  returns the file body for a URL, or null for 404
 */
export function createWorker(source, { scriptUrl, read }) {
  const state = { online: true, fetches: [] };
  const listeners = {};
  const net = async (req) => {
    state.fetches.push(req.url);
    if (!state.online) throw new TypeError('Failed to fetch (offline)');
    const body = read(req.url);
    return body === null || body === undefined ? new FakeResponse('not found', { status: 404 }) : new FakeResponse(body);
  };
  const stores = new Map();
  const caches = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new FakeCache(net));
      return stores.get(name);
    },
    async keys() {
      return [...stores.keys()];
    },
    async delete(name) {
      return stores.delete(name);
    },
  };
  const self = {
    location: new URL(scriptUrl),
    addEventListener: (type, fn) => {
      (listeners[type] ||= []).push(fn);
    },
    skipWaiting: async () => {
      state.skipped = true;
    },
    clients: { claim: async () => { state.claimed = true; } },
  };
  const context = vm.createContext({ self, caches, fetch: net, URL, Request: FakeRequest, Response: FakeResponse, console, Promise });
  vm.runInContext(source, context, { filename: 'sw.js' });

  const dispatch = async (type, extra = {}) => {
    const waits = [];
    let response;
    const event = {
      ...extra,
      waitUntil: (p) => waits.push(p),
      respondWith: (p) => {
        response = p;
      },
    };
    for (const fn of listeners[type] || []) fn(event);
    await Promise.all(waits);
    return response ? await response : undefined;
  };

  return {
    state,
    stores,
    install: () => dispatch('install'),
    activate: () => dispatch('activate'),
    /** Returns the worker's response, or undefined if it let the request fall through. */
    fetch: (url, init) => dispatch('fetch', { request: new FakeRequest(url, init) }),
    message: (data, ports) => dispatch('message', { data, ports }),
    setOnline: (on) => {
      state.online = on;
    },
  };
}
