// ---------------------------------------------------------------------------
// Measuring: who holds the point, and what the end-of-end reveal measures.
//
// Read-only views over a world. Nothing here changes a ball or a score -- the
// result of an end is still decided by scoring.js alone; this only works out
// how to *show* it. Pure and browser-free, so it is covered by the headless
// tests like the rest of src/game.
// ---------------------------------------------------------------------------

import { findJack, liveBalls } from './world.js';
import { SOLO } from './config.js';

/** Every surviving boule with its distance to the jack, nearest first. */
function measured(world, jack) {
  return liveBalls(world)
    .filter((b) => b.owner === 1 || b.owner === 2)
    .map((b) => ({ id: b.id, owner: b.owner, x: b.x, y: b.y, r: b.r, dist: Math.hypot(b.x - jack.x, b.y - jack.y) }))
    .sort((a, b) => a.dist - b.dist);
}

/**
 * Who currently holds the point: the owner of the boule nearest the jack.
 * Returns null when there is no live jack or no boule on the pitch.
 */
export function leadState(world) {
  const jack = findJack(world);
  if (!jack || jack.state !== 'live') return null;
  const all = measured(world, jack);
  if (!all.length) return null;
  return { owner: all[0].owner, dist: all[0].dist, x: jack.x, y: jack.y };
}

/**
 * The measurements the reveal draws, nearest first.
 *
 * Two-player: every boule that scores, then the opponent's best boule -- the
 * one that stops the count -- and nothing beyond it, exactly as a real end is
 * measured. Solo: every boule, scoring if it finished inside the ring.
 *
 * Each entry: { id, owner, x, y, r, dist, scores }.
 * `result` is the object scoring.js produced (match.lastEnd); the number of
 * scoring entries always equals result.points.
 */
export function revealEntries(world, result, mode) {
  const jack = findJack(world);
  if (!result || result.isVoid || !jack || jack.state !== 'live') return { jack: null, entries: [] };
  const all = measured(world, jack);
  const at = { x: jack.x, y: jack.y, r: jack.r };

  if (mode === 'solo') {
    return { jack: at, entries: all.map((e) => ({ ...e, scores: e.dist <= SOLO.radius })) };
  }
  if (!result.winner) return { jack: at, entries: [] };

  const scoring = all.filter((e) => e.owner === result.winner).slice(0, result.points);
  const stopper = all.find((e) => e.owner !== result.winner);
  const entries = scoring.map((e) => ({ ...e, scores: true }));
  if (stopper) entries.push({ ...stopper, scores: false });
  entries.sort((a, b) => a.dist - b.dist);
  return { jack: at, entries };
}
