// ---------------------------------------------------------------------------
// Canvas renderer.
//
// Owns the mapping between pitch units and screen pixels, and nothing else --
// it never mutates game state. Resizing or rotating the device only changes
// this mapping; the match keeps running untouched, which is the fix for the
// original's habit of rebuilding the level (and so silently restarting the
// round) on every resize event.
// ---------------------------------------------------------------------------

import { PITCH, BALL, THROW_LINE, SOLO } from '../game/config.js';
import { THEME, ownerColor } from './theme.js';
import { drawEffects, bumpState, shiverOffset, TRAIL, pullOffset, slingRecoil, shakeOffset, introScale, introSweep } from './effects.js';
import { drawReveal } from './reveal.js';
import { drawTable, drawTableGlass, polishBall } from './table.js';

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { scale: 1, ox: 0, oy: 0, cssW: 0, cssH: 0, dpr: 1, bottomInset: 0 };

  function resize(bottomInset = 0) {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const cssW = window.innerWidth;
    const cssH = window.innerHeight;

    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';

    // Fit the whole pitch into the space above the HUD, preserving aspect.
    const availH = Math.max(120, cssH - bottomInset);
    const scale = Math.min(cssW / PITCH.W, availH / PITCH.H);

    Object.assign(view, {
      dpr, cssW, cssH, bottomInset, scale,
      ox: (cssW - PITCH.W * scale) / 2,
      oy: (availH - PITCH.H * scale) / 2,
    });
  }

  const toScreen = (x, y) => ({ x: view.ox + x * view.scale, y: view.oy + y * view.scale });
  const toPitch = (sx, sy) => ({ x: (sx - view.ox) / view.scale, y: (sy - view.oy) / view.scale });

  function draw(match, aim, fx, reveal) {
    const { dpr, scale } = view;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, view.cssW, view.cssH);

    // Letterbox backdrop.
    ctx.fillStyle = THEME.voidBg;
    ctx.fillRect(0, 0, view.cssW, view.cssH);

    ctx.save();
    ctx.translate(view.ox, view.oy);
    ctx.scale(scale, scale);
    const shake = shakeOffset(fx);
    if (shake) ctx.translate(shake.x, shake.y);

    const table = match.level.art;
    if (table) drawTable(ctx, match, fx, scale * dpr);
    else drawPitch(ctx, introSweep(fx));
    if (match.mode === 'solo') drawSoloRing(ctx, match);
    drawThrowLine(ctx);
    // Shadows first, so everything that stands on the pitch sits above them.
    const obstacles = match.world.obstacles;
    if (!table) {
      obstacles.forEach((o, i) => drawObstacleShadow(ctx, o, i, fx));
      obstacles.forEach((o, i) => drawObstacle(ctx, o, i, fx));
    }
    drawLeadRing(ctx, fx.lead);
    if (aim && aim.active) drawAim(ctx, aim);
    // While aiming, the waiting boule is drawn back against the sling.
    const pulled = match.phase === 'aiming' && aim && aim.active && aim.power > 0;
    const pull = pulled ? pullOffset(aim.angle, aim.power) : null;
    drawSling(ctx, pull, pulled ? aim.power : 0, slingRecoil(fx));
    if (match.phase === 'aiming') drawReadyBoule(ctx, fx.ready, pull, pulled ? aim.power : 0, fx.time);
    for (const b of match.world.balls) drawTrail(ctx, b, fx);
    for (const b of match.world.balls) drawBallShadow(ctx, b);
    for (const b of match.world.balls) drawBall(ctx, b, fx);
    if (table) {
      for (const b of match.world.balls) polishBall(ctx, b);
      drawTableGlass(ctx);
    }
    drawReveal(ctx, reveal);

    ctx.restore();

    // Effects are positioned in screen space, so carry the shake across.
    const sx = shake ? shake.x * scale : 0, sy = shake ? shake.y * scale : 0;
    drawEffects(ctx, fx, (x, y) => { const p = toScreen(x, y); return { x: p.x + sx, y: p.y + sy }; }, scale);
  }

  return { resize, draw, toScreen, toPitch, view };
}

// ---------------------------------------------------------------------------

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

// A small tile of noise, built once, laid over the pitch so the surface has
// some grain instead of being a flat gradient.
let grain = null;
function grainPattern(ctx) {
  if (grain) return grain;
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const g = c.getContext('2d');
  const img = g.createImageData(96, 96);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() < 0.5 ? 0 : 255;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = Math.random() * 26;
  }
  g.putImageData(img, 0, 0);
  grain = ctx.createPattern(c, 'repeat');
  return grain;
}

function drawPitch(ctx, sweep) {
  const g = ctx.createLinearGradient(0, 0, 0, PITCH.H);
  g.addColorStop(0, THEME.pitchTop);
  g.addColorStop(1, THEME.pitchBottom);
  ctx.fillStyle = g;
  roundRect(ctx, 0, 0, PITCH.W, PITCH.H, 26);
  ctx.fill();

  ctx.save();
  ctx.clip();
  // Grain, drawn at a fixed size in pitch units.
  ctx.save();
  ctx.scale(2.5, 2.5);
  ctx.fillStyle = grainPattern(ctx);
  ctx.fillRect(0, 0, PITCH.W / 2.5, PITCH.H / 2.5);
  ctx.restore();
  // Vignette: the corners fall away from the light.
  const v = ctx.createRadialGradient(PITCH.W / 2, PITCH.H * 0.45, PITCH.H * 0.3, PITCH.W / 2, PITCH.H * 0.5, PITCH.H * 0.78);
  v.addColorStop(0, 'rgba(6,46,42,0)');
  v.addColorStop(1, 'rgba(6,46,42,0.26)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, PITCH.W, PITCH.H);
  // A band of light crossing the pitch as an end begins.
  if (sweep !== null && sweep !== undefined) {
    const at = -400 + (PITCH.W + PITCH.H + 800) * sweep;
    const band = ctx.createLinearGradient(at - 260, 0, at + 260, 0);
    band.addColorStop(0, 'rgba(255,255,255,0)');
    band.addColorStop(0.5, `rgba(255,255,255,${0.22 * Math.sin(Math.PI * sweep)})`);
    band.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.save();
    ctx.transform(1, 0, -1, 1, 0, 0); // shear the band onto a diagonal
    ctx.fillStyle = band;
    ctx.fillRect(at - 260, 0, 520, PITCH.H);
    ctx.restore();
  }
  ctx.restore();

  roundRect(ctx, 0, 0, PITCH.W, PITCH.H, 26);

  ctx.strokeStyle = THEME.pitchEdge;
  ctx.lineWidth = 3;
  ctx.stroke();
}

function drawThrowLine(ctx) {
  ctx.save();
  ctx.strokeStyle = THEME.throwLine;
  ctx.lineWidth = 3;
  ctx.setLineDash([14, 14]);
  ctx.beginPath();
  ctx.moveTo(30, THROW_LINE.y);
  ctx.lineTo(PITCH.W - 30, THROW_LINE.y);
  ctx.stroke();
  ctx.setLineDash([]);

  // The throwing circle.
  ctx.beginPath();
  ctx.arc(THROW_LINE.x, THROW_LINE.y, BALL.r + 16, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawSoloRing(ctx, match) {
  const jack = match.world.balls.find((b) => b.owner === 0);
  if (!jack || jack.state !== 'live') return;
  ctx.save();
  ctx.strokeStyle = THEME.soloRing;
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 12]);
  ctx.beginPath();
  ctx.arc(jack.x, jack.y, SOLO.radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/**
 * Who holds the point: a soft ring around the jack that passes through the
 * centre of the leading boule, in its owner's colour. Anything that comes to
 * rest inside the ring takes the point -- the whole tension of the game, made
 * visible on the pitch instead of left to the eye.
 */
function drawLeadRing(ctx, L) {
  if (!L || !L.owner || L.alpha < 0.02 || L.r < 1) return;
  const color = ownerColor(L.owner);
  ctx.save();
  // Never spill past the pitch when the leader is a long way out.
  roundRect(ctx, 0, 0, PITCH.W, PITCH.H, 26);
  ctx.clip();

  const g = ctx.createRadialGradient(L.x, L.y, L.r * 0.35, L.x, L.y, L.r);
  g.addColorStop(0, rgba(color, 0));
  g.addColorStop(1, rgba(color, 0.16 + 0.2 * L.flash));
  ctx.globalAlpha = L.alpha;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(L.x, L.y, L.r, 0, Math.PI * 2);
  ctx.fill();

  ctx.shadowColor = color;
  ctx.shadowBlur = 14 + 30 * L.flash;
  ctx.strokeStyle = rgba(mixHex(color, '#ffffff', 0.25 + 0.5 * L.flash), 0.85);
  ctx.lineWidth = 5 + 9 * L.flash;
  ctx.beginPath();
  ctx.arc(L.x, L.y, L.r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/**
 * The boule waiting to be thrown, in the current player's colour.
 *
 * Without this the throwing circle sits empty and there is no indication of
 * whose turn it is on the pitch itself — you have to read the HUD. It rolls in
 * from its owner's side at the start of the turn (`ready`, see effects.js) and
 * draws back against the sling while aiming (`pull`).
 */
function drawReadyBoule(ctx, ready, pull, power, time) {
  if (!ready.owner) return;
  const color = ownerColor(ready.owner);
  let x = ready.x + (pull ? pull.x : 0);
  let y = THROW_LINE.y + (pull ? pull.y : 0);
  // Near full draw the boule trembles against the bands.
  if (power > 0.85) {
    const shake = (power - 0.85) / 0.15 * 1.6;
    x += Math.sin(time * 71) * shake;
    y += Math.cos(time * 83) * shake;
  }

  ctx.save();
  // Rolling in, it emerges from the edge of the pitch rather than the screen.
  roundRect(ctx, 0, 0, PITCH.W, PITCH.H, 26);
  ctx.clip();
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = 22;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, BALL.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  drawGroundShadow(ctx, x, y, BALL.r, 1);
  drawSphere(ctx, x, y, BALL.r, color, ready.R || READY_ORIENTATION, true);
  ctx.restore();
}

/**
 * The sling: two bands from the rim of the throwing circle to the drawn-back
 * boule, thinning as they stretch. After a release, `recoil` gives the point
 * the empty bands are snapping back through.
 */
function drawSling(ctx, pull, power, recoil) {
  const apex = pull || recoil;
  if (!apex) return;
  const len = Math.hypot(apex.x, apex.y);
  if (len < 0.5) return;
  const ux = apex.x / len, uy = apex.y / len;
  const R = BALL.r + 16;
  // Anchors on the circle's rim, either side of the line of the throw.
  const ax = THROW_LINE.x - uy * R, ay = THROW_LINE.y + ux * R;
  const bx = THROW_LINE.x + uy * R, by = THROW_LINE.y - ux * R;
  // The bands wrap round the back of the boule.
  const back = pull ? BALL.r * 0.7 : 0;
  const px = THROW_LINE.x + apex.x + ux * back, py = THROW_LINE.y + apex.y + uy * back;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = pull ? 1 : recoil.alpha;
  ctx.strokeStyle = 'rgba(6,46,42,0.25)';
  ctx.lineWidth = 9 - 3 * power;
  ctx.beginPath(); ctx.moveTo(ax + 3, ay + 5); ctx.lineTo(px + 3, py + 5); ctx.lineTo(bx + 3, by + 5); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,248,238,0.9)';
  ctx.lineWidth = 6.5 - 2.5 * power;
  ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(px, py); ctx.lineTo(bx, by); ctx.stroke();
  ctx.fillStyle = 'rgba(255,248,238,0.95)';
  for (const [x, y] of [[ax, ay], [bx, by]]) { ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}

// The light comes from the upper left; shadows fall to the lower right.
const SHADOW = { dx: 7, dy: 11, color: 'rgba(6,46,42,0.26)' };
const READY_ORIENTATION = [0.8, 0.36, 0.48, -0.6, 0.48, 0.64, 0, -0.8, 0.6];

/** Scale the context about an obstacle's centre for the start-of-end pop-in. */
function popIn(ctx, o, s) {
  const box = o.w !== undefined, bar = o.x2 !== undefined;
  const cx = box ? o.x + o.w / 2 : bar ? (o.x + o.x2) / 2 : o.x;
  const cy = box ? o.y + o.h / 2 : bar ? (o.y + o.y2) / 2 : o.y;
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.translate(-cx, -cy);
}

function drawObstacleShadow(ctx, o, index, fx) {
  if (o.type === 'moat' || o.down) return; // a hole, or lying flat: casts nothing
  const pop = introScale(fx, index);
  if (pop <= 0) return;
  ctx.save();
  ctx.fillStyle = SHADOW.color;
  ctx.translate(SHADOW.dx, SHADOW.dy);
  if (pop !== 1) popIn(ctx, o, pop);
  switch (o.type) {
    case 'wall': {
      const off = shiverOffset(fx, index);
      if (off) ctx.translate(off.x, off.y);
      roundRect(ctx, o.x, o.y, o.w, o.h, o.cr || 6);
      ctx.fill();
      break;
    }
    case 'bumper': {
      ctx.beginPath();
      ctx.arc(o.x, o.y, o.r * bumpState(fx, o).scale, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'spinner': {
      ctx.translate(o.x, o.y);
      ctx.rotate(o.angle);
      roundRect(ctx, -o.length / 2, -o.thick / 2, o.length, o.thick, o.thick / 2);
      ctx.fill();
      break;
    }
    case 'rail': bar(ctx, o.x, o.y, o.x2, o.y2, o.thick, SHADOW.color); break;
    case 'sling': slingPath(ctx, o); ctx.fill(); break;
    case 'flipper': flipperPath(ctx, o); ctx.fill(); break;
    case 'target': roundRect(ctx, o.x, o.y, o.w, o.h, o.cr); ctx.fill(); break;
  }
  ctx.restore();
}

function drawObstacle(ctx, o, index, fx) {
  const pop = introScale(fx, index);
  if (pop <= 0) return;
  ctx.save();
  if (pop !== 1) popIn(ctx, o, pop);
  switch (o.type) {
    case 'wall': {
      // A struck wall gives along the blow and rings back.
      const off = shiverOffset(fx, index);
      if (off) ctx.translate(off.x, off.y);
      ctx.fillStyle = THEME.wall;
      roundRect(ctx, o.x, o.y, o.w, o.h, o.cr || 6);
      ctx.fill();
      ctx.shadowColor = THEME.wallEdge;
      ctx.shadowBlur = 18;
      ctx.fill();
      ctx.shadowBlur = 0;
      drawWallStripes(ctx, o);
      // A lit top edge, so the wall reads as standing proud of the pitch.
      ctx.save();
      roundRect(ctx, o.x, o.y, o.w, o.h, o.cr || 6);
      ctx.clip();
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(o.x, o.y + o.h);
      ctx.lineTo(o.x, o.y);
      ctx.lineTo(o.x + o.w, o.y);
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'moat': {
      drawMoat(ctx, o, fx.time);
      break;
    }
    case 'bumper': {
      // Struck: squashes, springs back past its size, and lights up.
      const { scale, flash } = bumpState(fx, o);
      const r = o.r * scale;
      ctx.shadowColor = THEME.bumperGlow;
      ctx.shadowBlur = 28 + 40 * flash;
      ctx.fillStyle = THEME.bumper;
      ctx.beginPath();
      ctx.arc(o.x, o.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      // Domed: lit from the upper left like the boules.
      const g = ctx.createRadialGradient(o.x - r * 0.35, o.y - r * 0.4, r * 0.1, o.x, o.y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.9)');
      g.addColorStop(0.7, 'rgba(255,247,234,0)');
      g.addColorStop(1, 'rgba(120,80,30,0.22)');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.fillStyle = flash > 0.02
        ? `rgba(${Math.round(120 + 135 * flash)},${Math.round(170 - 10 * flash)},${Math.round(255 - 175 * flash)},${0.35 + 0.55 * flash})`
        : 'rgba(120,170,255,0.35)';
      ctx.beginPath();
      ctx.arc(o.x, o.y, r * 0.55, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'spinner': {
      ctx.translate(o.x, o.y);
      ctx.rotate(o.angle);
      ctx.fillStyle = THEME.spinner;
      roundRect(ctx, -o.length / 2, -o.thick / 2, o.length, o.thick, o.thick / 2);
      ctx.fill();
      // Hub, so the pivot reads clearly.
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.arc(0, 0, o.thick * 0.9, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'rail': {
      bar(ctx, o.x, o.y, o.x2, o.y2, o.thick, THEME.railEdge);
      bar(ctx, o.x - 1, o.y - 2, o.x2 - 1, o.y2 - 2, o.thick * 0.72, THEME.rail);
      break;
    }
    case 'sling': {
      const { flash } = bumpState(fx, o);
      slingPath(ctx, o);
      ctx.fillStyle = THEME.sling;
      ctx.fill();
      // The kicking face: a rubber band that bows out and lights when struck.
      const mx = (o.x + o.x2) / 2, my = (o.y + o.y2) / 2;
      const ox = mx - o.x3, oy = my - o.y3, l = Math.hypot(ox, oy) || 1;
      const bow = 26 * flash;
      ctx.strokeStyle = THEME.slingBand;
      ctx.shadowColor = THEME.bumperGlow;
      ctx.shadowBlur = 16 + 44 * flash;
      ctx.lineWidth = o.thick;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(o.x, o.y);
      ctx.quadraticCurveTo(mx + (ox / l) * bow, my + (oy / l) * bow, o.x2, o.y2);
      ctx.stroke();
      break;
    }
    case 'flipper': {
      flipperPath(ctx, o);
      ctx.fillStyle = THEME.flipper;
      ctx.fill();
      ctx.strokeStyle = THEME.flipperBand;
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.fillStyle = THEME.flipperBand;
      ctx.beginPath();
      ctx.arc(o.x, o.y, o.thick * 0.24, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'target': {
      roundRect(ctx, o.x, o.y, o.w, o.h, o.cr);
      if (o.down) {
        // Flush with the pitch: just the slot it dropped into.
        ctx.fillStyle = 'rgba(6,46,42,0.16)';
        ctx.fill();
        break;
      }
      ctx.fillStyle = THEME.targetDark;
      ctx.fill();
      roundRect(ctx, o.x, o.y, o.w, o.h * 0.72, o.cr);
      ctx.fillStyle = THEME.target;
      ctx.fill();
      break;
    }
  }
  ctx.restore();
}

/** A round-ended bar between two points. */
function bar(ctx, x1, y1, x2, y2, width, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

/** A slingshot's outline, rounded to match what a boule actually touches. */
function slingPath(ctx, o) {
  const p = [[o.x, o.y], [o.x2, o.y2], [o.x3, o.y3]];
  const r = o.thick / 2;
  const turn = Math.sign((p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[1][1] - p[0][1]) * (p[2][0] - p[0][0]));
  ctx.beginPath();
  for (let i = 0; i < 3; i++) {
    const a = p[(i + 2) % 3], b = p[i], c = p[(i + 1) % 3];
    const inA = Math.atan2(b[1] - a[1], b[0] - a[0]) - (Math.PI / 2) * turn;
    const outA = Math.atan2(c[1] - b[1], c[0] - b[0]) - (Math.PI / 2) * turn;
    ctx.arc(b[0], b[1], r, inA, outA, turn < 0);
  }
  ctx.closePath();
}

function flipperPath(ctx, o) {
  const c = Math.cos(o.angle), s = Math.sin(o.angle), r = o.thick / 2;
  ctx.beginPath();
  ctx.arc(o.x, o.y, r, o.angle + Math.PI / 2, o.angle - Math.PI / 2);
  ctx.arc(o.x + c * o.length, o.y + s * o.length, r, o.angle - Math.PI / 2, o.angle + Math.PI / 2);
  ctx.closePath();
}

/**
 * A moat: sunk below the pitch (a shadow under its upper-left lip) with slow
 * light moving across the water. `time` is render time, not simulation time.
 */
function drawMoat(ctx, o, time) {
  ctx.fillStyle = THEME.moat;
  roundRect(ctx, o.x, o.y, o.w, o.h, 22);
  ctx.fill();

  ctx.save();
  ctx.clip();
  // Depth: the lip nearest the light throws shade onto the water.
  const lip = ctx.createLinearGradient(o.x, o.y, o.x + 40, o.y + 60);
  lip.addColorStop(0, 'rgba(0,0,0,0.38)');
  lip.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = lip;
  ctx.fillRect(o.x, o.y, o.w, o.h);

  // Shimmer: a few soft wavering bands drifting down the moat.
  ctx.lineCap = 'round';
  ctx.lineWidth = 5;
  const bands = Math.max(2, Math.round(o.h / 90));
  const spacing = o.h / bands;
  for (let i = 0; i < bands + 1; i++) {
    const phase = (time * 9 + i * spacing) % (o.h + spacing) - spacing / 2;
    const y = o.y + phase;
    const edge = Math.min(1, Math.min(phase + spacing / 2, o.h + spacing / 2 - phase) / 40);
    ctx.strokeStyle = `rgba(160,255,244,${0.13 * Math.max(0, edge)})`;
    ctx.beginPath();
    for (let x = o.x + 14; x <= o.x + o.w - 14; x += 14) {
      const wy = y + Math.sin(x * 0.045 + time * 1.3 + i * 1.7) * 6;
      if (x === o.x + 14) ctx.moveTo(x, wy); else ctx.lineTo(x, wy);
    }
    ctx.stroke();
  }
  ctx.restore();

  roundRect(ctx, o.x, o.y, o.w, o.h, 22);
  ctx.strokeStyle = THEME.moatEdge;
  ctx.lineWidth = 3;
  ctx.stroke();
}

/**
 * Diagonal candy stripes over a wall, clipped to its rounded rect. Purely a
 * surface treatment layered on top of the solid fill above -- the collision
 * geometry (o.x/o.y/o.w/o.h) is untouched.
 */
function drawWallStripes(ctx, o) {
  ctx.save();
  roundRect(ctx, o.x, o.y, o.w, o.h, o.cr || 6);
  ctx.clip();

  ctx.strokeStyle = THEME.wallStripe;
  ctx.lineWidth = Math.max(6, Math.min(o.w, o.h) * 0.22);
  const step = ctx.lineWidth * 2;
  const span = o.w + o.h; // long enough to cover the rect at 45 degrees
  ctx.beginPath();
  for (let d = -span; d < span; d += step) {
    ctx.moveTo(o.x + d, o.y);
    ctx.lineTo(o.x + d + o.h, o.y + o.h);
  }
  ctx.stroke();
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Boules
// ---------------------------------------------------------------------------

const sinkScale = (b) => (b.state === 'sinking' ? 1 - b.sink * 0.65 : 1);
const sinkAlpha = (b) => (b.state === 'sinking' ? 1 - b.sink : 1);

/** A soft contact shadow, offset away from the light. */
function drawGroundShadow(ctx, x, y, r, alpha) {
  const sx = x + SHADOW.dx * (r / BALL.r), sy = y + SHADOW.dy * (r / BALL.r);
  const g = ctx.createRadialGradient(sx, sy, r * 0.35, sx, sy, r * 1.22);
  g.addColorStop(0, `rgba(6,46,42,${0.42 * alpha})`);
  g.addColorStop(1, 'rgba(6,46,42,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(sx, sy, r * 1.22, 0, Math.PI * 2);
  ctx.fill();
}

function drawBallShadow(ctx, b) {
  if (b.state === 'dead') return;
  drawGroundShadow(ctx, b.x, b.y, b.r * sinkScale(b), sinkAlpha(b));
}

/** A fading streak behind a boule that is really moving. */
function drawTrail(ctx, b, fx) {
  const st = fx.balls.get(b.id);
  if (!st || st.trail.length < 2 || b.state !== 'live') return;
  const color = hex(ownerColor(b.owner));
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 1; i < st.trail.length; i++) {
    const p = st.trail[i], q = st.trail[i - 1];
    const age = 1 - p.t / TRAIL.life;
    ctx.strokeStyle = rgba(color, 0.32 * age * p.k);
    ctx.lineWidth = b.r * 1.5 * age;
    ctx.beginPath();
    ctx.moveTo(q.x, q.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBall(ctx, b, fx) {
  if (b.state === 'dead') return;
  const color = ownerColor(b.owner);
  const radius = b.r * sinkScale(b);
  const st = fx.balls.get(b.id);

  ctx.save();
  ctx.globalAlpha = sinkAlpha(b);
  if (b.owner === 0) {
    // The jack: small, bright, and unmistakable -- with a slow pulse, so the
    // eye keeps coming back to the thing the whole end is about.
    const pulse = 0.5 + 0.5 * Math.sin(fx.time * 2.6);
    ctx.shadowColor = color;
    ctx.shadowBlur = 20 + 22 * pulse;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(b.x, b.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  // Boules carry grooves that turn as they roll; the jack is a plain ball.
  drawSphere(ctx, b.x, b.y, radius, color, st ? st.R : READY_ORIENTATION, b.owner !== 0);
  ctx.restore();
}

// Grooves, as on a real boule: a pair of parallel rings around one axis and a
// single ring around another. Each is [axis index in the body frame, height].
const GROOVES = [[0, 0.4], [0, -0.4], [1, 0]];

/**
 * A lit sphere at (x,y). `R` is its 3x3 orientation; the grooves are fixed to
 * the body and projected through it, which is what makes the boule visibly
 * roll rather than slide.
 */
function drawSphere(ctx, x, y, r, color, R, grooved) {
  // Body, with a light source up and to the left.
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.15, x, y, r);
  g.addColorStop(0, mix(color, '#ffffff', 0.5));
  g.addColorStop(0.6, color);
  g.addColorStop(1, mix(color, '#000000', 0.42));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();

  if (grooved) {
    ctx.save();
    ctx.clip();
    ctx.lineCap = 'round';
    ctx.lineWidth = r * 0.1;
    ctx.strokeStyle = rgba(mixHex(color, '#000000', 0.55), 0.6);
    for (const [axis, h] of GROOVES) drawGroove(ctx, x, y, r, R, axis, h);
    ctx.restore();

    // Re-shade the limb so the grooves sink into the sphere instead of
    // sitting flat on top of it.
    const shade = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.2, x, y, r);
    shade.addColorStop(0, 'rgba(255,255,255,0)');
    shade.addColorStop(0.75, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Specular highlight: a soft bloom and a small hard glint. These stay put
  // while the grooves turn underneath, as a highlight does on a real sphere.
  const hx = x - r * 0.36, hy = y - r * 0.42;
  const bloom = ctx.createRadialGradient(hx, hy, 0, hx, hy, r * 0.55);
  bloom.addColorStop(0, 'rgba(255,255,255,0.75)');
  bloom.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = bloom;
  ctx.beginPath();
  ctx.arc(hx, hy, r * 0.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.beginPath();
  ctx.ellipse(hx, hy, r * 0.17, r * 0.1, -Math.PI / 4, 0, Math.PI * 2);
  ctx.fill();

  // A thin bright rim keeps the boule crisp against the pitch.
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = r < 24 ? 2.5 : 1.8;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
}

/** One groove: a ring around body axis `axis` at height `h`, front half only. */
function drawGroove(ctx, x, y, r, R, axis, h) {
  // The body axes in world space are the columns of R.
  const col = (i) => [R[i], R[3 + i], R[6 + i]];
  const n = col(axis), u = col((axis + 1) % 3), v = col((axis + 2) % 3);
  const k = Math.sqrt(1 - h * h);
  const STEPS = 28;
  let drawing = false;
  ctx.beginPath();
  for (let i = 0; i <= STEPS; i++) {
    const a = (i / STEPS) * Math.PI * 2;
    const c = Math.cos(a) * k, s = Math.sin(a) * k;
    const px = n[0] * h + u[0] * c + v[0] * s;
    const py = n[1] * h + u[1] * c + v[1] * s;
    const pz = n[2] * h + u[2] * c + v[2] * s;
    if (pz <= 0) { drawing = false; continue; } // behind the boule
    if (drawing) ctx.lineTo(x + px * r, y + py * r);
    else { ctx.moveTo(x + px * r, y + py * r); drawing = true; }
  }
  ctx.stroke();
}

function drawAim(ctx, aim) {
  // Predicted path, fading out along its length.
  if (aim.path && aim.path.length > 1) {
    for (let i = 0; i < aim.path.length; i += 3) {
      const p = aim.path[i];
      const k = 1 - i / aim.path.length;
      ctx.save();
      ctx.globalAlpha = 0.16 + 0.5 * k;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5 + 5 * k, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  ctx.save();
  // Power arc around the throwing circle.
  const r = BALL.r + 30;
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(255,255,255,0.15)';
  ctx.beginPath();
  ctx.arc(THROW_LINE.x, THROW_LINE.y, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = powerColor(aim.power);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(THROW_LINE.x, THROW_LINE.y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * aim.power);
  ctx.stroke();
  ctx.restore();
}

const powerColor = (p) => (p < 0.55 ? '#7ef7a5' : p < 0.85 ? '#ffd54a' : THEME.jack);

/** Blend two hex colours. Only used for shading, never in simulation. */
function mix(a, b, t) {
  const c = mixHex(a, b, t);
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}
function mixHex(a, b, t) {
  const pa = hex(a), pb = hex(b);
  return pa.map((v, i) => Math.round(v + (pb[i] - v) * t));
}
function rgba(c, alpha) {
  const v = typeof c === 'string' ? hex(c) : c;
  return `rgba(${v[0]},${v[1]},${v[2]},${alpha})`;
}
function hex(h) {
  const s = h.replace('#', '');
  const n = s.length === 3 ? s.split('').map((c) => c + c).join('') : s;
  return [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16));
}
