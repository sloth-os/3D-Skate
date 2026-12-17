/**
 * Menus and pages drawn over the rink: title, academy, lesson briefing, results, pause,
 * the free-skate ice lab, the "how skating works" page, settings and help.
 * Every button carries data-act; the app listens once and decides what happens.
 */
import { LESSONS } from '../game/lessons.js';
import { ENVIRONMENTS } from '../gfx/world.js';
import { CAMERA_NAMES } from '../gfx/camera.js';
import { G, DEG, HOLLOWS, iceFriction, gripAngle, spinInertia, landingLoad, dragK } from '../sim/physics.js';
import { esc } from './hud.js';
import { totalStars } from '../storage.js';

export const CONTROLS = [
  ['A / D or ← / →', 'Lean left or right. The lean is the turn: the deeper you lean, the tighter the curve.'],
  ['W or ↑ (hold)', 'Push. Strokes when you skate forward, C-cuts backward, crossovers while you lean.'],
  ['S or ↓ (hold)', 'Bend your knees to the ready stance. Keep holding to sink into a deep bend. Lower is steadier, stronger and softer on landings.'],
  ['Space (hold, release)', 'Jump. Hold to sink into the knee, release to spring. Hold W at take-off for a toe-pick jump.'],
  ['Shift (hold)', 'Tuck arms and free leg in: faster rotation in the air and in spins.'],
  ['R', 'Start or leave a spin. In a spin: S sits, W makes a camel.'],
  ['Q · E', 'Three-turn (one foot) · Mohawk (step): both change forward and backward.'],
  ['F · X', 'Hockey stop · Snowplow stop (hold).'],
  ['Z · C', 'Glide on the left · right foot alone.'],
  ['V', 'Change camera.'],
  ['P · B · T', 'Show forces · muscles at work · blade tracings.'],
  ['L · M', 'Slow motion · Sound on or off.'],
  ['I · N · H', 'Ice lab in free skate · Fresh ice · This list.'],
  ['Esc', 'Pause.'],
];

const star = (on) => `<span class="star${on ? ' on' : ''}" aria-hidden="true">★</span>`;
const stars = (n) => `<span class="stars" aria-label="${n} of 3 stars">${star(n > 0)}${star(n > 1)}${star(n > 2)}</span>`;

export function lessonUnlocked(state, i) {
  if (i === 0 || state.settings.unlockAll) return true;
  return (state.stars[LESSONS[i - 1].id] || 0) > 0;
}

export class Menus {
  /**
   * @param {HTMLElement} root
   * @param {(act: string, arg: string|undefined, el: HTMLElement) => void} onAct
   * @param {(key: string, value: any) => void} onSet
   */
  constructor(root, onAct, onSet) {
    this.root = root;
    this.screen = '';
    this.sci = { v: 6, r: 6, arms: 1, L: 22, vz: 2.6, rps: 3.5, temp: -5, hollow: 'standard', v0: 6 };
    root.addEventListener('click', (e) => {
      const t = e.target.closest('[data-act]');
      if (!t || t.disabled) return;
      e.preventDefault();
      onAct(t.dataset.act, t.dataset.arg, t);
    });
    const change = (e) => {
      const t = e.target;
      if (t.dataset.sci) {
        this.sci[t.dataset.sci] = t.type === 'range' ? Number(t.value) : t.value;
        this._science();
        return;
      }
      if (!t.dataset.set) return;
      const v = t.type === 'checkbox' ? t.checked : t.type === 'range' || t.dataset.num ? Number(t.value) : t.value;
      onSet(t.dataset.set, v);
      const out = t.parentElement.querySelector('output');
      if (out) out.textContent = t.dataset.fmt ? t.dataset.fmt.replace('#', t.value) : t.value;
    };
    root.addEventListener('input', change);
    root.addEventListener('change', change);
  }

  _show(name, html, cls = '') {
    this.screen = name;
    this.root.className = `screen-${name} ${cls}`;
    this.root.innerHTML = html;
    this.root.hidden = false;
    document.body.dataset.screen = name;
    this.root.querySelector('[autofocus]')?.focus({ preventScroll: true });
  }

  hide() {
    this.screen = '';
    delete document.body.dataset.screen;
    this.root.hidden = true;
    this.root.innerHTML = '';
  }

  /* ------------------------------------------------------------ title --- */
  title(state, info) {
    const n = totalStars(state);
    const next = LESSONS.find((l, i) => lessonUnlocked(state, i) && !(state.stars[l.id] > 0)) || LESSONS[0];
    this._show('title', `
      <div class="title-card">
        <p class="eyebrow">Ice skating academy</p>
        <h1>3D&nbsp;Skate</h1>
        <p class="lead">Learn real skating technique by doing it: edges, crossovers, stops, turns, spins and jumps, with the physics and the body mechanics shown as you skate.</p>
        <div class="btn-col">
          <button class="btn primary" data-act="lesson" data-arg="${next.id}" autofocus>${n ? 'Continue' : 'Start'}: ${esc(next.title)}</button>
          <button class="btn" data-act="academy">Academy <small>${n} / ${LESSONS.length * 3} ★</small></button>
          <button class="btn" data-act="free">Free skate and ice lab</button>
          <button class="btn" data-act="science">How skating works</button>
          <div class="btn-row">
            <button class="btn small" data-act="help">Controls</button>
            <button class="btn small" data-act="settings">Settings</button>
            ${info.canInstall ? '<button class="btn small" data-act="install">Install app</button>' : ''}
          </div>
        </div>
        <p class="chips">
          <span class="chip ${info.offlineReady ? 'ok' : ''}">${info.offlineReady ? 'Ready to play offline' : info.online ? 'Online' : 'Offline'}</span>
          <span class="chip">${info.soft ? 'Compatibility graphics' : '3D graphics on'}</span>
        </p>
      </div>
      <p class="watching">The coach is skating a free program behind this menu.</p>`);
  }

  /* ---------------------------------------------------------- academy --- */
  academy(state) {
    const cards = LESSONS.map((l, i) => {
      const open = lessonUnlocked(state, i);
      const s = state.stars[l.id] || 0;
      return `<button class="card${open ? '' : ' locked'}" data-act="lesson" data-arg="${l.id}" ${open ? '' : 'disabled'}>
        <span class="num">${i + 1}</span>
        <span class="lvl">${esc(l.level)}</span>
        <strong>${esc(l.title)}</strong>
        <span class="tag">${open ? esc(l.tagline) : 'Earn a star in the lesson before to open this one.'}</span>
        ${stars(s)}
      </button>`;
    }).join('');
    this._show('academy', `
      <header class="bar"><button class="btn small" data-act="title">← Back</button><h2>Academy</h2><span class="count">${totalStars(state)} / ${LESSONS.length * 3} ★</span></header>
      <p class="sub">Fourteen lessons in the order skating schools teach them. Each one explains the technique, the physics, what your body does and where your feet go.</p>
      <div class="grid">${cards}</div>`);
  }

  /* --------------------------------------------------------- briefing --- */
  brief(lesson, state, tab = 'technique') {
    const i = LESSONS.indexOf(lesson);
    const tabs = [['technique', 'Technique'], ['physics', 'Physics'], ['body', 'Body'], ['footwork', 'Footwork'], ['controls', 'Controls']];
    let body;
    if (tab === 'controls') {
      body = `<ul class="keys-list">${lesson.keys.map(([k, w]) => `<li><kbd>${esc(k)}</kbd><span>${esc(w)}</span></li>`).join('')}</ul><p class="muted">On a phone or tablet the same actions are buttons on the screen. Press H at any time for every control.</p>`;
    } else body = lesson.brief[tab].map((p) => `<p>${esc(p)}</p>`).join('');
    const best = state.best[lesson.id];
    this._show('brief', `
      <article class="sheet">
        <header>
          <p class="eyebrow">Lesson ${i + 1} · ${esc(lesson.level)}</p>
          <h2>${esc(lesson.title)}</h2>
          <p class="lead">${esc(lesson.tagline)}</p>
          ${stars(state.stars[lesson.id] || 0)}${best ? `<span class="best">Best ${best.score != null ? `${best.score.toFixed(1)} points` : `${best.time.toFixed(1)} s`}</span>` : ''}
        </header>
        <nav class="tabs" role="tablist">${tabs.map(([id, label]) => `<button role="tab" aria-selected="${id === tab}" class="tab${id === tab ? ' on' : ''}" data-act="tab" data-arg="${id}">${label}</button>`).join('')}</nav>
        <div class="tab-body">${body}</div>
        <footer class="btn-row">
          <button class="btn small" data-act="academy">← Academy</button>
          <button class="btn" data-act="demo">Watch the coach</button>
          <button class="btn primary" data-act="start" autofocus>Start lesson</button>
        </footer>
      </article>`);
  }

  /* ----------------------------------------------------------- result --- */
  result(lesson, result, state, fmtSpeed) {
    const i = LESSONS.indexOf(lesson);
    const next = LESSONS[i + 1];
    const canNext = next && lessonUnlocked(state, i + 1);
    const items = result.items?.length && lesson.program
      ? `<table class="score"><tbody>${result.items.map((it) => `<tr><td>${esc(it.label)}</td><td class="muted">${esc(it.detail || '')}</td><td>${it.points > 0 ? '+' : ''}${it.points.toFixed(2)}</td></tr>`).join('')}</tbody><tfoot><tr><td>Total</td><td></td><td>${result.score.toFixed(2)}</td></tr></tfoot></table>`
      : '';
    const headline = !result.complete ? 'Not there yet' : result.stars === 3 ? 'Beautiful skating' : result.stars === 2 ? 'Well skated' : 'Lesson passed';
    this._show('result', `
      <article class="sheet narrow">
        <p class="eyebrow">${esc(lesson.title)}</p>
        <h2>${headline}</h2>
        <div class="big-stars">${stars(result.stars)}</div>
        <ul class="lines">${result.lines.map((l) => `<li>${esc(l)}</li>`).join('')}
          <li>Time ${result.time.toFixed(1)} s · top speed ${fmtSpeed(result.metrics.topSpeed)} · falls ${result.falls}</li></ul>
        ${items}
        ${result.complete ? '' : '<p class="muted">Finish every goal to earn stars. Watching the coach once often makes it click.</p>'}
        <footer class="btn-row">
          <button class="btn small" data-act="academy">Academy</button>
          <button class="btn" data-act="demo">Watch the coach</button>
          <button class="btn${canNext && result.complete ? '' : ' primary'}" data-act="start" ${canNext && result.complete ? '' : 'autofocus'}>Skate it again</button>
          ${canNext && result.complete ? `<button class="btn primary" data-act="lesson" data-arg="${next.id}" autofocus>Next: ${esc(next.title)}</button>` : ''}
        </footer>
      </article>`);
  }

  /* ------------------------------------------------------------ pause --- */
  pause(ctx) {
    this._show('pause', `
      <article class="sheet narrow">
        <h2>Paused</h2>
        <div class="btn-col">
          <button class="btn primary" data-act="resume" autofocus>Resume</button>
          ${ctx.lesson ? '<button class="btn" data-act="start">Restart the lesson</button><button class="btn" data-act="demo">Watch the coach</button><button class="btn" data-act="briefing">Read the briefing</button>' : ''}
          <button class="btn" data-act="help">Controls</button>
          <button class="btn" data-act="settings">Settings</button>
          <button class="btn" data-act="${ctx.lesson ? 'academy' : 'title'}">${ctx.lesson ? 'Back to the academy' : 'Back to the menu'}</button>
        </div>
      </article>`);
  }

  /* ---------------------------------------------------------- ice lab --- */
  lab(env, view, state) {
    const opt = (v, label, cur) => `<option value="${v}"${v === cur ? ' selected' : ''}>${label}</option>`;
    const check = (key, label, on) => `<label class="check"><input type="checkbox" data-set="${key}" ${on ? 'checked' : ''}> ${label}</label>`;
    this._show('lab', `
      <aside class="lab" aria-label="Ice lab">
        <header><h2>Ice lab</h2><button class="btn small" data-act="lab-close" aria-label="Close the ice lab">Close</button></header>
        <label>Rink<select data-set="world">${Object.values(ENVIRONMENTS).map((e) => opt(e.id, e.name, state.settings.world)).join('')}</select></label>
        <p class="muted">${esc(ENVIRONMENTS[state.settings.world].blurb)}</p>
        <label>Ice temperature <output>${env.iceTempC.toFixed(1)} °C</output><input type="range" min="-20" max="0" step="0.5" value="${env.iceTempC}" data-set="env.iceTempC" data-fmt="# °C"></label>
        <label>Blade hollow<select data-set="env.hollow">${Object.entries(HOLLOWS).map(([k, h]) => opt(k, h.label, env.hollow)).join('')}</select></label>
        <label>Rough ice <output>${Math.round(env.roughness * 100)} %</output><input type="range" min="0" max="0.6" step="0.05" value="${env.roughness}" data-set="env.roughness"></label>
        <label>Head wind <output>${env.windX.toFixed(1)} m/s</output><input type="range" min="-6" max="6" step="0.5" value="${env.windX}" data-set="env.windX" data-fmt="# m/s"></label>
        <p class="readout" data-el="lab-readout"></p>
        <div class="checks">
          ${check('view.vectors', 'Force arrows (P)', view.vectors)}
          ${check('view.body', 'Centre of mass and balance point', view.body)}
          ${check('view.heat', 'Muscles at work (B)', view.heat)}
          ${check('view.trails', 'Blade tracings (T)', view.trails)}
          ${check('view.slowmo', 'Slow motion (L)', view.slowmo)}
        </div>
        <div class="btn-row">
          <button class="btn small" data-act="resurface">Resurface the ice</button>
          <button class="btn small" data-act="camera">Camera: ${CAMERA_NAMES[view.camera] || ''}</button>
        </div>
        <p class="muted">Try the same curve on cold lake ice and on arena ice, or a deep hollow against a shallow one. Colder, harder ice holds less lean; rough ice wears down your balance.</p>
      </aside>`, 'pass');
    this.labReadout(env);
  }

  labReadout(env) {
    const out = this.root.querySelector('[data-el="lab-readout"]');
    if (!out) return;
    const mu = iceFriction(env);
    out.textContent = `Glide friction μ = ${mu.toFixed(4)}: from 20 km/h you would coast about ${Math.round((5.56 * 5.56) / (2 * mu * G))} m on friction alone. The edge holds up to ${(gripAngle(env) / DEG).toFixed(0)}° of lean.`;
  }

  /* ---------------------------------------------------------- science --- */
  science() {
    const s = this.sci;
    const slider = (key, label, min, max, step, unit) => `<label>${label} <output data-out="${key}">${s[key]} ${unit}</output><input type="range" data-sci="${key}" min="${min}" max="${max}" step="${step}" value="${s[key]}"></label>`;
    this._show('science', `
      <header class="bar"><button class="btn small" data-act="back">← Back</button><h2>How skating works</h2><span></span></header>
      <p class="sub">The same numbers drive the game. Move the sliders, then feel the result on the ice.</p>
      <div class="sci-grid">
        <section class="sci">
          <h3>1 · Leaning makes the curve</h3>
          <p>A blade cannot slide sideways, so the ice can push you toward the centre of a circle. To stay balanced you lean until the push from the ice points from your blade straight through your centre of mass. That gives <b>tan θ = v² / (r·g)</b>: speed and radius set the lean, nothing else. Mass cancels out.</p>
          ${slider('v', 'Speed', 1, 12, 0.5, 'm/s')}
          ${slider('r', 'Radius of the curve', 2, 20, 0.5, 'm')}
          <svg viewBox="0 0 200 120" class="diagram" data-el="lean-svg" role="img" aria-label="Skater leaning into a curve"></svg>
          <p class="result" data-el="sci-lean"></p>
        </section>
        <section class="sci">
          <h3>2 · Why ice is slippery, and when it is not</h3>
          <p>A skate glides on a film of melt water less than a thousandth of a millimetre thick, made by the friction of the blade itself. Measured friction is tiny: about 0.004 to 0.007 for a blade, lowest for ice near −7 °C. Colder ice makes less water; ice near melting is soft and the blade ploughs in.</p>
          ${slider('temp', 'Ice temperature', -20, 0, 0.5, '°C')}
          <label>Blade hollow<select data-sci="hollow">${Object.entries(HOLLOWS).map(([k, h]) => `<option value="${k}"${k === s.hollow ? ' selected' : ''}>${h.label}</option>`).join('')}</select></label>
          <p class="result" data-el="sci-ice"></p>
        </section>
        <section class="sci">
          <h3>3 · Spins: pull in, speed up</h3>
          <p>Once you are spinning, almost nothing twists you, so angular momentum <b>L = I·ω</b> stays the same. Pull your arms and free leg toward the axis and your moment of inertia I drops, so the spin rate ω has to rise. Elite scratch spins pass 5 turns a second.</p>
          ${slider('arms', 'Arms and free leg (0 = tight, 1 = open)', 0, 1, 0.05, '')}
          ${slider('L', 'Angular momentum from the entry', 8, 40, 1, 'kg·m²/s')}
          <p class="result" data-el="sci-spin"></p>
        </section>
        <section class="sci">
          <h3>4 · Jumps: height is time</h3>
          <p>In the air you are a projectile. The upward speed at take-off fixes the height <b>h = v² / 2g</b> and the time <b>t = 2v / g</b>, and nothing you do in the air changes them. What you can change is how fast you turn: tuck in tight, then open up to stop the rotation for the landing.</p>
          ${slider('vz', 'Upward speed at take-off', 1.5, 3.8, 0.1, 'm/s')}
          ${slider('rps', 'Average rotation in the air', 1, 5.5, 0.1, 'rev/s')}
          <p class="result" data-el="sci-jump"></p>
        </section>
        <section class="sci">
          <h3>5 · Pushing: sideways, not backward</h3>
          <p>Because the blade grips across its length and slips along it, you cannot push straight back. You turn the blade out and push to the side against its inside edge. The ice pushes back at right angles to the blade, and part of that push points forward. As you go faster the blade must point more nearly straight ahead, which is why speed skaters use long, late, sideways strokes.</p>
          ${slider('v0', 'Speed before you stop pushing', 2, 12, 0.5, 'm/s')}
          <p class="result" data-el="sci-drag"></p>
        </section>
        <section class="sci">
          <h3>6 · Balance on a blade 4 mm wide</h3>
          <p>You stay up while the line of force through your centre of mass lands on the blade. Bent knees lower the centre of mass and give your legs room to correct. Forward skating puts your weight from the middle of the blade toward the heel; backward skating and spins move it toward the ball of the foot, just behind the toe picks.</p>
          <p class="muted">Turn on "Centre of mass and balance point" in the ice lab to watch the yellow dot move as you skate.</p>
        </section>
      </div>
      <p class="sub muted">The figures come from published measurements of blade friction, lean, jumps and spins. The sources are listed in docs/RESEARCH.md in the project.</p>`);
    this._science();
  }

  _science() {
    if (this.screen !== 'science') return;
    const s = this.sci;
    const q = (n) => this.root.querySelector(`[data-el="${n}"]`);
    const units = { v: 'm/s', r: 'm', arms: '', L: 'kg·m²/s', vz: 'm/s', rps: 'rev/s', temp: '°C', v0: 'm/s' };
    for (const o of this.root.querySelectorAll('[data-out]')) o.textContent = `${s[o.dataset.out]} ${units[o.dataset.out] || ''}`;
    // 1 lean
    const theta = Math.atan2(s.v * s.v, s.r * G);
    const deg = theta / DEG;
    const env = { iceTempC: -4.5, roughness: 0, hollow: 'standard' };
    const limit = gripAngle(env) / DEG;
    q('sci-lean').innerHTML = `Lean <b>${deg.toFixed(0)}°</b> from upright, with a sideways pull of <b>${((s.v * s.v) / (s.r * G)).toFixed(2)} g</b>. ${deg > limit ? `Arena ice holds about ${limit.toFixed(0)}°: this edge would skid.` : deg > 35 ? 'That is a deep, committed edge.' : 'A comfortable edge.'}`;
    const fx = 100 + Math.sin(theta) * 70;
    const fy = 104 - Math.cos(theta) * 70;
    q('lean-svg').innerHTML = `
      <line x1="10" y1="104" x2="190" y2="104" stroke="#9fd0f5" stroke-width="2"/>
      <line x1="100" y1="104" x2="100" y2="24" stroke="#52657d" stroke-dasharray="4 4"/>
      <line x1="100" y1="104" x2="${fx.toFixed(1)}" y2="${fy.toFixed(1)}" stroke="#e8f1fb" stroke-width="5" stroke-linecap="round"/>
      <circle cx="${fx.toFixed(1)}" cy="${(fy - 8).toFixed(1)}" r="8" fill="#e8f1fb"/>
      <circle cx="${(100 + Math.sin(theta) * 42).toFixed(1)}" cy="${(104 - Math.cos(theta) * 42).toFixed(1)}" r="4" fill="#fde047"/>
      <line x1="${(100 + Math.sin(theta) * 42).toFixed(1)}" y1="${(104 - Math.cos(theta) * 42).toFixed(1)}" x2="${(100 + Math.sin(theta) * 42).toFixed(1)}" y2="${(104 - Math.cos(theta) * 42 + 26).toFixed(1)}" stroke="#e5e7eb" stroke-width="2"/>
      <line x1="${(100 + Math.sin(theta) * 42).toFixed(1)}" y1="${(104 - Math.cos(theta) * 42).toFixed(1)}" x2="${(100 + Math.sin(theta) * 42 + 26 * Math.tan(theta)).toFixed(1)}" y2="${(104 - Math.cos(theta) * 42).toFixed(1)}" stroke="#f472b6" stroke-width="2"/>
      <text x="94" y="36" text-anchor="end" fill="#9fb4cc" font-size="10">θ = ${deg.toFixed(0)}°</text>
      <text x="12" y="116" fill="#9fb4cc" font-size="9">ice</text>`;
    // 2 ice
    const e2 = { iceTempC: s.temp, roughness: 0, hollow: s.hollow };
    const mu = iceFriction(e2);
    q('sci-ice').innerHTML = `Friction coefficient <b>μ = ${mu.toFixed(4)}</b>. Gliding from 20 km/h you would glide on for about <b>${Math.round((5.56 * 5.56) / (2 * mu * G))} m</b> if air did not slow you. This ice holds an edge up to <b>${(gripAngle(e2) / DEG).toFixed(0)}°</b> of lean.`;
    // 3 spin
    const I = spinInertia(s.arms);
    const w = s.L / I;
    q('sci-spin').innerHTML = `Moment of inertia <b>I = ${I.toFixed(2)} kg·m²</b>, so the spin runs at <b>${(w / (2 * Math.PI)).toFixed(1)} turns a second</b> (${Math.round((w / (2 * Math.PI)) * 60)} rpm). Open: ${(s.L / spinInertia(1) / (2 * Math.PI)).toFixed(1)}. Tight: ${(s.L / spinInertia(0) / (2 * Math.PI)).toFixed(1)}.`;
    // 4 jump
    const h = (s.vz * s.vz) / (2 * G);
    const t = (2 * s.vz) / G;
    const revs = t * s.rps;
    q('sci-jump').innerHTML = `Height <b>${h.toFixed(2)} m</b>, in the air for <b>${t.toFixed(2)} s</b>, enough for <b>${revs.toFixed(1)} turns</b>. Landing on a stiff leg loads it with about ${landingLoad(s.vz, 0.1).toFixed(0)} times body weight; a deep knee bend cuts that to about ${landingLoad(s.vz, 1).toFixed(0)}.`;
    // 5 drag
    const k = dragK(0);
    const kc = dragK(1);
    const muA = iceFriction(env);
    const dec = (kk) => (kk * s.v0 * s.v0) / 60 + muA * G;
    q('sci-drag').innerHTML = `At ${s.v0} m/s (${(s.v0 * 3.6).toFixed(0)} km/h) standing tall you lose <b>${dec(k).toFixed(2)} m/s</b> every second: ${Math.round(((k * s.v0 * s.v0) / 60 / dec(k)) * 100)}% of that is air, the rest ice. In a deep crouch it is ${dec(kc).toFixed(2)} m/s. Above walking pace, air is the main brake, not the ice.`;
  }

  /* --------------------------------------------------------- settings --- */
  settings(state, info) {
    const s = state.settings;
    const opt = (v, label, cur) => `<option value="${v}"${String(v) === String(cur) ? ' selected' : ''}>${label}</option>`;
    this._show('settings', `
      <header class="bar"><button class="btn small" data-act="back">← Back</button><h2>Settings</h2><span></span></header>
      <div class="settings">
        <section>
          <h3>Skater</h3>
          <label>Rotation direction<select data-set="rotationDir" data-num="1">${opt(1, 'Counter-clockwise (most skaters)', s.rotationDir)}${opt(-1, 'Clockwise', s.rotationDir)}</select></label>
          <label class="check"><input type="checkbox" data-set="landingAssist" ${s.landingAssist ? 'checked' : ''}> Landing assist: open the arms at the right moment in jumps</label>
          <label class="check"><input type="checkbox" data-set="edgeAssist" ${s.edgeAssist ? 'checked' : ''}> Edge assist: stop leaning just before the edge lets go. Switch it off to find the limit of the ice yourself.</label>
          <label>Height <output>${s.height} m</output><input type="range" min="1.2" max="2" step="0.01" value="${s.height}" data-set="height" data-fmt="# m"></label>
          <label>Mass <output>${s.mass} kg</output><input type="range" min="30" max="110" step="1" value="${s.mass}" data-set="mass" data-fmt="# kg"></label>
          <label class="check"><input type="checkbox" data-set="unlockAll" ${s.unlockAll ? 'checked' : ''}> Open every lesson</label>
        </section>
        <section>
          <h3>Display and sound</h3>
          <label>Units<select data-set="units">${opt('metric', 'Metric (km/h)', s.units)}${opt('imperial', 'Imperial (mph)', s.units)}</select></label>
          <label>Picture quality<select data-set="quality">${opt('low', 'Low (fastest)', s.quality)}${opt('medium', 'Medium', s.quality)}${opt('high', 'High', s.quality)}</select></label>
          <label class="check"><input type="checkbox" data-set="sound" ${s.sound ? 'checked' : ''}> Sound</label>
          <label>Volume <output>${Math.round(s.volume * 100)}</output><input type="range" min="0" max="1" step="0.05" value="${s.volume}" data-set="volume"></label>
          <p class="muted">${info.soft ? `This browser did not provide 3D graphics (WebGL), so the game is drawing with its built-in compatibility renderer. Everything works; the picture is coarser.` : 'Drawing with WebGL.'}</p>
        </section>
        <section>
          <h3>App</h3>
          <p>${info.offlineReady ? 'The whole game is saved on this device and works without a connection.' : info.swSupported ? 'The game saves itself for offline play the first time it loads from the web.' : 'This browser cannot save the game for offline play.'}</p>
          ${info.version ? `<p class="muted">Version ${esc(info.version)}</p>` : ''}
          <div class="btn-row">
            ${info.canInstall ? '<button class="btn small" data-act="install">Install as an app</button>' : ''}
            <button class="btn small danger" data-act="reset">Erase my progress</button>
          </div>
          <p class="muted">Progress and settings stay in this browser. Nothing is sent anywhere.</p>
        </section>
      </div>`);
  }

  /* ------------------------------------------------------------- help --- */
  help() {
    this._show('help', `
      <article class="sheet">
        <h2>Controls</h2>
        <ul class="keys-list wide">${CONTROLS.map(([k, w]) => `<li><kbd>${esc(k)}</kbd><span>${esc(w)}</span></li>`).join('')}</ul>
        <p class="muted">Touch screens show the same actions as buttons, with a slider to lean. A gamepad works too: left stick leans, A pushes, B jumps, X tucks, Y spins, triggers bend and stop.</p>
        <footer class="btn-row"><button class="btn primary" data-act="back" autofocus>Got it</button></footer>
      </article>`);
  }

  toast(text, action) {
    let t = document.getElementById('toast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'toast';
      t.setAttribute('role', 'status');
      document.body.appendChild(t);
      t.addEventListener('click', (e) => {
        const b = e.target.closest('[data-toast]');
        if (b && this._toastAct) this._toastAct();
        t.classList.remove('on');
      });
    }
    this._toastAct = action?.run || null;
    t.innerHTML = `<span>${esc(text)}</span>${action ? `<button class="btn small primary" data-toast="1">${esc(action.label)}</button>` : ''}`;
    t.classList.add('on');
    clearTimeout(this._toastTimer);
    if (!action) this._toastTimer = setTimeout(() => t.classList.remove('on'), 4200);
  }
}
