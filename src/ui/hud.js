/**
 * The heads-up display while skating: goals, the coach's words, a physics panel, a body
 * panel (knee bend, balance, where the weight sits on the blades, working muscles), a
 * mini map of the tracings, and pop-ups for jumps, spins and turns.
 */
import { G, DEG, TAU, iceFriction, gripAngle, toKmh, toMph, radiusForLean } from '../sim/physics.js';
import { describeEdge } from '../sim/naming.js';
import { boundsOutline } from '../sim/bounds.js';

const MUSCLES = [
  ['quad', 'Quads'],
  ['glute', 'Glutes'],
  ['abductor', 'Hip abductors'],
  ['adductor', 'Adductors'],
  ['hamstring', 'Hamstrings'],
  ['calf', 'Calves'],
];

const EDGE_CSS = { O: '#2fb8ff', I: '#ff9a2e', flat: '#dfe9f5', air: 'transparent' };

const el = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
};

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export class Hud {
  constructor(root) {
    this.root = root;
    this.units = 'metric';
    root.innerHTML = `
      <div class="hud-top">
        <section class="panel goals" aria-live="polite">
          <header><strong data-el="title"></strong><span class="timer" data-el="timer"></span></header>
          <ol data-el="goals"></ol>
        </section>
        <div class="banner-slot"><div class="banner" data-el="banner" role="status"></div></div>
        <section class="panel map">
          <canvas data-el="map" width="232" height="126" aria-label="Map of the rink with your tracings"></canvas>
          <div class="legend"><i style="background:#2fb8ff"></i>outside edge <i style="background:#ff9a2e"></i>inside edge</div>
        </section>
      </div>
      <div class="feed" data-el="feed" aria-live="polite"></div>
      <div class="hud-bottom">
        <section class="panel physics">
          <h3>Physics</h3>
          <div class="big"><b data-el="speed">0</b><span data-el="speedUnit">km/h</span></div>
          <dl>
            <dt>Lean</dt><dd data-el="lean"></dd>
            <dt>Curve radius</dt><dd data-el="radius"></dd>
            <dt>Sideways pull</dt><dd data-el="gforce"></dd>
            <dt>Edge</dt><dd data-el="edge"></dd>
            <dt>Ice</dt><dd data-el="ice"></dd>
            <dt data-el="ctxLabel">Energy</dt><dd data-el="ctx"></dd>
          </dl>
          <p class="formula" data-el="formula"></p>
        </section>
        <div class="centre">
          <div class="meter" data-el="meter" hidden><span data-el="meterLabel"></span><div class="bar"><i data-el="meterFill"></i><em data-el="meterMark"></em></div><b data-el="meterValue"></b></div>
          <p class="caption" data-el="caption" role="status"></p>
          <p class="tip" data-el="tip" role="status"></p>
          <div class="keys" data-el="keys"></div>
        </div>
        <section class="panel body">
          <h3>Body</h3>
          <div class="body-grid">
            <div class="vbar" title="Knee bend"><i data-el="kneeFill"></i><em class="zone"></em><span>knees</span></div>
            <div class="vbar bal" title="Balance"><i data-el="balFill"></i><span>balance</span></div>
            <canvas data-el="feet" width="132" height="112" aria-label="Where your weight sits on the blades"></canvas>
          </div>
          <dl>
            <dt>Knee angle</dt><dd data-el="kneeAngle"></dd>
            <dt>Centre of mass</dt><dd data-el="com"></dd>
            <dt>Weight</dt><dd data-el="weight"></dd>
          </dl>
          <div class="muscles" data-el="muscles">${MUSCLES.map(([k, label]) => `<div class="muscle"><span>${label}</span><div><i data-m="${k}L"></i><i data-m="${k}R"></i></div></div>`).join('')}<div class="muscle"><span>Core</span><div class="one"><i data-m="core"></i></div></div></div>
        </section>
      </div>`;
    this.el = {};
    for (const e of root.querySelectorAll('[data-el]')) this.el[e.dataset.el] = e;
    this.muscleEls = {};
    for (const e of root.querySelectorAll('[data-m]')) this.muscleEls[e.dataset.m] = e;
    this.mapCtx = this.el.map.getContext?.('2d') || null;
    this.feetCtx = this.el.feet.getContext?.('2d') || null;
    this._slow = 0;
    this._bannerT = 0;
    this._tipT = 0;
    this._goalKey = '';
    this._outline = null;
    this._outlineKey = '';
    this.compact = false;
  }

  show(on) {
    this.root.hidden = !on;
  }

  setTitle(title) {
    this.el.title.textContent = title;
  }

  setKeys(keys = []) {
    this.el.keys.innerHTML = keys.map(([k, what]) => `<span><kbd>${esc(k)}</kbd>${esc(what)}</span>`).join('');
  }

  setCaption(text) {
    if (this._caption === text) return;
    this._caption = text;
    this.el.caption.textContent = text || '';
    this.el.caption.classList.toggle('on', !!text);
  }

  tip(text) {
    this.el.tip.textContent = text;
    this.el.tip.classList.add('on');
    this._tipT = 6.5;
  }

  banner(text, kind = 'info', seconds = 2.6) {
    const b = this.el.banner;
    b.textContent = text;
    b.className = `banner on ${kind}`;
    this._bannerT = seconds;
  }

  feed(text, kind = 'info') {
    const item = el('div', `feed-item ${kind}`);
    item.textContent = text;
    this.el.feed.prepend(item);
    while (this.el.feed.children.length > 6) this.el.feed.lastChild.remove();
    setTimeout(() => item.classList.add('out'), 5200);
    setTimeout(() => item.remove(), 6000);
  }

  clear() {
    this.el.feed.innerHTML = '';
    this.el.banner.className = 'banner';
    this.el.tip.classList.remove('on');
    this.setCaption('');
    this._goalKey = '';
    this.el.goals.innerHTML = '';
    this.el.timer.textContent = '';
  }

  speedText(v) {
    return this.units === 'imperial' ? `${toMph(v).toFixed(1)} mph` : `${toKmh(v).toFixed(1)} km/h`;
  }

  _goals(runner, extra) {
    const list = runner ? runner.goals : extra || [];
    const key = list.map((g) => g.text).join('|');
    if (key !== this._goalKey) {
      this._goalKey = key;
      this.el.goals.innerHTML = list.map((g) => `<li><span>${esc(g.text)}</span><div class="bar"><i></i></div></li>`).join('');
    }
    const items = this.el.goals.children;
    const idx = runner ? runner.index : -1;
    for (let i = 0; i < list.length; i++) {
      const g = list[i];
      const li = items[i];
      if (!li) continue;
      li.className = g.done ? 'done' : i === idx || (runner && g.parallel) ? 'now' : '';
      li.querySelector('i').style.width = `${Math.round((g.done ? 1 : g.progress) * 100)}%`;
    }
    if (runner) {
      const left = runner.timeLeft;
      this.el.timer.textContent = left != null ? `${Math.ceil(left)} s left` : `${runner.ctx.t.toFixed(0)} s`;
    }
  }

  /**
   * @param {object} f  { sim, bio, muscles, runner, env, dt, trails, props, coach, goals }
   */
  update(f) {
    const { sim, bio, dt } = f;
    if (this._bannerT > 0 && (this._bannerT -= dt) <= 0) this.el.banner.classList.remove('on');
    if (this._tipT > 0 && (this._tipT -= dt) <= 0) this.el.tip.classList.remove('on');
    this._gauges(sim, f);
    this._slow -= dt;
    if (this._slow > 0) return;
    this._slow = 0.1;
    this._goals(f.runner, f.goals);
    this._physics(sim, f.env);
    this._body(sim, bio, f.muscles);
    this._map(f);
  }

  /** Bars that must feel immediate: knees, balance, jump load, spin speed. */
  _gauges(sim, f) {
    const e = this.el;
    e.kneeFill.style.height = `${Math.round(sim.knee * 100)}%`;
    const bal = Math.max(0, sim.balance);
    e.balFill.style.height = `${Math.round(bal * 100)}%`;
    e.balFill.style.background = bal > 0.5 ? '#4ade80' : bal > 0.25 ? '#facc15' : '#f87171';
    let label = '';
    let fill = 0;
    let value = '';
    let mark = -1;
    if (sim.mode === 'skate' && sim.jump.loading) {
      label = 'Jump spring';
      fill = sim.jump.load;
      value = `${Math.round(fill * 100)}%`;
    } else if (sim.mode === 'spin') {
      const rps = Math.abs(sim.spin.omega) / TAU;
      label = `Spin: ${sim.spin.position}`;
      fill = Math.min(1, rps / 6);
      value = `${rps.toFixed(1)} rev/s`;
    } else if (sim.mode === 'air') {
      const j = sim.jump;
      label = 'Rotation';
      const target = Math.max(0.5, Math.ceil((j.angle / TAU) * 2) / 2);
      fill = Math.min(1, j.angle / TAU / 3.5);
      value = `${(j.angle / TAU).toFixed(2)} turns`;
      mark = target / 3.5;
    } else if (sim.mode === 'skate' && (sim.stop.hockey > 0.2 || sim.stop.plow > 0.2)) {
      label = sim.stop.hockey > 0.2 ? 'Hockey stop' : 'Snowplow';
      fill = Math.min(1, sim.v / 8);
      value = this.speedText(sim.v);
    }
    if (f.meter) ({ label, fill, value } = f.meter);
    e.meter.hidden = !label;
    if (label) {
      e.meterLabel.textContent = label;
      e.meterFill.style.width = `${Math.round(fill * 100)}%`;
      e.meterValue.textContent = value;
      e.meterMark.style.display = mark >= 0 ? 'block' : 'none';
      if (mark >= 0) e.meterMark.style.left = `${Math.min(100, mark * 100)}%`;
    }
  }

  _physics(sim, env) {
    const e = this.el;
    const imperial = this.units === 'imperial';
    e.speed.textContent = (imperial ? toMph(sim.v) : toKmh(sim.v)).toFixed(1);
    e.speedUnit.textContent = `${imperial ? 'mph' : 'km/h'} · ${sim.v.toFixed(1)} m/s`;
    const leanDeg = (sim.lean / DEG) * (sim.mode === 'skate' ? 1 : 0);
    const side = Math.abs(leanDeg) < 2 ? 'upright' : leanDeg > 0 ? 'to the left' : 'to the right';
    e.lean.textContent = Math.abs(leanDeg) < 2 ? 'upright' : `${Math.abs(leanDeg).toFixed(0)}° ${side}`;
    const r = radiusForLean(sim.v, sim.lean);
    const curving = sim.mode === 'skate' && sim.v > 0.8 && Math.abs(leanDeg) >= 2 && r < 200;
    e.radius.textContent = curving ? `${r.toFixed(1)} m` : 'straight';
    const g = Math.abs(sim.lateralAccel) / G;
    e.gforce.textContent = sim.mode === 'skate' ? `${g.toFixed(2)} g` : 'none';
    const code = sim.mode === 'air' ? 'in the air' : sim.mode === 'spin' ? 'spinning on one spot' : sim.mode === 'fall' ? 'down' : describeEdge(sim.edgeCode());
    e.edge.textContent = code + (sim.slipping ? ' (skidding!)' : sim.edgeHeld ? ' (at the limit)' : '');
    e.ice.textContent = `${env.iceTempC.toFixed(1)} °C · μ ${iceFriction(env).toFixed(4)} · holds ${(gripAngle(env) / DEG).toFixed(0)}°`;
    if (sim.mode === 'spin') {
      const sp = sim.spin;
      e.ctxLabel.textContent = 'Spin';
      e.ctx.textContent = `I ${sp.inertia.toFixed(2)} kg·m² · L ${sp.L.toFixed(1)}`;
      e.formula.textContent = `ω = L / I = ${sp.L.toFixed(1)} / ${sp.inertia.toFixed(2)} = ${(sp.L / sp.inertia).toFixed(1)} rad/s. Pull in (Shift) to shrink I and spin faster.`;
    } else if (sim.mode === 'air') {
      const j = sim.jump;
      e.ctxLabel.textContent = 'Jump';
      e.ctx.textContent = `${sim.y.toFixed(2)} m up · ${(Math.abs(j.omega) / TAU).toFixed(1)} rev/s`;
      e.formula.textContent = `Height = v² / 2g = ${j.vz0.toFixed(1)}² / 19.6 = ${((j.vz0 * j.vz0) / (2 * G)).toFixed(2)} m. Air time ${((2 * j.vz0) / G).toFixed(2)} s.`;
    } else {
      e.ctxLabel.textContent = 'Energy';
      e.ctx.textContent = `${(sim.kineticEnergy / 1000).toFixed(2)} kJ`;
      e.formula.textContent = curving
        ? `r = v² / (g·tan θ) = ${sim.v.toFixed(1)}² / (9.81 × tan ${Math.abs(leanDeg).toFixed(0)}°) = ${r.toFixed(1)} m`
        : 'Lean to curve: r = v² / (g·tan θ). More lean or less speed makes a tighter circle.';
    }
  }

  _body(sim, bio, muscles) {
    const e = this.el;
    if (bio) {
      const knee = sim.glideFoot === 'R' ? bio.angles.kneeR : sim.glideFoot === 'L' ? bio.angles.kneeL : (bio.angles.kneeL + bio.angles.kneeR) / 2;
      e.kneeAngle.textContent = `${knee.toFixed(0)}° bent`;
      e.com.textContent = `${bio.comHeight.toFixed(2)} m high`;
    }
    const sup = sim.support();
    const where = sup.fore > 0.4 ? 'ball of the foot' : sup.fore < -0.15 ? 'middle to heel' : 'middle of the blade';
    e.weight.textContent = sim.mode === 'air' ? 'airborne' : `${Math.round(sup.left * 100)}% left · ${where}`;
    if (muscles) {
      for (const k in this.muscleEls) {
        const v = Math.min(1, muscles[k] || 0);
        const m = this.muscleEls[k];
        m.style.width = `${Math.round(v * 100)}%`;
        m.style.background = v > 0.7 ? '#f87171' : v > 0.4 ? '#facc15' : '#38bdf8';
      }
    }
    this._feet(sim, sup);
  }

  /** Two blades from above: edge colour, where the weight sits, which foot is down. */
  _feet(sim, sup) {
    const c = this.feetCtx;
    if (!c) return;
    const W = 132;
    const H = 112;
    c.clearRect(0, 0, W, H);
    const edges = sim.edges();
    const fwd = sim.facing > 0;
    c.font = '10px system-ui, sans-serif';
    c.textAlign = 'center';
    c.fillStyle = '#9fb4cc';
    c.fillText(fwd ? '▲ forward' : '▼ backward', W / 2, 10);
    const lean = sim.mode === 'skate' ? sim.lean : 0;
    for (const side of ['L', 'R']) {
      const x = side === 'L' ? W / 2 - 26 : W / 2 + 26;
      const edge = edges[side];
      const down = edge !== 'air';
      c.save();
      c.translate(x, 58);
      // blades toe out a little; the picture is always "toes up"
      c.rotate((side === 'L' ? -1 : 1) * 0.08);
      c.lineWidth = 2;
      c.strokeStyle = down ? '#dfe9f5' : '#52657d';
      c.fillStyle = down ? 'rgba(223,233,245,0.14)' : 'transparent';
      c.beginPath();
      c.ellipse(0, 0, 13, 36, 0, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      if (down) {
        // the edge in use: the inside of each foot faces the other foot
        const inside = side === 'L' ? 1 : -1;
        const ex = edge === 'I' ? inside * 5 : edge === 'O' ? -inside * 5 : 0;
        c.strokeStyle = EDGE_CSS[edge] || EDGE_CSS.flat;
        c.lineWidth = 4;
        c.beginPath();
        c.moveTo(ex, -30);
        c.lineTo(ex, 30);
        c.stroke();
        // pressure point
        const share = side === 'L' ? sup.left : 1 - sup.left;
        if (share > 0.05) {
          c.fillStyle = '#fde047';
          c.beginPath();
          c.arc(ex, -sup.fore * 26, 3 + share * 6, 0, Math.PI * 2);
          c.fill();
        }
      }
      c.restore();
      c.fillStyle = down ? '#dfe9f5' : '#52657d';
      c.fillText(side, x, 108);
    }
    // lean indicator between the feet
    if (Math.abs(lean) > 0.03) {
      const dir = (lean > 0 ? -1 : 1) * (fwd ? 1 : -1);
      c.strokeStyle = '#f472b6';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(W / 2, 58);
      c.lineTo(W / 2 + dir * Math.min(20, Math.abs(lean) * 34), 58);
      c.stroke();
    }
  }

  _map(f) {
    const c = this.mapCtx;
    if (!c) return;
    const { sim, env } = f;
    const W = 232;
    const H = 126;
    const b = env.bounds;
    const key = JSON.stringify(b);
    if (key !== this._outlineKey) {
      this._outlineKey = key;
      this._outline = boundsOutline(b, 64);
    }
    const ext = b.type === 'rink' ? [b.halfL, b.halfW] : [b.radius * 1.12, b.radius * 1.12];
    const s = Math.min((W - 10) / (2 * ext[0]), (H - 10) / (2 * ext[1]));
    const X = (x) => W / 2 + x * s;
    const Y = (z) => H / 2 + z * s; // seen from above: -z is up the screen
    c.clearRect(0, 0, W, H);
    c.beginPath();
    this._outline.forEach(([x, z], i) => (i ? c.lineTo(X(x), Y(z)) : c.moveTo(X(x), Y(z))));
    c.closePath();
    c.fillStyle = 'rgba(223,238,255,0.16)';
    c.fill();
    c.strokeStyle = 'rgba(223,238,255,0.7)';
    c.lineWidth = 1.2;
    c.stroke();
    for (const p of f.props || []) {
      c.strokeStyle = 'rgba(96,165,250,0.9)';
      c.fillStyle = '#ff6a1a';
      if (p.type === 'circle') {
        c.beginPath();
        c.arc(X(p.x), Y(p.z), p.r * s, 0, Math.PI * 2);
        c.stroke();
      } else if (p.type === 'cone') c.fillRect(X(p.x) - 1.5, Y(p.z) - 1.5, 3, 3);
      else if (p.type === 'zone') {
        c.strokeStyle = 'rgba(74,222,128,0.9)';
        c.strokeRect(X(p.x - p.w / 2), Y(p.z + p.d / 2), p.w * s, p.d * s);
      }
    }
    if (f.trails) {
      c.lineWidth = 1;
      f.trails.forEachQuad((x0, z0, x1, z1, r, g, bl) => {
        c.strokeStyle = `rgb(${(r * 255) | 0},${(g * 255) | 0},${(bl * 255) | 0})`;
        c.beginPath();
        c.moveTo(X(x0), Y(z0));
        c.lineTo(X(x1), Y(z1));
        c.stroke();
      });
    }
    const dot = (a, color) => {
      c.fillStyle = color;
      c.beginPath();
      c.arc(X(a.x), Y(a.z), 3.2, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = color;
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(X(a.x), Y(a.z));
      c.lineTo(X(a.x + a.fx * 3.2), Y(a.z + a.fz * 3.2));
      c.stroke();
    };
    if (f.coach) dot(f.coach, '#e8505b');
    dot(sim, '#22d3ee');
  }
}
