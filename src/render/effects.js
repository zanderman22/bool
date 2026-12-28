// Purely cosmetic impact effects.
//
// These live entirely outside the simulation: they are driven by the events
// the world emits, and dropping every one of them would not change a single
// ball position. That separation is deliberate -- effects can use wall-clock
// time and randomness freely, which the simulation must never do.

import { ownerColor, THEME } from './theme.js';
import { leadState } from '../game/measure.js';

export function createEffects() {
  return {
    rings: [], maxRings: 40,
    // Who holds the point, smoothed for drawing. `owner` is 0 when nobody does.
    lead: { owner: 0, x: 0, y: 0, r: 0, alpha: 0, flash: 0, cooldown: 0, time: 0 },
  };
}

export function pushEvents(fx, events) {
  for (const e of events) {
    if (fx.rings.length >= fx.maxRings) break;
    if (e.type === 'hit') {
      fx.rings.push({
        x: e.x, y: e.y, t: 0,
        life: 0.32 + 0.25 * e.strength,
        r0: 14, r1: 40 + 90 * e.strength,
        color: e.kind === 'bumper' ? THEME.bumperGlow : 'rgba(255,255,255,0.75)',
        width: 2 + 3 * e.strength,
      });
    } else if (e.type === 'sink') {
      fx.rings.push({
        x: e.x, y: e.y, t: 0, life: 0.7,
        r0: 8, r1: 70,
        color: THEME.moatEdge, width: 3,
      });
      fx.rings.push({
        x: e.x, y: e.y, t: 0, life: 0.55,
        r0: 4, r1: 46,
        color: ownerColor(e.owner), width: 2,
      });
    }
  }
  events.length = 0;
}

export function updateEffects(fx, dt) {
  for (let i = fx.rings.length - 1; i >= 0; i--) {
    const r = fx.rings[i];
    r.t += dt;
    if (r.t >= r.life) fx.rings.splice(i, 1);
  }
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
    if (!quiet && L.cooldown === 0) {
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
}

const easeOut = (t) => 1 - Math.pow(1 - t, 3);
