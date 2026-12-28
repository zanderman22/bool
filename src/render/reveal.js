// ---------------------------------------------------------------------------
// The end-of-end reveal: hold on the pitch, measure nearest-first, pop each
// scoring boule, then hand over to the "Next" pill.
//
// Presentation only. By the time a reveal exists the end has already been
// scored and match.phase has already moved on, so online sync, replay() and
// reconnect never see it. It runs on wall-clock time, which the simulation
// must never do.
// ---------------------------------------------------------------------------

import { revealEntries } from '../game/measure.js';
import { ownerColor } from './theme.js';

const HOLD = 0.55;   // the beat after the last boule stops
const STEP = 0.5;    // between one measurement and the next
const GROW = 0.32;   // how long a tape takes to reach its boule
const TAIL = 0.6;    // after the last measurement, before the pill

export function createReveal(match, { instant = false } = {}) {
  const { jack, entries } = revealEntries(match.world, match.lastEnd, match.mode);
  entries.forEach((e, i) => { e.start = HOLD + i * STEP; e.hit = e.start + GROW; });
  const duration = entries.length ? entries[entries.length - 1].hit + TAIL : HOLD;
  return { jack, entries, duration, t: instant ? duration + 10 : 0, presented: false };
}

export function updateReveal(rv, dt) { rv.t += dt; }
export function skipReveal(rv) { rv.t = Math.max(rv.t, rv.duration + 10); }
export const revealDone = (rv) => rv.t >= rv.duration;

/** How many points have been shown so far -- drives the HUD score tick. */
export const revealedPoints = (rv) => rv.entries.filter((e) => e.scores && rv.t >= e.hit).length;

// ---------------------------------------------------------------------------

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const backOut = (t) => { const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };

/** Drawn in pitch units, inside the renderer's pitch transform. */
export function drawReveal(ctx, rv) {
  if (!rv || !rv.jack) return;
  const { jack } = rv;

  for (const e of rv.entries) {
    if (rv.t < e.start) continue;
    const p = easeOut(clamp01((rv.t - e.start) / GROW));
    const since = rv.t - e.hit;
    const color = ownerColor(e.owner);

    // The tape: from the jack's edge to the boule's edge.
    const ux = (e.x - jack.x) / (e.dist || 1), uy = (e.y - jack.y) / (e.dist || 1);
    const x0 = jack.x + ux * jack.r, y0 = jack.y + uy * jack.r;
    const reach = Math.max(0, e.dist - jack.r - e.r) * p;
    const x1 = x0 + ux * reach, y1 = y0 + uy * reach;
    // A boule that does not score fades back once it has stopped the count.
    const settle = e.scores ? 1 : 1 - 0.55 * clamp01(since / 0.4);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.95 * settle;
    ctx.strokeStyle = 'rgba(6,46,42,0.35)';
    ctx.lineWidth = 11;
    line(ctx, x0, y0, x1, y1);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    line(ctx, x0, y0, x1, y1);
    // Tape graduations.
    ctx.lineCap = 'butt';
    ctx.strokeStyle = color;
    ctx.lineWidth = 6;
    ctx.setLineDash([3, 17]);
    line(ctx, x0, y0, x1, y1);
    ctx.setLineDash([]);
    ctx.restore();

    if (since < 0) continue;

    // Arrival: a halo that expands off the boule once.
    const k = clamp01(since / 0.5);
    if (k < 1) {
      ctx.save();
      ctx.globalAlpha = (1 - k) * (e.scores ? 0.9 : 0.45);
      ctx.strokeStyle = e.scores ? '#ffffff' : 'rgba(255,255,255,0.7)';
      ctx.lineWidth = e.scores ? 7 : 4;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r + 6 + (e.scores ? 46 : 22) * easeOut(k), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

  }

  // Badges go on last, so a later tape never crosses an earlier "+1".
  for (const e of rv.entries) {
    const since = rv.t - e.hit;
    if (since < 0) continue;
    const color = ownerColor(e.owner);
    // A scoring boule gets a "+1" that pops and stays.
    if (e.scores) {
      const s = backOut(clamp01(since / 0.28));
      const above = e.y - e.r - 40 > 34;
      const by = above ? e.y - e.r - 40 : e.y + e.r + 40;
      ctx.save();
      ctx.translate(e.x, by);
      ctx.scale(s, s);
      ctx.shadowColor = 'rgba(6,46,42,0.35)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 4;
      ctx.fillStyle = '#FFF8EE';
      pill(ctx, -44, -27, 88, 54);
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = color;
      ctx.font = '900 38px ui-rounded, "SF Pro Rounded", "Arial Rounded MT Bold", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('+1', 0, 2);
      ctx.restore();
    }
  }
}

function line(ctx, x0, y0, x1, y1) {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

function pill(ctx, x, y, w, h) {
  const r = h / 2;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
