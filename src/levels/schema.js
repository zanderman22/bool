// ---------------------------------------------------------------------------
// Levels are data, not code.
//
// A level is authored in normalised 0..1 coordinates and compiled once into
// pitch units. Because nothing here depends on screen size, a level is the
// same level everywhere -- and because it is plain data, it can equally well
// come from a file, a level editor, a database row, or a generator.
// ---------------------------------------------------------------------------

import { PITCH, FLIP } from '../game/config.js';

const X = (v) => v * PITCH.W;
const Y = (v) => v * PITCH.H;
const S = (v) => v * Math.min(PITCH.W, PITCH.H);

/**
 * Primitive constructors. Each takes normalised coordinates and returns an
 * obstacle in pitch units.
 */
export const wall = ({ x, y, w, h, cr = 0.012 }) => ({
  type: 'wall', x: X(x), y: Y(y), w: X(w), h: Y(h), cr: S(cr),
});

export const moat = ({ x, y, w, h }) => ({
  type: 'moat', x: X(x), y: Y(y), w: X(w), h: Y(h),
});

export const bumper = ({ x, y, r }) => ({
  type: 'bumper', x: X(x), y: Y(y), r: S(r),
});

/** `rps` is revolutions per second; negative spins the other way. */
export const spinner = ({ x, y, length, thick, angle = 0, rps = 0.38 }) => ({
  type: 'spinner',
  x: X(x), y: Y(y),
  length: X(length), thick: S(thick),
  angle,
  omega: rps * Math.PI * 2,
});

// --- pinball parts ---------------------------------------------------------

/** A fixed bar between two points, at any angle. */
export const rail = ({ x1, y1, x2, y2, thick = 0.024 }) => ({
  type: 'rail', x: X(x1), y: Y(y1), x2: X(x2), y2: Y(y2), thick: S(thick),
});

/**
 * A slingshot: a solid triangle whose face, from point 1 to point 2, kicks
 * like a bumper. Point 3 is the back corner; the two edges to it are plain.
 */
export const sling = ({ x1, y1, x2, y2, x3, y3, thick = 0.02 }) => ({
  type: 'sling', x: X(x1), y: Y(y1), x2: X(x2), y2: Y(y2), x3: X(x3), y3: Y(y3), thick: S(thick),
});

/**
 * A flipper: a paddle hinged at (x, y) that rests at angle `rest`, snaps to
 * `up`, then falls back, once every `period` seconds. `phase` (seconds) is
 * where in that cycle it starts. Angles in radians; 0 points right.
 */
export const flipper = ({ x, y, length, thick = 0.034, rest, up, period = 1.4, phase = 0 }) => ({
  type: 'flipper', x: X(x), y: Y(y), length: X(length), thick: S(thick),
  rest, up, period, t: phase, angle: rest, omega: 0,
});

/** A drop target: a block that falls when struck and stays down for the end. */
export const target = ({ x, y, w, h, cr = 0.01 }) => ({
  type: 'target', x: X(x), y: Y(y), w: X(w), h: Y(h), cr: S(cr), down: false,
});

/**
 * The curved top of a pinball table: the boule is kept inside a half circle
 * whose ends meet the side boards at height `y`. Needs no radius -- it always
 * spans the full width of the pitch.
 */
export const arch = () => ({ type: 'arch', x: PITCH.W / 2, y: PITCH.W / 2, r: PITCH.W / 2 });

export const jack = ({ x, y }) => ({ x: X(x), y: Y(y) });

/**
 * Validate a compiled level. Called by the tests and by the (future) editor;
 * cheap enough to leave on in development.
 */
export function validateLevel(level) {
  const errs = [];
  if (!level.id) errs.push('level has no id');
  if (!level.jack) errs.push(`${level.id}: no jack position`);
  else {
    if (level.jack.x < 0 || level.jack.x > PITCH.W) errs.push(`${level.id}: jack x out of pitch`);
    if (level.jack.y < 0 || level.jack.y > PITCH.H) errs.push(`${level.id}: jack y out of pitch`);
  }
  for (const [i, o] of (level.obstacles || []).entries()) {
    if (!['wall', 'moat', 'bumper', 'spinner', 'rail', 'sling', 'flipper', 'target', 'arch'].includes(o.type)) {
      errs.push(`${level.id}: obstacle ${i} has unknown type "${o.type}"`);
    }
    if (o.type === 'spinner' && o.length <= o.thick) {
      errs.push(`${level.id}: spinner ${i} is thicker than it is long`);
    }
    if (o.type === 'flipper' && o.period < FLIP.up + FLIP.hold + FLIP.down) {
      errs.push(`${level.id}: flipper ${i} has no time to finish its swing`);
    }
    for (const k of Object.keys(o)) {
      if (typeof o[k] === 'number' && !Number.isFinite(o[k])) {
        errs.push(`${level.id}: obstacle ${i} has non-finite ${k}`);
      }
    }
  }
  return errs;
}
