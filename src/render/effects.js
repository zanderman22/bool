// Purely cosmetic impact effects.
//
// These live entirely outside the simulation: they are driven by the events
// the world emits, and dropping every one of them would not change a single
// ball position. That separation is deliberate -- effects can use wall-clock
// time and randomness freely, which the simulation must never do.

import { ownerColor, THEME } from './theme.js';
import { leadState } from '../game/measure.js';
import { PITCH, BALL, THROW_LINE } from '../game/config.js';

export function createEffects() {
  return {
    time: 0,
    rings: [], maxRings: 40,
    // Sparks, dust and droplets: short-lived points with a velocity.
    parts: [], maxParts: 140,
    // Per-boule render state, keyed by ball id: the orientation that makes a
    // boule visibly roll, and a short trail behind a fast one.
    balls: new Map(),
    // Obstacles reacting to being struck: bumpers by position, walls by index.
    bumps: new Map(),
    shivers: new Map(),
    // The boule waiting in the throwing circle: it rolls in from its owner's
    // side at the start of each turn. `key` identifies the turn it belongs to.
    ready: { key: '', owner: 0, t: 1, from: THROW_LINE.x, x: THROW_LINE.x, R: null },
    // The sling's bands snapping back after a release.
    sling: null,
    // Screen-shake, in pitch units, decaying. `calm` (reduced motion) forbids it.
    shake: 0,
    calm: false,
    // Bounces so far this throw, for the counter on a pinball table.
    bounces: 0, bounceKey: '',
    // Start-of-end intro: obstacles pop in one after another. t in seconds.
    intro: { t: 99 },
    // Who holds the point, smoothed for drawing. `owner` is 0 when nobody does.
    lead: { owner: 0, x: 0, y: 0, r: 0, alpha: 0, flash: 0, cooldown: 0, time: 0 },
  };
}

export const bumperKey = (o) => `${o.x},${o.y}`;

function ring(fx, r) { if (fx.rings.length < fx.maxRings) fx.rings.push(r); }

/** Throw `n` particles out from a point. */
function scatter(fx, x, y, n, { speed, life, color, size, drag = 5, streak = 0 }) {
  for (let i = 0; i < n && fx.parts.length < fx.maxParts; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.35 + Math.random() * 0.65);
    fx.parts.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0,
      life: life * (0.6 + Math.random() * 0.4),
      color, size: size * (0.6 + Math.random() * 0.6), drag, streak,
    });
  }
}

/** The wall a boule at (x,y) has just struck, with the direction of the blow. */
function struckWall(world, x, y) {
  let best = null;
  world.obstacles.forEach((o, index) => {
    if (o.type !== 'wall') return;
    const cx = Math.max(o.x, Math.min(x, o.x + o.w));
    const cy = Math.max(o.y, Math.min(y, o.y + o.h));
    const d = Math.hypot(x - cx, y - cy);
    if (d < 60 && (!best || d < best.d)) best = { index, d, nx: d ? (cx - x) / d : 0, ny: d ? (cy - y) / d : 0 };
  });
  return best;
}

/** Kicking parts report the contact and then the kick: count those once. */
const KICKS = new Set(['bumper', 'sling', 'target']);
function countBounces(fx, events) {
  const hits = events.filter((e) => e.type === 'hit');
  hits.forEach((e, i) => { if (!KICKS.has(hits[i + 1]?.kind)) fx.bounces++; });
}

/**
 * Turn this frame's collision events into effects, then drain them. `world`
 * is only read, to find which obstacle an event belongs to.
 */
export function pushEvents(fx, events, world) {
  countBounces(fx, events);
  for (const e of events) {
    if (e.type === 'hit') {
      ring(fx, {
        x: e.x, y: e.y, t: 0,
        life: 0.32 + 0.25 * e.strength,
        r0: 14, r1: 40 + 90 * e.strength,
        color: e.kind === 'bumper' || e.kind === 'sling' ? THEME.bumperGlow : 'rgba(255,255,255,0.75)',
        width: 2 + 3 * e.strength,
      });

      if (e.kind === 'bumper' || e.kind === 'sling') {
        fx.bumps.set(e.key || `${e.x},${e.y}`, { t: 0 });
        scatter(fx, e.x, e.y, 6, { speed: 520, life: 0.35, color: '#FFD9A0', size: 5, streak: 0.03 });
      } else if (e.kind === 'target') {
        scatter(fx, e.x, e.y, 12, { speed: 480, life: 0.45, color: THEME.target, size: 7, drag: 4 });
      } else if (e.kind === 'ball') {
        // A really hard clack is felt through the whole pitch.
        if (e.strength > 0.7) fx.shake = Math.max(fx.shake, 9 * e.strength);
        // Steel on steel throws sparks, more of them the harder the blow.
        if (e.strength > 0.3) {
          scatter(fx, e.x, e.y, 2 + Math.round(9 * e.strength), {
            speed: 300 + 700 * e.strength, life: 0.34, color: '#FFF3C4', size: 4.5, streak: 0.035,
          });
        }
      } else {
        // A board: no sparks, a puff of dust, and the wall itself gives.
        if (e.strength > 0.25) {
          scatter(fx, e.x, e.y, 2 + Math.round(4 * e.strength), {
            speed: 160 + 200 * e.strength, life: 0.4, color: 'rgba(255,248,238,0.8)', size: 6, drag: 7,
          });
        }
        const w = e.kind === 'wall' && world ? struckWall(world, e.x, e.y) : null;
        if (w) fx.shivers.set(w.index, { t: 0, nx: w.nx, ny: w.ny, amp: 3 + 9 * e.strength });
      }
    } else if (e.type === 'sink') {
      // A splash: ripples spreading in the moat, and droplets thrown clear.
      ring(fx, { x: e.x, y: e.y, t: 0, life: 0.7, r0: 8, r1: 70, color: THEME.moatEdge, width: 3 });
      ring(fx, { x: e.x, y: e.y, t: -0.12, life: 0.8, r0: 6, r1: 96, color: 'rgba(190,255,245,0.5)', width: 2 });
      ring(fx, { x: e.x, y: e.y, t: 0, life: 0.55, r0: 4, r1: 46, color: ownerColor(e.owner), width: 2 });
      scatter(fx, e.x, e.y, 14, { speed: 560, life: 0.6, color: 'rgba(205,255,248,0.95)', size: 8, drag: 3.5 });
      scatter(fx, e.x, e.y, 4, { speed: 260, life: 0.5, color: ownerColor(e.owner), size: 6, drag: 4 });
    }
  }
  events.length = 0;
}

export function updateEffects(fx, dt) {
  fx.time += dt;
  for (let i = fx.rings.length - 1; i >= 0; i--) {
    const r = fx.rings[i];
    r.t += dt;
    if (r.t >= r.life) fx.rings.splice(i, 1);
  }
  for (let i = fx.parts.length - 1; i >= 0; i--) {
    const p = fx.parts[i];
    p.t += dt;
    if (p.t >= p.life) { fx.parts.splice(i, 1); continue; }
    const k = Math.exp(-p.drag * dt);
    p.vx *= k; p.vy *= k;
    p.x += p.vx * dt; p.y += p.vy * dt;
  }
  fx.shake *= Math.exp(-9 * dt);
  if (fx.shake < 0.2) fx.shake = 0;
  fx.intro.t += dt;
  if (fx.sling) { fx.sling.t += dt; if (fx.sling.t > 0.4) fx.sling = null; }
  for (const [key, b] of fx.bumps) { b.t += dt; if (b.t > 0.7) fx.bumps.delete(key); }
  for (const [key, s] of fx.shivers) { s.t += dt; if (s.t > 0.45) fx.shivers.delete(key); }
}

/** Where the pitch is drawn relative to rest while it shakes. */
export function shakeOffset(fx) {
  if (!fx.shake || fx.calm) return null;
  return { x: Math.sin(fx.time * 97) * fx.shake, y: Math.cos(fx.time * 83) * fx.shake };
}

/** A new end begins: replay the pop-in. */
export function startIntro(fx) { fx.intro.t = fx.calm ? 99 : 0; }

/**
 * Scale of the nth thing on the pitch during the intro: each pops in a beat
 * after the one before, overshooting slightly. 1 once the intro is over.
 */
export function introScale(fx, n) {
  const k = (fx.intro.t - 0.08 - n * 0.045) / 0.38;
  if (k >= 1) return 1;
  if (k <= 0) return 0;
  const c = 1.9;
  return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2);
}

/** Progress (0..1) of the light that sweeps the pitch as an end begins, or null. */
export function introSweep(fx) {
  const k = fx.intro.t / 0.9;
  return k >= 0 && k < 1 ? k : null;
}

/** How far a struck bumper is squashed (scale) and lit (0..1) right now. */
export function bumpState(fx, o) {
  const b = fx.bumps.get(bumperKey(o));
  if (!b) return { scale: 1, flash: 0 };
  return { scale: 1 - 0.2 * Math.exp(-9 * b.t) * Math.sin(32 * b.t), flash: Math.exp(-6 * b.t) };
}

/** A struck wall's current displacement: pushed along the blow, then ringing back. */
export function shiverOffset(fx, index) {
  const s = fx.shivers.get(index);
  if (!s) return null;
  const d = s.amp * Math.exp(-11 * s.t) * Math.cos(46 * s.t);
  return { x: s.nx * d, y: s.ny * d };
}

// ---------------------------------------------------------------------------
// Rolling
//
// A boule is drawn as a sphere with grooves, and a sphere only looks like it
// is rolling if the grooves turn as it moves. Each ball carries a 3x3
// orientation here, turned every frame by exactly the distance it travelled.
// This is render state: it starts at a random orientation and is never read
// by the simulation.
// ---------------------------------------------------------------------------

function randomOrientation() {
  let R = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  R = rotate(R, 1, 0, Math.random() * Math.PI * 2);
  R = rotate(R, 0, 1, Math.random() * Math.PI * 2);
  return R;
}

/** Turn orientation R by `angle` about the in-plane axis (ax, ay, 0). */
function rotate(R, ax, ay, angle) {
  const c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
  // Rodrigues' rotation about a unit axis with no z component.
  const M = [
    t * ax * ax + c, t * ax * ay, s * ay,
    t * ax * ay, t * ay * ay + c, -s * ax,
    -s * ay, s * ax, c,
  ];
  const out = new Array(9);
  for (let r = 0; r < 3; r++) {
    for (let k = 0; k < 3; k++) {
      out[r * 3 + k] = M[r * 3] * R[k] + M[r * 3 + 1] * R[3 + k] + M[r * 3 + 2] * R[6 + k];
    }
  }
  return out;
}

const TRAIL_LIFE = 0.16;

export function trackBalls(fx, world, dt) {
  const seen = new Set();
  for (const b of world.balls) {
    if (b.state === 'dead') continue;
    seen.add(b.id);
    let st = fx.balls.get(b.id);
    if (!st) {
      st = { x: b.x, y: b.y, R: randomOrientation(), trail: [] };
      fx.balls.set(b.id, st);
    }
    const dx = b.x - st.x, dy = b.y - st.y;
    const dist = Math.hypot(dx, dy);
    // Rolling without slipping: turn by distance / radius, about the axis
    // lying across the direction of travel. A jump (reconnect) is not a roll.
    if (dist > 0.01 && dist < 300) st.R = rotate(st.R, -dy / dist, dx / dist, dist / b.r);
    st.x = b.x; st.y = b.y;

    for (const p of st.trail) p.t += dt;
    while (st.trail.length && st.trail[0].t > TRAIL_LIFE) st.trail.shift();
    const speed = Math.hypot(b.vx, b.vy);
    if (b.state === 'live' && speed > 650) st.trail.push({ x: b.x, y: b.y, t: 0, k: Math.min(1, (speed - 650) / 900) });
  }
  for (const id of fx.balls.keys()) if (!seen.has(id)) fx.balls.delete(id);
}

export const TRAIL = { life: TRAIL_LIFE };

// ---------------------------------------------------------------------------
// The throw
//
// The boule in the throwing circle is a prop: the real ball does not exist
// until applyShot() creates it at THROW_LINE. So it is free to roll in at the
// start of a turn and to be drawn back like a sling while aiming, without the
// simulation (or the aim preview, which starts at THROW_LINE) knowing.
// ---------------------------------------------------------------------------

const ROLL_IN = 0.5;      // seconds for the next boule to arrive
const MAX_PULL = 72;      // how far back the boule draws at full power, in pitch units

/** Where the drawn-back boule sits relative to the throwing circle. */
export function pullOffset(angle, power) {
  const d = MAX_PULL * Math.pow(Math.max(0, Math.min(1, power)), 0.8);
  return { x: -Math.cos(angle) * d, y: -Math.sin(angle) * d };
}

/**
 * Advance the waiting boule. A new turn rolls a fresh one in along the throw
 * line from its owner's side of the pitch -- player one from the left, player
 * two from the right, matching the HUD. `hurry` finishes the roll at once
 * (the player has already started aiming, or prefers reduced motion).
 */
export function updateReady(fx, match, dt, hurry = false) {
  const rd = fx.ready;
  if (match.phase !== 'aiming') return;

  const key = `${match.levelIndex}:${match.endIndex}:${match.seq}:${match.current}`;
  if (key !== rd.key) {
    rd.key = key;
    rd.owner = match.current;
    rd.from = match.current === 2 ? PITCH.W + BALL.r * 1.5 : -BALL.r * 1.5;
    rd.x = rd.from;
    rd.t = 0;
    rd.R = randomOrientation();
  }
  if (rd.t >= 1) return;

  rd.t = hurry ? 1 : Math.min(1, rd.t + dt / ROLL_IN);
  const k = 1 - Math.pow(1 - rd.t, 3);
  const x = rd.from + (THROW_LINE.x - rd.from) * k;
  const dx = x - rd.x;
  if (dx !== 0) rd.R = rotate(rd.R, 0, Math.sign(dx), Math.abs(dx) / BALL.r);
  rd.x = x;
}

/** The boule has just been thrown: let the bands snap back from where it was. */
export function releaseSling(fx, angle, power) {
  const o = pullOffset(angle, power);
  fx.sling = { t: 0, x: o.x, y: o.y };
}

/** The recoiling bands' apex, relative to the throwing circle, or null. */
export function slingRecoil(fx) {
  if (!fx.sling) return null;
  const k = Math.exp(-16 * fx.sling.t) * Math.cos(38 * fx.sling.t);
  return { x: fx.sling.x * k, y: fx.sling.y * k, alpha: Math.max(0, 1 - fx.sling.t / 0.4) };
}

/**
 * Track who holds the point. The ring eases toward the leading boule rather
 * than snapping, and flashes when the lead changes hands. Returns the owner
 * who has just taken the lead on this frame (for sound/haptics), else 0.
 */
export function updateLead(fx, match, dt, quiet = false) {
  const L = fx.lead;
  L.time += dt;
  L.flash = Math.max(0, L.flash - dt * 2.2);
  L.cooldown = Math.max(0, L.cooldown - dt);

  const now = match.mode === 'solo' ? null : leadState(match.world);
  const k = 1 - Math.exp(-dt * 12);
  let taken = 0;

  if (!now) {
    L.alpha += (0 - L.alpha) * k;
    if (L.alpha < 0.02) L.owner = 0;
    return taken;
  }

  if (now.owner !== L.owner) {
    const fresh = L.owner === 0;
    L.owner = now.owner;
    if (fresh) L.r = now.dist;           // first boule of the end: no sweep-in from zero
    // Only a change of hands flashes. The first boule of an end takes the
    // point by default, from the far end of the pitch -- not an event.
    if (!quiet && !fresh && L.cooldown === 0) {
      L.flash = 1;
      L.cooldown = 0.35;                  // boules passing mid-roll must not strobe
      taken = now.owner;
      if (fx.rings.length < fx.maxRings) {
        fx.rings.push({ x: now.x, y: now.y, t: 0, life: 0.6, r0: 20, r1: now.dist + 60, color: ownerColor(now.owner), width: 6 });
      }
    }
  }
  L.x = now.x; L.y = now.y;
  L.r += (now.dist - L.r) * k;
  L.alpha += ((quiet ? 0.3 : 1) - L.alpha) * k;
  return taken;
}

export function drawEffects(ctx, fx, toScreen, scale) {
  for (const r of fx.rings) {
    if (r.t < 0) continue; // a delayed ripple
    const k = r.t / r.life;
    const rad = (r.r0 + (r.r1 - r.r0) * easeOut(k)) * scale;
    const p = toScreen(r.x, r.y);
    ctx.save();
    ctx.globalAlpha = 1 - k;
    ctx.strokeStyle = r.color;
    ctx.lineWidth = r.width * scale;
    ctx.beginPath();
    ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.lineCap = 'round';
  for (const q of fx.parts) {
    const k = q.t / q.life;
    const p = toScreen(q.x, q.y);
    ctx.globalAlpha = 1 - k * k;
    if (q.streak) {
      // A spark: a short streak along its direction of travel.
      ctx.strokeStyle = q.color;
      ctx.lineWidth = q.size * (1 - 0.6 * k) * scale;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - q.vx * q.streak * scale, p.y - q.vy * q.streak * scale);
      ctx.stroke();
    } else {
      ctx.fillStyle = q.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, q.size * (1 - 0.5 * k) * scale, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

const easeOut = (t) => 1 - Math.pow(1 - t, 3);
