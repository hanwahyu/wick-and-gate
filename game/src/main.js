// main.js — Wick & Gate: game state, the run loop, and every rule that
// turns walking into a timed, counted, starred descent.
//
// Eight fogged labyrinths in two chapters (9x9 to 29x29), 3 embers a
// floor to unseal the Sun Gate, brass keys for locked hedge-gates, thorn
// traps that snare and dim the wick, hedge wardens walking their rounds,
// a minimap that inks as you explore, steps against par for 1-3 stars
// (24 in all), spark hints, chalk, moon wells, twenty feats, a seeded
// Daily Night, saved bests — then Endless Night, procedural floors
// without a shore.

import { growMaze, DIR_BY_NAME, key, sameCell } from './maze.js';
import {
  FLOORS, CHAPTERS, DIFFICULTIES, TOTAL_STARS, difficultyById, endlessFloor,
  dailySpec, starsFor, formatTime,
} from './levels.js';
import {
  loadSave, storeSave, recordFloor, recordEndless, recordDaily, totalStars,
} from './save.js';
import { FeatTracker, FEATS } from './feats.js';
import { SoundBank } from './audio.js';
import { Particles } from './particles.js';
import { mazeLayout, cellCenter, cellAtPixel, drawMaze } from './render.js';
import { revealAround, exploredRatio, drawMinimap } from './minimap.js';
import {
  bindHud, showToast, showFeatBanner, updateRunHud, renderLadder, renderFeats,
} from './hud.js';
import { bindInput } from './input.js';
import { freshSeed } from './rng.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const minimapCtx = document.getElementById('minimap').getContext('2d');
const hud = bindHud();
const $ = (id) => document.getElementById(id);

const save = loadSave();
const feats = new FeatTracker(save);
const sound = new SoundBank(save.muted);
const particles = new Particles();

let viewW = window.innerWidth;
let viewH = window.innerHeight;
let mode = 'title'; // title | playing | won
let helpOpen = false;
let selectedFloor = 0;
let run = null;
let layout = null;
let shake = 0;
let lastFrame = performance.now();
let clock = 0;

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  canvas.width = Math.floor(viewW * dpr);
  canvas.height = Math.floor(viewH * dpr);
  canvas.style.width = `${viewW}px`;
  canvas.style.height = `${viewH}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (run) layout = mazeLayout(viewW, viewH, run.maze);
}
window.addEventListener('resize', resize);

/** First gesture wakes the synth and the night drone under it. */
function wake() {
  sound.ensure();
  sound.ambient();
}

/**
 * Begin a run: a campaign floor (0-7), an Endless Night floor
 * (endlessDepth > 0), or today's seeded Daily Night (daily: true).
 */
function startFloor(floorIndex, { endlessDepth = 0, seed = null, daily = false } = {}) {
  const spec = daily ? dailySpec() : endlessDepth > 0 ? endlessFloor(endlessDepth) : FLOORS[floorIndex];
  const difficulty = difficultyById(save.difficulty);
  const mazeSeed = seed ?? (daily ? spec.seed : endlessDepth > 0
    ? freshSeed()
    : `wick-floor-${floorIndex + 1}`);
  const maze = growMaze(spec, mazeSeed);
  feats.beginRun();
  run = {
    spec, maze, floorIndex: daily ? -1 : floorIndex, endlessDepth, seed: mazeSeed,
    daily, dailyDate: daily ? spec.date : null,
    player: { ...maze.start },
    facing: 'east',
    fromPx: null, toPx: null, animT: 1, moving: false,
    autoPath: [],
    explored: new Set(),
    visited: new Map(),
    chalk: new Set(),
    steps: 0, bumps: 0, backtracks: 0,
    embersGot: 0, embersTotal: spec.embers,
    keysHeld: 0, locksOpened: 0, snares: 0, caught: 0,
    dimLeft: 0, graceLeft: 0, frozen: false,
    wardens: maze.wardens.map((w) => ({
      ...w, fromCell: { ...w.cell }, toCell: { ...w.cell },
      animT: 1, stepTimer: w.phase * difficulty.wardenPeriod, alarmCooldown: 0,
    })),
    par: Math.max(1, Math.ceil(maze.par * difficulty.parSlack)),
    sparksLeft: difficulty.sparks, sparksUsed: 0,
    hintPath: null, hintLeft: 0,
    elapsedMs: 0, timerRunning: false,
    gateOpen: false, wellArmed: true,
    bumpCooldown: 0, gateToastCooldown: 0, lockToastCooldown: 0,
    exploredRatio: 0, chalkCount: 0,
    won: false,
  };
  layout = mazeLayout(viewW, viewH, maze);
  const startPx = cellCenter(layout, run.player.x, run.player.y);
  run.fromPx = { ...startPx };
  run.toPx = { ...startPx };
  run.visited.set(key(run.player.x, run.player.y), 1);
  reveal();
  particles.clear();
  mode = 'playing';
  $('overlay-title').classList.add('hidden');
  $('overlay-win').classList.add('hidden');
  refreshPanels();
  showToast(hud, startToast(spec, floorIndex, endlessDepth, daily), 3400);
  return run;
}

function startToast(spec, floorIndex, endlessDepth, daily) {
  const warnings = [
    spec.keys ? `find ${spec.keys} brass key${spec.keys > 1 ? 's' : ''} for the locked gates` : null,
    spec.traps ? 'mind the thorn traps' : null,
    spec.wardens ? `do not let the warden${spec.wardens > 1 ? 's' : ''} catch you` : null,
  ].filter(Boolean);
  const tail = warnings.length ? ` — ${warnings.join(', ')}.` : '.';
  if (daily) return `☀ ${spec.name} — one maze for everyone today. Gather ${spec.embers} embers${tail}`;
  if (endlessDepth > 0) return `☾ Endless Night, floor ${endlessDepth} — ${spec.embers} embers, then the gate${tail}`;
  const chapter = floorIndex === 0 || floorIndex === 4
    ? `${CHAPTERS[spec.chapter].name}. ` : '';
  return `${chapter}Floor ${floorIndex + 1} · ${spec.name} — gather ${spec.embers} embers, unseal the Sun Gate${tail}`;
}

function lightCells() {
  const base = run.spec.light + difficultyById(save.difficulty).lightBonus;
  const dimmed = run.dimLeft > 0 ? base * 0.55 : base;
  return Math.max(1.4, dimmed);
}

function reveal() {
  revealAround(run.maze, run.explored, run.player.x, run.player.y, lightCells());
  run.exploredRatio = exploredRatio(run.maze, run.explored);
}

function refreshPanels() {
  renderLadder(hud, save,
    run && run.endlessDepth === 0 && !run.daily ? run.floorIndex : -1,
    (i) => { selectedFloor = i; startFloor(i); });
  renderFeats(hud, save);
  if (run) updateRunHud(hud, run, save);
  hud.soundBtn.textContent = save.muted ? 'Sound off' : 'Sound on';
}

function awardFeats(list) {
  for (const feat of list) {
    showFeatBanner(hud, feat);
    sound.feat();
  }
  if (list.length > 0) {
    storeSave(save);
    renderFeats(hud, save);
  }
}

/** Key/lock state as masks, for the maze's route-finder. */
function runKeyState() {
  let locksMask = 0;
  run.maze.locks.forEach((lock, i) => { if (lock.open) locksMask |= 1 << i; });
  let keysMask = 0;
  run.maze.keyCells.forEach((k, i) => { if (k.taken) keysMask |= 1 << i; });
  return { keys: run.keysHeld, locksMask, keysMask };
}

/** Open a locked hedge-gate with a held key. Caller checked the key. */
function openLock(lockIndex) {
  const lock = run.maze.locks[lockIndex];
  lock.open = true;
  run.keysHeld--;
  run.locksOpened++;
  const pa = cellCenter(layout, lock.a.x, lock.a.y);
  const pb = cellCenter(layout, lock.b.x, lock.b.y);
  const mx = (pa.x + pb.x) / 2;
  const my = (pa.y + pb.y) / 2;
  particles.burst(mx, my, '#ffd66e', 24, 130);
  particles.floatText(mx, my - layout.cell * 0.6, 'GATE OPEN', '#ffd66e');
  sound.unlock();
  awardFeats(feats.onEvent('unlock', run));
  showToast(hud, `The brass key turns — hedge-gate open (${run.locksOpened}/${run.spec.keys}).`);
}

/** One attempted step. Returns true if the bearer actually moved. */
function tryStep(dirName, { countBump = true } = {}) {
  if (mode !== 'playing' || !run || run.won || run.animT < 1) return false;
  const dir = DIR_BY_NAME[dirName];
  run.facing = dirName;
  if (!run.maze.canStep(run.player.x, run.player.y, dir)) {
    if (countBump && run.bumpCooldown <= 0) {
      run.bumps++;
      run.bumpCooldown = 0.28;
      shake = Math.max(shake, 3.2);
      sound.bump();
      updateRunHud(hud, run, save);
    }
    return false;
  }
  const target = { x: run.player.x + dir.dx, y: run.player.y + dir.dy };
  const lockIndex = run.maze.lockIndexBetween(run.player, target);
  if (lockIndex >= 0 && !run.maze.locks[lockIndex].open) {
    if (run.keysHeld <= 0) {
      if (run.lockToastCooldown <= 0) {
        run.lockToastCooldown = 2.2;
        shake = Math.max(shake, 2.2);
        sound.locked();
        showToast(hud, 'Locked. This hedge-gate wants a brass key — one glints somewhere in the maze.');
      }
      return false;
    }
    openLock(lockIndex);
  }
  const from = { ...run.player };
  run.player = target;
  run.fromPx = cellCenter(layout, from.x, from.y);
  run.toPx = cellCenter(layout, run.player.x, run.player.y);
  run.animT = 0;
  run.moving = true;
  run.timerRunning = true;
  sound.step();
  arrive({ countStep: true });
  return true;
}

/** Everything that happens because the bearer now stands on a cell. */
function arrive({ countStep }) {
  const { x, y } = run.player;
  if (countStep) {
    run.steps++;
    const k = key(x, y);
    const seenBefore = run.visited.get(k) || 0;
    if (seenBefore > 0) run.backtracks++;
    run.visited.set(k, seenBefore + 1);
    save.totalSteps++;
  }
  reveal();
  awardFeats(feats.onEvent('explore', run));

  // Brass key pickup.
  const brassKey = run.maze.keyAt(x, y);
  if (brassKey && !brassKey.taken) {
    brassKey.taken = true;
    run.keysHeld++;
    save.totalKeys++;
    const p = cellCenter(layout, x, y);
    particles.burst(p.x, p.y, '#ffd66e', 22, 140);
    particles.floatText(p.x, p.y - layout.cell * 0.5, 'BRASS KEY', '#ffd66e');
    sound.keyPickup();
    awardFeats(feats.onEvent('key', run));
    showToast(hud, `Brass key in hand (${run.keysHeld} held). A locked hedge-gate will open for it.`);
    storeSave(save);
  }

  // Thorn trap: snared — steps wasted, wick dimmed, pride dented.
  if (countStep && run.maze.isTrap(x, y)) {
    run.snares++;
    run.steps += 2;
    run.dimLeft = 5;
    shake = Math.max(shake, 4.5);
    const p = cellCenter(layout, x, y);
    particles.burst(p.x, p.y, '#ff8a7a', 20, 120);
    particles.floatText(p.x, p.y - layout.cell * 0.5, 'SNARED +2', '#ff8a7a');
    sound.trap();
    awardFeats(feats.onEvent('trap', run));
    showToast(hud, 'Thorns! Snared — +2 steps and the wick burns low for a while.');
  }

  // Ember pickup.
  const ember = run.maze.embers.find((e) => !e.taken && e.x === x && e.y === y);
  if (ember) {
    ember.taken = true;
    run.embersGot++;
    save.totalEmbers++;
    const p = cellCenter(layout, x, y);
    particles.burst(p.x, p.y, '#ffb347', 26, 150);
    particles.floatText(p.x, p.y - layout.cell * 0.5,
      `EMBER ${run.embersGot}/${run.embersTotal}`);
    sound.ember(run.embersGot);
    awardFeats(feats.onEvent('ember', run));
    if (run.embersGot >= run.embersTotal && !run.gateOpen) {
      run.gateOpen = true;
      const g = cellCenter(layout, run.maze.gate.x, run.maze.gate.y);
      particles.burst(g.x, g.y, '#ffd66e', 44, 190);
      particles.floatText(g.x, g.y - layout.cell * 0.8, 'SUN GATE OPEN', '#ffd66e');
      sound.gate();
      showToast(hud, 'The Sun Gate is open — walk through it!');
    } else {
      showToast(hud, `Ember ${run.embersGot} of ${run.embersTotal}. The gate still wants ${run.embersTotal - run.embersGot}.`);
    }
    storeSave(save);
  }

  // Walked straight into a warden.
  if (!run.won && run.graceLeft <= 0
    && run.wardens.some((w) => sameCell(w.cell, run.player))) {
    caughtByWarden();
    return;
  }

  // Moon well: swap across the maze, once per landing.
  const partner = run.maze.wellPartner(x, y);
  if (partner && run.wellArmed && !sameCell(run.player, run.maze.gate)) {
    run.wellArmed = false;
    const p = cellCenter(layout, x, y);
    particles.burst(p.x, p.y, '#57d8c9', 30, 160);
    run.player = { ...partner };
    run.autoPath = run.autoPath.filter((c) => !sameCell(c, partner));
    const q = cellCenter(layout, partner.x, partner.y);
    run.fromPx = { ...q };
    run.toPx = { ...q };
    run.animT = 1;
    run.moving = false;
    particles.burst(q.x, q.y, '#57d8c9', 30, 160);
    particles.floatText(q.x, q.y - layout.cell * 0.6, 'MOON WELL', '#57d8c9');
    sound.well();
    awardFeats(feats.onEvent('well', run));
    reveal();
    showToast(hud, 'The moon well swaps you across the maze.');
    return 'well';
  }
  if (!partner) run.wellArmed = true;

  // The gate itself.
  if (sameCell(run.player, run.maze.gate)) {
    if (run.gateOpen) {
      winFloor();
    } else if (run.gateToastCooldown <= 0) {
      run.gateToastCooldown = 2.5;
      showToast(hud, `Sealed. The Sun Gate wants ${run.embersTotal - run.embersGot} more ember(s).`);
      sound.bump();
    }
  }
  updateRunHud(hud, run, save);
}

/** A warden has you: light out, back to the doorstep, +5 seconds. */
function caughtByWarden() {
  run.caught++;
  save.totalCaught++;
  run.elapsedMs += 5000;
  run.graceLeft = 2.5;
  run.autoPath = [];
  const p = cellCenter(layout, run.player.x, run.player.y);
  particles.burst(p.x, p.y, '#ff6e5f', 34, 170);
  particles.floatText(p.x, p.y - layout.cell * 0.6, 'CAUGHT +5s', '#ff8a7a');
  sound.caught();
  shake = Math.max(shake, 5);
  run.player = { ...run.maze.start };
  const q = cellCenter(layout, run.player.x, run.player.y);
  run.fromPx = { ...q };
  run.toPx = { ...q };
  run.animT = 1;
  run.moving = false;
  particles.burst(q.x, q.y, '#ffd66e', 22, 120);
  reveal();
  showToast(hud, 'Caught! The warden drags you back to the doorstep — embers and keys kept, +5 seconds.', 3200);
  storeSave(save);
  updateRunHud(hud, run, save);
}

/** Wardens walk their rounds; scent, alarm and capture live here. */
function updateWardens(dt) {
  const period = difficultyById(save.difficulty).wardenPeriod;
  for (const w of run.wardens) {
    w.alarmCooldown = Math.max(0, w.alarmCooldown - dt);
    if (w.animT < 1) w.animT = Math.min(1, w.animT + dt / (period * 0.82));
    if (!run.frozen && run.timerRunning && !run.won) {
      w.stepTimer -= dt;
      if (w.stepTimer <= 0) {
        w.stepTimer = period;
        let next = w.i + w.dirSign;
        if (next < 0 || next >= w.route.length) {
          w.dirSign *= -1;
          next = w.i + w.dirSign;
        }
        w.i = next;
        w.fromCell = { ...w.cell };
        w.cell = { ...w.route[w.i] };
        w.toCell = { ...w.cell };
        w.animT = 0;
        if (run.graceLeft <= 0 && sameCell(w.cell, run.player)) {
          caughtByWarden();
          return;
        }
      }
    }
    const dist = Math.hypot(w.cell.x - run.player.x, w.cell.y - run.player.y);
    const alert = dist <= 2.3 && !run.won;
    if (alert && !w.alert && w.alarmCooldown <= 0 && run.timerRunning) {
      sound.alarm();
      w.alarmCooldown = 4;
      showToast(hud, 'A warden has your scent — break away!', 1800);
    }
    w.alert = alert;
  }
}

/** Floor cleared: stars, records, feats, fanfare, the win card. */
function winFloor() {
  if (run.won) return;
  run.won = true;
  run.timerRunning = false;
  mode = 'won';
  run.stars = starsFor(run.steps, run.par);
  run.timeMs = run.elapsedMs;
  const finale = !run.daily && run.endlessDepth === 0 && run.floorIndex === FLOORS.length - 1;

  let improved = { stars: false, time: false, steps: false };
  let depthRecord = false;
  let dailyRecord = false;
  if (run.daily) {
    dailyRecord = recordDaily(save, run.dailyDate, {
      timeMs: run.timeMs, steps: run.steps, stars: run.stars,
    });
  } else if (run.endlessDepth > 0) {
    depthRecord = recordEndless(save, run.endlessDepth, run.timeMs);
  } else {
    improved = recordFloor(save, run.floorIndex, {
      stars: run.stars, timeMs: run.timeMs, steps: run.steps,
    }, finale);
  }
  const newFeats = feats.onFloorCleared(run, totalStars(save));
  storeSave(save);

  const g = cellCenter(layout, run.maze.gate.x, run.maze.gate.y);
  particles.burst(g.x, g.y, '#ffd66e', 70, 230);
  particles.burst(g.x, g.y, '#57d8c9', 36, 170);
  sound.win(finale || run.endlessDepth > 0 || run.daily);

  $('win-title').textContent = run.daily
    ? '☀ Daily Night cleared!'
    : run.endlessDepth > 0
      ? `☾ Endless floor ${run.endlessDepth} cleared!`
      : finale ? '☀ Dawn! All eight labyrinths cleared!' : `Floor ${run.floorIndex + 1} cleared!`;
  $('win-sub').textContent = run.daily
    ? 'Same maze for everyone today — your time is the one to beat tomorrow.'
    : run.endlessDepth > 0
      ? 'The night deepens. Endless Night floor ' + (run.endlessDepth + 1) + ' is already growing.'
      : finale
        ? 'The wick did its work. Endless Night is unlocked — how deep can you go?'
        : run.floorIndex === 3
          ? 'Chapter I is behind you. Below waits the Drowned Deep — wardens walk there.'
          : `${run.spec.name} is behind you. ${FLOORS[run.floorIndex + 1].name} waits below.`;
  $('win-stars').innerHTML =
    '★'.repeat(run.stars) + `<span class="off">${'★'.repeat(3 - run.stars)}</span>`;
  $('win-time').textContent = formatTime(run.timeMs);
  $('win-steps').textContent = `${run.steps} / ${run.par}`;
  $('win-explored').textContent = `${Math.round(run.exploredRatio * 100)}%`;
  $('win-total').textContent = `★ ${totalStars(save)}/${TOTAL_STARS}`;
  $('win-feats').innerHTML = newFeats.length > 0
    ? newFeats.map((f) => `<div class="feat got"><span class="dot">✦</span><span><b>${f.name}</b> — ${f.desc}</span></div>`).join('')
    : `<div class="feat"><span class="dot">○</span><span>Feats held: <b>${save.feats.length}/${FEATS.length}</b> — the panel lists the rest.</span></div>`;
  $('win-best').textContent = run.daily
    ? (dailyRecord ? 'New best Daily Night time!' : `Daily best: ${formatTime(save.dailyBest.timeMs)}.`)
    : run.endlessDepth > 0
      ? (depthRecord ? 'New deepest Endless Night floor!' : `Deepest Endless Night floor: ${save.endlessBest}.`)
      : improved.time && improved.stars
        ? 'New best time and new best stars on this floor!'
        : improved.time ? 'New best time on this floor!'
          : improved.stars ? 'New best stars on this floor!'
            : `Best here: ${'★'.repeat(save.bestStars[run.floorIndex])} · ${formatTime(save.bestTimeMs[run.floorIndex] ?? run.timeMs)}`;
  $('btn-win-next').textContent = run.daily
    ? 'Back to the campaign →'
    : run.endlessDepth > 0
      ? `Descend to endless ${run.endlessDepth + 1} →`
      : finale ? '☾ Enter Endless Night →' : `Next floor: ${FLOORS[run.floorIndex + 1].name} →`;
  $('overlay-win').classList.remove('hidden');
  awardFeats(newFeats);
  refreshPanels();
}

/** Spark hint: burn a charge, light the true path to the next objective. */
function useSpark() {
  if (mode !== 'playing' || !run || run.won) return;
  if (run.sparksLeft <= 0) {
    showToast(hud, 'No sparks left on this floor. Chalk and the map must do.');
    return;
  }
  const state = runKeyState();
  const targets = run.maze.embers.filter((e) => !e.taken);
  const goal = targets.length > 0
    ? targets.sort((a, b) =>
      run.maze.distance(run.player, a, state) - run.maze.distance(run.player, b, state))[0]
    : run.maze.gate;
  const path = run.maze.pathBetween(run.player, goal, state);
  if (!path || path.length < 2) {
    showToast(hud, 'The spark gutters — a locked gate bars every path. A brass key comes first.');
    return;
  }
  run.sparksLeft--;
  run.sparksUsed++;
  run.hintPath = path;
  run.hintLeft = 3.2;
  sound.spark();
  const viaKey = path.some((c) => {
    const k = run.maze.keyAt(c.x, c.y);
    return k && !k.taken;
  });
  showToast(hud, targets.length > 0
    ? `The spark shows the way to an ember (${path.length - 1} steps${viaKey ? ', by way of a brass key' : ''}).`
    : `The spark shows the way to the Sun Gate (${path.length - 1} steps).`);
  updateRunHud(hud, run, save);
}

/** Chalk a cell (default: the bearer's) so a dead end is paid for once. */
function toggleChalk(cell = run?.player) {
  if (mode !== 'playing' || !run || !cell) return;
  const k = key(cell.x, cell.y);
  if (run.chalk.has(k)) {
    run.chalk.delete(k);
  } else {
    run.chalk.add(k);
    const p = cellCenter(layout, cell.x, cell.y);
    particles.puff(p.x, p.y);
    sound.chalk();
  }
  run.chalkCount = run.chalk.size;
  awardFeats(feats.onEvent('chalk', run));
  updateRunHud(hud, run, save);
}

/** Click-to-walk: pathfind through corridors (and wells) and stroll there. */
function walkTo(cell) {
  if (mode !== 'playing' || !run || run.won) return;
  const path = run.maze.pathBetween(run.player, cell, runKeyState());
  if (!path || path.length < 2) {
    showToast(hud, 'No open way there — a locked gate or a wall bars it. Find a brass key.');
    return;
  }
  run.autoPath = path.slice(1);
  sound.click();
}

function directionTo(from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 1 && dy === 0) return 'east';
  if (dx === -1 && dy === 0) return 'west';
  if (dx === 0 && dy === 1) return 'south';
  if (dx === 0 && dy === -1) return 'north';
  return null;
}

/** Advance click-to-walk by one cell when the bearer is idle. */
function followAutoPath() {
  if (!run || run.autoPath.length === 0 || run.animT < 1) return;
  const next = run.autoPath[0];
  if (sameCell(next, run.player)) {
    run.autoPath.shift();
    return;
  }
  const dir = directionTo(run.player, next);
  if (dir) {
    run.autoPath.shift();
    if (!tryStep(dir, { countBump: false })) run.autoPath = [];
  } else if (run.maze.wellPartner(run.player.x, run.player.y)) {
    // The path's next cell is the well twin; stepping in already swapped us,
    // so just drop it and keep walking from the far side.
    run.autoPath.shift();
  } else {
    run.autoPath = [];
  }
}

/** Instant walk along a path — used by screenshot staging and tests only. */
function walkCellsInstant(cells) {
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    if (sameCell(cell, run.player)) continue;
    const lockIndex = run.maze.lockIndexBetween(run.player, cell);
    if (lockIndex >= 0 && !run.maze.locks[lockIndex].open) {
      if (run.keysHeld <= 0) break;
      openLock(lockIndex);
    }
    const dir = directionTo(run.player, cell);
    if (dir) run.facing = dir;
    run.player = { x: cell.x, y: cell.y };
    run.timerRunning = true;
    const p = cellCenter(layout, cell.x, cell.y);
    run.fromPx = { ...p };
    run.toPx = { ...p };
    run.animT = 1;
    const arrived = arrive({ countStep: true });
    if (run.won) break;
    // A moon well may have swapped us onto a later cell of this very path
    // (the path's well edge). Skip ahead to it instead of walking back —
    // but only on a swap: a path that loops back through the current cell
    // (a key detour, say) must be walked in full.
    if (arrived === 'well') {
      const ahead = cells.findIndex((c, j) => j > i && sameCell(c, run.player));
      if (ahead > i) i = ahead;
    }
  }
  updateRunHud(hud, run, save);
}

// ------------------------------------------------------------------ title
function buildTitle() {
  const diffRow = $('difficulty-row');
  diffRow.innerHTML = '';
  for (const d of DIFFICULTIES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = d.name;
    btn.title = d.blurb;
    btn.className = save.difficulty === d.id ? 'on' : '';
    btn.addEventListener('click', () => {
      save.difficulty = d.id;
      storeSave(save);
      sound.click();
      buildTitle();
      showToast(hud, `${d.name}: ${d.blurb}`);
    });
    diffRow.appendChild(btn);
  }
  const pick = $('floorpick');
  pick.innerHTML = '';
  FLOORS.forEach((floor, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = i === selectedFloor ? 'on' : '';
    const tags = [
      `${floor.w}×${floor.h}`,
      floor.keys ? `${floor.keys} key${floor.keys > 1 ? 's' : ''}` : null,
      floor.wardens ? `${floor.wardens} warden${floor.wardens > 1 ? 's' : ''}` : null,
    ].filter(Boolean).join(' · ');
    btn.innerHTML = `<b>${i + 1} · ${floor.name}</b><small>${tags} · ` +
      `${'★'.repeat(save.bestStars[i] || 0)}${'☆'.repeat(3 - (save.bestStars[i] || 0))}` +
      `${save.bestTimeMs[i] == null ? '' : ` · ${formatTime(save.bestTimeMs[i])}`}</small>`;
    btn.title = `${CHAPTERS[floor.chapter].name} — ${floor.blurb}`;
    btn.addEventListener('click', () => {
      selectedFloor = i;
      sound.click();
      buildTitle();
    });
    pick.appendChild(btn);
  });
  $('title-feats').textContent = FEATS.map((f) =>
    `${save.feats.includes(f.id) ? '✦' : '○'} ${f.name}`).join(' · ');
  $('title-best').innerHTML =
    `Stars <b>★ ${totalStars(save)}/${TOTAL_STARS}</b> · Feats <b>${save.feats.length}/${FEATS.length}</b>` +
    (save.endlessBest > 0 ? ` · Endless best <b>floor ${save.endlessBest}</b>` : '') +
    (save.dailyBest ? ` · Daily best <b>${formatTime(save.dailyBest.timeMs)}</b>` : '');
  const endlessBtn = $('btn-endless');
  endlessBtn.disabled = !save.campaignDone;
  endlessBtn.textContent = save.campaignDone
    ? `☾ Endless Night${save.endlessBest > 0 ? ` (best floor ${save.endlessBest})` : ''}`
    : '☾ Endless Night — clear floor 8 to unlock';
  const daily = dailySpec();
  $('btn-daily').textContent = save.dailyBest && save.dailyBest.date === daily.date
    ? `☀ Daily Night · ${daily.date} (best ${formatTime(save.dailyBest.timeMs)})`
    : `☀ Daily Night · ${daily.date}`;
  $('title-bestline').innerHTML = save.campaignDone
    ? 'Dawn reached once already. The Long Night keeps growing — beat par, ink the map, earn the last feats.'
    : 'Best times, stars and feats are saved on this device. No network, no account — just the wick.';
}

function showTitle() {
  mode = 'title';
  $('overlay-win').classList.add('hidden');
  $('overlay-help').classList.add('hidden');
  helpOpen = false;
  buildTitle();
  $('overlay-title').classList.remove('hidden');
}

// ------------------------------------------------------------------ input
function restartRun(fresh = false) {
  if (!run) return;
  if (run.daily) startFloor(0, { daily: true });
  else if (run.endlessDepth > 0) {
    startFloor(0, { endlessDepth: run.endlessDepth, seed: fresh ? freshSeed() : run.seed });
  } else {
    startFloor(run.floorIndex, { seed: fresh ? freshSeed() : run.seed });
  }
}

const input = bindInput(canvas, {
  onDirection(dir) {
    wake();
    if (mode === 'playing' && run) {
      run.autoPath = [];
      tryStep(dir);
    }
  },
  onAction(action) {
    wake();
    if (action === 'spark') useSpark();
    else if (action === 'chalk') toggleChalk();
    else if (action === 'restart') restartRun(false);
    else if (action === 'new') restartRun(true);
    else if (action === 'mute') toggleMute();
    else if (action === 'help') toggleHelp();
    else if (action === 'escape') {
      if (helpOpen) toggleHelp();
      else showTitle();
    } else if (action === 'confirm') {
      if (mode === 'title') startFloor(selectedFloor);
      else if (mode === 'won') nextAfterWin();
    }
  },
  onClickCell(px, py, button) {
    wake();
    if (mode !== 'playing' || !run || !layout) return;
    const cell = cellAtPixel(layout, run.maze, px, py);
    if (!cell) return;
    if (button === 2) toggleChalk(cell);
    else walkTo(cell);
  },
});

function toggleMute() {
  save.muted = !save.muted;
  sound.setMuted(save.muted);
  storeSave(save);
  refreshPanels();
  showToast(hud, save.muted ? 'Sound off.' : 'Sound on.');
}

function toggleHelp() {
  helpOpen = !helpOpen;
  $('overlay-help').classList.toggle('hidden', !helpOpen);
}

function nextAfterWin() {
  if (!run) return;
  if (run.daily) startFloor(selectedFloor);
  else if (run.endlessDepth > 0) startFloor(0, { endlessDepth: run.endlessDepth + 1 });
  else if (run.floorIndex >= FLOORS.length - 1) startFloor(0, { endlessDepth: 1 });
  else {
    selectedFloor = run.floorIndex + 1;
    startFloor(selectedFloor);
  }
}

$('btn-start').addEventListener('click', () => { wake(); startFloor(selectedFloor); });
$('btn-daily').addEventListener('click', () => { wake(); startFloor(0, { daily: true }); });
$('btn-endless').addEventListener('click', () => { wake(); startFloor(0, { endlessDepth: 1 }); });
$('btn-win-next').addEventListener('click', () => { sound.click(); nextAfterWin(); });
$('btn-win-retry').addEventListener('click', () => { sound.click(); restartRun(false); });
$('btn-win-title').addEventListener('click', () => { sound.click(); showTitle(); });
$('btn-help-close').addEventListener('click', toggleHelp);
$('btn-help').addEventListener('click', toggleHelp);
$('btn-hint').addEventListener('click', useSpark);
$('tool-spark').addEventListener('click', useSpark);
$('tool-chalk').addEventListener('click', () => toggleChalk());
$('btn-restart').addEventListener('click', () => restartRun(false));
$('btn-new').addEventListener('click', () => restartRun(true));
$('btn-sound').addEventListener('click', toggleMute);

// ------------------------------------------------------------------- loop
function frame(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  clock += dt;
  if (run) {
    run.bumpCooldown = Math.max(0, run.bumpCooldown - dt);
    run.gateToastCooldown = Math.max(0, run.gateToastCooldown - dt);
    run.lockToastCooldown = Math.max(0, run.lockToastCooldown - dt);
    run.dimLeft = Math.max(0, run.dimLeft - dt);
    run.graceLeft = Math.max(0, run.graceLeft - dt);
    if (run.hintLeft > 0) {
      run.hintLeft -= dt;
      if (run.hintLeft <= 0) run.hintPath = null;
    }
    if (mode === 'playing' && run.timerRunning && !run.won) {
      run.elapsedMs += dt * 1000;
    }
    // Movement animation between cells.
    if (run.animT < 1) {
      run.animT = Math.min(1, run.animT + dt / 0.13);
      if (run.animT >= 1) run.moving = false;
    }
    if (mode === 'playing' && !helpOpen) {
      updateWardens(dt);
      const held = input.currentDirection();
      if (held && run.animT >= 1) tryStep(held, { countBump: false });
      else followAutoPath();
    }
    // The open gate breathes sparks; embers shed slow motes.
    if (run.gateOpen && Math.random() < 0.5) {
      const g = cellCenter(layout, run.maze.gate.x, run.maze.gate.y);
      particles.drift(g.x, g.y + layout.cell * 0.3, '#ffd66e');
    }
    if (Math.random() < 0.3) {
      const ember = run.maze.embers.find((e) => !e.taken);
      if (ember) {
        const p = cellCenter(layout, ember.x, ember.y);
        particles.drift(p.x, p.y + layout.cell * 0.2, '#ffb347');
      }
    }
    particles.update(dt);
    draw(dt);
    updateRunHud(hud, run, save);
  }
  requestAnimationFrame(frame);
}

function playerPixel() {
  const t = run.animT;
  const ease = t * t * (3 - 2 * t);
  return {
    x: run.fromPx.x + (run.toPx.x - run.fromPx.x) * ease,
    y: run.fromPx.y + (run.toPx.y - run.fromPx.y) * ease,
  };
}

function wardenPixels() {
  return run.wardens.map((w) => {
    const from = cellCenter(layout, w.fromCell.x, w.fromCell.y);
    const to = cellCenter(layout, w.toCell.x, w.toCell.y);
    const t = w.animT;
    const ease = t * t * (3 - 2 * t);
    return {
      x: from.x + (to.x - from.x) * ease,
      y: from.y + (to.y - from.y) * ease,
      alert: w.alert, phase: w.phase,
    };
  });
}

function draw() {
  layout = mazeLayout(viewW, viewH, run.maze);
  ctx.save();
  if (shake > 0.1) {
    ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    shake *= 0.82;
  } else {
    shake = 0;
  }
  drawMaze(ctx, run.maze, run.spec, layout, {
    width: viewW, height: viewH, time: clock,
    explored: run.explored, chalk: run.chalk,
    playerPx: playerPixel(), facing: run.facing, moving: run.moving,
    gateOpen: run.gateOpen, embersLeft: run.embersTotal - run.embersGot,
    hintPath: run.hintPath, hintLeft: run.hintLeft,
    lightCells: lightCells(), steps: run.steps,
    wardensPx: wardenPixels(),
  });
  particles.draw(ctx);
  ctx.restore();
  drawMinimap(minimapCtx, run.maze, {
    explored: run.explored, chalk: run.chalk, player: run.player,
    gateOpen: run.gateOpen, time: clock, wardens: run.wardens,
  });
}

// ------------------------------------------------------------------- boot
resize();
startFloor(0); // a live maze behind the poster, so the title has a world
showTitle();
refreshPanels();
requestAnimationFrame(frame);

// Screenshot staging (?shot=cover|title|win|endless) and a small test API.
const api = {
  startFloor, showTitle, useSpark, toggleChalk, walkCellsInstant, tryStep,
  startDaily: () => startFloor(0, { daily: true }),
  // Staging/test only: frozen wardens neither patrol nor catch.
  freezeWardens(value = true) {
    if (!run) return;
    run.frozen = value;
    run.graceLeft = value ? Infinity : 0;
  },
  get run() { return run; },
  get save() { return save; },
  get mode() { return mode; },
  setElapsed(ms) { if (run) { run.elapsedMs = ms; run.timerRunning = true; } },
  refreshPanels, buildTitle,
  clearParticles: () => particles.clear(),
  storeSave: () => storeSave(save),
};
window.WICK = api;
const shot = new URLSearchParams(window.location.search).get('shot');
if (shot) stageShot(shot, api);
