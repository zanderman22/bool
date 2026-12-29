// ---------------------------------------------------------------------------
// Things the deterministic shot log gives us for free.
//
// A match IS its shot log (see match.js), so:
//   - the last throw of an end can be watched again by rebuilding the end up
//     to that throw and playing it once more;
//   - a whole match fits in a link: the log, packed into a few hundred bytes;
//   - a throw can be judged before it is made, by running it on a copy of the
//     world -- which is all the menu's demo player does.
//
// Pure and browser-free, like the rest of src/game. Nothing here touches a
// live match: every function works on copies.
// ---------------------------------------------------------------------------

import { RULES, SHOT, THROW_LINE } from './config.js';
import { cloneWorld, addBall, stepWorld, isSettled, findJack } from './world.js';
import { createMatch, applyShot } from './match.js';
import { LEVELS } from '../levels/levels.js';

const settle = (world, cap = 20000) => { let n = 0; while (!isSettled(world) && n++ < cap) stepWorld(world); };

// --- watching the last throw again ------------------------------------------

/** The shots thrown so far in the match's current end, oldest first. */
export function endShots(match) {
  const thrown = (p) => RULES.shotsPerPlayer - match.shotsLeft[p];
  const n = match.mode === 'solo' ? thrown(1) : thrown(1) + thrown(2);
  return n > 0 ? match.log.slice(-n) : [];
}

/**
 * A fresh copy of the current end, rebuilt to the instant before its last
 * throw. Returns { match, shot } -- apply `shot` to `match` and the throw
 * happens again, identically -- or null if nothing has been thrown.
 */
export function rewindToLastShot(match) {
  const shots = endShots(match);
  if (!shots.length) return null;
  const m = createMatch({
    mode: match.mode, names: match.names,
    levelIndex: match.levelIndex, levelCount: match.levelCount, starter: shots[0].player,
  });
  for (const s of shots.slice(0, -1)) {
    m.current = s.player;
    m.phase = 'aiming';
    applyShot(m, s);
    settle(m.world);
  }
  m.world.events.length = 0; // history, not something happening now
  const shot = shots[shots.length - 1];
  m.current = shot.player;
  m.phase = 'aiming';
  return { match: m, shot };
}

// --- a match in a link ---------------------------------------------------------

// Version 2 added the campaign length to the header. Version 1 links were all
// made when the campaign had ten levels, and still play.
const VERSION = 2;
const HEAD = 4;
const V1_HEAD = 3, V1_LEVELS = 10;
const MAX_SHOTS = 600;

/**
 * Pack a match's shot log into a URL-safe string. Angles and powers are
 * stored as full 64-bit floats: the replay is only faithful if they are
 * bit-for-bit what was thrown.
 */
export function encodeReplay(match) {
  const log = match.log;
  if (!log.length) return '';
  const buf = new ArrayBuffer(HEAD + log.length * 17);
  const v = new DataView(buf);
  v.setUint8(0, VERSION);
  // The level the match started on: levels advance one per completed end.
  v.setUint8(1, (((match.levelIndex - match.endIndex) % 256) + 256) % 256);
  v.setUint8(2, log[0].player);
  v.setUint8(3, match.levelCount);
  log.forEach((s, i) => {
    const at = HEAD + i * 17;
    v.setUint8(at, s.player);
    v.setFloat64(at + 1, s.angle);
    v.setFloat64(at + 9, s.power);
  });
  let bin = '';
  for (const b of new Uint8Array(buf)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Unpack a replay string. It arrives from a URL, so nothing about it is
 * trusted: anything malformed returns null rather than a half-valid replay.
 * Returns { levelIndex, levelCount, starter, log }.
 */
export function decodeReplay(text) {
  try {
    if (typeof text !== 'string' || text.length > MAX_SHOTS * 24) return null;
    const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const v = new DataView(bytes.buffer);
    const version = bytes.length ? v.getUint8(0) : 0;
    if (version !== 1 && version !== VERSION) return null;
    const head = version === 1 ? V1_HEAD : HEAD;
    if (bytes.length < head + 17 || (bytes.length - head) % 17 !== 0) return null;
    const levelCount = version === 1 ? V1_LEVELS : v.getUint8(3);
    if (levelCount < 1 || levelCount > LEVELS.length) return null;
    const starter = v.getUint8(2);
    if (starter !== 1 && starter !== 2) return null;
    const count = (bytes.length - head) / 17;
    if (count > MAX_SHOTS) return null;
    const log = [];
    for (let i = 0; i < count; i++) {
      const at = head + i * 17;
      const player = v.getUint8(at), angle = v.getFloat64(at + 1), power = v.getFloat64(at + 9);
      if (player !== 1 && player !== 2) return null;
      if (!Number.isFinite(angle) || !Number.isFinite(power) || power < 0 || power > 1) return null;
      log.push({ seq: i, player, angle, power });
    }
    return { levelIndex: v.getUint8(1), levelCount, starter, log };
  } catch {
    return null;
  }
}

// --- judging a throw before it is made --------------------------------------------

/**
 * Throw (angle, power) for `owner` on a copy of the world and report how it
 * ends: the boule's distance to the jack, or Infinity if the boule was lost
 * or the throw cost the end its jack. Lower is better.
 */
export function evaluateShot(world, owner, angle, power) {
  const w = cloneWorld(world);
  const speed = Math.max(0, Math.min(1, power)) * SHOT.maxLaunchSpeed;
  const ball = addBall(w, {
    x: THROW_LINE.x, y: THROW_LINE.y,
    vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, owner,
  });
  settle(w, 4000);
  const jack = findJack(w);
  const b = w.balls.find((x) => x.id === ball.id);
  if (!jack || jack.state !== 'live' || !b || b.state !== 'live') return Infinity;
  return Math.hypot(b.x - jack.x, b.y - jack.y);
}
