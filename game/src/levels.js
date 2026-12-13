// levels.js — eight labyrinths in two chapters, the difficulties, the
// Daily Night and Endless Night.
//
// Difficulty is a ladder with a reason: each floor is bigger, grows more
// loops (so a wrong turn is a choice, not a corridor), the wick's light
// shrinks, and the systems arrive one at a time — thorn traps on floor 2,
// a brass key and a locked hedge-gate on floor 3, moon wells, then hedge
// wardens patrolling floor 4 and everything after. Chapter II, the
// Drowned Deep, turns the palette cold and stacks the systems higher.
// Endless Night keeps the same grammar and escalates it forever.

/** The campaign: eight named floors in two chapters, 9x9 up to 29x29. */
export const CHAPTERS = [
  { name: 'Chapter I · The Hedge Dark', floors: [0, 1, 2, 3] },
  { name: 'Chapter II · The Drowned Deep', floors: [4, 5, 6, 7] },
];

export const FLOORS = [
  {
    name: 'First Wick', chapter: 0, w: 9, h: 9, embers: 3, braid: 0.04,
    wells: 0, traps: 0, keys: 0, wardens: 0, light: 3.4,
    palette: { wall: '#2e4a3f', wallTop: '#4d7a5f', floor: '#1c2a44', floorAlt: '#20304e', glow: '#f2b544' },
    blurb: 'A small hedge maze. Learn the wick, the embers, the gate.',
  },
  {
    name: 'Hedge Rows', chapter: 0, w: 13, h: 13, embers: 3, braid: 0.07,
    wells: 0, traps: 5, keys: 0, wardens: 0, light: 3.1,
    palette: { wall: '#274036', wallTop: '#47755a', floor: '#1a2947', floorAlt: '#1e3054', glow: '#f2b544' },
    blurb: 'Longer rows, first loops — and thorn traps that snare the careless.',
  },
  {
    name: 'Moonwell Turn', chapter: 0, w: 17, h: 17, embers: 3, braid: 0.1,
    wells: 1, traps: 7, keys: 1, wardens: 0, light: 2.9,
    palette: { wall: '#2b3550', wallTop: '#4a5a86', floor: '#182444', floorAlt: '#1c2b52', glow: '#57d8c9' },
    blurb: 'Moon wells swap you across the dark; a brass key bars one hedge-gate.',
  },
  {
    name: 'Warden’s Round', chapter: 0, w: 21, h: 21, embers: 3, braid: 0.13,
    wells: 1, traps: 9, keys: 1, wardens: 1, light: 2.6,
    palette: { wall: '#33294d', wallTop: '#5a4785', floor: '#161f3e', floorAlt: '#1a264a', glow: '#b79cff' },
    blurb: 'A hedge warden walks its round. Be caught and you wake at the start.',
  },
  {
    name: 'Sunken Stairs', chapter: 1, w: 23, h: 23, embers: 3, braid: 0.14,
    wells: 2, traps: 11, keys: 1, wardens: 1, light: 2.5,
    palette: { wall: '#1f3a44', wallTop: '#3d6b74', floor: '#14233e', floorAlt: '#182a4a', glow: '#57d8c9' },
    blurb: 'The Drowned Deep begins: cold water in the corridors, two well pairs.',
  },
  {
    name: 'Thorn Chapel', chapter: 1, w: 25, h: 25, embers: 3, braid: 0.15,
    wells: 2, traps: 15, keys: 2, wardens: 1, light: 2.4,
    palette: { wall: '#3d2b3a', wallTop: '#6e4a63', floor: '#1a1f42', floorAlt: '#20264e', glow: '#ff8f7a' },
    blurb: 'A chapel of thorns: two locked gates, two brass keys, one warden.',
  },
  {
    name: 'Widow’s Orchard', chapter: 1, w: 27, h: 27, embers: 3, braid: 0.16,
    wells: 2, traps: 17, keys: 2, wardens: 2, light: 2.3,
    palette: { wall: '#2c3a2a', wallTop: '#55663f', floor: '#16213c', floorAlt: '#1b2848', glow: '#c9e07a' },
    blurb: 'Two wardens cross the orchard rows. Time your crossings.',
  },
  {
    name: 'The Sun Gate', chapter: 1, w: 29, h: 29, embers: 3, braid: 0.17,
    wells: 3, traps: 19, keys: 2, wardens: 2, light: 2.2,
    palette: { wall: '#5a4238', wallTop: '#9a7458', floor: '#232a4e', floorAlt: '#28325a', glow: '#ffd66e' },
    blurb: 'The last labyrinth. Every system at once, and dawn beyond the gate.',
  },
];

export const TOTAL_STARS = FLOORS.length * 3; // 24
export const TOTAL_EMBERS = FLOORS.reduce((sum, f) => sum + f.embers, 0); // 24
export const TOTAL_KEYS = FLOORS.reduce((sum, f) => sum + f.keys, 0); // 9
export const TOTAL_TRAPS = FLOORS.reduce((sum, f) => sum + f.traps, 0); // 83

/** Three difficulties: light radius, spark charges and par generosity. */
export const DIFFICULTIES = [
  { id: 'calm', name: 'Calm Dusk', lightBonus: 0.9, sparks: 5, parSlack: 1.3,
    wardenPeriod: 0.72, blurb: 'Wider light, 5 sparks, forgiving par, slow wardens.' },
  { id: 'standard', name: 'Standard Night', lightBonus: 0, sparks: 3, parSlack: 1.15,
    wardenPeriod: 0.56, blurb: 'The intended night: 3 sparks, honest par.' },
  { id: 'long', name: 'Long Night', lightBonus: -0.5, sparks: 2, parSlack: 1.0,
    wardenPeriod: 0.44, blurb: 'Thin light, 2 sparks, par is the shortest tour, wardens hurry.' },
];

export function difficultyById(id) {
  return DIFFICULTIES.find((d) => d.id === id) ?? DIFFICULTIES[1];
}

/**
 * The Daily Night: one seeded labyrinth a day, same for everyone who
 * plays today — a 21x21 with every system awake. Best daily is saved.
 */
export function dailySpec(date = new Date()) {
  const stamp = date.toISOString().slice(0, 10);
  return {
    name: `Daily Night · ${stamp}`,
    chapter: -1, w: 21, h: 21, embers: 3, braid: 0.13,
    wells: 1, traps: 9, keys: 1, wardens: 1, light: 2.6,
    palette: { wall: '#2b3550', wallTop: '#4a5a86', floor: '#172240', floorAlt: '#1c2b52', glow: '#57d8c9' },
    blurb: 'Today’s seeded labyrinth. One maze, one par, no excuses.',
    date: stamp,
    seed: `wick-daily-${stamp}`,
  };
}

const ENDLESS_NAMES = [
  'Ashen Rows', 'The Ninth Hedge', 'Salt and Cinder', 'Where Maps End',
  'The Undertow', 'Glasshouse Dark', 'Widow’s Orchard', 'The Long Return',
  'Emberless Deep', 'Night Without Shore',
];

const ENDLESS_PALETTES = [
  { wall: '#2e4a3f', wallTop: '#4d7a5f', floor: '#1a2745', floorAlt: '#1f2f52', glow: '#f2b544' },
  { wall: '#2b3550', wallTop: '#4a5a86', floor: '#172240', floorAlt: '#1b2a4e', glow: '#57d8c9' },
  { wall: '#33294d', wallTop: '#5a4785', floor: '#151e3c', floorAlt: '#192548', glow: '#b79cff' },
  { wall: '#3d2f33', wallTop: '#7a5a4a', floor: '#1a203e', floorAlt: '#202848', glow: '#ffd66e' },
];

/**
 * Endless Night floor n (1-based): grows to 31x31, embers creep from 3 to
 * 5, and traps, keys, wells and wardens all multiply as the light thins.
 * Procedural, but with the campaign's grammar.
 */
export function endlessFloor(n) {
  const size = Math.min(31, 15 + n * 2);
  return {
    name: `Endless ${n} · ${ENDLESS_NAMES[(n - 1) % ENDLESS_NAMES.length]}`,
    chapter: -1,
    w: size, h: size,
    embers: Math.min(5, 3 + Math.floor(n / 3)),
    braid: Math.min(0.2, 0.08 + n * 0.012),
    wells: Math.min(3, 1 + Math.floor(n / 3)),
    traps: Math.min(24, 6 + n * 2),
    keys: n >= 4 ? 2 : 1,
    wardens: Math.min(3, 1 + Math.floor(n / 4)),
    light: Math.max(1.9, 2.9 - n * 0.09),
    palette: ENDLESS_PALETTES[(n - 1) % ENDLESS_PALETTES.length],
    blurb: 'The night keeps growing. How deep does the wick go?',
    endless: n,
  };
}

/** Stars for a finished run: 3 near par, 2 decent, 1 for getting out. */
export function starsFor(steps, par) {
  if (steps <= Math.ceil(par * 1.12)) return 3;
  if (steps <= Math.ceil(par * 1.65)) return 2;
  return 1;
}

/** Format milliseconds as M:SS.t — the run's clock, tenths and all. */
export function formatTime(ms) {
  const total = Math.max(0, Math.floor(ms / 100));
  const minutes = Math.floor(total / 600);
  const seconds = Math.floor((total % 600) / 10);
  return `${minutes}:${String(seconds).padStart(2, '0')}.${total % 10}`;
}
