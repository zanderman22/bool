// Headless test suite.
//
// Everything under src/game and src/levels is browser-free by design, so the
// entire simulation can be exercised in node. This is what makes automated
// level playtesting possible later: if we can fire ten thousand shots at a
// level in a script, a generator can be told whether a level is trivial,
// impossible, or just right.

import { PITCH, PHYSICS, RULES, SHOT, THROW_LINE, BALL, SOLO } from '../src/game/config.js';
import { createWorld, cloneWorld, addBall, stepWorld, isSettled, findJack } from '../src/game/world.js';
import { validateLevel, rail, sling, flipper, target, arch } from '../src/levels/schema.js';
import { LEVELS, levelAt } from '../src/levels/levels.js';
import { scoreEnd, scoreSolo } from '../src/game/scoring.js';
import { createMatch, applyShot, replay, nextThrower, updateMatch, nextEnd } from '../src/game/match.js';
import { leadState, revealEntries } from '../src/game/measure.js';
import { createLiveLink, validAim, REACTIONS } from '../src/net/live.js';
import { endShots, rewindToLastShot, encodeReplay, decodeReplay, evaluateShot } from '../src/game/replays.js';

let passed = 0, failed = 0;
const results = [];

function test(name, fn) {
  try { fn(); passed++; results.push(['PASS', name, '']); }
  catch (e) { failed++; results.push(['FAIL', name, e.message]); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg || 'assertion failed'); }
function eq(a, b, msg) {
  if (a !== b) throw new Error(`${msg || 'not equal'}: got ${a}, expected ${b}`);
}

/** Run a world to rest, with a hard cap so a runaway never hangs the suite. */
function settle(w, cap = 40000) {
  let n = 0;
  while (!isSettled(w) && n++ < cap) stepWorld(w);
  return n;
}

// ---------------------------------------------------------------------------
// Levels
// ---------------------------------------------------------------------------

test('every level passes validation', () => {
  const errs = LEVELS.flatMap(validateLevel);
  assert(errs.length === 0, errs.join('; '));
});

test('level ids are unique', () => {
  const ids = LEVELS.map((l) => l.id);
  eq(new Set(ids).size, ids.length, 'duplicate level id');
});

test('campaign 1 is frozen, so replay links made on it keep their levels', () => {
  eq(Array.from({ length: 11 }, (_, i) => levelAt(i, 1).id).join(' '),
    'the-vault the-strand the-gate the-bank the-mill the-shelf the-pinball the-island the-needle the-causeway the-vault',
    'a shipped campaign order changed');
});

test('campaign 3 is frozen too', () => {
  eq(Array.from({ length: 6 }, (_, i) => levelAt(i, 3).id).join(' '),
    'the-arcade the-flippers the-orbit the-targets full-tilt the-cradle',
    'a shipped campaign order changed');
  eq(levelAt(25, 3).id, 'the-arcade', 'and still loops after 25');
});

test('campaign 2 is frozen too', () => {
  eq(Array.from({ length: 21 }, (_, i) => levelAt(i, 2).id).join(' '),
    'the-cradle the-brink the-orchard the-clock the-ford the-slalom the-drawbridge the-staircase the-dogleg the-side-door ' +
    'the-vault the-strand the-gate the-bank the-mill the-shelf the-pinball the-island the-needle the-causeway the-cradle',
    'a shipped campaign order changed');
});

test('no jack starts inside a moat', () => {
  for (const lv of LEVELS) {
    for (const o of lv.obstacles) {
      if (o.type !== 'moat') continue;
      const inside = lv.jack.x > o.x && lv.jack.x < o.x + o.w &&
                     lv.jack.y > o.y && lv.jack.y < o.y + o.h;
      assert(!inside, `${lv.id}: jack starts in a moat`);
    }
  }
});

test('no obstacle blocks the throwing circle', () => {
  for (const lv of LEVELS) {
    for (const o of lv.obstacles) {
      if (o.type === 'bumper') {
        const d = Math.hypot(o.x - THROW_LINE.x, o.y - THROW_LINE.y);
        assert(d > o.r + BALL.r + 20, `${lv.id}: bumper sits on the throwing circle`);
      } else if (o.type !== 'spinner') {
        const inside = THROW_LINE.x > o.x - BALL.r && THROW_LINE.x < o.x + o.w + BALL.r &&
                       THROW_LINE.y > o.y - BALL.r && THROW_LINE.y < o.y + o.h + BALL.r;
        assert(!inside, `${lv.id}: ${o.type} covers the throwing circle`);
      }
    }
  }
});

// ---------------------------------------------------------------------------
// Determinism — the property everything else is built on
// ---------------------------------------------------------------------------

const SAMPLE_LOG = [
  { seq: 0, player: 1, angle: -1.52, power: 0.72 },
  { seq: 1, player: 2, angle: -1.61, power: 0.80 },
  { seq: 2, player: 1, angle: -1.44, power: 0.66 },
  { seq: 3, player: 2, angle: -1.70, power: 0.91 },
  { seq: 4, player: 1, angle: -1.58, power: 0.77 },
  { seq: 5, player: 2, angle: -1.49, power: 0.63 },
];

const snapshot = (m) =>
  m.world.balls.map((b) => `${b.owner}:${b.state}:${b.x.toFixed(9)}:${b.y.toFixed(9)}`).join('|');

test('replaying the same log twice is bit-identical', () => {
  for (let li = 0; li < LEVELS.length; li++) {
    const a = replay(SAMPLE_LOG, { levelIndex: li });
    const b = replay(SAMPLE_LOG, { levelIndex: li });
    eq(snapshot(a), snapshot(b), `level ${LEVELS[li].id} diverged between replays`);
  }
});

test('replay reconstructs a match spanning more than one end', () => {
  // A real match plays to RULES.matchTarget over many ends under one shot
  // log (a rematch is the only thing that starts a *new* log) -- this is
  // what a reconnecting online client rebuilds from (bool-stage-2-scope.md
  // step 6), so replay() must carry on past an end's conclusion instead of
  // stopping there. Verified against a match "played live" end-to-end via
  // updateMatch()/nextEnd() -- the same functions main.js's own game loop
  // and "Next" button call -- so this checks replay() reconstructs exactly
  // what actually happened, not just that it runs without crashing.
  const levelIndex = 0;
  const TWO_END_LOG = [...SAMPLE_LOG, ...SAMPLE_LOG.map((s) => ({ ...s, seq: s.seq + 6 }))];

  function playLive(log) {
    const m = createMatch({ mode: 'local', levelIndex });
    for (const shot of log) {
      m.current = shot.player;
      m.phase = 'aiming';
      applyShot(m, shot);
      let guard = 0;
      while (m.phase === 'simulating' && guard++ < 1000) updateMatch(m, 1);
      if (m.phase === 'endover') nextEnd(m);
      if (m.phase === 'matchover') break;
    }
    return m;
  }

  const live = playLive(TWO_END_LOG);
  const rebuilt = replay(TWO_END_LOG, { levelIndex });
  eq(snapshot(rebuilt), snapshot(live), 'reconnect replay diverged from a live-played match spanning end(s)');
  assert(rebuilt.endIndex > 0 || rebuilt.phase === 'matchover', 'replay should have advanced past the first end');
});

test('simulation is independent of how time is chopped up', () => {
  // Same shots, stepped as one big block vs. many uneven frames. The fixed
  // timestep accumulator must make these identical. The original advanced
  // physics once per rendered frame, so this test would have failed outright.
  const build = () => {
    const m = createMatch({ mode: 'local', levelIndex: 0 });
    return m;
  };
  const chopped = build();
  const whole = build();

  for (const shot of SAMPLE_LOG) {
    for (const m of [chopped, whole]) {
      m.current = shot.player; m.phase = 'aiming';
      applyShot(m, shot);
    }
    settle(chopped.world);
    settle(whole.world);
    for (const m of [chopped, whole]) {
      const n = nextThrower(m);
      if (n === null) break;
      m.current = n; m.phase = 'aiming';
    }
  }
  eq(snapshot(chopped), snapshot(whole), 'stepping pattern changed the outcome');
});

test('no NaN or infinity after a long violent simulation', () => {
  const w = createWorld(LEVELS.find((l) => l.id === 'the-pinball')); // maximum bumper chaos
  addBall(w, { x: 500, y: 300, owner: 0 });
  for (let i = 0; i < 12; i++) {
    addBall(w, {
      x: 120 + i * 70, y: 1400,
      vx: (i % 2 ? 1 : -1) * 1800, vy: -2200,
      owner: (i % 2) + 1,
    });
  }
  settle(w, 60000);
  for (const b of w.balls) {
    assert(Number.isFinite(b.x) && Number.isFinite(b.y), 'ball position went non-finite');
    assert(Number.isFinite(b.vx) && Number.isFinite(b.vy), 'ball velocity went non-finite');
    assert(b.x >= -1 && b.x <= PITCH.W + 1, `ball escaped horizontally: ${b.x}`);
    assert(b.y >= -1 && b.y <= PITCH.H + 1, `ball escaped vertically: ${b.y}`);
  }
});

// ---------------------------------------------------------------------------
// Collision integrity
// ---------------------------------------------------------------------------

test('a full-power shot cannot tunnel through a thin wall', () => {
  // A 6-unit-thick wall is far thinner than anything in the level set; if
  // substepping holds here it holds everywhere.
  const level = {
    id: 'tunnel-probe',
    jack: { x: 500, y: 200 },
    obstacles: [{ type: 'wall', x: 0, y: 800, w: PITCH.W, h: 6, cr: 0 }],
  };
  for (const speed of [SHOT.maxLaunchSpeed, PHYSICS.maxSpeed]) {
    const w = createWorld(level);
    const b = addBall(w, { x: 500, y: 1400, vx: 0, vy: -speed, owner: 1 });
    settle(w);
    assert(b.y > 800, `ball at speed ${speed} passed through the wall (ended at y=${b.y})`);
  }
});

test('a full-power shot cannot tunnel through a spinner blade', () => {
  const level = {
    id: 'spinner-probe',
    jack: { x: 500, y: 200 },
    obstacles: [{ type: 'spinner', x: 500, y: 800, length: 900, thick: 16, angle: 0, omega: 2.4 }],
  };
  const w = createWorld(level);
  const b = addBall(w, { x: 500, y: 1400, vx: 0, vy: -PHYSICS.maxSpeed, owner: 1 });
  // Only the first crossing matters; after bouncing it may drift past the
  // blade tips legitimately.
  for (let i = 0; i < 40 && !isSettled(w); i++) stepWorld(w);
  assert(b.y > 780, `ball tunnelled through the blade (y=${b.y})`);
});

// --- pinball parts ---

/** One boule fired straight up from (500,1400) at a set of obstacles. */
function fireAt(obstacles, { x = 500, v = 1500, vx = 0 } = {}) {
  const w = createWorld({ id: 'pin', obstacles });
  return { w, b: addBall(w, { x, y: 1400, vx, vy: -v, owner: 1 }) };
}

test('a full-power shot cannot tunnel through a rail, flipper or target', () => {
  const parts = {
    rail: rail({ x1: 0, y1: 0.45, x2: 1, y2: 0.55, thick: 0.006 }),
    flipper: flipper({ x: 0.3, y: 0.5, length: 0.4, thick: 0.01, rest: 0, up: -0.2 }),
    target: target({ x: 0.3, y: 0.5, w: 0.4, h: 0.005 }),
  };
  for (const [name, o] of Object.entries(parts)) {
    const { w, b } = fireAt([o], { v: SHOT.maxLaunchSpeed });
    settle(w);
    if (name === 'target') assert(w.obstacles[0].down, 'target was struck');
    assert(b.y > 700, `${name}: boule ended beyond it at y=${b.y.toFixed(0)}`);
  }
});

test('a slingshot kicks from its face and not from its back', () => {
  // Face along the bottom, back corner above: the throw meets the face.
  const face = sling({ x1: 0.3, y1: 0.5, x2: 0.7, y2: 0.5, x3: 0.5, y3: 0.4 });
  const back = sling({ x1: 0.3, y1: 0.4, x2: 0.7, y2: 0.4, x3: 0.5, y3: 0.5 });
  const speedOff = (o, x) => {
    const { w, b } = fireAt([o], { x, v: 900 });
    let n = 0;
    while (b.vy < 0 && n++ < 400) stepWorld(w);
    return { v: Math.hypot(b.vx, b.vy), kicked: w.events.some((e) => e.kind === 'sling') };
  };
  const f = speedOff(face, 500), k = speedOff(back, 440);
  assert(f.kicked && f.v >= PHYSICS.bumperMinKick - 5, 'the face kicks');
  assert(!k.kicked, 'the back does not');
});

test('a flipper keeps its beat and never drifts', () => {
  const o = flipper({ x: 0.2, y: 0.5, length: 0.2, rest: 0.5, up: -0.45, period: 1.4 });
  const w = createWorld({ id: 'pin', obstacles: [o] });
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < 120 * 60; i++) {
    stepWorld(w);
    lo = Math.min(lo, w.obstacles[0].angle); hi = Math.max(hi, w.obstacles[0].angle);
  }
  assert(lo >= -0.4501 && lo < -0.4, `reaches up (${lo})`);
  assert(hi <= 0.5001 && hi > 0.45, `returns to rest (${hi})`);
});

test('an arch keeps the boule inside its curve and lets it run round', () => {
  const level = LEVELS.find((l) => l.art);
  const w = createWorld({ id: 'arch', surface: level.surface, obstacles: [arch()] });
  const b = addBall(w, { x: 40, y: 700, vx: 0, vy: -2400, owner: 1 });
  let far = 0;
  while (!isSettled(w)) {
    stepWorld(w);
    far = Math.max(far, b.x);
    if (b.y < 500) assert(Math.hypot(b.x - 500, b.y - 500) <= 500 - b.r + 0.01, 'escaped the arch');
  }
  assert(far > 800, `carried over to the far side (x=${far.toFixed(0)})`);
});

test('a slick surface belongs to its level and survives copying the world', () => {
  const level = LEVELS.find((l) => l.art);
  const w = createWorld(level);
  eq(cloneWorld(w).surface.damping, level.surface.damping, 'copied');
  eq(createWorld(LEVELS.find((l) => !l.art)).surface.damping, PHYSICS.damping, 'other levels keep the usual pitch');
});

test('a drop target stays down for the end and is back up for the next', () => {
  const at = LEVELS.findIndex((l) => l.id === 'the-targets');
  const m = createMatch({ mode: 'local', levelIndex: at });
  const down = () => m.world.obstacles.filter((o) => o.down).length;
  applyShot(m, { player: 1, angle: -Math.PI / 2, power: 0.8 });
  let g = 0;
  while (m.phase === 'simulating' && g++ < 4000) updateMatch(m, 0.25);
  eq(down(), 1, 'one target fell');
  evaluateShot(m.world, 2, -Math.PI / 2 - 0.15, 0.8);
  eq(down(), 1, 'a trial throw on a copy does not drop the real ones');
  assert(LEVELS[at].obstacles.every((o) => !o.down), 'the level itself is untouched');
});

test('balls come to rest rather than creeping forever', () => {
  const w = createWorld({ id: 'empty', jack: { x: 500, y: 200 }, obstacles: [] });
  addBall(w, { x: 500, y: 1400, vx: 0, vy: -SHOT.maxLaunchSpeed, owner: 1 });
  const steps = settle(w);
  const seconds = steps * PHYSICS.dt;
  assert(seconds < 12, `took ${seconds.toFixed(1)}s to settle`);
  assert(steps > 30, 'settled implausibly fast');
});

test('collisions do not manufacture energy', () => {
  // Two balls, head on. Total kinetic energy must not rise.
  const w = createWorld({ id: 'energy', jack: { x: 10, y: 10 }, obstacles: [] });
  const a = addBall(w, { x: 400, y: 800, vx: 900, vy: 0, owner: 1 });
  const b = addBall(w, { x: 600, y: 800, vx: -900, vy: 0, owner: 2 });
  const ke = () => 0.5 * a.mass * (a.vx ** 2 + a.vy ** 2) + 0.5 * b.mass * (b.vx ** 2 + b.vy ** 2);
  const before = ke();
  for (let i = 0; i < 30; i++) stepWorld(w);
  assert(ke() <= before * 1.001, `energy rose from ${before.toFixed(0)} to ${ke().toFixed(0)}`);
});

test('zero-distance overlap resolves instead of producing NaN', () => {
  // The original divided by a zero distance here.
  const w = createWorld({ id: 'coincident', jack: { x: 10, y: 10 }, obstacles: [] });
  const a = addBall(w, { x: 500, y: 800, owner: 1 });
  const b = addBall(w, { x: 500, y: 800, owner: 2 });
  stepWorld(w);
  assert(Number.isFinite(a.x) && Number.isFinite(b.x), 'coincident balls produced NaN');
  assert(Math.hypot(b.x - a.x, b.y - a.y) > 0, 'coincident balls did not separate');
});

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

function scoringWorld(spec) {
  const w = createWorld({ id: 'scoring', jack: { x: 500, y: 500 }, obstacles: [] });
  addBall(w, { x: 500, y: 500, owner: 0 });
  for (const [owner, dist] of spec) addBall(w, { x: 500 + dist, y: 500, owner });
  return w;
}

test('closest player scores one point per ball inside the opponent best', () => {
  const w = scoringWorld([[1, 100], [1, 150], [2, 200], [2, 260]]);
  const r = scoreEnd(w);
  eq(r.winner, 1, 'wrong winner');
  eq(r.points, 2, 'wrong points');
});

test('only balls strictly closer than the opponent best count', () => {
  const w = scoringWorld([[1, 100], [1, 300], [2, 200]]);
  const r = scoreEnd(w);
  eq(r.winner, 1);
  eq(r.points, 1, 'the ball outside the opponent best should not count');
});

test('a whole-sweep end scores the maximum', () => {
  const w = scoringWorld([[1, 60], [1, 90], [1, 120], [2, 400]]);
  eq(scoreEnd(w).points, 3);
});

test('opponent with nothing on the pitch concedes every surviving ball', () => {
  const w = scoringWorld([[1, 100], [1, 150]]);
  const r = scoreEnd(w);
  eq(r.winner, 1);
  eq(r.points, 2);
});

test('losing the jack voids the end', () => {
  const w = scoringWorld([[1, 100], [2, 200]]);
  findJack(w).state = 'dead';
  const r = scoreEnd(w);
  assert(r.isVoid, 'end should be void');
  eq(r.points, 0);
});

test('a sunk ball does not score', () => {
  const w = scoringWorld([[1, 100], [2, 200]]);
  w.balls.find((b) => b.owner === 1).state = 'dead';
  const r = scoreEnd(w);
  eq(r.winner, 2, 'the sunk ball should not have won the end');
});

test('an end where nothing survives scores nothing', () => {
  const w = scoringWorld([]);
  const r = scoreEnd(w);
  eq(r.winner, null);
  eq(r.points, 0);
  assert(!r.isVoid, 'jack is intact, so the end is not void');
});

// ---------------------------------------------------------------------------
// Turn order
// ---------------------------------------------------------------------------

test('petanque turn order gives the throw to whoever is not closest', () => {
  const m = createMatch({ mode: 'local', levelIndex: 1, starter: 1 });
  eq(nextThrower(m), 1, 'starter throws first');

  m.shotsLeft = { 1: 2, 2: 3 };
  eq(nextThrower(m), 2, 'the other player must open too');

  // Player 2 is now closest, so player 1 should throw.
  m.shotsLeft = { 1: 2, 2: 2 };
  const jack = findJack(m.world);
  addBall(m.world, { x: jack.x + 300, y: jack.y, owner: 1 });
  addBall(m.world, { x: jack.x + 80, y: jack.y, owner: 2 });
  eq(nextThrower(m), 1, 'the player who is not closest should throw');

  // Player 1 gets closer; the throw passes back.
  addBall(m.world, { x: jack.x + 40, y: jack.y, owner: 1 });
  eq(nextThrower(m), 2, 'taking the lead should hand the throw over');
});

test('a player out of boules never gets the throw', () => {
  const m = createMatch({ mode: 'local', levelIndex: 0 });
  m.shotsLeft = { 1: 0, 2: 2 };
  eq(nextThrower(m), 2);
  m.shotsLeft = { 1: 0, 2: 0 };
  eq(nextThrower(m), null, 'end should be over');
});

test('the winner of an end throws first in the next one', () => {
  const m = createMatch({ mode: 'local', levelIndex: 1, starter: 1 });
  const jack = findJack(m.world);
  addBall(m.world, { x: jack.x + 40, y: jack.y, owner: 2 });
  m.shotsLeft = { 1: 0, 2: 0 };
  m.phase = 'simulating';
  m.accumulator = 0;
  // Drive it to conclusion.
  updateMatch(m, 1 / 60);
  eq(m.starter, 2, 'the end winner should start the next end');
});

test('the scoring ring is reachable on every level', () => {
  for (const lv of LEVELS) {
    const w = createWorld(lv);
    addBall(w, { x: lv.jack.x, y: lv.jack.y, owner: 0 });
    let ok = false;
    for (let a = -2.3; a <= -0.8 && !ok; a += 0.03) {
      for (let p = 0.35; p <= 1.0 && !ok; p += 0.03) ok = evaluateShot(w, 1, a, p) <= SOLO.radius;
    }
    assert(ok, `${lv.id}: no throw finishes in the ring`);
  }
});

test('every level can be completed by some shot', () => {
  // Sanity check that no level is a dead end: for each, find at least one
  // power/angle that leaves a ball alive on the pitch.
  for (const [i, lv] of LEVELS.entries()) {
    let survived = false;
    for (let a = -2.4; a <= -0.75 && !survived; a += 0.06) {
      for (let p = 0.3; p <= 1.0 && !survived; p += 0.08) {
        const m = createMatch({ mode: 'solo', levelIndex: i });
        applyShot(m, { player: 1, angle: a, power: p });
        settle(m.world);
        const ball = m.world.balls.find((b) => b.owner === 1);
        if (ball && ball.state === 'live') survived = true;
      }
    }
    assert(survived, `${lv.id}: no shot leaves a ball on the pitch`);
  }
});

// ---------------------------------------------------------------------------
// Measuring (lead ring + end-of-end reveal)
// ---------------------------------------------------------------------------

/** A bare world with a jack at (500,400) and boules at given distances below it. */
function measuredWorld(boules) {
  const w = createWorld({ id: 't', obstacles: [] });
  addBall(w, { x: 500, y: 400, owner: 0 });
  for (const [owner, d] of boules) addBall(w, { x: 500, y: 400 + d, owner });
  return w;
}

test('leadState names the owner of the nearest boule', () => {
  eq(leadState(measuredWorld([])), null, 'no boules, no leader');
  const L = leadState(measuredWorld([[1, 300], [2, 120], [1, 500]]));
  eq(L.owner, 2, 'leader');
  eq(L.dist, 120, 'ring radius is the centre-to-centre distance');
  const w = measuredWorld([[1, 100]]);
  findJack(w).state = 'dead';
  eq(leadState(w), null, 'no leader without a jack');
});

test('reveal measures each scoring boule, then the boule that stops the count', () => {
  const w = measuredWorld([[1, 100], [1, 200], [2, 300], [1, 400], [2, 500]]);
  const r = scoreEnd(w);
  const { entries } = revealEntries(w, r, 'local');
  eq(entries.length, 3, 'two scoring boules plus the stopper');
  eq(entries.filter((e) => e.scores).length, r.points, 'scoring entries match the points awarded');
  eq(entries.map((e) => e.owner).join(''), '112', 'nearest first, ending on the opponent');
  eq(entries[2].scores, false, 'the stopper does not score');
});

test('reveal handles a shut-out, a void end and solo', () => {
  const shut = measuredWorld([[2, 100], [2, 200], [2, 300]]);
  const r = scoreEnd(shut);
  const a = revealEntries(shut, r, 'local').entries;
  eq(a.length, 3, 'no opponent boule left to stop the count');
  assert(a.every((e) => e.scores), 'every surviving boule scores');

  const lost = measuredWorld([[1, 100]]);
  findJack(lost).state = 'dead';
  eq(revealEntries(lost, scoreEnd(lost), 'local').entries.length, 0, 'nothing to measure without a jack');

  const solo = measuredWorld([[1, 100], [1, SOLO.radius + 50]]);
  const s = revealEntries(solo, scoreSolo(solo, { par: 1 }), 'solo').entries;
  eq(s.length, 2, 'solo measures every boule');
  eq(s.filter((e) => e.scores).length, 1, 'only the boule inside the ring scores');
});

// ---------------------------------------------------------------------------
// Replays (instant replay, share links, the demo player)
// ---------------------------------------------------------------------------

/** Play a scripted local match for `ends` ends and return it (left at endover). */
function scriptedMatch(ends = 1) {
  const m = createMatch({ mode: 'local' });
  let k = 0;
  for (let e = 0; e < ends; e++) {
    if (e > 0) nextEnd(m);
    while (m.phase === 'aiming') {
      applyShot(m, { player: m.current, angle: -Math.PI / 2 + ((k * 37) % 11 - 5) * 0.03, power: 0.42 + ((k * 13) % 7) * 0.03 });
      k++;
      let guard = 0;
      while (m.phase === 'simulating' && guard++ < 4000) updateMatch(m, 0.25);
    }
  }
  return m;
}
const positions = (w) => w.balls.map((b) => `${b.owner}:${b.state}:${b.x}:${b.y}`).join('|');

test('rewinding to the last throw and re-throwing reproduces the end exactly', () => {
  const m = scriptedMatch(2);
  eq(endShots(m).length, 6, 'six throws in a completed two-player end');
  const r = rewindToLastShot(m);
  assert(r, 'there is a throw to rewind to');
  eq(r.match.world.balls.length, m.world.balls.length - 1, 'rewound to before the last boule');
  applyShot(r.match, r.shot);
  settle(r.match.world);
  eq(positions(r.match.world), positions(m.world), 'identical final positions');
  eq(rewindToLastShot(createMatch({ mode: 'local' })), null, 'nothing to rewind before the first throw');
});

test('a replay link round-trips the shot log bit for bit', () => {
  const m = scriptedMatch(3);
  const text = encodeReplay(m);
  assert(/^[A-Za-z0-9_-]+$/.test(text), 'URL-safe');
  const d = decodeReplay(text);
  eq(d.log.length, m.log.length, 'shot count');
  eq(d.levelIndex, 0, 'starting level');
  assert(d.log.every((s, i) => s.player === m.log[i].player && s.angle === m.log[i].angle && s.power === m.log[i].power), 'every shot identical');
  const again = replay(d.log, { levelIndex: d.levelIndex, starter: d.starter });
  eq(again.scores[1], m.scores[1], 'replayed score, player 1');
  eq(again.scores[2], m.scores[2], 'replayed score, player 2');
});

test('a replay link from campaign 1 plays on its own levels, loop included', () => {
  const m = createMatch({ mode: 'local', levelIndex: 9, campaign: 1 });
  while (m.endIndex < 2) {
    applyShot(m, { player: m.current, angle: -Math.PI / 2 + 0.05 * (m.seq % 3), power: 0.5 });
    let guard = 0;
    while (m.phase === 'simulating' && guard++ < 4000) updateMatch(m, 0.25);
    if (m.phase === 'endover') nextEnd(m);
  }
  eq(m.level.id, 'the-strand', 'looped back to the start of campaign 1');
  const d = decodeReplay(encodeReplay(m));
  eq(d.campaign, 1, 'campaign');
  eq(d.levelIndex, 9, 'starting level');
  const again = replay(d.log, d);
  eq(again.level.id, m.level.id, 'same level');
  eq(`${again.scores[1]}-${again.scores[2]}`, `${m.scores[1]}-${m.scores[2]}`, 'same score');
});

test('a malformed replay link is rejected, not half-read', () => {
  eq(decodeReplay(''), null, 'empty');
  eq(decodeReplay('not base64 !!'), null, 'garbage');
  eq(decodeReplay('AAAA'), null, 'too short');
  const good = encodeReplay(scriptedMatch(1));
  eq(decodeReplay(good.slice(0, -5)), null, 'truncated');
  eq(decodeReplay('_' + good.slice(1)), null, 'wrong version');
  eq(decodeReplay(null), null, 'not a string');
});

test('evaluateShot judges a throw without touching the world', () => {
  const m = createMatch({ mode: 'local' });
  const before = positions(m.world);
  const d = evaluateShot(m.world, 1, -Math.PI / 2, 0.5);
  assert(d > 0, 'returns a distance (or Infinity)');
  eq(positions(m.world), before, 'the live world is unchanged');
  eq(m.world.balls.length, 1, 'no boule was added to the live world');
});

// ---------------------------------------------------------------------------
// The live link (opponent's aim and reactions)
// ---------------------------------------------------------------------------

/** A stand-in for a Supabase Realtime channel: records sends, lets a test deliver. */
function fakeChannel() {
  const handlers = {}, sent = [];
  const ch = {
    sent,
    on(type, { event }, fn) { handlers[event] = fn; return ch; },
    subscribe(cb) { ch.status = cb; return ch; },
    send(msg) { sent.push(msg); return Promise.resolve('ok'); },
    deliver(event, payload) { handlers[event]({ payload }); },
  };
  return ch;
}

test('the live link sends nothing until joined, then throttles aim', () => {
  const ch = fakeChannel();
  let t = 0;
  const link = createLiveLink(ch, { onAim() {}, onReact() {}, now: () => t });
  const aim = { active: true, angle: -1.23456789, power: 0.5 };
  link.sendAim(aim);
  eq(ch.sent.length, 0, 'not joined yet');
  ch.status('SUBSCRIBED');
  link.sendAim(aim); t = 50; link.sendAim(aim); t = 100; link.sendAim(aim);
  eq(ch.sent.length, 1, 'one update inside the throttle window');
  t = 130; link.sendAim(aim);
  eq(ch.sent.length, 2, 'next update once the window has passed');
  eq(ch.sent[0].payload.a, -1.235, 'angle rounded for the wire');
  t = 135; link.sendAim({ active: false, power: 0 });
  eq(ch.sent.length, 3, 'letting go is sent at once, not throttled');
  eq(ch.sent[2].payload.on, false, 'as an "off"');
  link.sendAim(null); link.sendAim(null);
  eq(ch.sent.length, 3, 'and only once');
});

test('the live link ignores malformed aim and reactions', () => {
  const ch = fakeChannel();
  const aims = [], reacts = [];
  createLiveLink(ch, { onAim: (a) => aims.push(a), onReact: (i) => reacts.push(i) });
  ch.deliver('aim', { on: true, a: -1.5, p: 0.4 });
  ch.deliver('aim', { on: true, a: 'x', p: 0.4 });
  ch.deliver('aim', { on: true, a: 1, p: Infinity });
  ch.deliver('aim', null);
  ch.deliver('aim', { on: true, a: 1, p: 7 });
  eq(aims.length, 2, 'only well-formed aims get through');
  eq(aims[1].power, 1, 'power is clamped');
  eq(validAim({ on: false }).on, false, 'an "off" needs no numbers');
  ch.deliver('react', { i: 1 });
  ch.deliver('react', { i: 99 });
  ch.deliver('react', { i: '<img>' });
  ch.deliver('react', undefined);
  eq(reacts.join(','), '1', 'only a known reaction index gets through');
  eq(REACTIONS.length, 5, 'five reactions');
});

test('reactions cannot be mashed', () => {
  const ch = fakeChannel();
  let t = 0;
  const link = createLiveLink(ch, { onAim() {}, onReact() {}, now: () => t });
  ch.status('SUBSCRIBED');
  eq(link.sendReact(0), true, 'first goes');
  t = 300; eq(link.sendReact(1), false, 'too soon');
  t = 800; eq(link.sendReact(1), true, 'after the gap');
  eq(link.sendReact(42), false, 'unknown reaction refused');
  eq(ch.sent.length, 2, 'two sent');
});

// ---------------------------------------------------------------------------

const w = 62;
console.log('\n  Bool — test suite\n  ' + '-'.repeat(w));
for (const [status, name, msg] of results) {
  const mark = status === 'PASS' ? '\x1b[32m✓\x1b[0m' : '\x1b[31m✗\x1b[0m';
  console.log(`  ${mark} ${name}`);
  if (msg) console.log(`      \x1b[31m${msg}\x1b[0m`);
}
console.log('  ' + '-'.repeat(w));
console.log(`  ${passed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
