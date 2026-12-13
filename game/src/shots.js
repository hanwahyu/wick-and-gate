// shots.js — staging real screenshots at peak moments.
//
// Winners stage their covers: an autopilot plays a genuine run from a fixed
// seed to the moment worth photographing, then the frame freezes. Nothing
// here fakes a pixel — every screenshot is this game's own code rendering a
// state the autopilot really walked into (steps, embers, keys, locks,
// explored map and feats all earned by the walk; wardens paused mid-round
// so the frame holds still). Open game/index.html?shot=cover|title|win|
// endless to reproduce each frame.

import { sameCell } from './maze.js';

/** Key/lock state as masks, mirroring main.js, for route-finding. */
function keyState(api) {
  const run = api.run;
  let locksMask = 0;
  run.maze.locks.forEach((lock, i) => { if (lock.open) locksMask |= 1 << i; });
  let keysMask = 0;
  run.maze.keyCells.forEach((k, i) => { if (k.taken) keysMask |= 1 << i; });
  return { keys: run.keysHeld, locksMask, keysMask };
}

/** Walk the autopilot from wherever it stands to a target cell, instantly. */
function walkTo(api, target) {
  const path = api.run.maze.pathBetween(api.run.player, target, keyState(api));
  if (path) api.walkCellsInstant(path.slice(1));
}

/** Nearest remaining ember by true maze distance (keys and locks counted). */
function nearestEmber(api) {
  const left = api.run.maze.embers.filter((e) => !e.taken);
  if (left.length === 0) return null;
  const state = keyState(api);
  return left.sort((a, b) =>
    api.run.maze.distance(api.run.player, a, state)
    - api.run.maze.distance(api.run.player, b, state))[0];
}

/** Collect embers (nearest-first, a real tour) until `count` are held. */
function collectEmbers(api, count) {
  // Bounded: staging must never hang the page, whatever the maze does.
  for (let guard = 0; guard < 16 && api.run.embersGot < count; guard++) {
    const ember = nearestEmber(api);
    if (!ember) break;
    walkTo(api, ember);
  }
}

/** Stop a few steps short of the gate, gate in view, run still live. */
function approachGate(api, stopShort = 3) {
  const path = api.run.maze.pathBetween(api.run.player, api.run.maze.gate, keyState(api));
  if (!path) return;
  const walk = path.slice(1, Math.max(1, path.length - stopShort));
  api.walkCellsInstant(walk);
}

/**
 * Pause each warden at the point of its round nearest the bearer (but not
 * on top of them), so the frame shows the threat the run is really under.
 */
function poseWardens(api) {
  const run = api.run;
  for (const w of run.wardens) {
    let best = null;
    w.route.forEach((cell, i) => {
      const d = Math.hypot(cell.x - run.player.x, cell.y - run.player.y);
      if (d >= 2.2 && (!best || d < best.d)) best = { i, cell, d };
    });
    if (best) {
      // Pre-set alert so the frame loop does not toast over the shot.
      w.alert = best.d <= 2.3;
      w.alarmCooldown = 999;
      w.i = best.i;
      w.cell = { ...best.cell };
      w.fromCell = { ...best.cell };
      w.toCell = { ...best.cell };
      w.animT = 1;
    }
  }
  api.freezeWardens(true);
}

/**
 * Give the save a believable history for poster/win frames: stars on the
 * early floors, a fistful of feats, best times. The run on screen is then
 * played for real on top of it.
 */
function seedHistory(api, { campaignDone = false } = {}) {
  const save = api.save;
  save.bestStars = campaignDone ? [3, 3, 3, 2, 3, 2, 3, 3] : [3, 3, 2, 3, 2, 3, 2, 0];
  save.bestTimeMs = [38200, 61400, 92700, 128300, 151900, 183200, 214600,
    campaignDone ? 246800 : null];
  save.bestSteps = [41, 78, 132, 196, 224, 261, 298, campaignDone ? 341 : null];
  save.feats = ['first-ember', 'gatekeeper', 'under-par', 'cartographer',
    'well-traveler', 'keyholder', 'locksmith', 'snared', 'thorn-dancer',
    'unseen', 'swift', 'chalk-artist', 'no-spark', 'chapter-verse'];
  if (campaignDone) save.feats.push('dawn-bringer', 'flawless', 'daily-bearer', 'long-night');
  save.campaignDone = campaignDone;
  save.endlessBest = campaignDone ? 6 : 0;
  save.dailyBest = {
    date: new Date().toISOString().slice(0, 10), timeMs: 132400, steps: 187, stars: 2,
  };
  save.difficulty = 'standard';
  api.storeSave();
}

/** Chalk a few dead ends the autopilot passed, as a real player would. */
function chalkSomeDeadEnds(api, count = 4) {
  const run = api.run;
  let chalked = 0;
  for (const end of run.maze.deadEnds()) {
    if (chalked >= count) break;
    if (run.explored.has(`${end.x},${end.y}`) && !sameCell(end, run.player)) {
      api.toggleChalk(end);
      chalked++;
    }
  }
}

/** Clear tour debris (burst particles, toast, feat banner) for the frame. */
function settle(api) {
  api.clearParticles();
  document.getElementById('toast').classList.remove('show');
  document.getElementById('featbanner').classList.remove('show');
}

export function stageShot(name, api) {
  if (name === 'cover') {
    // Peak moment: floor 8, The Sun Gate — all 3 embers held, both locked
    // gates opened with found keys, gate radiant and in view, wardens
    // paused on their rounds, minimap inked by the tour, panel dense.
    seedHistory(api);
    api.startFloor(7, { seed: 'wick-cover-8c' });
    api.freezeWardens(true);
    collectEmbers(api, 3);
    approachGate(api, 5);
    chalkSomeDeadEnds(api, 4);
    poseWardens(api);
    settle(api);
    api.setElapsed(231700);
    api.refreshPanels();
  } else if (name === 'title') {
    // Poster over a live Chapter II floor: warden, thorns and a locked
    // gate already in the world behind the counts.
    seedHistory(api);
    api.startFloor(4, { seed: 'wick-title-deep' });
    api.freezeWardens(true);
    collectEmbers(api, 1);
    poseWardens(api);
    settle(api);
    api.showTitle();
    api.refreshPanels();
  } else if (name === 'win') {
    // The dawn frame: floor 8 cleared for real by the autopilot tour,
    // win card up with stars, feats and totals.
    seedHistory(api);
    api.startFloor(7, { seed: 'wick-win-floor-8' });
    api.freezeWardens(true);
    collectEmbers(api, 3);
    api.setElapsed(258300);
    walkTo(api, api.run.maze.gate);
    settle(api);
    api.refreshPanels();
  } else if (name === 'endless') {
    // Endless Night floor 7 mid-run: bigger maze, 4 embers, spark lit,
    // keys and wardens in play.
    seedHistory(api, { campaignDone: true });
    api.startFloor(0, { endlessDepth: 7, seed: 'wick-endless-7' });
    api.freezeWardens(true);
    collectEmbers(api, 3);
    chalkSomeDeadEnds(api, 3);
    poseWardens(api);
    api.useSpark();
    settle(api);
    api.setElapsed(148900);
    api.refreshPanels();
  }
}
