// ---------------------------------------------------------------------------
// The special edition table, "Grand Soleil".
//
// A pinball table is drawn in layers, as a real one is built: a printed
// playfield, lamps under it, the parts standing on it, and glass over the top.
// The playfield never changes, so it is painted once at screen resolution and
// reused; only the lamps and the moving parts are drawn each frame.
//
// Presentation only. Every part is drawn from the same obstacle the physics
// uses, at its true size, and nothing here is ever read by the simulation.
// ---------------------------------------------------------------------------

import { PITCH, SOLO, THROW_LINE } from '../game/config.js';
import { bumpState } from './effects.js';

const W = PITCH.W, H = PITCH.H, TAU = Math.PI * 2;
const SUN = { x: 500, y: 208, r: SOLO.radius };
const SEA = 905;   // the horizon
const FONT = "ui-rounded, 'SF Pro Rounded', 'Avenir Next', 'Nunito', system-ui, sans-serif";

const INK = '#3B1237', CREAM = '#FFF3D6', GOLD = '#FFC647', CORAL = '#FF6B57', ROSE = '#E83F7C';

// --- drawing helpers --------------------------------------------------------

function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
}
function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
function disc(g, x, y, r, fill) { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = fill; g.fill(); }
function stops(grad, list) { for (const [k, c] of list) grad.addColorStop(k, c); return grad; }
function line(g, x1, y1, x2, y2, w, style) {
  g.strokeStyle = style; g.lineWidth = w; g.lineCap = 'round';
  g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
}
/** A repeatable scatter for the printed artwork, so it looks the same each time. */
function seeded(n) { let s = n; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

// Soft light, pre-rendered: shadowBlur every frame is too slow on a phone.
const glows = new Map();
function glow(g, x, y, r, rgb, alpha) {
  if (alpha <= 0.01) return;
  let c = glows.get(rgb);
  if (!c) {
    c = canvasOf(128, 128);
    const k = c.getContext('2d');
    k.fillStyle = stops(k.createRadialGradient(64, 64, 0, 64, 64, 64), [
      [0, `rgba(${rgb},1)`], [0.25, `rgba(${rgb},0.55)`], [0.6, `rgba(${rgb},0.14)`], [1, `rgba(${rgb},0)`]]);
    k.fillRect(0, 0, 128, 128);
    glows.set(rgb, c);
  }
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = Math.min(1, alpha);
  g.drawImage(c, x - r, y - r, r * 2, r * 2);
  g.restore();
}
const WARM = '255,190,90', HOT = '255,120,90', WHITE = '255,244,214', AQUA = '90,230,220';

/** Polished metal across a bar: bright sky, dark horizon, warm bounce. */
function chrome(g, x1, y1, x2, y2) {
  return stops(g.createLinearGradient(x1, y1, x2, y2), [
    [0, '#8D8A97'], [0.18, '#FFFFFF'], [0.42, '#C9CCD8'], [0.52, '#4B4459'], [0.68, '#A98F92'], [0.86, '#FFE9CC'], [1, '#77687A']]);
}
function chromeBar(g, x1, y1, x2, y2, w) {
  const l = Math.hypot(x2 - x1, y2 - y1) || 1;
  const nx = -(y2 - y1) / l * w / 2, ny = (x2 - x1) / l * w / 2;
  const s = nx + ny > 0 ? -1 : 1; // light always on the upper-left side
  line(g, x1, y1, x2, y2, w, chrome(g, x1 + nx * s, y1 + ny * s, x1 - nx * s, y1 - ny * s));
}
function screw(g, x, y, r, a) {
  disc(g, x + 2, y + 3, r, 'rgba(20,4,24,0.5)');
  g.beginPath(); g.arc(x, y, r, 0, TAU);
  g.fillStyle = chrome(g, x - r, y - r, x + r, y + r); g.fill();
  line(g, x - Math.cos(a) * r * 0.6, y - Math.sin(a) * r * 0.6, x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6, r * 0.24, '#3A3044');
}

// --- lamps ------------------------------------------------------------------

// Each lamp is printed on the playfield unlit, then lit from beneath.
const LAMPS = [];
for (let i = 0; i < 6; i++) LAMPS.push({ kind: 'arrow', x: 500, y: 1372 - i * 62, a: 0, rgb: WARM, set: 'aim', n: i });
for (let i = 0; i < 8; i++) {
  // Four a side, up the orbit, stopping short of the sun.
  const a = Math.PI * (i < 4 ? 1.06 + 0.075 * i : 1.94 - 0.075 * (7 - i));
  LAMPS.push({ kind: 'dot', x: 500 + Math.cos(a) * 440, y: 500 + Math.sin(a) * 440, rgb: i % 2 ? WHITE : HOT, set: 'arch', n: i });
}
for (const s of [-1, 1]) {
  for (let i = 0; i < 3; i++) {
    LAMPS.push({ kind: 'arrow', x: 500 + s * 422, y: 1206 - i * 52, a: 0, rgb: AQUA, set: 'lane', n: i });
  }
  for (let i = 0; i < 4; i++) LAMPS.push({ kind: 'dot', x: 500 + s * (118 + i * 42), y: 1168 - i * 52, rgb: i % 2 ? AQUA : WARM, set: 'fan', n: i });
}

function lampPath(g, L, k = 1) {
  g.beginPath();
  if (L.kind === 'dot') { g.arc(L.x, L.y, 13 * k, 0, TAU); return; }
  const w = 23 * k, h = 20 * k;
  g.moveTo(L.x, L.y - h); g.lineTo(L.x + w, L.y + h * 0.5); g.lineTo(L.x + w * 0.42, L.y + h * 0.5);
  g.lineTo(L.x + w * 0.42, L.y + h); g.lineTo(L.x - w * 0.42, L.y + h); g.lineTo(L.x - w * 0.42, L.y + h * 0.5);
  g.lineTo(L.x - w, L.y + h * 0.5); g.closePath();
}

/** How brightly a lamp burns: idle chases, and a flurry while a boule runs. */
function lampLevel(L, t, phase, calm) {
  if (calm) return 0.55;
  const wave = (speed, gap) => Math.pow(0.5 + 0.5 * Math.cos(t * speed - L.n * gap), 3);
  if (phase === 'aiming') return L.set === 'aim' ? 0.2 + 0.8 * wave(5, 1.05) : 0.15 + 0.45 * wave(1.8, 0.8);
  if (phase === 'simulating') return L.set === 'aim' ? 0.12 : 0.15 + 0.85 * wave(9, 1.3);
  return 0.3 + 0.7 * wave(6, Math.PI); // the end is over: alternate flashing
}

// --- the printed playfield --------------------------------------------------

let field = null, fieldPx = 0;

function playfield(px) {
  if (field && Math.abs(fieldPx - px) < 1e-6) return field;
  field = canvasOf(W * px, H * px);
  fieldPx = px;
  const g = field.getContext('2d');
  g.scale(field.width / W, field.height / H);

  paintSky(g);
  paintSea(g);
  paintCoast(g);
  paintSun(g);
  paintLettering(g);
  for (const L of LAMPS) {
    // An unlit insert: smoked plastic in a gold bezel.
    lampPath(g, L, 1.28); g.fillStyle = INK; g.fill();
    lampPath(g, L, 1.16); g.fillStyle = '#E9B765'; g.fill();
    lampPath(g, L); g.fillStyle = `rgba(${L.rgb},1)`; g.fill();
    g.fillStyle = 'rgba(48,14,52,0.66)'; g.fill();
  }
  // Lacquer: one broad soft sheen over the whole print.
  g.fillStyle = stops(g.createLinearGradient(0, 0, W, H), [
    [0, 'rgba(255,255,255,0.10)'], [0.35, 'rgba(255,255,255,0)'], [0.7, 'rgba(20,0,40,0)'], [1, 'rgba(10,0,40,0.28)']]);
  g.fillRect(0, 0, W, H);
  paintCabinet(g);
  return field;
}

function paintSky(g) {
  g.fillStyle = stops(g.createLinearGradient(0, 0, 0, SEA), [
    [0, '#FF9A4D'], [0.28, '#FF6B57'], [0.58, '#E0407C'], [0.82, '#9B2F86'], [1, '#6A2A80']]);
  g.fillRect(0, 0, W, SEA);

  // Sun rays, alternating, fading as they travel.
  g.save();
  g.beginPath(); g.rect(0, 0, W, SEA); g.clip();
  const N = 32;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU, b = a + TAU / N / 2;
    g.beginPath();
    g.moveTo(SUN.x, SUN.y);
    g.lineTo(SUN.x + Math.cos(a) * 1300, SUN.y + Math.sin(a) * 1300);
    g.lineTo(SUN.x + Math.cos(b) * 1300, SUN.y + Math.sin(b) * 1300);
    g.closePath();
    g.fillStyle = stops(g.createRadialGradient(SUN.x, SUN.y, SUN.r, SUN.x, SUN.y, 820), [
      [0, 'rgba(255,222,120,0.75)'], [0.45, 'rgba(255,170,90,0.34)'], [1, 'rgba(255,130,120,0.05)']]);
    g.fill();
  }
  // Long flat clouds with a lit upper edge.
  const clouds = [[-60, 560, 260], [70, 592, 190], [800, 540, 280], [730, 574, 180], [-30, 800, 250], [790, 786, 280], [330, 815, 190], [560, 845, 220]];
  for (const [x, y, w] of clouds) {
    rr(g, x, y, w, 20, 10); g.fillStyle = 'rgba(255,214,170,0.5)'; g.fill();
    rr(g, x + 6, y + 7, w - 12, 15, 7); g.fillStyle = 'rgba(176,44,124,0.5)'; g.fill();
  }
  g.restore();
}

function paintSea(g) {
  g.fillStyle = stops(g.createLinearGradient(0, SEA, 0, H), [
    [0, '#1C8F96'], [0.25, '#0E7481'], [0.65, '#0A5068'], [1, '#0A3350']]);
  g.fillRect(0, SEA, W, H - SEA);

  // Overlapping scallops, each row larger as it comes towards the player.
  g.save();
  g.beginPath(); g.rect(0, SEA, W, H - SEA); g.clip();
  let y = SEA + 14, row = 0;
  while (y < H + 90) {
    const r = 20 + (y - SEA) * 0.065;
    for (let x = (row % 2 ? -r : 0) - r; x < W + r * 2; x += r * 2) {
      for (const [k, al] of [[1, 0.2], [0.68, 0.13], [0.36, 0.1]]) {
        g.beginPath(); g.arc(x, y + r, r * k, Math.PI, 0);
        g.strokeStyle = `rgba(170,255,240,${al})`; g.lineWidth = 1.6 + r * 0.03; g.stroke();
      }
    }
    y += r * 0.62; row++;
  }
  // The sun's path on the water, leading the eye from the throw to the jack.
  const rnd = seeded(77);
  for (let yy = SEA + 8; yy < H; yy += 11 + (yy - SEA) * 0.012) {
    const spread = 70 + (yy - SEA) * 0.2;
    for (let i = 0; i < 3; i++) {
      const w = (24 + rnd() * 70) * (0.7 + (yy - SEA) / 900), x = 500 + (rnd() - 0.5) * spread * 2 - w / 2;
      rr(g, x, yy, w, 5, 2.5);
      g.fillStyle = `rgba(255,${190 + Math.round(rnd() * 40)},110,${0.5 * (1 - (yy - SEA) / 900)})`; g.fill();
    }
  }
  g.restore();
  g.fillStyle = 'rgba(255,226,160,0.85)';
  g.fillRect(0, SEA - 2, W, 3);
}

function paintCoast(g) {
  const hill = (pts, c0, c1) => {
    g.beginPath(); g.moveTo(pts[0][0], SEA);
    for (let i = 0; i < pts.length - 1; i++) {
      const [x, y] = pts[i], [x2, y2] = pts[i + 1];
      g.bezierCurveTo(x + (x2 - x) * 0.45, y, x + (x2 - x) * 0.55, y2, x2, y2);
    }
    g.lineTo(pts[pts.length - 1][0], SEA); g.closePath();
    g.fillStyle = stops(g.createLinearGradient(0, 740, 0, SEA), [[0, c0], [1, c1]]); g.fill();
  };
  hill([[-20, 790], [90, 770], [230, 850], [400, 905]], '#8C3188', '#5A2474');
  hill([[1020, 770], [890, 752], [760, 850], [590, 905]], '#8C3188', '#5A2474');
  hill([[-20, 850], [120, 838], [300, 905]], '#54205F', INK);
  hill([[1020, 830], [900, 826], [690, 905]], '#54205F', INK);

  // A village on the left point: stacked roofs, a bell tower, lit windows.
  const rnd = seeded(5);
  const house = (x, y, w, h) => {
    g.fillStyle = '#F2A07A'; g.fillRect(x, y, w, h);
    g.fillStyle = '#B9486F'; g.fillRect(x + w * 0.58, y, w * 0.42, h);
    g.beginPath(); g.moveTo(x - 3, y + 1); g.lineTo(x + w / 2, y - h * 0.34); g.lineTo(x + w + 3, y + 1); g.closePath();
    g.fillStyle = '#D5432F'; g.fill();
    g.fillStyle = '#FFE58A';
    for (let i = 0; i < 2; i++) if (rnd() > 0.2) g.fillRect(x + w * (0.16 + 0.44 * i), y + h * 0.35, w * 0.17, h * 0.28);
  };
  [[24, 838, 30, 34], [58, 832, 26, 36], [112, 840, 28, 32], [142, 850, 30, 30], [40, 862, 32, 32], [78, 864, 28, 32], [110, 870, 32, 28], [172, 872, 28, 26]].forEach((h) => house(...h));
  g.fillStyle = '#F7B48A'; g.fillRect(88, 790, 20, 76);
  g.fillStyle = '#B9486F'; g.fillRect(100, 790, 8, 76);
  g.beginPath(); g.moveTo(84, 791); g.lineTo(98, 764); g.lineTo(112, 791); g.closePath(); g.fillStyle = '#D5432F'; g.fill();
  disc(g, 97, 806, 5, '#FFE58A');

  // Cypresses on the right point.
  for (const [x, y, h] of [[872, 858, 92], [898, 852, 118], [926, 850, 84], [952, 848, 104], [978, 846, 78], [838, 872, 62]]) {
    g.beginPath(); g.moveTo(x, y - h);
    g.bezierCurveTo(x + h * 0.17, y - h * 0.45, x + h * 0.13, y, x, y);
    g.bezierCurveTo(x - h * 0.13, y, x - h * 0.17, y - h * 0.45, x, y - h);
    g.fillStyle = stops(g.createLinearGradient(x - 12, 0, x + 12, 0), [[0, '#2E8A78'], [0.45, '#1B5560'], [1, '#2B1643']]); g.fill();
  }
  // Two sails on the water.
  for (const [x, y, s] of [[352, 962, 1], [664, 944, 0.72]]) {
    g.save(); g.translate(x, y); g.scale(s, s);
    g.beginPath(); g.moveTo(0, -50); g.quadraticCurveTo(30, -20, 26, 0); g.lineTo(0, 0); g.closePath(); g.fillStyle = CREAM; g.fill();
    g.beginPath(); g.moveTo(-4, -42); g.quadraticCurveTo(-20, -16, -20, 0); g.lineTo(-4, 0); g.closePath(); g.fillStyle = GOLD; g.fill();
    g.beginPath(); g.moveTo(-28, 4); g.lineTo(34, 4); g.quadraticCurveTo(24, 16, 12, 16); g.lineTo(-14, 16); g.quadraticCurveTo(-24, 16, -28, 4); g.fillStyle = '#D5432F'; g.fill();
    g.restore();
  }
}

function paintSun(g) {
  // A corona, then the disc itself: its edge is the edge of the scoring ring.
  g.fillStyle = stops(g.createRadialGradient(SUN.x, SUN.y, SUN.r * 0.9, SUN.x, SUN.y, SUN.r * 1.7), [[0, 'rgba(255,236,160,0.9)'], [1, 'rgba(255,200,90,0)']]);
  g.beginPath(); g.arc(SUN.x, SUN.y, SUN.r * 1.7, 0, TAU); g.fill();
  disc(g, SUN.x, SUN.y, SUN.r + 7, INK);
  g.beginPath(); g.arc(SUN.x, SUN.y, SUN.r, 0, TAU);
  g.fillStyle = stops(g.createRadialGradient(SUN.x, SUN.y - 20, 10, SUN.x, SUN.y, SUN.r), [[0, '#FFFBE6'], [0.45, '#FFEBA6'], [0.85, '#FFD05A'], [1, '#FFB638']]);
  g.fill();
  // Engraved: a ring of fine flames and two measuring circles.
  g.save();
  g.translate(SUN.x, SUN.y);
  for (let i = 0; i < 48; i++) {
    g.rotate(TAU / 48);
    g.beginPath(); g.moveTo(0, -SUN.r + 8); g.lineTo(5, -SUN.r + (i % 2 ? 30 : 46)); g.lineTo(-5, -SUN.r + (i % 2 ? 30 : 46)); g.closePath();
    g.fillStyle = 'rgba(232,96,40,0.55)'; g.fill();
  }
  g.restore();
  for (const r of [SUN.r * 0.66, SUN.r * 0.33]) {
    g.beginPath(); g.arc(SUN.x, SUN.y, r, 0, TAU); g.strokeStyle = 'rgba(232,96,40,0.5)'; g.lineWidth = 3; g.stroke();
  }
}

function paintLettering(g) {
  g.save();
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  const word = (t, x, y, size, a) => {
    g.save(); g.translate(x, y); g.rotate(a);
    g.font = `900 ${size}px ${FONT}`;
    g.strokeStyle = INK; g.lineWidth = size * 0.3; g.strokeText(t, 0, 3);
    g.strokeStyle = '#E9B765'; g.lineWidth = size * 0.14; g.strokeText(t, 0, 0);
    g.fillStyle = stops(g.createLinearGradient(0, -size / 2, 0, size / 2), [[0, '#FFFBE8'], [0.5, '#FFD65E'], [0.52, '#FF8A3D'], [1, ROSE]]);
    g.fillText(t, 0, 0);
    g.restore();
  };
  word('GRAND', 236, 1486, 74, -0.07);
  word('SOLEIL', 768, 1486, 74, 0.07);
  g.restore();

  // The counter's window.
  rr(g, 392, 752, 216, 104, 20); g.fillStyle = INK; g.fill();
  rr(g, 397, 757, 206, 94, 16); g.fillStyle = '#E9B765'; g.fill();
  rr(g, 403, 763, 194, 82, 11); g.fillStyle = '#1B0A1E'; g.fill();
}

function paintCabinet(g) {
  // The corners outside the arch: dark lacquered wood, a gold line, chrome.
  for (const s of [0, 1]) {
    g.save();
    if (s) { g.translate(W, 0); g.scale(-1, 1); }
    g.beginPath(); g.moveTo(0, 500); g.arc(500, 500, 500, Math.PI, Math.PI * 1.5); g.lineTo(0, 0); g.closePath();
    g.fillStyle = stops(g.createLinearGradient(0, 0, 160, 160), [[0, '#5B2436'], [0.5, '#7C3340'], [1, '#431630']]); g.fill();
    g.save(); g.clip();
    const rnd = seeded(11);
    for (let i = 0; i < 46; i++) {
      const y = i * 11;
      g.beginPath(); g.moveTo(0, y + rnd() * 8); g.bezierCurveTo(90, y - 12 + rnd() * 20, 210, y + rnd() * 20, 520, y - 30 + rnd() * 30);
      g.strokeStyle = `rgba(${rnd() > 0.5 ? '255,170,120' : '30,4,20'},${0.05 + rnd() * 0.12})`; g.lineWidth = 1 + rnd() * 3; g.stroke();
    }
    g.restore();
    g.beginPath(); g.arc(500, 500, 524, Math.PI, Math.PI * 1.5); g.strokeStyle = '#E9B765'; g.lineWidth = 4; g.stroke();
    // The chrome sits just outside the line the boule runs along.
    for (const [w, c] of [[18, '#2C1830'], [14, '#A7A4B4'], [8, '#F7F7FF'], [3, '#FFFFFF']]) {
      g.beginPath(); g.arc(500, 500, 508 + (w === 3 ? 2 : 0), Math.PI, Math.PI * 1.5); g.strokeStyle = c; g.lineWidth = w; g.stroke();
    }
    g.restore();
  }
  screw(g, 128, 104, 11, 0.6); screw(g, W - 128, 104, 11, 2.1);
  // Side boards: a thin bright edge.
  for (const x of [0, W]) line(g, x, 500, x, H, 9, '#F3DDB8');
}

// --- each frame -------------------------------------------------------------

const DROP = { x: 9, y: 15 };

export function drawTable(ctx, match, fx, px) {
  const t = fx.time, calm = fx.calm;
  const key = `${match.endIndex}:${match.seq}`;
  if (fx.bounceKey !== key) { fx.bounceKey = key; fx.bounces = 0; }

  ctx.save();
  rr(ctx, 0, 0, W, H, 26); ctx.clip();
  ctx.drawImage(playfield(Math.min(px, 2.4)), 0, 0, W, H);

  // Lamps, warming up in turn as an end begins.
  for (const [i, L] of LAMPS.entries()) {
    const on = Math.max(0, Math.min(1, (fx.intro.t - 0.25 - i * 0.03) / 0.15));
    const k = lampLevel(L, t, match.phase, calm) * on;
    ctx.globalAlpha = k;
    lampPath(ctx, L); ctx.fillStyle = `rgba(${L.rgb},1)`; ctx.fill();
    ctx.globalAlpha = k * 0.8;
    lampPath(ctx, L, 0.5); ctx.fillStyle = '#FFFFFF'; ctx.fill();
    ctx.globalAlpha = 1;
    glow(ctx, L.x, L.y, 58, L.rgb, k * 0.6);
  }
  drawCounter(ctx, fx);

  const parts = match.world.obstacles;
  for (const o of parts) if (o.type === 'moat') drawDrain(ctx, o, t, calm);
  for (const o of parts) drawPartShadow(ctx, o, fx);
  for (const o of parts) {
    if (o.type === 'rail') drawLaneRail(ctx, o);
    else if (o.type === 'target') drawTarget(ctx, o);
    else if (o.type === 'sling') drawSlingshot(ctx, o, fx);
    else if (o.type === 'spinner') drawGate(ctx, o);
    else if (o.type === 'flipper') drawFlipper(ctx, o);
    else if (o.type === 'bumper') drawPopBumper(ctx, o, fx, t, calm);
  }

  // Power on: the table starts dark and comes up with the lamps.
  const dark = calm ? 0 : Math.max(0, 1 - fx.intro.t / 0.9);
  if (dark > 0) { ctx.fillStyle = `rgba(18,4,28,${0.72 * dark})`; ctx.fillRect(0, 0, W, H); }
  ctx.restore();
}

// 5x7 digits, one number per row, high bit on the left.
const DIGITS = [[14, 17, 19, 21, 25, 17, 14], [4, 12, 4, 4, 4, 4, 14], [14, 17, 1, 2, 4, 8, 31], [31, 2, 4, 2, 1, 17, 14], [2, 6, 10, 18, 31, 2, 2],
  [31, 16, 30, 1, 1, 17, 14], [6, 8, 16, 30, 17, 17, 14], [31, 1, 2, 4, 8, 8, 8], [14, 17, 17, 14, 17, 17, 14], [14, 17, 17, 15, 1, 2, 12]];

/** Bounces this throw, on a dot-matrix display. */
function drawCounter(ctx, fx) {
  const text = String(Math.min(99, fx.bounces)).padStart(2, '0');
  const step = 7.6, x0 = 500 - step * 5.5, y0 = 772;
  for (let d = 0; d < 2; d++) for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) {
    const on = (DIGITS[+text[d]][r] >> (4 - c)) & 1;
    disc(ctx, x0 + (d * 6 + c) * step + step / 2, y0 + r * step, 2.9, on ? '#FFB640' : 'rgba(255,150,60,0.13)');
  }
  glow(ctx, 500, 795, 90, WARM, 0.22);
  ctx.fillStyle = '#FFB640';
  ctx.font = `800 13px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('B O U N C E S', 500, 834);
}

function drawPartShadow(ctx, o, fx) {
  ctx.save();
  ctx.translate(DROP.x, DROP.y);
  ctx.fillStyle = ctx.strokeStyle = 'rgba(24,4,34,0.42)';
  if (o.type === 'bumper') { ctx.beginPath(); ctx.arc(o.x, o.y, o.r * 1.03 * bumpState(fx, o).scale, 0, TAU); ctx.fill(); }
  else if (o.type === 'rail') line(ctx, o.x, o.y, o.x2, o.y2, o.thick, 'rgba(24,4,34,0.42)');
  else if (o.type === 'sling') { triangle(ctx, o); ctx.lineWidth = o.thick; ctx.lineJoin = 'round'; ctx.fill(); ctx.stroke(); }
  else if (o.type === 'flipper' || o.type === 'spinner') { const e = ends(o); line(ctx, ...e, o.thick, 'rgba(24,4,34,0.42)'); }
  else if (o.type === 'target' && !o.down) { rr(ctx, o.x, o.y, o.w, o.h, 6); ctx.fill(); }
  ctx.restore();
}

function ends(o) {
  const c = Math.cos(o.angle), s = Math.sin(o.angle);
  if (o.type === 'flipper') return [o.x, o.y, o.x + c * o.length, o.y + s * o.length];
  const h = o.length / 2 - o.thick / 2;
  return [o.x - c * h, o.y - s * h, o.x + c * h, o.y + s * h];
}
function triangle(ctx, o) {
  ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(o.x2, o.y2); ctx.lineTo(o.x3, o.y3); ctx.closePath();
}

/** A post with a rubber ring: what everything on a table is bolted to. */
function post(ctx, x, y, r) {
  disc(ctx, x, y, r, '#FFF8EA');
  disc(ctx, x, y, r * 0.66, '#C9A06A');
  ctx.beginPath(); ctx.arc(x, y, r * 0.5, 0, TAU);
  ctx.fillStyle = chrome(ctx, x - r * 0.5, y - r * 0.5, x + r * 0.5, y + r * 0.5); ctx.fill();
}

function drawLaneRail(ctx, o) {
  line(ctx, o.x, o.y, o.x2, o.y2, o.thick, '#2C1830');
  chromeBar(ctx, o.x, o.y, o.x2, o.y2, o.thick * 0.84);
  post(ctx, o.x, o.y, o.thick / 2); post(ctx, o.x2, o.y2, o.thick / 2);
}

function drawGate(ctx, o) {
  const e = ends(o);
  line(ctx, ...e, o.thick, '#2C1830');
  chromeBar(ctx, ...e, o.thick * 0.8);
  // The plate catches the light twice a turn.
  const glint = Math.pow(Math.abs(Math.cos(o.angle - 0.8)), 12);
  glow(ctx, o.x, o.y, 70, WHITE, 0.75 * glint);
  disc(ctx, o.x, o.y, o.thick * 0.62, '#E9B765');
  disc(ctx, o.x - 2, o.y - 2, o.thick * 0.28, '#FFF8E0');
}

function drawTarget(ctx, o) {
  if (o.down) {
    rr(ctx, o.x, o.y, o.w, o.h, 6); ctx.fillStyle = '#2A0E2C'; ctx.fill();
    rr(ctx, o.x + 5, o.y + o.h * 0.36, o.w - 10, o.h * 0.28, 3); ctx.fillStyle = '#FFD65E'; ctx.fill();
    glow(ctx, o.x + o.w / 2, o.y + o.h / 2, 62, WARM, 0.5);
    return;
  }
  rr(ctx, o.x, o.y, o.w, o.h, 6); ctx.fillStyle = '#7A1E4A'; ctx.fill();
  rr(ctx, o.x, o.y, o.w, o.h * 0.74, 6);
  ctx.fillStyle = stops(ctx.createLinearGradient(0, o.y, 0, o.y + o.h * 0.74), [[0, '#FFFDF2'], [0.5, '#FFE7B0'], [1, '#FFC647']]); ctx.fill();
  // A half sun on each face.
  ctx.save(); ctx.clip();
  const cx = o.x + o.w / 2, cy = o.y + o.h * 0.74;
  disc(ctx, cx, cy, 11, CORAL);
  for (let i = 1; i < 6; i++) { const a = Math.PI + (i / 6) * Math.PI; line(ctx, cx + Math.cos(a) * 14, cy + Math.sin(a) * 14, cx + Math.cos(a) * 24, cy + Math.sin(a) * 24, 3, CORAL); }
  ctx.restore();
}

function drawSlingshot(ctx, o, fx) {
  const { flash } = bumpState(fx, o);
  const cx = (o.x + o.x2 + o.x3) / 3, cy = (o.y + o.y2 + o.y3) / 3;
  // Translucent plastic over a lamp.
  triangle(ctx, o);
  ctx.lineJoin = 'round'; ctx.lineWidth = o.thick; ctx.strokeStyle = '#8E1F55'; ctx.stroke();
  ctx.fillStyle = stops(ctx.createLinearGradient(o.x, o.y, o.x2, o.y2), [[0, '#FF9A6B'], [0.5, '#F4516C'], [1, '#C02A70']]); ctx.fill();
  ctx.save(); ctx.clip();
  ctx.fillStyle = 'rgba(255,236,200,0.28)';
  ctx.beginPath(); ctx.moveTo(o.x - 200, o.y + 30); ctx.lineTo(o.x + 200, o.y - 10); ctx.lineTo(o.x + 200, o.y + 22); ctx.lineTo(o.x - 200, o.y + 62); ctx.fill();
  ctx.restore();
  star(ctx, cx, cy + 4, 17, GOLD);
  glow(ctx, cx, cy, 130, HOT, 0.16 + 0.84 * flash);
  // The rubber: bows out along the face as it fires.
  const mx = (o.x + o.x2) / 2, my = (o.y + o.y2) / 2, l = Math.hypot(mx - o.x3, my - o.y3) || 1;
  const bow = 30 * flash;
  const face = (w, style) => {
    ctx.strokeStyle = style; ctx.lineWidth = w; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(o.x, o.y);
    ctx.quadraticCurveTo(mx + (mx - o.x3) / l * bow, my + (my - o.y3) / l * bow, o.x2, o.y2); ctx.stroke();
  };
  face(o.thick, '#D8BFA4'); face(o.thick * 0.66, '#FFF9EC');
  for (const [x, y] of [[o.x, o.y], [o.x2, o.y2], [o.x3, o.y3]]) post(ctx, x, y, o.thick * 0.62);
}

function star(ctx, x, y, r, fill) {
  ctx.beginPath();
  for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU - Math.PI / 2, k = i % 2 ? r * 0.5 : r; ctx.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k); }
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
}

function drawFlipper(ctx, o) {
  const e = ends(o);
  line(ctx, ...e, o.thick, '#9E1E4E');                       // rubber, in shade
  line(ctx, e[0] - 1, e[1] - 2, e[2] - 1, e[3] - 2, o.thick * 0.9, ROSE);
  line(ctx, e[0], e[1] - 1, e[2], e[3] - 1, o.thick * 0.58, '#E8D6BC'); // the bat
  line(ctx, e[0] - 1, e[1] - 4, e[2] - 1, e[3] - 4, o.thick * 0.36, '#FFFBF0');
  if (Math.abs(o.omega) > 4) glow(ctx, e[2], e[3], 90, WHITE, 0.5);
  disc(ctx, o.x, o.y, o.thick * 0.36, '#E9B765');
  screw(ctx, o.x, o.y, o.thick * 0.25, o.angle);
}

function drawPopBumper(ctx, o, fx, t, calm) {
  const { scale, flash } = bumpState(fx, o);
  const r = o.r;
  // Light thrown on the playfield around it.
  glow(ctx, o.x, o.y, r * 2.5, WARM, 0.3 + 0.7 * flash);
  // Skirt and the ring that slams down.
  disc(ctx, o.x, o.y, r, '#5E1A48');
  ctx.beginPath(); ctx.arc(o.x, o.y, r * 0.95 * scale, 0, TAU);
  ctx.fillStyle = chrome(ctx, o.x - r * 0.8, o.y - r, o.x + r * 0.8, o.y + r); ctx.fill();
  disc(ctx, o.x, o.y, r * 0.84, '#4A1440');
  // The cap: moulded plastic, lit from inside.
  const c = r * 0.79;
  ctx.beginPath(); ctx.arc(o.x, o.y - 3, c, 0, TAU);
  ctx.fillStyle = stops(ctx.createRadialGradient(o.x, o.y, c * 0.1, o.x, o.y, c), flash > 0.25
    ? [[0, '#FFFFFF'], [0.5, '#FFE9A0'], [1, '#FF8A3D']] : [[0, '#FFE9B8'], [0.5, '#FF8E62'], [1, '#DB3566']]);
  ctx.fill();
  const spin = calm ? 0 : t * 0.25;
  ctx.save(); ctx.translate(o.x, o.y - 3); ctx.rotate(spin);
  for (let i = 0; i < 12; i++) {
    ctx.rotate(TAU / 12);
    ctx.beginPath(); ctx.moveTo(0, -c * 0.9); ctx.lineTo(c * 0.1, -c * 0.52); ctx.lineTo(-c * 0.1, -c * 0.52); ctx.closePath();
    ctx.fillStyle = '#FFF3D6'; ctx.fill();
  }
  ctx.restore();
  disc(ctx, o.x, o.y - 3, c * 0.42, '#FFF3D6'); disc(ctx, o.x, o.y - 3, c * 0.32, GOLD);
  // Gloss.
  ctx.beginPath(); ctx.ellipse(o.x - c * 0.3, o.y - c * 0.52, c * 0.42, c * 0.2, -0.55, 0, TAU);
  ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fill();
  glow(ctx, o.x, o.y, r * 1.9, WHITE, flash * 0.9);
}

function drawDrain(ctx, o, t, calm) {
  rr(ctx, o.x - 5, o.y - 5, o.w + 10, o.h + 10, 26);
  ctx.fillStyle = chrome(ctx, o.x, o.y - 5, o.x + o.w * 0.4, o.y + o.h + 5); ctx.fill();
  rr(ctx, o.x, o.y, o.w, o.h, 22);
  ctx.fillStyle = stops(ctx.createLinearGradient(0, o.y, 0, o.y + o.h), [[0, '#05020A'], [0.6, '#180820'], [1, '#3A1238']]); ctx.fill();
  const k = calm ? 0.35 : 0.25 + 0.2 * Math.sin(t * 2.4);
  ctx.save(); ctx.clip(); glow(ctx, o.x + o.w / 2, o.y + o.h, 95, HOT, k); ctx.restore();
}

/** Turn a painted boule into polished metal: it mirrors the table around it. */
export function polishBall(ctx, b) {
  if (b.state !== 'live') return;
  const r = b.r;
  ctx.save();
  ctx.beginPath(); ctx.arc(b.x, b.y, r, 0, TAU); ctx.clip();
  // Sunset above, a dark horizon, sea-light beneath.
  ctx.fillStyle = stops(ctx.createLinearGradient(0, b.y - r, 0, b.y + r), [
    [0, 'rgba(255,246,220,0.5)'], [0.34, 'rgba(255,225,170,0.12)'], [0.5, 'rgba(60,4,40,0.24)'], [0.62, 'rgba(60,4,40,0.06)'], [0.86, 'rgba(120,240,235,0.22)'], [1, 'rgba(120,240,235,0.06)']]);
  ctx.beginPath(); ctx.ellipse(b.x, b.y, r, r, 0, 0, TAU); ctx.fill();
  // The sun, reflected on whichever side of the boule faces it.
  const dx = SUN.x - b.x, dy = SUN.y - b.y, d = Math.hypot(dx, dy) || 1;
  const k = Math.min(1, d / 400) * r * 0.62;
  glow(ctx, b.x + dx / d * k, b.y + dy / d * k, r * 0.5, WHITE, 0.95);
  ctx.restore();
  ctx.beginPath(); ctx.arc(b.x, b.y, r - 0.5, 0, TAU);
  ctx.strokeStyle = 'rgba(44,10,50,0.6)'; ctx.lineWidth = 2; ctx.stroke();
}

/** The glass: two faint diagonal reflections over everything. */
export function drawTableGlass(ctx) {
  ctx.save();
  rr(ctx, 0, 0, W, H, 26); ctx.clip();
  for (const [x, w, a] of [[250, 190, 0.05], [480, 60, 0.035]]) {
    ctx.fillStyle = `rgba(255,255,255,${a})`;
    ctx.beginPath(); ctx.moveTo(x + 560, 0); ctx.lineTo(x + w + 560, 0); ctx.lineTo(x + w - 460, H); ctx.lineTo(x - 460, H); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}
