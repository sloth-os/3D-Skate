/**
 * Progress and settings, kept in the browser's localStorage so they survive reloads
 * and work offline. Nothing leaves the device.
 */
const KEY = '3d-skate:v1';

export const DEFAULT_SETTINGS = Object.freeze({
  rotationDir: 1, // +1 counter-clockwise (most skaters), -1 clockwise
  landingAssist: true,
  edgeAssist: true,
  units: 'metric', // 'metric' | 'imperial'
  quality: 'medium',
  sound: true,
  volume: 0.7,
  height: 1.68,
  mass: 60,
  unlockAll: false,
  world: 'arena', // rink for free skating
});

export function freshState() {
  return { stars: {}, best: {}, settings: { ...DEFAULT_SETTINGS }, free: { best: 0 }, seenHelp: false, offlineNoted: false };
}

export function loadState(storage = globalThis.localStorage) {
  const state = freshState();
  try {
    const raw = storage?.getItem(KEY);
    if (raw) {
      const data = JSON.parse(raw);
      if (data && typeof data === 'object') {
        Object.assign(state.stars, data.stars);
        Object.assign(state.best, data.best);
        Object.assign(state.settings, data.settings);
        Object.assign(state.free, data.free);
        state.seenHelp = !!data.seenHelp;
        state.offlineNoted = !!data.offlineNoted;
      }
    }
  } catch {
    // Private browsing or damaged data: start fresh.
  }
  return state;
}

export function saveState(state, storage = globalThis.localStorage) {
  try {
    storage?.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

/** Record a lesson result; returns true when it is a new best. */
export function recordResult(state, lessonId, result) {
  const before = state.stars[lessonId] || 0;
  const best = state.best[lessonId];
  let improved = false;
  if (result.stars > before) {
    state.stars[lessonId] = result.stars;
    improved = true;
  }
  if (result.complete) {
    const entry = { time: result.time, score: result.score };
    if (!best || (result.score != null ? result.score > (best.score ?? -Infinity) : result.time < best.time)) {
      state.best[lessonId] = entry;
      improved = true;
    }
  }
  return improved;
}

export const totalStars = (state) => Object.values(state.stars).reduce((a, b) => a + b, 0);
