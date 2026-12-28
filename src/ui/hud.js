// DOM HUD. Reads match state, never writes it.

import { RULES } from '../game/config.js';

const $ = (id) => document.getElementById(id);

function renderDots(el, left, cls) {
  // Rebuild only when the count changes, so the CSS transitions aren't
  // restarted on every animation frame.
  if (el.dataset.left === String(left)) return;
  el.dataset.left = String(left);
  el.innerHTML = '';
  for (let i = 0; i < RULES.shotsPerPlayer; i++) {
    const d = document.createElement('div');
    d.className = `dot ${i < left ? 'on ' + cls : ''}`;
    el.appendChild(d);
  }
}

/** Set a score, with a pop when it changes (not on first paint). */
function setScore(el, value) {
  const text = String(value);
  if (el.textContent === text) return;
  const first = el.dataset.set !== '1';
  el.dataset.set = '1';
  el.textContent = text;
  if (first) return;
  el.classList.remove('bump');
  void el.offsetWidth; // restart the animation
  el.classList.add('bump');
}

/**
 * `view` is presentation state layered on the match, all optional:
 *   scores  - what to display instead of the real scores (the end-of-end
 *             reveal counts points up one at a time)
 *   solo    - likewise for the solo points figure
 *   leader  - 1 | 2 | 0, who currently holds the point
 *   label   - overrides the turn label
 */
export function updateHud(match, view = {}) {
  const solo = match.mode === 'solo';
  const scores = view.scores || match.scores;

  $('p1Name').textContent = match.names[1];
  $('p2Name').textContent = match.names[2];
  // `invisible` rather than `hidden`: the panel keeps its space, so the score
  // stays centred in solo instead of sliding to the right-hand edge.
  $('side2').classList.toggle('invisible', solo);

  setScore($('s1'), solo ? (view.solo ?? match.lastEnd?.points ?? 0) : scores[1]);
  setScore($('s2'), scores[2]);
  $('s2').parentElement.querySelector('i').classList.toggle('hidden', solo);
  $('s2').classList.toggle('hidden', solo);

  renderDots($('p1Dots'), match.shotsLeft[1], 'p1');
  if (!solo) renderDots($('p2Dots'), match.shotsLeft[2], 'p2');

  $('side1').classList.toggle('active', match.current === 1);
  $('side2').classList.toggle('active', match.current === 2);

  $('side1').classList.toggle('leading', view.leader === 1);
  $('side2').classList.toggle('leading', view.leader === 2);

  $('turnLabel').textContent = view.label ?? turnText(match, solo);
}

function turnText(match, solo) {
  if (match.phase === 'simulating') return 'Rolling…';
  if (match.phase !== 'aiming') return '';
  if (solo) {
    const thrown = RULES.shotsPerPlayer - match.shotsLeft[1];
    return `Boule ${Math.min(thrown + 1, RULES.shotsPerPlayer)} of ${RULES.shotsPerPlayer}`;
  }
  return `${match.names[match.current]} to throw`;
}

/**
 * The pill at the top of the pitch.
 *   intro - arrive large in the middle of the pitch, then settle into the pill
 *   hot   - jack-red, for match point
 */
export function showBanner(text, { intro = false, hot = false, ms = 2200 } = {}) {
  const b = document.getElementById('banner');
  document.getElementById('bannerText').textContent = text;
  b.classList.remove('hidden', 'intro', 'hot');
  void b.offsetWidth; // restart the animation
  if (intro) b.classList.add('intro');
  if (hot) b.classList.add('hot');
  clearTimeout(showBanner._t);
  showBanner._t = setTimeout(() => b.classList.add('hidden'), ms + (intro ? 700 : 0));
}
