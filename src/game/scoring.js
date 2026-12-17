/**
 * Points for skating elements, used by the free-skate program and the sandbox feed.
 * The numbers follow the shape of real judging (harder jumps are worth more, quality
 * scales the value, repeats count less, falls cost), not the actual ISU tables.
 */
const JUMP_BASE = { 0: 0.3, 0.5: 1, 1: 2, 1.5: 3.5, 2: 4.5, 2.5: 7, 3: 8.5, 3.5: 11, 4: 12.5, 4.5: 15 };
const QUALITY = { clean: 1, stiff: 0.85, 'under-rotated': 0.6, 'over-rotated': 0.6, unchecked: 0.5, downgraded: 0.4, fall: 0 };

export class ScoreSheet {
  constructor() {
    this.total = 0;
    this.items = [];
    this.jumpCounts = {};
    this.turns = 0;
    this.stops = 0;
    this.falls = 0;
    this.speedBonus = false;
  }

  _add(label, points, detail = '') {
    const item = { label, points: Math.round(points * 100) / 100, detail };
    this.items.push(item);
    this.total = Math.round((this.total + item.points) * 100) / 100;
    return item;
  }

  /** Score one event from the skating model. Returns the scored item or null. */
  score(ev) {
    switch (ev.type) {
      case 'jump': {
        const n = (this.jumpCounts[ev.name] = (this.jumpCounts[ev.name] || 0) + 1);
        const repeat = n === 1 ? 1 : n === 2 ? 0.5 : 0;
        const base = JUMP_BASE[ev.target] ?? 0.3;
        const q = QUALITY[ev.landing] ?? 0.5;
        const height = ev.height > 0.5 ? 1.1 : 1;
        const pts = base * q * repeat * height;
        const detail = ev.landing === 'clean' ? `${ev.height.toFixed(2)} m high` : ev.landing + (repeat < 1 ? ', repeated' : '');
        return this._add(ev.name, pts, detail);
      }
      case 'spin': {
        if (!ev.valid) return this._add('Spin (under 3 turns)', 0, `${ev.revs.toFixed(1)} revs`);
        const positions = Object.entries(ev.positions).filter(([, r]) => r >= 2).length;
        const pts = Math.max(0.5, 1 + 0.25 * Math.min(ev.revs, 12) + 0.6 * Math.max(0, positions - 1) - Math.min(1.5, ev.travel));
        return this._add('Spin', pts, `${ev.revs.toFixed(1)} revs, ${ev.maxRps.toFixed(1)} rev/s`);
      }
      case 'turn':
        if (this.turns++ >= 6) return null;
        return this._add(ev.name, ev.onCurve ? 0.5 : 0.3);
      case 'stop':
        if (ev.kind !== 'hockey' || ev.v0 < 4 || this.stops++ >= 2) return null;
        return this._add('Hockey stop', 0.6, `${ev.distance.toFixed(1)} m`);
      case 'fall':
        this.falls++;
        return this._add('Fall', -1.5, ev.cause);
      default:
        return null;
    }
  }

  /** Call every frame: rewards flow across the ice. */
  tick(sim) {
    if (!this.speedBonus && sim.v >= 7) {
      this.speedBonus = true;
      return this._add('Speed', 1, 'over 25 km/h');
    }
    return null;
  }
}
