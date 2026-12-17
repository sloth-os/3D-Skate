/**
 * Sound made on the spot with the Web Audio API, so there are no audio files to
 * download: the hiss of a blade on ice, the scrape of a stop, the thud of a landing,
 * chimes for goals and a crowd.
 */
export class Sound {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.volume = 0.7;
    this.ready = false;
  }

  /** Browsers only allow sound after a tap or key press: call this from one. */
  unlock() {
    if (this.ready) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return;
    try {
      const ctx = (this.ctx = new AC());
      this.master = ctx.createGain();
      this.master.gain.value = this.enabled ? this.volume : 0;
      this.master.connect(ctx.destination);
      // two seconds of white noise, shared by every noisy sound
      const len = ctx.sampleRate * 2;
      this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      let seed = 1234567;
      for (let i = 0; i < len; i++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        d[i] = seed / 2147483648 - 1;
      }
      // continuous glide: noise through a band-pass whose pitch follows the speed
      this.glide = this._loop(900, 0.7);
      // continuous scrape: brighter, for stops and skids
      this.scrape = this._loop(2600, 0.5);
      // the wind in your ears at speed
      this.wind = this._loop(320, 0.4);
      // crowd murmur
      this.crowd = this._loop(520, 0.25);
      this.ready = true;
    } catch {
      this.ctx = null;
    }
  }

  _loop(freq, q) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(this.master);
    src.start();
    return { filter, gain };
  }

  setEnabled(on) {
    this.enabled = on;
    if (this.ready) this.master.gain.setTargetAtTime(on ? this.volume : 0, this.ctx.currentTime, 0.05);
  }

  setVolume(v) {
    this.volume = v;
    if (this.ready && this.enabled) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  /** Follow the skater every frame. */
  update(sim, crowdLevel = 0) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const onIce = sim.mode === 'skate' || sim.mode === 'spin';
    const edge = Math.min(1, Math.abs(sim.lean) * 1.6);
    const spin = sim.mode === 'spin' ? Math.min(1, Math.abs(sim.spin.omega) / 20) : 0;
    const glide = onIce ? Math.min(0.2, sim.v * 0.016) * (0.55 + 0.6 * edge) + spin * 0.12 : 0;
    this.glide.gain.gain.setTargetAtTime(glide, t, 0.06);
    this.glide.filter.frequency.setTargetAtTime(600 + sim.v * 120 + edge * 500 + spin * 1500, t, 0.08);
    const scraping = onIce ? Math.max(sim.stop.hockey, sim.stop.plow * 0.7, sim.slipping ? 0.8 : 0) * Math.min(1, sim.v / 3) : 0;
    this.scrape.gain.gain.setTargetAtTime(scraping * 0.32, t, 0.03);
    this.wind.gain.gain.setTargetAtTime(Math.min(0.16, Math.max(0, sim.v - 3) * 0.018), t, 0.2);
    this.crowd.gain.gain.setTargetAtTime(crowdLevel * 0.1, t, 0.4);
  }

  silence() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    for (const l of [this.glide, this.scrape, this.wind, this.crowd]) l.gain.gain.setTargetAtTime(0, t, 0.05);
  }

  _burst(freq, q, peak, attack, decay, type = 'bandpass') {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loopStart = Math.random() * 1.5;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random() * 1.5, attack + decay + 0.05);
  }

  _tone(freq, peak, decay, delay = 0, type = 'sine', slide = 0) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + decay);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + decay + 0.05);
  }

  /** React to the skating model's events. */
  event(ev) {
    switch (ev.type) {
      case 'stroke':
        this._burst(1500, 0.8, 0.16 + 0.12 * (ev.knee || 0), 0.05, 0.26);
        break;
      case 'takeoff':
        this._burst(ev.toe ? 3200 : 1800, 1.2, 0.3, 0.008, 0.12);
        if (ev.toe) this._tone(180, 0.2, 0.08, 0, 'triangle', 0.5);
        break;
      case 'jump':
        if (ev.landing === 'fall') break;
        this._tone(95, 0.5, 0.16, 0, 'sine', 0.5);
        this._burst(2200, 0.7, 0.3, 0.01, 0.3);
        break;
      case 'fall':
        this._tone(70, 0.7, 0.3, 0, 'sine', 0.4);
        this._burst(500, 0.6, 0.4, 0.01, 0.4, 'lowpass');
        break;
      case 'boards':
        this._tone(110, 0.5, 0.2, 0, 'triangle', 0.6);
        this._burst(300, 0.8, 0.35, 0.005, 0.25, 'lowpass');
        break;
      case 'turn':
        this._burst(2800, 2, 0.14, 0.01, 0.1);
        break;
      case 'spin-start':
        this._burst(2400, 1.5, 0.18, 0.03, 0.3);
        break;
      default:
    }
  }

  goal() {
    this._tone(880, 0.16, 0.35);
    this._tone(1318.5, 0.14, 0.5, 0.09);
  }

  good() {
    this._tone(659.3, 0.14, 0.3);
    this._tone(987.8, 0.12, 0.4, 0.07);
  }

  bad() {
    this._tone(220, 0.16, 0.3, 0, 'triangle', 0.7);
  }

  click() {
    this._tone(520, 0.07, 0.06, 0, 'triangle');
  }

  /** One rising note per star. */
  stars(n) {
    const notes = [523.25, 659.25, 783.99];
    for (let i = 0; i < n; i++) this._tone(notes[i], 0.2, 0.6, 0.28 * i, 'triangle');
    if (n === 3) this._tone(1046.5, 0.16, 0.9, 0.84);
  }

  cheer(amount = 1) {
    this._burst(900, 0.3, 0.22 * amount, 0.25, 1.6);
    this._burst(2200, 0.4, 0.12 * amount, 0.3, 1.2);
  }
}
