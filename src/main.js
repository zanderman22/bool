// ---------------------------------------------------------------------------
// Entry point. Wires input -> match -> renderer, and owns the animation loop.
//
// This file is the only place that touches the DOM, wall-clock time and the
// canvas. Everything under src/game is pure and testable without a browser,
// which is what lets the whole simulation run headlessly in tests.
// ---------------------------------------------------------------------------

import { createMatch, applyShot, updateMatch, nextEnd, startEnd } from './game/match.js';
import { RULES } from './game/config.js';
import { createRenderer } from './render/renderer.js';
import { createEffects, pushEvents, updateEffects, updateLead, trackBalls, updateReady, releaseSling, startIntro } from './render/effects.js';
import { burstConfetti } from './render/confetti.js';
import { THEME, ownerColor } from './render/theme.js';
import { findJack } from './game/world.js';
import { createReveal, updateReveal, skipReveal, revealDone, revealedPoints } from './render/reveal.js';
import { createAim } from './input/aim.js';
import { updateHud, showBanner } from './ui/hud.js';
import { showScreen } from './ui/screens.js';
import { levelAt } from './levels/levels.js';
import { getActiveRoomCode } from './net/session.js';
import { createSound } from './audio/sound.js';

const $ = (id) => document.getElementById(id);
const canvas = $('c');

const renderer = createRenderer(canvas);
const fx = createEffects();

// Sound is synthesised (src/audio/sound.js) and, like the effects, only ever
// listens to the match. Browsers will not start audio until the player has
// touched the page, so the first tap or key press unlocks it.
const sound = createSound();
for (const type of ['pointerdown', 'keydown']) {
  window.addEventListener(type, () => sound.unlock(), { capture: true, passive: true });
}
let match = null;

// The end-of-end reveal (src/render/reveal.js), alive from the moment an end
// is scored until the player moves on. Presentation only: match.phase has
// already advanced by the time this exists, so nothing online waits on it.
let reveal = null;
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Set only while an online match (src/net/onlineMatch.js) is live:
// { myPlayer, onLocalShot, onLocalAdvance, onRematch, onMatchOver, cleanup }.
// `myPlayer` is 1 or 2 -- whichever seat this device occupies in the room --
// and gates the local player's own swipes to their own turn; `onLocalShot` is
// how a swipe reaches the network instead of applying straight to `match`.
// `cleanup` tears down this match's Supabase Realtime subscription (called
// whenever a new online match replaces this one, and on quitting outright).
let online = null;

function endOnlineMatch() {
  if (online) { online.cleanup?.(); online = null; }
}

const canShoot = () =>
  !!match && match.phase === 'aiming' && (!online || match.current === online.myPlayer);

const aim = createAim(canvas, renderer, {
  canShoot,
  getWorld: () => match.world,
  onShoot: (shot) => {
    if (!canShoot()) return;
    sound.thrown(shot.power);
    releaseSling(fx, shot.angle, shot.power);
    if (online) {
      online.onLocalShot(shot);
      vibrate(12);
      return;
    }
    applyShot(match, { player: match.current, ...shot });
    vibrate(12);
    updateHud(match);
  },
});

// --- layout ----------------------------------------------------------------

function layout() {
  const hud = $('hud');
  const inset = hud.classList.contains('hidden') ? 0 : hud.offsetHeight;
  // The "Next" pill sits just above the HUD, whatever height that is.
  document.documentElement.style.setProperty('--hud-h', inset + 'px');
  renderer.resize(inset);
}

window.addEventListener('resize', layout);
window.addEventListener('orientationchange', () => setTimeout(layout, 120));
// Only the mapping from pitch to pixels changes on resize. The match itself is
// untouched, so rotating the device mid-throw no longer restarts the round.

// --- loop ------------------------------------------------------------------

let last = performance.now();

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.25);
  last = now;

  if (match) {
    fx.calm = reducedMotion();
    const wasPhase = match.phase;
    updateMatch(match, dt * timeScale(dt));
    if (match.phase !== wasPhase) onPhaseChange(wasPhase);

    if (reveal && !reveal.presented) {
      updateReveal(reveal, dt);
      if (revealDone(reveal)) presentResult();
    }

    aim.tick();
    hearFrame();
    pushEvents(fx, match.world.events, match.world);   // drains the events sound just read
    updateEffects(fx, dt);
    trackBalls(fx, match.world, dt);
    updateReady(fx, match, dt, aim.aim.active || reducedMotion());
    const taken = updateLead(fx, match, dt, !!reveal);
    if (taken) sound.leadTaken(taken);
    renderer.draw(match, aim.aim, fx, reveal);
    updateHud(match, hudView());
  }
}
requestAnimationFrame(frame);

// --- the jack's moment -----------------------------------------------------
//
// When a boule strikes the jack hard, time slows for a beat. This scales the
// wall-clock time fed to updateMatch(), nothing else: the simulation still
// advances in the same fixed steps, so the outcome is identical -- it is only
// watched more slowly. Each online client does this for itself.

const jackBeat = { left: 0, speed: 0 };
const BEAT = 0.42;   // seconds of real time the slow-motion lasts

function timeScale(dt) {
  const jack = match.phase === 'simulating' ? findJack(match.world) : null;
  const speed = jack && jack.state === 'live' ? Math.hypot(jack.vx, jack.vy) : 0;
  // Struck: at rest (or nearly) one frame, moving fast the next.
  if (!fx.calm && jackBeat.left <= 0 && jackBeat.speed < 60 && speed > 420) jackBeat.left = BEAT;
  jackBeat.speed = speed;
  if (jackBeat.left <= 0) return 1;
  jackBeat.left -= dt;
  // Hold at a third speed, then ease back up over the last part of the beat.
  const k = Math.max(0, jackBeat.left) / BEAT;
  return k > 0.35 ? 0.3 : 0.3 + 0.7 * (1 - k / 0.35);
}

/** Everything the match sounds like this frame. */
function hearFrame() {
  const events = match.world.events;
  sound.playEvents(events);
  if (events.some((e) => e.type === 'hit' && e.kind === 'ball' && e.strength > 0.5)) vibrate(8);

  // One note per measurement as the reveal reaches it. A skipped reveal
  // lands them all at once: voice only the last, not a chord of everything.
  if (reveal) {
    const hit = reveal.entries.filter((e) => reveal.t >= e.hit);
    if (hit.length > reveal.heard) {
      const e = hit[hit.length - 1];
      sound.measured(e.scores, hit.filter((x) => x.scores).length - 1);
      reveal.heard = hit.length;
    }
  }
}

function onPhaseChange(from) {
  if (from === 'simulating' && match.phase === 'aiming') aim.cancel();
  if (match.phase === 'endover' || match.phase === 'matchover') startReveal();
  // The DB update does not wait for the reveal -- only the screen does.
  if (match.phase === 'matchover') online?.onMatchOver?.();
}

// --- end-of-end reveal -----------------------------------------------------

function startReveal({ instant = false } = {}) {
  reveal = createReveal(match, { instant: instant || reducedMotion() });
  // Coming back to an end that was already over (reconnect) is silent.
  reveal.silent = instant;
  reveal.heard = instant ? reveal.entries.length : 0;
  if (revealDone(reveal)) presentResult();
}

/** The reveal has finished (or been skipped): show the pill or the winner. */
function presentResult() {
  if (!reveal || reveal.presented) return;
  reveal.presented = true;
  if (match.phase === 'matchover') {
    showMatchOver();
    if (!reveal.silent) {
      sound.matchWon();
      const w = match.scores[1] >= match.scores[2] ? 1 : 2;
      if (!fx.calm) burstConfetti([ownerColor(w), ownerColor(w), '#FFF8EE', THEME.jack]);
    }
  } else showEndOver();
}

// A tap anywhere skips straight to the result.
window.addEventListener('pointerdown', () => {
  if (reveal && !reveal.presented) skipReveal(reveal);
});

/** What the HUD should show this frame, layered over the real match state. */
function hudView() {
  const view = { leader: fx.lead.owner };
  if (!reveal) return view;

  const r = match.lastEnd;
  const shown = revealedPoints(reveal);
  if (match.mode === 'solo') {
    view.solo = shown;
  } else if (r && r.winner) {
    // match.scores already includes this end; count up to it a point at a time.
    view.scores = { ...match.scores, [r.winner]: match.scores[r.winner] - (r.points - shown) };
  }
  if (!reveal.presented) view.label = reveal.entries.length ? 'Measuring…' : '';
  return view;
}

// --- starting an end -------------------------------------------------------

let matchPointTimer = 0;

/** Everything that announces a new end: the pop-in, the name, match point. */
function announceEnd() {
  startIntro(fx);
  jackBeat.left = 0;
  showBanner(levelAt(match.levelIndex).name, { intro: !fx.calm });
  clearTimeout(matchPointTimer);
  if (match.mode === 'solo') return;

  // Match point: whoever takes this end with them on it has won.
  const on = [1, 2].filter((p) => match.scores[p] >= RULES.matchTarget - 1);
  if (!on.length) return;
  const m = match;
  matchPointTimer = setTimeout(() => {
    if (match !== m || match.phase === 'endover' || match.phase === 'matchover') return;
    showBanner(on.length === 2 ? 'Match point · both' : `Match point · ${match.names[on[0]]}`, { hot: true, ms: 2600 });
    sound.matchPoint();
  }, 2300);
}

// --- screens ---------------------------------------------------------------

function startMatch(mode) {
  const n1 = $('name1').value.trim() || 'You';
  const n2 = $('name2').value.trim() || 'Opponent';
  try { localStorage.setItem('bool.name1', n1); localStorage.setItem('bool.name2', n2); } catch { /* private mode */ }

  reveal = null;
  match = createMatch({ mode, names: { 1: n1, 2: n2 } });
  showScreen(null);
  layout();
  announceEnd();
  updateHud(match);
}

function showEndOver() {
  const r = match.lastEnd;
  const solo = match.mode === 'solo';

  if (r.isVoid) {
    $('eoEyebrow').textContent = 'END VOID';
    $('eoTitle').textContent = 'Jack lost';
    $('eoDetail').textContent = 'No points. Replay the end.';
    $('btnNext').textContent = 'Replay end';
  } else if (solo) {
    $('eoEyebrow').textContent = r.cleared ? 'LEVEL CLEARED' : 'PAR MISSED';
    $('eoTitle').textContent = `${r.points} of ${r.par}`;
    $('eoDetail').textContent = r.cleared
      ? 'Enough boules inside the ring.'
      : `You needed ${r.par} inside the ring.`;
    $('btnNext').textContent = r.cleared ? 'Next level' : 'Try again';
  } else if (!r.winner) {
    $('eoEyebrow').textContent = 'END COMPLETE';
    $('eoTitle').textContent = 'No score';
    $('eoDetail').textContent = 'Nothing survived on the pitch.';
    $('btnNext').textContent = 'Next level';
  } else {
    $('eoEyebrow').textContent = 'END COMPLETE';
    $('eoTitle').textContent = `${match.names[r.winner]} +${r.points}`;
    $('eoDetail').textContent = `${match.scores[1]}–${match.scores[2]} · first to ${RULES.matchTarget}`;
    $('btnNext').textContent = 'Next level';
  }
  showScreen('endover');
}

function showMatchOver() {
  const w = match.scores[1] >= match.scores[2] ? 1 : 2;
  // The default name is "You", which takes a different verb.
  $('moTitle').textContent = match.names[w] === 'You' ? 'You win' : `${match.names[w]} wins`;
  $('moDetail').textContent = `${match.scores[1]}–${match.scores[2]}`;
  showScreen('matchover');
}

// --- online match handoff ---------------------------------------------------
//
// src/net/onlineMatch.js owns the Supabase side (submitting/consuming shots,
// rematch, marking a match complete); these two functions are the only
// points where it touches this module's private `match`/`online` state, so
// it never needs main.js's internals beyond what's exported here.

export function enterOnlineMatch(m, { myPlayer, onLocalShot, onLocalAdvance, onRematch, onMatchOver, cleanup }) {
  endOnlineMatch(); // replace any previous online session first (e.g. a rematch's new match)
  match = m;
  reveal = null;
  // A match rebuilt by replay() arrives with every collision of its current
  // end still queued in world.events. They are history, not something
  // happening now -- drop them rather than voice and draw them all at once.
  match.world.events.length = 0;
  online = { myPlayer, onLocalShot, onLocalAdvance, onRematch, onMatchOver, cleanup };
  layout();
  // A freshly-started match always lands in 'aiming'. A *reconstructed* one
  // (reconnect, build-order step 6) can land here already past that -- e.g.
  // a refresh right as an end or the whole match concluded -- and the usual
  // route to these screens (onPhaseChange, below) only fires on a *change*
  // of phase during the frame loop, which never happens for a phase the
  // match already started in. Dispatch explicitly instead of assuming
  // 'aiming'.
  // The measurements are still drawn, but already complete: someone coming
  // back to a finished end should not sit through the reveal again.
  if (match.phase === 'endover') {
    startReveal({ instant: true });
  } else if (match.phase === 'matchover') {
    startReveal({ instant: true });
    online.onMatchOver?.(); // in case the original clients' own DB update never landed
  } else {
    showScreen(null);
    announceEnd();
  }
  updateHud(match);
}

/**
 * Apply a shot -- local or remote -- to the live online match. Returns the
 * spawned ball on success, or null if applyShot() rejected it (e.g. this
 * client hasn't itself advanced past its own "end over" screen yet for a
 * new end) -- onlineMatch.js's drain() uses that to know whether to retry
 * rather than treat the shot as consumed.
 */
export function applyRemoteShot(shot) {
  if (!match) return null;
  const result = applyShot(match, shot);
  if (result) updateHud(match);
  return result;
}

// --- wiring ----------------------------------------------------------------

$('btnSolo').onclick = () => startMatch('solo');
$('btnLocal').onclick = () => startMatch('local');

// Online play lives in its own module, loaded only on demand via a dynamic
// import() -- never a static `import ... from` line -- so tools/bundle.js's
// dependency walker (which only follows static imports from src/main.js)
// never has to deal with net/client.js's bare CDN import. See
// bool-stage-2-supabase-setup.md.
$('btnOnline').onclick = async () => {
  const { openOnlineMenu } = await import('./ui/online.js');
  openOnlineMenu();
};

$('btnNext').onclick = () => {
  // Continuing to the next end needs no network coordination at all: both
  // clients already hold identical match state (same scores, same shot log)
  // purely from determinism, so nextEnd()/startEnd() -- both pure functions
  // of that already-synced state -- land in the same place regardless of
  // which client's player clicks first or when.
  const solo = match.mode === 'solo';
  // A missed par replays the same level rather than advancing.
  if (solo && !match.lastEnd.isVoid && !match.lastEnd.cleared) startEnd(match);
  else nextEnd(match);
  reveal = null;
  showScreen(null);
  layout();
  announceEnd();
  updateHud(match);
  // If the opponent's first shot of this new end arrived while this client
  // was still on its own "end over" screen, it's sitting buffered -- now
  // that this client has caught up, apply it.
  online?.onLocalAdvance?.();
};

$('btnRematch').onclick = () => {
  if (online) { online.onRematch(); return; } // new `matches` row; both clients transition together
  startMatch(match.mode);
};

function quitToSetup() {
  if (online) {
    endOnlineMatch(); // tears down this match's shots channel
    import('./ui/online.js').then((m) => m.leaveOnlineSession()); // leaves the room/rematch listener too
  }
  reveal = null;
  clearTimeout(matchPointTimer);
  showScreen('setup');
}
$('btnQuit2').onclick = quitToSetup;
$('btnQuitGame').onclick = quitToSetup;

$('btnLocal').addEventListener('pointerenter', revealSecondName);
$('name1').addEventListener('focus', revealSecondName);
function revealSecondName() { $('name2Field').classList.remove('hidden'); }

const btnSound = $('btnSound');
btnSound.onclick = () => sound.toggleMuted();
sound.onMuteChange((muted) => {
  btnSound.classList.toggle('muted', muted);
  btnSound.setAttribute('aria-pressed', String(!muted));
  btnSound.setAttribute('aria-label', muted ? 'Sound off' : 'Sound on');
});

function vibrate(ms) { try { navigator.vibrate?.(ms); } catch { /* unsupported */ } }

// --- boot ------------------------------------------------------------------

try {
  $('name1').value = localStorage.getItem('bool.name1') || '';
  $('name2').value = localStorage.getItem('bool.name2') || '';
  if ($('name2').value) $('name2Field').classList.remove('hidden');
} catch { /* private mode */ }

// A "?room=CODE" invite link jumps straight to the join screen instead of
// the usual setup screen; failing that, a room left open last session
// (reconnect, build-order step 6) is resumed instead. Either way, the online
// module (and its CDN dependency) is only pulled in when actually needed --
// getActiveRoomCode() is a plain localStorage read, so a player who never
// touches online play never loads any net/* code at all.
const inviteCode = new URLSearchParams(location.search).get('room');
if (inviteCode) {
  import('./ui/online.js').then((m) => m.openInviteLink(inviteCode));
} else if (getActiveRoomCode()) {
  import('./ui/online.js').then((m) => m.resumeSession());
} else {
  showScreen('setup');
}
layout();

// Exposed for the browser smoke test (tools/browsertest.js) and for poking at
// a live match from the console. Read-only by convention.
window.__bool = {
  get match() { return match; },
  get renderer() { return renderer; },
  get reveal() { return reveal; },
  get sound() { return sound; },
};
