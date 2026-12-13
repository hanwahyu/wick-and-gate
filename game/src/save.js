// save.js — what the night remembers between visits.
//
// Best stars, best time and best steps per floor (eight of them now),
// feats earned, the deepest Endless Night floor, the best Daily Night,
// difficulty and mute — kept in localStorage (never a network request).
// Every read is defensive: a corrupt or absent save is a fresh night,
// not a crash. Old five-floor saves pad out to eight floors cleanly.

const SAVE_KEY = 'wick-and-gate-save-v1';
const FLOOR_COUNT = 8;

export function freshSave() {
  return {
    bestStars: Array(FLOOR_COUNT).fill(0),
    bestTimeMs: Array(FLOOR_COUNT).fill(null),
    bestSteps: Array(FLOOR_COUNT).fill(null),
    feats: [],
    campaignDone: false,
    endlessBest: 0,
    endlessBestTimeMs: null,
    dailyBest: null, // {date, timeMs, steps, stars}
    totalEmbers: 0,
    totalSteps: 0,
    totalKeys: 0,
    totalCaught: 0,
    difficulty: 'standard',
    muted: false,
  };
}

export function loadSave(storage = safeStorage()) {
  const base = freshSave();
  if (!storage) return base;
  try {
    const raw = storage.getItem(SAVE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return base;
    return {
      ...base,
      ...parsed,
      bestStars: pad(parsed.bestStars, 0),
      bestTimeMs: pad(parsed.bestTimeMs, null),
      bestSteps: pad(parsed.bestSteps, null),
      feats: Array.isArray(parsed.feats) ? parsed.feats.filter((f) => typeof f === 'string') : [],
      dailyBest: parsed.dailyBest && typeof parsed.dailyBest === 'object'
        ? parsed.dailyBest : null,
    };
  } catch {
    return base;
  }
}

function pad(value, fill) {
  const list = Array.isArray(value) ? value.slice(0, FLOOR_COUNT) : [];
  while (list.length < FLOOR_COUNT) list.push(fill);
  return list;
}

export function storeSave(save, storage = safeStorage()) {
  if (!storage) return false;
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(save));
    return true;
  } catch {
    return false; // private mode, quota — the game plays on regardless
  }
}

function safeStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Total campaign stars, 0..24 — the number the poster brags about. */
export function totalStars(save) {
  return save.bestStars.reduce((sum, s) => sum + (s || 0), 0);
}

/**
 * Record a cleared campaign floor. Returns what improved, so the win screen
 * can say "new best time!" honestly instead of always cheering.
 */
export function recordFloor(save, floorIndex, { stars, timeMs, steps }, isFinale = false) {
  const improved = { stars: false, time: false, steps: false };
  if (stars > (save.bestStars[floorIndex] || 0)) {
    save.bestStars[floorIndex] = stars;
    improved.stars = true;
  }
  if (save.bestTimeMs[floorIndex] == null || timeMs < save.bestTimeMs[floorIndex]) {
    save.bestTimeMs[floorIndex] = timeMs;
    improved.time = true;
  }
  if (save.bestSteps[floorIndex] == null || steps < save.bestSteps[floorIndex]) {
    save.bestSteps[floorIndex] = steps;
    improved.steps = true;
  }
  if (isFinale) save.campaignDone = true;
  return improved;
}

/** Record an Endless Night clear; returns true if it is a new depth record. */
export function recordEndless(save, depth, timeMs) {
  let record = false;
  if (depth > save.endlessBest) {
    save.endlessBest = depth;
    record = true;
  }
  if (save.endlessBestTimeMs == null || timeMs < save.endlessBestTimeMs) {
    save.endlessBestTimeMs = timeMs;
  }
  return record;
}

/**
 * Record a Daily Night clear. One best per date; a faster clear of
 * today's maze replaces it. Returns true if it is a new daily best.
 */
export function recordDaily(save, date, { timeMs, steps, stars }) {
  const prev = save.dailyBest;
  if (!prev || prev.date !== date || timeMs < prev.timeMs) {
    save.dailyBest = { date, timeMs, steps, stars };
    return true;
  }
  return false;
}
