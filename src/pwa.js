/**
 * Progressive web app glue: registers the service worker that caches the whole game
 * for offline use, offers updates, and exposes the browser's "install" prompt.
 */
export class Pwa {
  /** @param {(event: string, data?: any) => void} notify */
  constructor(notify = () => {}) {
    this.notify = notify;
    this.registration = null;
    this.installEvent = null;
    this.installed = false;
    this.offlineReady = false;
    this.supported = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
  }

  get online() {
    return typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  }

  get canInstall() {
    return !!this.installEvent;
  }

  get standalone() {
    if (typeof window === 'undefined') return false;
    return window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
  }

  init({ register = true } = {}) {
    if (typeof window === 'undefined') return;
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.installEvent = e;
      this.notify('installable');
    });
    window.addEventListener('appinstalled', () => {
      this.installEvent = null;
      this.installed = true;
      this.notify('installed');
    });
    window.addEventListener('online', () => this.notify('online'));
    window.addEventListener('offline', () => this.notify('offline'));
    if (!this.supported || !register) return;
    const start = async () => {
      try {
        const hadController = !!navigator.serviceWorker.controller;
        const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
        this.registration = reg;
        const watch = (worker) => {
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller && hadController) this.notify('update', worker);
            if (worker.state === 'activated') this._ready();
          });
        };
        if (reg.waiting && navigator.serviceWorker.controller) this.notify('update', reg.waiting);
        watch(reg.installing);
        reg.addEventListener('updatefound', () => watch(reg.installing));
        navigator.serviceWorker.addEventListener('controllerchange', () => {
          if (this._reloading) window.location.reload();
        });
        if (reg.active) this._ready();
      } catch (err) {
        this.notify('error', err);
      }
    };
    if (document.readyState === 'complete') start();
    else window.addEventListener('load', start, { once: true });
  }

  async _ready() {
    const s = await this.status();
    if (s && s.total > 0 && s.cached >= s.total && !this.offlineReady) {
      this.offlineReady = true;
      this.notify('offline-ready', s);
    }
  }

  /** Ask the service worker what it has cached: { version, total, cached } or null. */
  status() {
    return new Promise((resolve) => {
      const sw = this.registration?.active || (this.supported && navigator.serviceWorker.controller);
      if (!sw) return resolve(null);
      const ch = new MessageChannel();
      const timer = setTimeout(() => resolve(null), 2500);
      ch.port1.onmessage = (e) => {
        clearTimeout(timer);
        resolve(e.data);
      };
      try {
        sw.postMessage('status', [ch.port2]);
      } catch {
        clearTimeout(timer);
        resolve(null);
      }
    });
  }

  /** Switch to the new version that is waiting. */
  applyUpdate(worker = this.registration?.waiting) {
    if (!worker) return;
    this._reloading = true;
    worker.postMessage('skip-waiting');
  }

  /** Show the browser's install prompt. Resolves to 'accepted', 'dismissed' or 'unavailable'. */
  async install() {
    const e = this.installEvent;
    if (!e) return 'unavailable';
    e.prompt();
    const choice = await e.userChoice.catch(() => null);
    this.installEvent = null;
    return choice?.outcome || 'dismissed';
  }
}
