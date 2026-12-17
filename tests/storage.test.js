import { describe, it, expect } from 'vitest';
import { loadState, saveState, recordResult, totalStars, freshState, DEFAULT_SETTINGS } from '../src/storage.js';
import { lessonUnlocked } from '../src/ui/menus.js';

const fakeStorage = (initial = {}) => {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
  };
};

describe('saved progress', () => {
  it('starts fresh with the default settings', () => {
    const s = loadState(fakeStorage());
    expect(s.settings).toEqual({ ...DEFAULT_SETTINGS });
    expect(totalStars(s)).toBe(0);
  });

  it('survives broken or hostile saved data', () => {
    expect(loadState(fakeStorage({ '3d-skate:v1': '{not json' })).settings.units).toBe('metric');
    expect(loadState(fakeStorage({ '3d-skate:v1': '"a string"' })).stars).toEqual({});
    expect(loadState({ getItem() { throw new Error('blocked'); } }).settings.quality).toBe('medium');
    expect(() => saveState(freshState(), { setItem() { throw new Error('full'); } })).not.toThrow();
  });

  it('keeps the best stars and round-trips through storage', () => {
    const store = fakeStorage();
    const s = loadState(store);
    expect(recordResult(s, 'stance', { stars: 2, time: 30, complete: true })).toBe(true);
    recordResult(s, 'stance', { stars: 1, time: 50, complete: true });
    expect(s.stars.stance).toBe(2);
    recordResult(s, 'stance', { stars: 3, time: 20, complete: true });
    s.settings.units = 'imperial';
    saveState(s, store);
    const again = loadState(store);
    expect(again.stars.stance).toBe(3);
    expect(again.settings.units).toBe('imperial');
    expect(totalStars(again)).toBe(3);
  });

  it('opens the next lesson after one star', () => {
    const s = freshState();
    expect(lessonUnlocked(s, 0)).toBe(true);
    expect(lessonUnlocked(s, 1)).toBe(false);
    recordResult(s, 'stance', { stars: 1, time: 30, complete: true });
    expect(lessonUnlocked(s, 1)).toBe(true);
    expect(lessonUnlocked(s, 2)).toBe(false);
    s.settings.unlockAll = true;
    expect(lessonUnlocked(s, 13)).toBe(true);
  });
});
