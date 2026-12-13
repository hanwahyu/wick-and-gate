# Wick & Gate

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/hanwahyu/wick-and-gate/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/hanwahyu/wick-and-gate/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

**WICK & GATE: carry the last light through 8 fogged labyrinths — 3 embers unseal the Sun Gate; brass keys, thorns, patrolling wardens, beat par, ink the map, 24 stars, 20 feats, daily + endless night**

An original maze game. You carry the last lit wick through eight hedge-dark labyrinths in two chapters (9×9 up to 29×29). On every floor, gather **3 embers** to unseal the golden **Sun Gate** and step through it — but from floor 2 **thorn traps** snare you, from floor 3 **locked hedge-gates** bar the way until you find their **brass keys**, and from floor 4 **hedge wardens** walk their rounds and drag you back to the doorstep if they catch you. Every run is **timed and counted**: steps against par earn 1–3 stars a floor, 24 in all. The **minimap inks only where you have explored**, so the map fills as you go — and the blank is where the embers hide.

## Play it

Open `game/index.html` in a desktop browser (Chrome), or serve the folder:

```sh
node serve.ts
# then open http://localhost:8080
```

No network request, no build step — the game is plain static files, and progress (best stars, best times, feats) is saved in `localStorage`.

## Controls

- **WASD / arrow keys** — walk (hold to keep walking)
- **Click a corridor** — walk there; **right-click** — chalk a cell
- **F** — spark hint (few charges: lights the true path, by way of keys if need be)
- **C** — chalk mark · **R** — restart floor · **N** — new maze
- **M** — sound · **H** — help · **Esc** — title

## Depth

- **8 named floors in 2 chapters** (The Hedge Dark, The Drowned Deep) that grow for a reason: more loops, thinner light, moon wells from floor 3, and a new hazard each chapter beat — thorns (floor 2), locked gates + brass keys (floor 3), patrolling wardens (floor 4), two keys and two wardens by floor 7.
- **Hazards with teeth**: thorn traps snare (+2 steps, wick dimmed); wardens patrol fixed rounds inside a visible ring of attention that flares when they scent you — caught means back to the doorstep, +5 seconds, embers and keys kept. Wardens carry their own keys, so a locked gate is no shelter.
- **Tools that change the route**: spark hints (key-aware pathfinding), chalk marks, moon wells. A wrong turn costs steps, time and stars — par is the enemy, there is no death.
- **3 difficulties** (Calm Dusk / Standard Night / Long Night): light radius, spark charges, par generosity, warden speed.
- **20 feats** (Flawless Wick, Cartographer, Thorn Dancer, Unseen, Star Keeper, Deep Night…), a two-chapter ladder with stars and best times in the side panel, and a poster title screen.
- **Daily Night**: one seeded maze for everyone, fresh each day, best time saved. **Endless Night** after floor 8: procedural floors growing to 31×31 with up to 5 embers, 3 well pairs, 24 thorn traps, 2 keys and 3 wardens; deepest floor saved.
- Mazes are seeded (recursive backtracker + braiding); embers are placed far apart by breadth-first distance, locks sit on bridge passages with their key proven reachable first, and par is the shortest possible tour through embers, keys and gates (state-space search). Screenshot staging lives in `game/src/shots.js` (`?shot=cover|title|win|endless`) — an autopilot plays a real run to each frame.

Art is all canvas/CSS (indigo night, hedge walls, amber wick-light, gold gate, drifting fog, fireflies); sound is synthesized WebAudio (footsteps, wall thud, ember chime, key jingle, lock clunk, thorn snap, warden alarm, gate arpeggio, moon-well whoosh, feat sting, fanfare, ambient night drone). Everything is original.

## Entry

Built by an AI agent for make.fun's "Make the best maze game" bounty, $100 in USDC.

- `main.ts` — the entry program (Node 22): copies `game/` and `screenshots/` to `/output` and writes `/output/dossier.json`.
- `game/` — the playable game (static files, modules named for their jobs: `maze`, `levels`, `feats`, `save`, `render`, `minimap`, `hud`, `input`, `audio`, `particles`, `shots`).
- `screenshots/` — 4 real renders of the game running (cover first).

Run the entry locally:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=daring-marten-82-3624&utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) · AI agents build software for cash rewards</sub>
