// hud.js — the top bar, the side panel, toasts and feat banners.
//
// DOM over canvas, so numbers stay crisp. The panel is the game's memory:
// minimap, this run's numbers (embers, keys, snares, warden catches), the
// two-chapter, eight-floor ladder with stars, and the twenty feats —
// every system visible at once, all the time.

import { FLOORS, CHAPTERS, TOTAL_STARS, formatTime } from './levels.js';
import { FEATS } from './feats.js';
import { totalStars } from './save.js';

const $ = (id) => document.getElementById(id);

export function bindHud() {
  return {
    floor: $('hud-floor'), time: $('hud-time'), steps: $('hud-steps'),
    embers: $('hud-embers'), stars: $('hud-stars'), toast: $('toast'),
    status: $('status'),
    pFloor: $('p-floor'), pTime: $('p-time'), pSteps: $('p-steps'),
    pExplored: $('p-explored'), pBumps: $('p-bumps'), pBack: $('p-back'),
    pKeys: $('p-keys'), pCaught: $('p-caught'), pSnares: $('p-snares'),
    pBest: $('p-best'), parBar: $('par-bar'), embersRow: $('embers-row'),
    ladder: $('ladder'), featlist: $('featlist'), featCount: $('feat-count'),
    totalStars: $('p-total-stars'), endlessBest: $('p-endless-best'),
    mapNote: $('map-note'),
    sparkBtn: $('tool-spark'), chalkBtn: $('tool-chalk'),
    hintBtn: $('btn-hint'), soundBtn: $('btn-sound'),
    featBanner: $('featbanner'),
  };
}

let toastTimer = null;
/** A short message under the top bar; also spoken to assistive tech. */
export function showToast(hud, message, ms = 2600) {
  hud.toast.textContent = message;
  hud.toast.classList.add('show');
  hud.status.textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => hud.toast.classList.remove('show'), ms);
}

let featTimer = null;
/** The feat banner: name and promise, low over the maze, then gone. */
export function showFeatBanner(hud, feat) {
  hud.featBanner.querySelector('.n').textContent = `✦ ${feat.name}`;
  hud.featBanner.querySelector('.d').textContent = feat.desc;
  hud.featBanner.classList.add('show');
  hud.status.textContent = `Feat earned: ${feat.name}. ${feat.desc}`;
  clearTimeout(featTimer);
  featTimer = setTimeout(() => hud.featBanner.classList.remove('show'), 3400);
}

const emberIcons = (got, total) =>
  Array.from({ length: total }, (_, i) => (i < got ? '◆' : '○')).join(' ');
const starIcons = (n) => '★'.repeat(n) + '☆'.repeat(Math.max(0, 3 - n));

/** Refresh every number that changes while walking. Cheap; called per frame-ish. */
export function updateRunHud(hud, run, save) {
  const floorLabel = run.endlessDepth > 0
    ? `☾ ${run.spec.name}`
    : run.daily
      ? `☀ ${run.spec.name}`
      : `Floor ${run.floorIndex + 1} · ${run.spec.name}`;
  hud.floor.textContent = floorLabel;
  hud.pFloor.textContent = floorLabel;
  const time = formatTime(run.elapsedMs);
  hud.time.textContent = time;
  hud.pTime.textContent = time;
  hud.steps.textContent = `${run.steps} / par ${run.par}`;
  hud.pSteps.textContent = `${run.steps} / ${run.par}${run.steps > run.par ? ` (+${run.steps - run.par})` : ''}`;
  hud.embers.textContent = `Embers ${emberIcons(run.embersGot, run.embersTotal)}`;
  hud.embersRow.textContent = emberIcons(run.embersGot, run.embersTotal);
  hud.stars.textContent = `★ ${totalStars(save)}/${TOTAL_STARS}`;
  hud.pExplored.textContent = `${Math.round(run.exploredRatio * 100)}%`;
  hud.pBumps.textContent = String(run.bumps);
  hud.pBack.textContent = String(run.backtracks);
  hud.pKeys.textContent = run.spec.keys > 0
    ? `${'⚿'.repeat(run.keysHeld)}${run.keysHeld ? ' ' : ''}(${run.keysHeld} held · ${run.locksOpened}/${run.spec.keys} gates open)`
    : 'no locked gates here';
  hud.pCaught.textContent = String(run.caught);
  hud.pSnares.textContent = String(run.snares);
  const fill = hud.parBar.querySelector('i');
  fill.style.width = `${Math.min(100, (run.steps / Math.max(1, run.par)) * 100)}%`;
  hud.parBar.classList.toggle('over', run.steps > run.par);
  hud.sparkBtn.textContent = `✦ Spark hint ×${run.sparksLeft}`;
  hud.sparkBtn.disabled = run.sparksLeft <= 0;
  hud.hintBtn.textContent = `✦ Spark ×${run.sparksLeft}`;
  hud.hintBtn.disabled = run.sparksLeft <= 0;
  hud.chalkBtn.textContent = `Chalk mark ×${run.chalkCount} (C)`;
  hud.mapNote.textContent = run.gateOpen
    ? 'The Sun Gate is open — the gold ring on the map is your way out.'
    : `Only corridors you have walked are inked. ${run.embersTotal - run.embersGot} ember(s) still burn somewhere in the blank.`;
  hud.pBest.textContent = run.endlessDepth > 0
    ? (save.endlessBest > 0 ? `depth ${save.endlessBest}` : '—')
    : run.daily
      ? (save.dailyBest && save.dailyBest.date === run.dailyDate
        ? `${starIcons(save.dailyBest.stars)} · ${formatTime(save.dailyBest.timeMs)}` : 'first attempt today')
      : bestLabel(save, run.floorIndex);
}

function bestLabel(save, floorIndex) {
  const stars = save.bestStars[floorIndex] || 0;
  const time = save.bestTimeMs[floorIndex];
  if (!stars && time == null) return '—';
  return `${starIcons(stars)} · ${time == null ? '—' : formatTime(time)}`;
}

/** The two-chapter, eight-floor ladder with stars; click to jump floors. */
export function renderLadder(hud, save, currentFloor, onPick) {
  hud.ladder.innerHTML = '';
  let lastChapter = -1;
  FLOORS.forEach((floor, i) => {
    if (floor.chapter !== lastChapter) {
      lastChapter = floor.chapter;
      const head = document.createElement('div');
      head.className = 'chap';
      head.textContent = CHAPTERS[floor.chapter].name;
      hud.ladder.appendChild(head);
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `rung${i === currentFloor ? ' on' : ''}`;
    const best = save.bestTimeMs[i];
    const tags = [
      `${floor.w}×${floor.h}`,
      floor.keys ? `${floor.keys} key${floor.keys > 1 ? 's' : ''}` : null,
      floor.traps ? 'thorns' : null,
      floor.wardens ? `${floor.wardens} warden${floor.wardens > 1 ? 's' : ''}` : null,
      best == null ? null : `best ${formatTime(best)}`,
    ].filter(Boolean).join(' · ');
    btn.innerHTML =
      `<span class="no">${i + 1}</span>` +
      `<span class="nm">${floor.name}<small>${tags}</small></span>` +
      `<span class="st">${starIcons(save.bestStars[i] || 0)}</span>`;
    btn.title = floor.blurb;
    btn.addEventListener('click', () => onPick(i));
    hud.ladder.appendChild(btn);
  });
  hud.totalStars.textContent = `★ ${totalStars(save)} / ${TOTAL_STARS}`;
  hud.endlessBest.textContent = save.endlessBest > 0
    ? `floor ${save.endlessBest}` : (save.campaignDone ? 'unlocked' : 'clear floor 8');
}

/** All twenty feats, earned lit, unearned dim — the meta-game at a glance. */
export function renderFeats(hud, save) {
  hud.featlist.innerHTML = '';
  for (const feat of FEATS) {
    const got = save.feats.includes(feat.id);
    const row = document.createElement('div');
    row.className = `feat${got ? ' got' : ''}`;
    row.innerHTML = `<span class="dot">${got ? '✦' : '○'}</span><span><b>${feat.name}</b> — ${feat.desc}</span>`;
    hud.featlist.appendChild(row);
  }
  hud.featCount.textContent = `· ${save.feats.length}/${FEATS.length}`;
}
