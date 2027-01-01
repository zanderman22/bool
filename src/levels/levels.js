// ---------------------------------------------------------------------------
// The level set.
//
// The first three are faithful ports of the original bool.html layouts. The
// rest are new, built from the same primitives to show the format carries its
// weight -- adding a level is now a data edit, not a code change.
//
// `par` is the solo target: the score you need to beat over one end to clear
// the level.
// ---------------------------------------------------------------------------

import { wall, moat, bumper, spinner, jack, rail, sling, flipper, target, arch } from './schema.js';

const CATALOGUE = [
  {
    id: 'the-gate',
    name: 'The Gate',
    par: 1,
    jack: jack({ x: 0.5, y: 0.12 }),
    obstacles: [
      // Side walls funnel the throw toward the middle.
      wall({ x: 0.0, y: 0.30, w: 0.20, h: 0.02 }),
      wall({ x: 0.8, y: 0.30, w: 0.20, h: 0.02 }),
      // Two bumpers you must thread between.
      bumper({ x: 0.35, y: 0.50, r: 0.05 }),
      bumper({ x: 0.65, y: 0.50, r: 0.05 }),
      // A spinner intermittently blocking the direct line.
      spinner({ x: 0.5, y: 0.35, length: 0.15, thick: 0.02, rps: 0.38 }),
      // Corner moats punish a wild throw.
      moat({ x: 0.05, y: 0.70, w: 0.15, h: 0.10 }),
      moat({ x: 0.80, y: 0.70, w: 0.15, h: 0.10 }),
    ],
  },
  {
    id: 'the-shelf',
    name: 'The Shelf',
    par: 1,
    jack: jack({ x: 0.5, y: 0.14 }),
    obstacles: [
      wall({ x: 0.18, y: 0.30, w: 0.64, h: 0.03 }),
      moat({ x: 0.35, y: 0.54, w: 0.30, h: 0.08 }),
      bumper({ x: 0.50, y: 0.72, r: 0.06 }),
    ],
  },
  {
    id: 'the-causeway',
    name: 'The Causeway',
    par: 1,
    jack: jack({ x: 0.5, y: 0.14 }),
    obstacles: [
      // The corridor between the moats has to be wider than the spinner that
      // sweeps across it, or passage is pure timing and the level plays as a
      // coin flip. At the original 0.38 the gap either side of the blade was
      // narrower than a boule.
      moat({ x: 0.00, y: 0.26, w: 0.32, h: 0.62 }),
      moat({ x: 0.68, y: 0.26, w: 0.32, h: 0.62 }),
      // Hazards alternate either side of the lane rather than sitting on it.
      // A spinner hub dead centre deflects almost every straight throw into
      // the water, which measured as an 81% sink rate on the obvious shot.
      spinner({ x: 0.60, y: 0.52, length: 0.16, thick: 0.022, rps: 0.33 }),
      bumper({ x: 0.40, y: 0.30, r: 0.055 }),
      wall({ x: 0.30, y: 0.20, w: 0.12, h: 0.03 }),
      wall({ x: 0.58, y: 0.20, w: 0.12, h: 0.03 }),
    ],
  },

  // --- new levels -------------------------------------------------------
  {
    id: 'the-bank',
    name: 'The Bank',
    par: 3,
    // Jack tucked in the corner: the direct line is blocked, so the shot
    // wants to be played off the side wall.
    jack: jack({ x: 0.82, y: 0.13 }),
    obstacles: [
      wall({ x: 0.30, y: 0.22, w: 0.36, h: 0.03 }),
      wall({ x: 0.30, y: 0.22, w: 0.03, h: 0.24 }),
      moat({ x: 0.00, y: 0.46, w: 0.28, h: 0.12 }),
      bumper({ x: 0.20, y: 0.70, r: 0.045 }),
    ],
  },
  {
    id: 'the-mill',
    name: 'The Mill',
    par: 2,
    jack: jack({ x: 0.5, y: 0.11 }),
    obstacles: [
      spinner({ x: 0.30, y: 0.40, length: 0.22, thick: 0.022, rps: 0.42 }),
      spinner({ x: 0.70, y: 0.40, length: 0.22, thick: 0.022, angle: Math.PI / 2, rps: -0.42 }),
      // Moats flank the approach rather than sitting on it. A moat directly on
      // the throwing line makes the natural shot a guaranteed loss, which
      // reads as a broken level rather than a hard one.
      moat({ x: 0.14, y: 0.60, w: 0.16, h: 0.09 }),
      moat({ x: 0.70, y: 0.60, w: 0.16, h: 0.09 }),
      wall({ x: 0.00, y: 0.22, w: 0.28, h: 0.025 }),
      wall({ x: 0.72, y: 0.22, w: 0.28, h: 0.025 }),
    ],
  },
  {
    id: 'the-pinball',
    name: 'Pinball',
    par: 2,
    jack: jack({ x: 0.5, y: 0.16 }),
    obstacles: [
      bumper({ x: 0.28, y: 0.36, r: 0.05 }),
      bumper({ x: 0.72, y: 0.36, r: 0.05 }),
      // Offset from dead centre, so there is a line past it for a player who
      // spots it rather than a guaranteed ricochet for everyone.
      bumper({ x: 0.42, y: 0.52, r: 0.06 }),
      bumper({ x: 0.20, y: 0.64, r: 0.04 }),
      bumper({ x: 0.80, y: 0.64, r: 0.04 }),
      moat({ x: 0.00, y: 0.80, w: 0.18, h: 0.09 }),
      moat({ x: 0.82, y: 0.80, w: 0.18, h: 0.09 }),
    ],
  },
  {
    id: 'the-needle',
    name: 'The Needle',
    par: 1,
    jack: jack({ x: 0.5, y: 0.10 }),
    obstacles: [
      // A narrow gap dead ahead, with moats either side of the approach.
      wall({ x: 0.00, y: 0.34, w: 0.40, h: 0.03 }),
      wall({ x: 0.60, y: 0.34, w: 0.40, h: 0.03 }),
      moat({ x: 0.00, y: 0.44, w: 0.30, h: 0.22 }),
      moat({ x: 0.70, y: 0.44, w: 0.30, h: 0.22 }),
      spinner({ x: 0.50, y: 0.20, length: 0.22, thick: 0.02, rps: 0.28 }),
    ],
  },
  {
    id: 'the-island',
    name: 'The Island',
    par: 2,
    // The jack sits on an island ringed by water. Pure precision — no spinner
    // here, because a blade across the only corridor makes the level a
    // timing puzzle rather than an accuracy one.
    jack: jack({ x: 0.5, y: 0.26 }),
    obstacles: [
      moat({ x: 0.00, y: 0.14, w: 0.32, h: 0.26 }),
      moat({ x: 0.68, y: 0.14, w: 0.32, h: 0.26 }),
      moat({ x: 0.34, y: 0.02, w: 0.32, h: 0.09 }),
      bumper({ x: 0.30, y: 0.52, r: 0.045 }),
      bumper({ x: 0.70, y: 0.52, r: 0.045 }),
    ],
  },
  {
    id: 'the-vault',
    name: 'The Vault',
    par: 1,
    // Four blocks form a pinwheel around a pocket, leaving four diagonal
    // gaps rather than one obvious lane -- closer to the original's tight
    // barrier clusters (see reference screenshot) than a level with a
    // single "the" way in. The jack sits in the pocket at the centre.
    jack: jack({ x: 0.5, y: 0.40 }),
    obstacles: [
      wall({ x: 0.425, y: 0.309, w: 0.150, h: 0.05625 }), // north arm
      wall({ x: 0.425, y: 0.4344, w: 0.150, h: 0.05625 }), // south arm
      wall({ x: 0.355, y: 0.353, w: 0.09, h: 0.09375 }), // west arm
      wall({ x: 0.555, y: 0.353, w: 0.09, h: 0.09375 }), // east arm
      // A couple of outer bumpers so a wide miss ricochets somewhere
      // interesting rather than just rolling out.
      bumper({ x: 0.20, y: 0.62, r: 0.045 }),
      bumper({ x: 0.80, y: 0.62, r: 0.045 }),
    ],
  },
  {
    id: 'the-strand',
    name: 'The Strand',
    par: 1,
    // Water runs the length of both long edges, the way the original framed
    // its pitches -- a wide throw doesn't just miss, it's gone. A narrow
    // central lane survives, banked by striped walls at the corners.
    jack: jack({ x: 0.5, y: 0.16 }),
    obstacles: [
      moat({ x: 0.00, y: 0.08, w: 0.15, h: 0.80 }),
      moat({ x: 0.85, y: 0.08, w: 0.15, h: 0.80 }),
      wall({ x: 0.00, y: 0.04, w: 0.20, h: 0.03 }),
      wall({ x: 0.80, y: 0.04, w: 0.20, h: 0.03 }),
      wall({ x: 0.00, y: 0.86, w: 0.20, h: 0.03 }),
      wall({ x: 0.80, y: 0.86, w: 0.20, h: 0.03 }),
      spinner({ x: 0.5, y: 0.50, length: 0.20, thick: 0.02, rps: 0.3 }),
    ],
  },

  // --- second set -------------------------------------------------------
  //
  // The first set mostly asks one question: thread a mirrored gap to a jack at
  // the far end. These vary the question instead: jacks close in, off-axis or
  // round a corner, and layouts that lean.
  {
    id: 'the-cradle',
    name: 'The Cradle',
    par: 3,
    // Three walls cup the jack and the back one forgives an overhit throw,
    // so this is about stacking all three boules, not finding the way in.
    jack: jack({ x: 0.5, y: 0.27 }),
    obstacles: [
      wall({ x: 0.24, y: 0.15, w: 0.52, h: 0.028 }),
      wall({ x: 0.24, y: 0.15, w: 0.045, h: 0.17 }),
      wall({ x: 0.715, y: 0.15, w: 0.045, h: 0.17 }),
      bumper({ x: 0.12, y: 0.47, r: 0.05 }),
      bumper({ x: 0.88, y: 0.47, r: 0.05 }),
      moat({ x: 0.00, y: 0.62, w: 0.17, h: 0.10 }),
      moat({ x: 0.83, y: 0.62, w: 0.17, h: 0.10 }),
    ],
  },
  {
    id: 'the-brink',
    name: 'The Brink',
    par: 2,
    // A half-length throw with water right across the pitch behind the jack:
    // a pure test of weight. Too firm is gone, and a hard hit on the jack can
    // take it over the edge and void the end.
    jack: jack({ x: 0.5, y: 0.42 }),
    obstacles: [
      moat({ x: 0.00, y: 0.16, w: 1.00, h: 0.13 }),
      wall({ x: 0.00, y: 0.56, w: 0.20, h: 0.025 }),
      wall({ x: 0.80, y: 0.56, w: 0.20, h: 0.025 }),
      bumper({ x: 0.30, y: 0.70, r: 0.04 }),
    ],
  },
  {
    id: 'the-orchard',
    name: 'The Orchard',
    par: 2,
    // Many small bumpers rather than a few large ones. Nothing here sinks a
    // boule, but every row is another chance to be sent somewhere else.
    jack: jack({ x: 0.5, y: 0.30 }),
    obstacles: [
      bumper({ x: 0.40, y: 0.17, r: 0.026 }),
      bumper({ x: 0.60, y: 0.17, r: 0.026 }),
      bumper({ x: 0.20, y: 0.20, r: 0.026 }),
      bumper({ x: 0.80, y: 0.20, r: 0.026 }),
      bumper({ x: 0.30, y: 0.34, r: 0.026 }),
      bumper({ x: 0.70, y: 0.34, r: 0.026 }),
      bumper({ x: 0.18, y: 0.48, r: 0.026 }),
      bumper({ x: 0.40, y: 0.48, r: 0.026 }),
      bumper({ x: 0.62, y: 0.48, r: 0.026 }),
      bumper({ x: 0.82, y: 0.48, r: 0.026 }),
      bumper({ x: 0.30, y: 0.62, r: 0.026 }),
      bumper({ x: 0.72, y: 0.62, r: 0.026 }),
    ],
  },
  {
    id: 'the-clock',
    name: 'The Clock',
    par: 2,
    // One long hand, hung left of centre so the right-hand side always has a
    // line past it. Its reach means a boule left short can be swept away by
    // a later throw.
    jack: jack({ x: 0.5, y: 0.17 }),
    obstacles: [
      spinner({ x: 0.36, y: 0.46, length: 0.42, thick: 0.028, angle: Math.PI / 4, rps: 0.27 }),
      moat({ x: 0.00, y: 0.70, w: 0.16, h: 0.10 }),
      moat({ x: 0.88, y: 0.30, w: 0.12, h: 0.36 }),
    ],
  },
  {
    id: 'the-ford',
    name: 'The Ford',
    par: 2,
    // A river with two crossings, both worth taking. The right one is direct;
    // the left one is a bank shot, off the board or the bumper beyond it.
    jack: jack({ x: 0.62, y: 0.20 }),
    obstacles: [
      moat({ x: 0.00, y: 0.46, w: 0.16, h: 0.10 }),
      moat({ x: 0.40, y: 0.46, w: 0.13, h: 0.10 }),
      moat({ x: 0.74, y: 0.46, w: 0.26, h: 0.10 }),
      bumper({ x: 0.14, y: 0.24, r: 0.06 }),
    ],
  },
  {
    id: 'the-slalom',
    name: 'The Slalom',
    par: 2,
    // Three staggered gates whose gaps line up only on a lean.
    jack: jack({ x: 0.72, y: 0.12 }),
    obstacles: [
      wall({ x: 0.00, y: 0.66, w: 0.42, h: 0.025 }),
      wall({ x: 0.67, y: 0.47, w: 0.33, h: 0.025 }),
      wall({ x: 0.00, y: 0.28, w: 0.54, h: 0.025 }),
      moat({ x: 0.84, y: 0.54, w: 0.16, h: 0.10 }),
      moat({ x: 0.00, y: 0.35, w: 0.20, h: 0.10 }),
    ],
  },
  {
    id: 'the-drawbridge',
    name: 'The Drawbridge',
    par: 2,
    // A courtyard with water on three sides and one way in. The blade guards
    // the gate from the left rather than from its middle, so the gate is
    // never fully shut.
    jack: jack({ x: 0.5, y: 0.20 }),
    obstacles: [
      moat({ x: 0.10, y: 0.35, w: 0.27, h: 0.09 }),
      moat({ x: 0.64, y: 0.35, w: 0.26, h: 0.09 }),
      moat({ x: 0.10, y: 0.06, w: 0.10, h: 0.29 }),
      moat({ x: 0.80, y: 0.06, w: 0.10, h: 0.29 }),
      wall({ x: 0.30, y: 0.06, w: 0.40, h: 0.025 }),
      spinner({ x: 0.40, y: 0.50, length: 0.20, thick: 0.024, rps: 0.30 }),
    ],
  },
  {
    id: 'the-dogleg',
    name: 'The Dogleg',
    par: 1,
    // The jack is round the corner behind a long wall. Go up the open right
    // side and bring it back off the right-hand board.
    jack: jack({ x: 0.24, y: 0.17 }),
    obstacles: [
      wall({ x: 0.00, y: 0.36, w: 0.50, h: 0.03 }),
      wall({ x: 0.66, y: 0.00, w: 0.03, h: 0.13 }),
      moat({ x: 0.00, y: 0.50, w: 0.24, h: 0.12 }),
      bumper({ x: 0.88, y: 0.42, r: 0.05 }),
    ],
  },
  {
    id: 'the-side-door',
    name: 'The Side Door',
    par: 1,
    // The jack is close, but walled off from the front. Drop in over the side
    // wall, or send one back across the pitch off the bumper.
    jack: jack({ x: 0.15, y: 0.48 }),
    obstacles: [
      wall({ x: 0.00, y: 0.60, w: 0.30, h: 0.025 }),
      wall({ x: 0.275, y: 0.53, w: 0.025, h: 0.09 }),
      bumper({ x: 0.70, y: 0.34, r: 0.06 }),
      moat({ x: 0.30, y: 0.12, w: 0.40, h: 0.08 }),
      moat({ x: 0.88, y: 0.62, w: 0.12, h: 0.14 }),
    ],
  },
  {
    id: 'the-staircase',
    name: 'The Staircase',
    par: 1,
    // Four steps climb across the direct line. Slip between two of them and
    // come back off the right-hand board, or go over the top by way of the
    // bumper.
    jack: jack({ x: 0.80, y: 0.20 }),
    obstacles: [
      wall({ x: 0.88, y: 0.62, w: 0.12, h: 0.04 }),
      wall({ x: 0.76, y: 0.52, w: 0.09, h: 0.04 }),
      wall({ x: 0.64, y: 0.42, w: 0.09, h: 0.04 }),
      wall({ x: 0.52, y: 0.32, w: 0.09, h: 0.04 }),
      moat({ x: 0.00, y: 0.30, w: 0.16, h: 0.40 }),
      bumper({ x: 0.22, y: 0.13, r: 0.065 }),
    ],
  },

  // --- pinball set --------------------------------------------------------
  //
  // Built like tables: angled rails, slingshots, flippers and drop targets
  // alongside the bumpers. The throw is the plunger.
  {
    id: 'the-arcade',
    name: 'The Arcade',
    par: 2,
    // The classic table: three pop bumpers under the jack, slingshots waiting
    // for whatever comes back down, and corner rails that turn a throw up the
    // side in towards the middle.
    jack: jack({ x: 0.5, y: 0.20 }),
    obstacles: [
      rail({ x1: 0.012, y1: 0.125, x2: 0.20, y2: 0.0075 }),
      rail({ x1: 0.80, y1: 0.0075, x2: 0.988, y2: 0.125 }),
      bumper({ x: 0.27, y: 0.32, r: 0.06 }),
      bumper({ x: 0.73, y: 0.32, r: 0.06 }),
      bumper({ x: 0.42, y: 0.43, r: 0.06 }),
      sling({ x1: 0.14, y1: 0.60, x2: 0.27, y2: 0.70, x3: 0.14, y3: 0.70 }),
      sling({ x1: 0.86, y1: 0.60, x2: 0.73, y2: 0.70, x3: 0.86, y3: 0.70 }),
    ],
  },
  {
    id: 'the-flippers',
    name: 'The Flippers',
    par: 2,
    // One gap, between two flippers beating together. Through the middle is
    // clean at any time; clip a paddle and it depends on the beat.
    jack: jack({ x: 0.5, y: 0.22 }),
    obstacles: [
      rail({ x1: 0.012, y1: 0.40, x2: 0.20, y2: 0.47 }),
      rail({ x1: 0.988, y1: 0.40, x2: 0.80, y2: 0.47 }),
      flipper({ x: 0.20, y: 0.47, length: 0.21, rest: 0.5, up: -0.45 }),
      flipper({ x: 0.80, y: 0.47, length: 0.21, rest: Math.PI - 0.5, up: Math.PI + 0.45 }),
      bumper({ x: 0.24, y: 0.27, r: 0.05 }),
      bumper({ x: 0.76, y: 0.27, r: 0.05 }),
    ],
  },
  {
    id: 'the-orbit',
    name: 'The Orbit',
    par: 1,
    // The jack is shut off from below. Send it up the right-hand lane and let
    // the corner rail carry it round the top.
    jack: jack({ x: 0.36, y: 0.12 }),
    obstacles: [
      rail({ x1: 0.74, y1: 0.0075, x2: 0.988, y2: 0.1625 }),
      rail({ x1: 0.012, y1: 0.13, x2: 0.20, y2: 0.0075 }),
      rail({ x1: 0.62, y1: 0.22, x2: 0.62, y2: 0.50 }),
      rail({ x1: 0.012, y1: 0.36, x2: 0.50, y2: 0.27 }),
      bumper({ x: 0.30, y: 0.56, r: 0.05 }),
    ],
  },
  {
    id: 'the-targets',
    name: 'Drop Targets',
    par: 1,
    // A bank of targets across the direct line. Each falls when struck and
    // stays down for the end, so an early throw buys a lane -- for whoever
    // throws next, which may not be you. The jack sits off centre so that the
    // opening throw strikes at an angle and rolls clear; dead centre, it came
    // straight back and blocked the lane it had just opened.
    jack: jack({ x: 0.70, y: 0.18 }),
    obstacles: [
      target({ x: 0.120, y: 0.34, w: 0.132, h: 0.03 }),
      target({ x: 0.262, y: 0.34, w: 0.132, h: 0.03 }),
      target({ x: 0.404, y: 0.34, w: 0.132, h: 0.03 }),
      target({ x: 0.546, y: 0.34, w: 0.132, h: 0.03 }),
      target({ x: 0.688, y: 0.34, w: 0.132, h: 0.03 }),
      bumper({ x: 0.24, y: 0.58, r: 0.05 }),
      bumper({ x: 0.84, y: 0.58, r: 0.05 }),
    ],
  },
  {
    id: 'full-tilt',
    name: 'Full Tilt',
    par: 1,
    // Everything at once: flippers, slingshots, bumpers, targets in front of
    // the jack, and a drain down each side.
    jack: jack({ x: 0.5, y: 0.14 }),
    obstacles: [
      rail({ x1: 0.012, y1: 0.125, x2: 0.20, y2: 0.0075 }),
      rail({ x1: 0.80, y1: 0.0075, x2: 0.988, y2: 0.125 }),
      target({ x: 0.298, y: 0.25, w: 0.12, h: 0.028 }),
      target({ x: 0.440, y: 0.25, w: 0.12, h: 0.028 }),
      target({ x: 0.582, y: 0.25, w: 0.12, h: 0.028 }),
      bumper({ x: 0.20, y: 0.36, r: 0.055 }),
      bumper({ x: 0.80, y: 0.36, r: 0.055 }),
      flipper({ x: 0.20, y: 0.56, length: 0.21, rest: 0.5, up: -0.45 }),
      flipper({ x: 0.80, y: 0.56, length: 0.21, rest: Math.PI - 0.5, up: Math.PI + 0.45 }),
      moat({ x: 0.00, y: 0.62, w: 0.14, h: 0.14 }),
      moat({ x: 0.86, y: 0.62, w: 0.14, h: 0.14 }),
      sling({ x1: 0.17, y1: 0.68, x2: 0.27, y2: 0.76, x3: 0.17, y3: 0.76 }),
      sling({ x1: 0.83, y1: 0.68, x2: 0.73, y2: 0.76, x3: 0.83, y3: 0.76 }),
    ],
  },

  // --- special edition ----------------------------------------------------
  {
    id: 'grand-soleil',
    name: 'Grand Soleil',
    par: 1,
    // A full pinball table with its own artwork (src/render/table.js) and a
    // slicker surface, so a boule keeps running and bouncing far longer than
    // on the ordinary pitch. The sun in the artwork is the scoring ring: its
    // centre is the jack and its edge is SOLO.radius, so move them together.
    art: 'soleil',
    surface: { damping: 0.48, rollingDecel: 130, wallBounce: 0.74 },
    jack: jack({ x: 0.5, y: 0.13 }),
    obstacles: [
      arch(),
      bumper({ x: 0.31, y: 0.315, r: 0.064 }),
      bumper({ x: 0.69, y: 0.315, r: 0.064 }),
      bumper({ x: 0.50, y: 0.415, r: 0.064 }),
      target({ x: 0.3750, y: 0.245, w: 0.075, h: 0.018 }),
      target({ x: 0.4625, y: 0.245, w: 0.075, h: 0.018 }),
      target({ x: 0.5500, y: 0.245, w: 0.075, h: 0.018 }),
      // The orbit lanes, each with a gate spinning at its mouth.
      rail({ x1: 0.155, y1: 0.36, x2: 0.155, y2: 0.47 }),
      rail({ x1: 0.845, y1: 0.36, x2: 0.845, y2: 0.47 }),
      spinner({ x: 0.155, y: 0.535, length: 0.11, thick: 0.018, rps: -0.7 }),
      spinner({ x: 0.845, y: 0.535, length: 0.11, thick: 0.018, rps: 0.7 }),
      sling({ x1: 0.14, y1: 0.625, x2: 0.25, y2: 0.70, x3: 0.14, y3: 0.69 }),
      sling({ x1: 0.86, y1: 0.625, x2: 0.75, y2: 0.70, x3: 0.86, y3: 0.69 }),
      flipper({ x: 0.19, y: 0.755, length: 0.17, rest: 0.42, up: -0.45, period: 1.5 }),
      flipper({ x: 0.81, y: 0.755, length: 0.17, rest: Math.PI - 0.42, up: Math.PI + 0.45, period: 1.5 }),
      moat({ x: 0.00, y: 0.79, w: 0.10, h: 0.08 }),
      moat({ x: 0.90, y: 0.79, w: 0.10, h: 0.08 }),
    ],
  },
];

// Campaign orders, kept separate from the catalogue so a level's placement is a
// data decision rather than a question of where it sits in the file.
//
// A replay link stores only a campaign number and a position, so an order that
// has shipped must never be edited. To add or reorder levels, add a new
// campaign and make it CURRENT; old links keep playing on the order they used.
const CAMPAIGNS = {
  1: [
    'the-vault',
    'the-strand',
    'the-gate',
    'the-bank',
    'the-mill',
    'the-shelf',
    'the-pinball',
    'the-island',
    'the-needle',
    'the-causeway',
  ],
  // The second set opens the game, easiest first by `npm run tune`, with the
  // original ten after it.
  2: [
    'the-cradle',
    'the-brink',
    'the-orchard',
    'the-clock',
    'the-ford',
    'the-slalom',
    'the-drawbridge',
    'the-staircase',
    'the-dogleg',
    'the-side-door',
    'the-vault',
    'the-strand',
    'the-gate',
    'the-bank',
    'the-mill',
    'the-shelf',
    'the-pinball',
    'the-island',
    'the-needle',
    'the-causeway',
  ],
  // The pinball set first, then everything from campaign 2.
  3: [
    'the-arcade',
    'the-flippers',
    'the-orbit',
    'the-targets',
    'full-tilt',
    'the-cradle',
    'the-brink',
    'the-orchard',
    'the-clock',
    'the-ford',
    'the-slalom',
    'the-drawbridge',
    'the-staircase',
    'the-dogleg',
    'the-side-door',
    'the-vault',
    'the-strand',
    'the-gate',
    'the-bank',
    'the-mill',
    'the-shelf',
    'the-pinball',
    'the-island',
    'the-needle',
    'the-causeway',
  ],
  // The special edition table first, then campaign 3.
  4: [
    'grand-soleil',
    'the-arcade',
    'the-flippers',
    'the-orbit',
    'the-targets',
    'full-tilt',
    'the-cradle',
    'the-brink',
    'the-orchard',
    'the-clock',
    'the-ford',
    'the-slalom',
    'the-drawbridge',
    'the-staircase',
    'the-dogleg',
    'the-side-door',
    'the-vault',
    'the-strand',
    'the-gate',
    'the-bank',
    'the-mill',
    'the-shelf',
    'the-pinball',
    'the-island',
    'the-needle',
    'the-causeway',
  ],
};

export const CURRENT = 4;

const compiled = Object.fromEntries(Object.entries(CAMPAIGNS).map(([n, ids]) => [n, ids.map((id) => {
  const lv = CATALOGUE.find((l) => l.id === id);
  if (!lv) throw new Error(`campaign ${n} references unknown level "${id}"`);
  return lv;
})]));

/** The levels new matches are played on, in order. */
export const LEVELS = compiled[CURRENT];

export { CATALOGUE };

export const isCampaign = (n) => Object.hasOwn(compiled, n);

/** The level at a position in a campaign, looping past the end. */
export const levelAt = (i, campaign = CURRENT) => {
  const levels = compiled[campaign];
  return levels[((i % levels.length) + levels.length) % levels.length];
};
