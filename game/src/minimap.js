// minimap.js — the fog-of-war map that fills as you explore.
//
// The minimap inks only cells the bearer has actually seen (a small radius
// around every step). Explored corridors are warm parchment-dark, walls are
// pale strokes, embers and the Sun Gate appear once seen, chalk is a pale X,
// moon wells are teal dots, brass keys gold diamonds, locked gates barred
// squares, thorn traps rose ticks, wardens cold eyes on their rounds, and
// the bearer is a gold flame-dot with a halo. Unseen maze is simply not
// drawn — the blank is the point.

import { key } from './maze.js';

/**
 * Reveal cells within `radius` (Chebyshev, through walls — it is light,
 * not line of sight) of a position into the explored set.
 * Returns how many cells were newly inked.
 */
export function revealAround(maze, explored, cx, cy, radius) {
  let added = 0;
  const r = Math.ceil(radius);
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      if (!maze.inside(x, y)) continue;
      if (Math.hypot(x - cx, y - cy) > radius + 0.35) continue;
      const k = key(x, y);
      if (!explored.has(k)) {
        explored.add(k);
        added++;
      }
    }
  }
  return added;
}

/** Fraction of the maze inked so far, 0..1. */
export function exploredRatio(maze, explored) {
  return explored.size / (maze.w * maze.h);
}

/** Draw the minimap into its square canvas. */
export function drawMinimap(ctx, maze, view) {
  const size = ctx.canvas.width;
  const pad = 10;
  const cell = (size - pad * 2) / Math.max(maze.w, maze.h);
  const ox = (size - cell * maze.w) / 2;
  const oy = (size - cell * maze.h) / 2;
  const t = view.time;

  ctx.clearRect(0, 0, size, size);
  // Parchment-dark backing with a faint border grid.
  ctx.fillStyle = '#0a0e24';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(120,134,190,0.14)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= maze.w; i += 5) {
    ctx.beginPath();
    ctx.moveTo(ox + i * cell, oy);
    ctx.lineTo(ox + i * cell, oy + maze.h * cell);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ox, oy + i * cell);
    ctx.lineTo(ox + maze.w * cell, oy + i * cell);
    ctx.stroke();
  }

  // Explored floor.
  for (let y = 0; y < maze.h; y++) {
    for (let x = 0; x < maze.w; x++) {
      if (!view.explored.has(key(x, y))) continue;
      ctx.fillStyle = (x + y) % 2 ? '#2c3763' : '#323e6e';
      ctx.fillRect(ox + x * cell, oy + y * cell, cell, cell);
    }
  }

  // Walls of explored cells (and the rim of their unexplored neighbours,
  // so the frontier reads as a hedge line, not a void).
  ctx.strokeStyle = 'rgba(214,224,255,0.85)';
  ctx.lineWidth = Math.max(1.4, cell * 0.16);
  ctx.lineCap = 'square';
  ctx.beginPath();
  for (let y = 0; y < maze.h; y++) {
    for (let x = 0; x < maze.w; x++) {
      if (!view.explored.has(key(x, y))) continue;
      const c = maze.cell(x, y);
      const px = ox + x * cell;
      const py = oy + y * cell;
      if (c.walls.n) { ctx.moveTo(px, py); ctx.lineTo(px + cell, py); }
      if (c.walls.w) { ctx.moveTo(px, py); ctx.lineTo(px, py + cell); }
      if (c.walls.s) { ctx.moveTo(px, py + cell); ctx.lineTo(px + cell, py + cell); }
      if (c.walls.e) { ctx.moveTo(px + cell, py); ctx.lineTo(px + cell, py + cell); }
    }
  }
  ctx.stroke();

  const centre = (cx, cy) => ({ x: ox + (cx + 0.5) * cell, y: oy + (cy + 0.5) * cell });

  // Moon wells, once seen.
  for (const pair of maze.wells) {
    for (const spot of [pair.a, pair.b]) {
      if (!view.explored.has(key(spot.x, spot.y))) continue;
      const p = centre(spot.x, spot.y);
      ctx.fillStyle = '#57d8c9';
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(2.4, cell * 0.26), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Chalk marks.
  ctx.strokeStyle = 'rgba(240,236,220,0.95)';
  ctx.lineWidth = Math.max(1.4, cell * 0.14);
  for (const k of view.chalk) {
    const [cx, cy] = k.split(',').map(Number);
    const p = centre(cx, cy);
    const r = Math.max(2.2, cell * 0.26);
    ctx.beginPath();
    ctx.moveTo(p.x - r, p.y - r); ctx.lineTo(p.x + r, p.y + r);
    ctx.moveTo(p.x + r, p.y - r); ctx.lineTo(p.x - r, p.y + r);
    ctx.stroke();
  }

  // Embers still burning, once seen.
  for (const ember of maze.embers) {
    if (ember.taken || !view.explored.has(key(ember.x, ember.y))) continue;
    const p = centre(ember.x, ember.y);
    const r = Math.max(3, cell * 0.34) * (1 + Math.sin(t * 3.4) * 0.12);
    ctx.fillStyle = '#ffb347';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - r);
    ctx.lineTo(p.x + r * 0.72, p.y);
    ctx.lineTo(p.x, p.y + r);
    ctx.lineTo(p.x - r * 0.72, p.y);
    ctx.closePath();
    ctx.fill();
  }

  // The Sun Gate, once seen: gold ring, brighter when open.
  if (view.explored.has(key(maze.gate.x, maze.gate.y))) {
    const p = centre(maze.gate.x, maze.gate.y);
    const r = Math.max(4.5, cell * 0.46);
    if (view.gateOpen) {
      const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 2.4);
      halo.addColorStop(0, 'rgba(255,214,110,0.6)');
      halo.addColorStop(1, 'rgba(255,214,110,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = view.gateOpen ? '#ffd66e' : '#c8a24a';
    ctx.lineWidth = Math.max(2, cell * 0.18);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = view.gateOpen ? '#ffe9a8' : '#8b96c4';
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 0.42, 0, Math.PI * 2);
    ctx.fill();
  }

  // Thorn traps, once seen: rose ticks.
  ctx.strokeStyle = 'rgba(255,120,110,0.9)';
  ctx.lineWidth = Math.max(1.3, cell * 0.12);
  ctx.lineCap = 'round';
  for (const trap of maze.trapCells) {
    if (!view.explored.has(key(trap.x, trap.y))) continue;
    const p = centre(trap.x, trap.y);
    const r = Math.max(2.2, cell * 0.26);
    ctx.beginPath();
    ctx.moveTo(p.x - r, p.y + r); ctx.lineTo(p.x, p.y - r); ctx.lineTo(p.x + r, p.y + r);
    ctx.stroke();
  }

  // Brass keys still waiting, once seen: gold ring with a glint.
  for (const k of maze.keyCells) {
    if (k.taken || !view.explored.has(key(k.x, k.y))) continue;
    const p = centre(k.x, k.y);
    const r = Math.max(3, cell * 0.32) * (1 + Math.sin(t * 2.8) * 0.1);
    ctx.strokeStyle = '#ffd66e';
    ctx.lineWidth = Math.max(1.8, cell * 0.14);
    ctx.beginPath();
    ctx.arc(p.x - r * 0.3, p.y - r * 0.3, r * 0.55, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + r * 0.9, p.y + r * 0.9);
    ctx.stroke();
  }

  // Locked hedge-gates: a barred square on the passage midpoint.
  for (const lock of maze.locks) {
    if (lock.open) continue;
    if (!view.explored.has(key(lock.a.x, lock.a.y))
      && !view.explored.has(key(lock.b.x, lock.b.y))) continue;
    const pa = centre(lock.a.x, lock.a.y);
    const pb = centre(lock.b.x, lock.b.y);
    const mx = (pa.x + pb.x) / 2;
    const my = (pa.y + pb.y) / 2;
    const s = Math.max(3.4, cell * 0.4);
    ctx.fillStyle = '#f2b544';
    ctx.fillRect(mx - s / 2, my - s / 2, s, s);
    ctx.strokeStyle = '#3a2a08';
    ctx.lineWidth = Math.max(1.2, cell * 0.1);
    ctx.strokeRect(mx - s / 2, my - s / 2, s, s);
    ctx.beginPath();
    ctx.moveTo(mx, my - s / 2);
    ctx.lineTo(mx, my + s / 2);
    ctx.stroke();
  }

  // Wardens on their rounds, once their cell is inked: cold eyes.
  for (const w of view.wardens ?? []) {
    if (!view.explored.has(key(w.cell.x, w.cell.y))) continue;
    const p = centre(w.cell.x, w.cell.y);
    const r = Math.max(3.2, cell * 0.34);
    ctx.fillStyle = '#232038';
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = w.alert ? '#ff6e5f' : 'rgba(170,220,255,0.8)';
    ctx.lineWidth = Math.max(1.4, cell * 0.12);
    ctx.stroke();
    ctx.fillStyle = w.alert ? '#ff6e5f' : '#bfe6ff';
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(1.4, cell * 0.13), 0, Math.PI * 2);
    ctx.fill();
  }

  // The bearer: gold dot, white heart, soft halo.
  const p = centre(view.player.x, view.player.y);
  const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, cell * 1.5);
  halo.addColorStop(0, 'rgba(255,214,110,0.55)');
  halo.addColorStop(1, 'rgba(255,214,110,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(p.x, p.y, cell * 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd66e';
  ctx.beginPath();
  ctx.arc(p.x, p.y, Math.max(3, cell * 0.3), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff6d8';
  ctx.beginPath();
  ctx.arc(p.x, p.y, Math.max(1.4, cell * 0.14), 0, Math.PI * 2);
  ctx.fill();

  // Compass whisper, so the map feels like a map.
  ctx.fillStyle = 'rgba(169,180,220,0.8)';
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', size - 12, 16);
}
