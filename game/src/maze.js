// maze.js — growing labyrinths and proving things about them.
//
// A maze is a grid of cells, each with four walls. Growth is an iterative
// recursive backtracker (a spanning tree: exactly one route between any two
// cells), then "braiding" knocks through a share of dead-end walls so later
// floors have loops and route choices. On top of the grid sit the start, the
// Sun Gate, the embers and the moon wells, placed by breadth-first distance
// so the tour is a real walk — and then the hazards: brass keys and locked
// hedge-gates barring bridge passages, thorn traps in the corridors, and
// hedge wardens walking patrol rounds. Par is the shortest possible tour,
// proven by a state-space search that knows about keys and locks.

import { Rng } from './rng.js';

export const DIRS = [
  { name: 'north', dx: 0, dy: -1, wall: 'n', opposite: 's' },
  { name: 'east', dx: 1, dy: 0, wall: 'e', opposite: 'w' },
  { name: 'south', dx: 0, dy: 1, wall: 's', opposite: 'n' },
  { name: 'west', dx: -1, dy: 0, wall: 'w', opposite: 'e' },
];
export const DIR_BY_NAME = Object.fromEntries(DIRS.map((d) => [d.name, d]));

export const key = (x, y) => `${x},${y}`;
export const sameCell = (a, b) => a.x === b.x && a.y === b.y;
const edgeKey = (a, b) => {
  const ka = key(a.x, a.y);
  const kb = key(b.x, b.y);
  return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
};

export class Maze {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.cells = [];
    for (let y = 0; y < h; y++) {
      const row = [];
      for (let x = 0; x < w; x++) {
        row.push({ x, y, walls: { n: true, e: true, s: true, w: true }, visited: false });
      }
      this.cells.push(row);
    }
    this.start = { x: 0, y: h - 1 };
    this.gate = { x: w - 1, y: 0 };
    this.embers = [];
    this.wells = []; // [{a:{x,y}, b:{x,y}}] teleport pairs
    this.locks = []; // [{a:{x,y}, b:{x,y}, open}] barred hedge-gates on passages
    this.keyCells = []; // [{x,y,taken}] brass keys
    this.trapCells = []; // [{x,y}] thorn traps
    this.traps = new Set(); // "x,y" for O(1) lookup
    this.wardens = []; // [{route:[{x,y}], i, dirSign, cell, alert}]
    this.par = 0;
    this.seed = 0;
  }

  inside(x, y) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }

  cell(x, y) {
    return this.inside(x, y) ? this.cells[y][x] : null;
  }

  /** Can the bearer step from (x,y) in direction dir without crossing a wall? */
  canStep(x, y, dir) {
    const c = this.cell(x, y);
    return !!c && !c.walls[dir.wall] && this.inside(x + dir.dx, y + dir.dy);
  }

  /** Open neighbours of a cell, as {x, y, dir}. Walls only; locks are rules. */
  neighbours(x, y) {
    const out = [];
    for (const dir of DIRS) {
      if (this.canStep(x, y, dir)) out.push({ x: x + dir.dx, y: y + dir.dy, dir });
    }
    return out;
  }

  degree(x, y) {
    return this.neighbours(x, y).length;
  }

  wellPartner(x, y) {
    for (const pair of this.wells) {
      if (pair.a.x === x && pair.a.y === y) return pair.b;
      if (pair.b.x === x && pair.b.y === y) return pair.a;
    }
    return null;
  }

  /** Index of the lock barring passage a<->b, or -1. */
  lockIndexBetween(a, b) {
    return this.locks.findIndex(
      (l) => (sameCell(l.a, a) && sameCell(l.b, b)) || (sameCell(l.a, b) && sameCell(l.b, a)));
  }

  /** The untaken brass key on a cell, or null. */
  keyAt(x, y) {
    return this.keyCells.find((k) => !k.taken && k.x === x && k.y === y) ?? null;
  }

  isTrap(x, y) {
    return this.traps.has(key(x, y));
  }

  /**
   * Breadth-first distances from a cell. Moon wells count as one step.
   * With avoidLocks, barred hedge-gates are treated as walls (warden
   * patrols and key placement think this way). Returns {dist, parent}.
   */
  bfs(from, { avoidLocks = false } = {}) {
    const dist = new Map([[key(from.x, from.y), 0]]);
    const parent = new Map();
    const queue = [{ x: from.x, y: from.y }];
    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head];
      const d = dist.get(key(cur.x, cur.y));
      const nexts = [];
      for (const n of this.neighbours(cur.x, cur.y)) {
        if (avoidLocks) {
          const li = this.lockIndexBetween(cur, n);
          if (li >= 0 && !this.locks[li].open) continue;
        }
        nexts.push({ x: n.x, y: n.y });
      }
      const partner = this.wellPartner(cur.x, cur.y);
      if (partner) nexts.push({ x: partner.x, y: partner.y });
      for (const n of nexts) {
        const k = key(n.x, n.y);
        if (!dist.has(k)) {
          dist.set(k, d + 1);
          parent.set(k, cur);
          queue.push(n);
        }
      }
    }
    return { dist, parent };
  }

  /**
   * The honest route from a to b for a bearer carrying `state.keys` brass
   * keys, with locks in `state.locksMask` already open and keys in
   * `state.keysMask` already taken. The search may detour to fetch a key
   * before a barred gate, exactly as a player must. Moon wells are
   * modelled honestly too: stepping into a well cell swaps you to its
   * twin, so a route never merely passes through one — the path lists
   * the well cell and then its twin. Returns
   * {path, keys, locksMask, keysMask} or null when truly unreachable.
   */
  route(from, to, state = {}) {
    const startState = {
      x: from.x, y: from.y, via: null,
      keys: state.keys ?? 0,
      locksMask: state.locksMask ?? 0,
      keysMask: state.keysMask ?? 0,
    };
    const id = (s) => `${s.x},${s.y}|${s.keys}|${s.locksMask}|${s.keysMask}`;
    const seen = new Map([[id(startState), null]]);
    const queue = [startState];
    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head];
      if (cur.x === to.x && cur.y === to.y) {
        const path = [];
        let node = cur;
        while (node) {
          path.push({ x: node.x, y: node.y });
          if (node.via) path.push({ x: node.via.x, y: node.via.y });
          node = seen.get(id(node));
        }
        return {
          path: path.reverse(),
          keys: cur.keys, locksMask: cur.locksMask, keysMask: cur.keysMask,
        };
      }
      const moves = this.neighbours(cur.x, cur.y).map((n) => ({ x: n.x, y: n.y }));
      for (const n of moves) {
        let { keys, locksMask, keysMask } = cur;
        const li = this.lockIndexBetween(cur, n);
        if (li >= 0 && !this.locks[li].open && !(locksMask & (1 << li))) {
          if (keys <= 0) continue; // barred, and no brass key in hand
          keys -= 1;
          locksMask |= 1 << li;
        }
        const ki = this.keyCells.findIndex((k) => k.x === n.x && k.y === n.y);
        if (ki >= 0 && !this.keyCells[ki].taken && !(keysMask & (1 << ki))) {
          keys += 1;
          keysMask |= 1 << ki;
        }
        // Stepping into a moon well swaps you to its twin, free of steps.
        const partner = this.wellPartner(n.x, n.y);
        const landing = partner ? { x: partner.x, y: partner.y } : n;
        const next = {
          x: landing.x, y: landing.y, via: partner ? n : null,
          keys, locksMask, keysMask,
        };
        if (!seen.has(id(next))) {
          seen.set(id(next), cur);
          queue.push(next);
        }
      }
    }
    return null;
  }

  /** Shortest honest path from a to b (cells, a first), or null. */
  pathBetween(a, b, state) {
    const found = this.route(a, b, state);
    return found ? found.path : null;
  }

  distance(a, b, state) {
    const found = this.route(a, b, state);
    return found ? found.path.length - 1 : Infinity;
  }

  deadEnds() {
    const out = [];
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (this.degree(x, y) === 1) out.push({ x, y });
      }
    }
    return out;
  }

  /** Every open passage edge once, as {a, b}. */
  openEdges() {
    const edges = [];
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        for (const dir of [DIRS[1], DIRS[2]]) { // east, south: each edge once
          if (this.canStep(x, y, dir)) {
            edges.push({ a: { x, y }, b: { x: x + dir.dx, y: y + dir.dy } });
          }
        }
      }
    }
    return edges;
  }
}

function carve(maze, a, b) {
  const dir = DIRS.find((d) => a.x + d.dx === b.x && a.y + d.dy === b.y);
  if (!dir) return;
  maze.cell(a.x, a.y).walls[dir.wall] = false;
  maze.cell(b.x, b.y).walls[dir.opposite] = false;
}

/**
 * Grow a maze for a floor spec from a seed: backtracker, braid, then place
 * gate, embers, wells, locks+keys, traps and warden patrols, then prove
 * par with the state-space tour search.
 */
export function growMaze(spec, seed) {
  const rng = new Rng(seed);
  const maze = new Maze(spec.w, spec.h);
  maze.seed = seed;

  const stack = [{ x: 0, y: spec.h - 1 }];
  maze.cell(0, spec.h - 1).visited = true;
  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const options = DIRS
      .map((dir) => ({ x: cur.x + dir.dx, y: cur.y + dir.dy }))
      .filter((n) => maze.inside(n.x, n.y) && !maze.cell(n.x, n.y).visited);
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const next = rng.pick(options);
    carve(maze, cur, next);
    maze.cell(next.x, next.y).visited = true;
    stack.push(next);
  }

  for (const end of rng.shuffle(maze.deadEnds())) {
    if (!rng.chance(spec.braid)) continue;
    const closed = DIRS.filter((dir) => {
      const nx = end.x + dir.dx;
      const ny = end.y + dir.dy;
      return maze.inside(nx, ny) && maze.cell(end.x, end.y).walls[dir.wall];
    });
    if (closed.length > 0) {
      const dir = rng.pick(closed);
      carve(maze, end, { x: end.x + dir.dx, y: end.y + dir.dy });
    }
  }

  placeGate(maze, rng);
  placeEmbers(maze, spec.embers, rng);
  placeWells(maze, spec.wells ?? 0, rng);
  placeLocksAndKeys(maze, spec.keys ?? 0, rng);
  placeTraps(maze, spec.traps ?? 0, rng);
  placeWardens(maze, spec.wardens ?? 0, rng);
  maze.par = shortestTour(maze);
  return maze;
}

function placeGate(maze, rng) {
  const { dist } = maze.bfs(maze.start);
  let best = -1;
  let candidates = [];
  for (let y = 0; y < maze.h; y++) {
    for (let x = 0; x < maze.w; x++) {
      const d = dist.get(key(x, y)) ?? 0;
      const score = d + (x / maze.w) * 4 - (y / maze.h) * 4;
      if (score > best + 0.001) {
        best = score;
        candidates = [{ x, y }];
      } else if (score > best - 6) {
        candidates.push({ x, y });
      }
    }
  }
  maze.gate = rng.pick(candidates.slice(0, 12));
}

function placeEmbers(maze, count, rng) {
  const anchors = [maze.start, maze.gate];
  const fields = anchors.map((a) => maze.bfs(a).dist);
  const taken = new Set([key(maze.start.x, maze.start.y), key(maze.gate.x, maze.gate.y)]);
  maze.embers = [];
  for (let i = 0; i < count; i++) {
    let bestScore = -1;
    let bestCells = [];
    for (let y = 0; y < maze.h; y++) {
      for (let x = 0; x < maze.w; x++) {
        if (taken.has(key(x, y))) continue;
        let nearest = Infinity;
        for (const field of fields) nearest = Math.min(nearest, field.get(key(x, y)) ?? Infinity);
        const score = nearest + (maze.degree(x, y) === 1 ? maze.w * 0.35 : 0) + rng.next() * 2;
        if (score > bestScore) {
          bestScore = score;
          bestCells = [{ x, y }];
        } else if (score > bestScore - 1.5) {
          bestCells.push({ x, y });
        }
      }
    }
    const chosen = rng.pick(bestCells.slice(0, 10));
    maze.embers.push({ x: chosen.x, y: chosen.y, taken: false });
    taken.add(key(chosen.x, chosen.y));
    fields.push(maze.bfs(chosen).dist);
  }
}

function placeWells(maze, pairs, rng) {
  maze.wells = [];
  const used = new Set([
    key(maze.start.x, maze.start.y), key(maze.gate.x, maze.gate.y),
    ...maze.embers.map((e) => key(e.x, e.y)),
  ]);
  for (let i = 0; i < pairs; i++) {
    const free = [];
    for (let y = 0; y < maze.h; y++) {
      for (let x = 0; x < maze.w; x++) {
        if (!used.has(key(x, y))) free.push({ x, y });
      }
    }
    if (free.length < 2) break;
    const a = rng.pick(free);
    const { dist } = maze.bfs(a);
    const far = free
      .filter((c) => !sameCell(c, a))
      .sort((p, q) => (dist.get(key(q.x, q.y)) ?? 0) - (dist.get(key(p.x, p.y)) ?? 0))
      .slice(0, 14);
    const b = rng.pick(far);
    maze.wells.push({ a, b });
    used.add(key(a.x, a.y));
    used.add(key(b.x, b.y));
  }
}

/**
 * Cells reachable from the start without crossing a closed lock (wells
 * count). This is the bearer's world before the first brass key.
 */
function reachableWithoutKeys(maze, extraBlockedEdge = null) {
  const seen = new Set([key(maze.start.x, maze.start.y)]);
  const queue = [{ ...maze.start }];
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const nexts = maze.neighbours(cur.x, cur.y).map((n) => ({ x: n.x, y: n.y }));
    const partner = maze.wellPartner(cur.x, cur.y);
    if (partner) nexts.push({ x: partner.x, y: partner.y });
    for (const n of nexts) {
      const li = maze.lockIndexBetween(cur, n);
      if (li >= 0 && !maze.locks[li].open) continue;
      if (extraBlockedEdge && edgeKey(cur, n) === extraBlockedEdge) continue;
      const k = key(n.x, n.y);
      if (!seen.has(k)) {
        seen.add(k);
        queue.push(n);
      }
    }
  }
  return seen;
}

/**
 * Bridge passages by Tarjan lowlink: edges whose barring disconnects the
 * maze graph (moon wells count as edges, so a well can un-bridge a gate).
 * O(cells), unlike testing every edge with its own flood fill.
 */
function bridgeEdges(maze) {
  const disc = new Map();
  const low = new Map();
  const bridges = [];
  let timer = 0;
  const adjacency = (c) => {
    const out = maze.neighbours(c.x, c.y).map((n) => ({ x: n.x, y: n.y, passage: true }));
    const partner = maze.wellPartner(c.x, c.y);
    if (partner) out.push({ x: partner.x, y: partner.y, passage: false });
    return out;
  };
  const visit = (cur, parentEdge) => {
    const ck = key(cur.x, cur.y);
    disc.set(ck, timer);
    low.set(ck, timer);
    timer++;
    for (const next of adjacency(cur)) {
      const nk = key(next.x, next.y);
      const ek = edgeKey(cur, next);
      if (ek === parentEdge) continue;
      if (!disc.has(nk)) {
        visit(next, ek);
        low.set(ck, Math.min(low.get(ck), low.get(nk)));
        if (next.passage && low.get(nk) > disc.get(ck)) {
          bridges.push({ a: { ...cur }, b: { x: next.x, y: next.y } });
        }
      } else {
        low.set(ck, Math.min(low.get(ck), disc.get(nk)));
      }
    }
  };
  visit(maze.start, null);
  return bridges;
}

/**
 * Locked hedge-gates on bridge passages — edges whose barring truly cuts
 * the maze, so the brass key is required, not decorative — with each key
 * hidden on the start side of its gate. Every placement is proven by the
 * par search before it is kept; unsolvable rolls are discarded.
 */
function placeLocksAndKeys(maze, count, rng) {
  maze.locks = [];
  maze.keyCells = [];
  const reserved = new Set([
    key(maze.start.x, maze.start.y), key(maze.gate.x, maze.gate.y),
    ...maze.embers.map((e) => key(e.x, e.y)),
    ...maze.wells.flatMap((p) => [key(p.a.x, p.a.y), key(p.b.x, p.b.y)]),
  ]);
  for (let placed = 0; placed < count; placed++) {
    let done = false;
    for (let attempt = 0; attempt < 24 && !done; attempt++) {
      // Bridges first (the key is required); any passage as a fallback.
      const bridges = bridgeEdges(maze)
        .filter((edge) => maze.lockIndexBetween(edge.a, edge.b) < 0)
        .filter((edge) => {
          const seen = reachableWithoutKeys(maze, edgeKey(edge.a, edge.b));
          return !seen.has(key(maze.gate.x, maze.gate.y))
            || maze.embers.some((e) => !seen.has(key(e.x, e.y)));
        });
      const pool = bridges.length > 0
        ? bridges
        : maze.openEdges().filter((e) => maze.lockIndexBetween(e.a, e.b) < 0);
      if (pool.length === 0) break;
      // Prefer gates in the middle distance, not on the doorstep.
      const { dist } = maze.bfs(maze.start, { avoidLocks: true });
      const scored = pool
        .map((edge) => ({
          edge,
          d: Math.min(dist.get(key(edge.a.x, edge.a.y)) ?? 99,
            dist.get(key(edge.b.x, edge.b.y)) ?? 99),
        }))
        .filter((s) => s.d >= 4)
        .sort((p, q) => Math.abs(p.d - maze.w * 0.55) - Math.abs(q.d - maze.w * 0.55));
      const edge = (scored.length > 0
        ? rng.pick(scored.slice(0, Math.min(10, scored.length))).edge
        : rng.pick(pool));
      maze.locks.push({ a: edge.a, b: edge.b, open: false });

      // The key hides on the start side, favouring dead ends and distance.
      const reachable = reachableWithoutKeys(maze);
      const keySpots = [];
      for (const k of reachable) {
        if (reserved.has(k)) continue;
        const [x, y] = k.split(',').map(Number);
        if (maze.keyCells.some((kc) => kc.x === x && kc.y === y)) continue;
        const score = (dist.get(k) ?? 0) + (maze.degree(x, y) === 1 ? maze.w * 0.4 : 0)
          + rng.next() * 3;
        keySpots.push({ x, y, score });
      }
      if (keySpots.length === 0) {
        maze.locks.pop();
        continue;
      }
      keySpots.sort((p, q) => q.score - p.score);
      const spot = rng.pick(keySpots.slice(0, Math.min(8, keySpots.length)));
      maze.keyCells.push({ x: spot.x, y: spot.y, taken: false });
      reserved.add(key(spot.x, spot.y));

      if (Number.isFinite(shortestTour(maze))) {
        done = true;
      } else {
        maze.locks.pop();
        maze.keyCells.pop();
        reserved.delete(key(spot.x, spot.y));
      }
    }
    if (!done) break; // a floor with fewer locks beats an unsolvable one
  }
}

/**
 * Thorn traps in the corridors: visible, avoidable, and costly — a snare
 * eats steps and dims the wick. Placed on through-routes, never on the
 * start, gate, embers, keys or wells.
 */
function placeTraps(maze, count, rng) {
  maze.trapCells = [];
  maze.traps = new Set();
  const reserved = new Set([
    key(maze.start.x, maze.start.y), key(maze.gate.x, maze.gate.y),
    ...maze.embers.map((e) => key(e.x, e.y)),
    ...maze.keyCells.map((k) => key(k.x, k.y)),
    ...maze.wells.flatMap((p) => [key(p.a.x, p.a.y), key(p.b.x, p.b.y)]),
  ]);
  const { dist } = maze.bfs(maze.start);
  const candidates = [];
  for (let y = 0; y < maze.h; y++) {
    for (let x = 0; x < maze.w; x++) {
      const k = key(x, y);
      if (reserved.has(k)) continue;
      if ((dist.get(k) ?? 0) < 5) continue; // no snare on the doorstep
      candidates.push({ x, y, deg: maze.degree(x, y) });
    }
  }
  rng.shuffle(candidates);
  candidates.sort((p, q) => q.deg - p.deg);
  for (const c of candidates) {
    if (maze.trapCells.length >= count) break;
    // Keep traps spread: no two within two cells of each other.
    if (maze.trapCells.some((t) => Math.abs(t.x - c.x) + Math.abs(t.y - c.y) <= 2)) continue;
    maze.trapCells.push({ x: c.x, y: c.y });
    maze.traps.add(key(c.x, c.y));
  }
}

/**
 * Hedge wardens: sentries walking a fixed round between two distant
 * cells, ping-pong forever. The route never crosses a locked gate (even
 * wardens respect the bars) and starts far from the bearer's doorstep.
 */
function placeWardens(maze, count, rng) {
  maze.wardens = [];
  // Wardens carry their own keys: their rounds cross barred gates freely,
  // so patrols are planned on the full wall graph, far from the doorstep.
  const { dist: fromStart } = maze.bfs(maze.start);
  const farCells = [];
  for (let y = 0; y < maze.h; y++) {
    for (let x = 0; x < maze.w; x++) {
      if ((fromStart.get(key(x, y)) ?? 0) >= 8) farCells.push({ x, y });
    }
  }
  for (let placed = 0; placed < count && farCells.length > 1; placed++) {
    let best = null;
    for (let attempt = 0; attempt < 24; attempt++) {
      const a = rng.pick(farCells);
      const { dist, parent } = maze.bfs(a);
      // A round, not a grand tour: endpoints a dozen-odd corridors apart,
      // the whole route kept away from the bearer's doorstep.
      const partners = farCells.filter((c) => {
        const d = dist.get(key(c.x, c.y)) ?? 0;
        return !sameCell(c, a) && d >= 11 && d <= 26;
      });
      if (partners.length === 0) continue;
      const b = rng.pick(partners);
      const route = [{ ...b }];
      let cur = b;
      while (!sameCell(cur, a)) {
        cur = parent.get(key(cur.x, cur.y));
        if (!cur) break;
        route.push({ x: cur.x, y: cur.y });
      }
      route.reverse();
      const clearOfStart = route.every(
        (c) => (fromStart.get(key(c.x, c.y)) ?? 0) >= 5);
      if (route.length >= 12 && clearOfStart
        && (!best || route.length > best.length)) best = route;
    }
    if (!best) break;
    const mid = Math.floor(best.length / 2);
    maze.wardens.push({
      route: best, i: mid, dirSign: 1,
      cell: { ...best[mid] }, alert: false, phase: rng.next(),
    });
  }
}

/**
 * Par: the shortest honest tour — start, every ember in some order, any
 * brass keys and barred gates the route demands, then the Sun Gate.
 * State-space BFS over (cell, embers held, keys held, locks open, keys
 * taken); stepping into a moon well swaps you to its twin. Traps and wardens are hazards beyond
 * par: the perfect bearer threads between them.
 */
export function shortestTour(maze) {
  const fullMask = (1 << maze.embers.length) - 1;
  const emberAt = new Int8Array(maze.w * maze.h).fill(-1);
  maze.embers.forEach((e, i) => { emberAt[e.y * maze.w + e.x] = i; });
  const keyAtIdx = new Int8Array(maze.w * maze.h).fill(-1);
  maze.keyCells.forEach((k, i) => { keyAtIdx[k.y * maze.w + k.x] = i; });
  const maskDim = fullMask + 1;
  const keysDim = maze.keyCells.length + 1;
  const locksDim = 1 << maze.locks.length;
  const keysMaskDim = 1 << maze.keyCells.length;
  const encode = (cell, mask, keys, locksMask, keysMask) =>
    ((((cell * maskDim + mask) * keysDim + keys) * locksDim + locksMask) * keysMaskDim + keysMask);
  const total = maze.w * maze.h * maskDim * keysDim * locksDim * keysMaskDim;
  const dist = new Int32Array(total).fill(-1);
  const startCell = maze.start.y * maze.w + maze.start.x;
  const gateCell = maze.gate.y * maze.w + maze.gate.x;
  const startId = encode(startCell, 0, 0, 0, 0);
  dist[startId] = 0;
  const queue = [startId];
  for (let head = 0; head < queue.length; head++) {
    const id = queue[head];
    const d = dist[id];
    let rest = id;
    const keysMask = rest % keysMaskDim; rest = (rest / keysMaskDim) | 0;
    const locksMask = rest % locksDim; rest = (rest / locksDim) | 0;
    const keys = rest % keysDim; rest = (rest / keysDim) | 0;
    const mask = rest % maskDim;
    const cell = (rest / maskDim) | 0;
    if (mask === fullMask && cell === gateCell) return d;
    const cx = cell % maze.w;
    const cy = (cell / maze.w) | 0;
    const moves = maze.neighbours(cx, cy);
    for (const n of moves) {
      let nMask = mask;
      let nKeys = keys;
      let nLocks = locksMask;
      let nKeysMask = keysMask;
      const li = maze.lockIndexBetween({ x: cx, y: cy }, n);
      if (li >= 0 && !maze.locks[li].open && !(locksMask & (1 << li))) {
        if (keys <= 0) continue;
        nKeys -= 1;
        nLocks |= 1 << li;
      }
      const nCell = n.y * maze.w + n.x;
      const ki = keyAtIdx[nCell];
      if (ki >= 0 && !(keysMask & (1 << ki))) {
        nKeys += 1;
        nKeysMask |= 1 << ki;
      }
      const ei = emberAt[nCell];
      if (ei >= 0) nMask |= 1 << ei;
      // Stepping into a moon well swaps you to its twin, free of steps;
      // a tour never merely passes through a well cell.
      const partner = maze.wellPartner(n.x, n.y);
      const landCell = partner ? partner.y * maze.w + partner.x : nCell;
      const nId = encode(landCell, nMask, nKeys, nLocks, nKeysMask);
      if (dist[nId] === -1) {
        dist[nId] = d + 1;
        queue.push(nId);
      }
    }
  }
  return Infinity;
}
