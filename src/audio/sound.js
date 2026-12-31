// ---------------------------------------------------------------------------
// Sound.
//
// Everything is synthesised with WebAudio at the moment it is needed: there
// are no audio files to load, which keeps the "no build step, no assets"
// rule. The character is steel boules on gravel -- short bright clacks, dull
// boards, struck metal for bumpers and the scoring notes -- rather than arcade
// bleeps. Everything is a one-shot tied to something that just happened;
// there are no continuous beds (a rolling-gravel loop and a pull-back tension
// tone were tried and dropped, Dec 2026).
//
// Like the visual effects, this lives entirely outside the simulation. It is
// driven by the events the world already emits and by what is on screen, and
// removing it would not move a single boule. It may use the clock and
// Math.random() freely; src/game never does.
//
// Zero imports, so main.js can import it statically without disturbing
// tools/bundle.js.
// ---------------------------------------------------------------------------

const STORE_KEY = 'bool.muted';
const LEVEL = 1.3;   // master gain, ahead of the compressor

// A pentatonic set, so any run of bumper notes sits together.
const BUMPER_NOTES = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
const SCORE_NOTES = [659.25, 783.99, 987.77, 1174.66];

export function createSound() {
  let ctx = null;        // created on the first user gesture, as browsers require
  let master = null;
  let noise = null;      // 2 s of white noise, shared by every burst
  let muted = false;
  try { muted = localStorage.getItem(STORE_KEY) === '1'; } catch { /* private mode */ }

  const listeners = new Set();
  const ready = () => !!ctx && ctx.state === 'running' && !muted;

  // --- setup ---------------------------------------------------------------

  function unlock() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 5;
      comp.attack.value = 0.002;
      comp.release.value = 0.18;
      master = ctx.createGain();
      master.gain.value = muted ? 0 : LEVEL;
      master.connect(comp).connect(ctx.destination);

      noise = makeNoise(ctx);
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  // A tab left in the background should not keep an audio clock running.
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend().catch(() => {});
    else ctx.resume().catch(() => {});
  });

  // --- building blocks -----------------------------------------------------

  /**
   * Fast linear attack, then a natural exponential die-away. `decay` is the
   * time to fall about 30 dB -- how long the sound is really heard for.
   */
  function envelope(param, gain, t, attack, decay) {
    param.setValueAtTime(0, t);
    param.linearRampToValueAtTime(gain, t + attack);
    param.setTargetAtTime(0, t + attack, decay / 3.5);
  }

  /** A decaying sine partial. `glide` slides the pitch to that frequency. */
  function partial(freq, gain, decay, { at = 0, glide = 0, type = 'sine', attack = 0.002 } = {}) {
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (glide) o.frequency.exponentialRampToValueAtTime(glide, t + decay);
    const g = ctx.createGain();
    envelope(g.gain, gain, t, attack, decay);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + attack + decay * 2);
  }

  /** A filtered burst of noise. */
  function burst(type, freq, q, gain, decay, { at = 0, attack = 0.001 } = {}) {
    const t = ctx.currentTime + at;
    const s = ctx.createBufferSource();
    s.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    envelope(g.gain, gain, t, attack, decay);
    s.connect(f).connect(g).connect(master);
    s.start(t, Math.random() * 1.2);
    s.stop(t + attack + decay * 2);
  }

  /** Struck metal: inharmonic partials in the ratios of a small bell. */
  function bell(freq, gain, length = 1, at = 0) {
    partial(freq, gain, 0.9 * length, { at });
    partial(freq * 2.76, gain * 0.45, 0.5 * length, { at });
    partial(freq * 5.4, gain * 0.22, 0.28 * length, { at });
    partial(freq * 8.93, gain * 0.1, 0.14 * length, { at });
    burst('highpass', 3000, 0.7, gain * 0.5, 0.018, { at });
  }

  // --- voices --------------------------------------------------------------

  /** Steel on steel: a hard click and a very short, bright ring. */
  function clack(strength) {
    const g = 0.16 + 0.8 * Math.pow(strength, 0.8);
    const f = 2750 * (0.94 + Math.random() * 0.12);
    burst('highpass', 2400, 0.7, g * 0.9, 0.014);
    partial(f, g * 0.55, 0.085);
    partial(f * 1.43, g * 0.4, 0.06);
    partial(f * 1.97, g * 0.28, 0.045);
    partial(f * 2.74, g * 0.16, 0.03);
    // Body: a heavy shot has some weight under the click.
    if (strength > 0.35) partial(240, g * 0.35, 0.06, { glide: 130 });
  }

  /** A boule into a board: dull, wooden, no ring. */
  function knock(strength, bright = 1) {
    const g = 0.2 + 0.9 * Math.pow(strength, 0.8);
    partial(165 * bright, g * 0.9, 0.1, { glide: 85 * bright });
    burst('bandpass', 750 * bright, 1.1, g * 0.8, 0.05);
    burst('highpass', 3200, 0.7, g * 0.18, 0.01);
  }

  /** A boule lost to a moat. */
  function plop() {
    partial(430, 0.7, 0.22, { glide: 70 });
    burst('lowpass', 650, 0.8, 1.1, 0.26, { attack: 0.01 });
    partial(620, 0.16, 0.06, { at: 0.11, glide: 980 });
  }

  // --- what the game calls -------------------------------------------------

  /**
   * Voice this frame's collision events. Reads the array, never clears it --
   * the effects layer still needs it. Only the loudest few are voiced, so a
   * pile-up (or a backlog) is a clatter rather than a wall of noise.
   */
  function playEvents(events) {
    if (!ready() || !events.length) return;
    const hits = events.filter((e) => e.type === 'hit')
      .sort((a, b) => b.strength - a.strength).slice(0, 3);
    for (const e of hits) {
      if (e.kind === 'ball') clack(e.strength);
      else if (e.kind === 'bumper') {
        // Each bumper keeps its own note, picked from where it sits.
        const i = Math.abs(Math.round(e.x * 7 + e.y * 13)) % BUMPER_NOTES.length;
        bell(BUMPER_NOTES[i], 0.34, 0.8);
      } else if (e.kind === 'sling') {
        knock(0.7, 1.9);
        bell(BUMPER_NOTES[0] * 2, 0.16, 0.35);
      } else if (e.kind === 'target') {
        // Dropping flat: a clunk, then a small bright bell.
        knock(0.9, 0.8);
        bell(BUMPER_NOTES[BUMPER_NOTES.length - 1], 0.3, 0.7, 0.04);
      } else knock(e.strength, e.kind === 'spinner' ? 1.5 : 1);
    }
    if (events.some((e) => e.type === 'sink')) plop();
  }

  /** The release: a boule landing in grit and starting to run. */
  function thrown(power) {
    if (!ready()) return;
    partial(120, 0.3 + 0.4 * power, 0.12, { glide: 55 });
    burst('bandpass', 1300, 0.7, 0.4 + 0.9 * power, 0.16, { attack: 0.004 });
  }

  /** The point changes hands. */
  function leadTaken(owner) {
    if (!ready()) return;
    bell(owner === 1 ? 1318.5 : 1174.66, 0.2, 0.45);
  }

  /** A measurement lands in the reveal: the nth scoring boule, or the stopper. */
  function measured(scores, n) {
    if (!ready()) return;
    if (scores) bell(SCORE_NOTES[Math.min(n, SCORE_NOTES.length - 1)], 0.32, 0.9);
    else knock(0.25, 0.8);
  }

  function matchWon() {
    if (!ready()) return;
    [659.25, 783.99, 987.77, 1318.5].forEach((f, i) => bell(f, 0.2, 1.3, i * 0.13));
  }

  /** Somebody can win the match with this end. */
  function matchPoint() {
    if (!ready()) return;
    bell(987.77, 0.2, 0.7);
    bell(1318.5, 0.22, 1.0, 0.16);
  }

  function setMuted(m) {
    muted = !!m;
    try { localStorage.setItem(STORE_KEY, muted ? '1' : '0'); } catch { /* private mode */ }
    if (master) master.gain.setTargetAtTime(muted ? 0 : LEVEL, ctx.currentTime, 0.02);
    for (const fn of listeners) fn(muted);
  }

  return {
    unlock, playEvents, thrown, leadTaken, measured, matchWon, matchPoint,
    setMuted,
    toggleMuted: () => setMuted(!muted),
    get muted() { return muted; },
    onMuteChange: (fn) => { listeners.add(fn); fn(muted); },
  };
}

// ---------------------------------------------------------------------------

function makeNoise(ctx) {
  const n = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

