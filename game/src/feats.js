// feats.js — twenty feats: the meta-game that outlives any single floor.
//
// A feat is a named promise ("clear a floor without one wall bump"). The
// game reports run events; this module decides what was earned, exactly
// once, and the save remembers it forever. Feats show in the side panel,
// on the poster and on the win screen — visible systems, not hidden flags.

export const FEATS = [
  { id: 'first-ember', name: 'First Ember', desc: 'Gather your first ember.' },
  { id: 'gatekeeper', name: 'Gatekeeper', desc: 'Clear any floor through the Sun Gate.' },
  { id: 'under-par', name: 'Under Par', desc: 'Clear a floor in par steps or fewer.' },
  { id: 'flawless', name: 'Flawless Wick', desc: 'Clear a floor with no wall bump and 3 stars.' },
  { id: 'no-spark', name: 'Unaided', desc: 'Clear floor 3+ without a spark hint.' },
  { id: 'cartographer', name: 'Cartographer', desc: 'Ink 90% of a floor’s map in one run.' },
  { id: 'chalk-artist', name: 'Chalk Artist', desc: 'Chalk 10 cells in one run.' },
  { id: 'well-traveler', name: 'Well Traveler', desc: 'Ride a moon well across the maze.' },
  { id: 'keyholder', name: 'Keyholder', desc: 'Pick up a brass key.' },
  { id: 'locksmith', name: 'Locksmith', desc: 'Open a locked hedge-gate.' },
  { id: 'snared', name: 'Snared', desc: 'Step in a thorn trap and live to tell it.' },
  { id: 'thorn-dancer', name: 'Thorn Dancer', desc: 'Clear a trapped floor without one snare.' },
  { id: 'unseen', name: 'Unseen', desc: 'Clear a warden floor without being caught.' },
  { id: 'swift', name: 'Swift Bearer', desc: 'Clear a floor in under 45 seconds.' },
  { id: 'chapter-verse', name: 'Chapter and Verse', desc: 'Clear Chapter I, the Hedge Dark.' },
  { id: 'daily-bearer', name: 'Daily Bearer', desc: 'Clear a Daily Night labyrinth.' },
  { id: 'dawn-bringer', name: 'Dawn Bringer', desc: 'Clear all 8 labyrinths.' },
  { id: 'star-keeper', name: 'Star Keeper', desc: 'Hold all 24 stars at once.' },
  { id: 'long-night', name: 'Long Night', desc: 'Reach Endless Night floor 5.' },
  { id: 'deep-night', name: 'Deep Night', desc: 'Reach Endless Night floor 10.' },
];

export const FEAT_BY_ID = Object.fromEntries(FEATS.map((f) => [f.id, f]));

/**
 * Tracks feats for one save. `award(id)` returns the feat if it is newly
 * earned (so the banner can fire), otherwise null.
 */
export class FeatTracker {
  constructor(save) {
    this.save = save;
    this.earnedThisRun = [];
  }

  has(id) {
    return this.save.feats.includes(id);
  }

  get count() {
    return this.save.feats.length;
  }

  award(id) {
    if (this.has(id) || !FEAT_BY_ID[id]) return null;
    this.save.feats.push(id);
    const feat = FEAT_BY_ID[id];
    this.earnedThisRun.push(feat);
    return feat;
  }

  beginRun() {
    this.earnedThisRun = [];
  }

  /** Events the game can report mid-run. Returns newly earned feats. */
  onEvent(event, run) {
    const got = [];
    const tryAward = (id) => {
      const feat = this.award(id);
      if (feat) got.push(feat);
    };
    if (event === 'ember') tryAward('first-ember');
    if (event === 'well') tryAward('well-traveler');
    if (event === 'key') tryAward('keyholder');
    if (event === 'unlock') tryAward('locksmith');
    if (event === 'trap') tryAward('snared');
    if (event === 'chalk' && run.chalkCount >= 10) tryAward('chalk-artist');
    if (event === 'explore' && run.exploredRatio >= 0.9) tryAward('cartographer');
    return got;
  }

  /**
   * Judge a cleared floor. `run` carries the run's numbers; `save` must
   * already hold the recorded stars so Star Keeper sees the new total.
   */
  onFloorCleared(run, totalStarsNow) {
    const got = [];
    const tryAward = (id) => {
      const feat = this.award(id);
      if (feat) got.push(feat);
    };
    tryAward('gatekeeper');
    if (run.steps <= run.par) tryAward('under-par');
    if (run.bumps === 0 && run.stars === 3) tryAward('flawless');
    if (run.floorIndex >= 2 && run.sparksUsed === 0) tryAward('no-spark');
    if (run.timeMs < 45000) tryAward('swift');
    if (run.exploredRatio >= 0.9) tryAward('cartographer');
    if (run.chalkCount >= 10) tryAward('chalk-artist');
    if ((run.spec.traps ?? 0) > 0 && run.snares === 0) tryAward('thorn-dancer');
    if ((run.spec.wardens ?? 0) > 0 && run.caught === 0) tryAward('unseen');
    if (run.floorIndex === 3) tryAward('chapter-verse');
    if (run.daily) tryAward('daily-bearer');
    if (this.save.campaignDone) tryAward('dawn-bringer');
    if (totalStarsNow >= 24) tryAward('star-keeper');
    if (run.endlessDepth >= 5) tryAward('long-night');
    if (run.endlessDepth >= 10) tryAward('deep-night');
    return got;
  }
}
