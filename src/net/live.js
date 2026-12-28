// ---------------------------------------------------------------------------
// The live link: what your opponent is doing right now.
//
// Shots are the match -- they go through the `shots` table and are never
// allowed to be lost. This is the opposite kind of traffic: where the other
// player is aiming, and the odd reaction. It is sent as Realtime *broadcast*
// (peer to peer through the channel, stored nowhere), it may be dropped or
// arrive late without consequence, and it never enters match.log. If this
// link fails entirely the match plays on exactly as it did before it existed.
//
// Zero imports: the channel is handed in, so this is testable without a
// network and statically importable if ever needed.
// ---------------------------------------------------------------------------

export const REACTIONS = ['👏', '😮', '😂', '😬', '🔥'];

const AIM_EVERY = 110;     // ms between aim updates: about nine a second
const REACT_EVERY = 700;   // ms between reactions, so the button can't be mashed

/** Anything from the network is checked before it is believed. */
export function validAim(p) {
  if (!p || typeof p !== 'object') return null;
  if (p.on === false) return { on: false, angle: 0, power: 0 };
  const angle = Number(p.a), power = Number(p.p);
  if (!Number.isFinite(angle) || !Number.isFinite(power)) return null;
  return { on: true, angle, power: Math.max(0, Math.min(1, power)) };
}

export function createLiveLink(channel, { onAim, onReact, now = () => Date.now() }) {
  let joined = false;
  let lastAimAt = -Infinity, lastOn = false, lastReactAt = -Infinity;

  channel
    .on('broadcast', { event: 'aim' }, ({ payload }) => {
      const a = validAim(payload);
      if (a) onAim(a);
    })
    .on('broadcast', { event: 'react' }, ({ payload }) => {
      const i = payload && payload.i;
      if (Number.isInteger(i) && i >= 0 && i < REACTIONS.length) onReact(i);
    })
    .subscribe((status) => { joined = status === 'SUBSCRIBED'; });

  const send = (event, payload) => {
    if (!joined) return;
    try {
      const sent = channel.send({ type: 'broadcast', event, payload });
      if (sent && typeof sent.catch === 'function') sent.catch(() => {});
    } catch { /* best effort by design */ }
  };

  return {
    /** Call every frame with the local aim; throttled here. */
    sendAim(aim) {
      if (!joined) return;
      const on = !!(aim && aim.active && aim.power > 0);
      const t = now();
      if (!on) {
        // Letting go (or cancelling) is sent once, at once, so the other
        // side never sees a boule left drawn back.
        if (lastOn) { lastOn = false; lastAimAt = t; send('aim', { on: false }); }
        return;
      }
      if (t - lastAimAt < AIM_EVERY) return;
      lastAimAt = t;
      lastOn = true;
      // Rounded: the eye cannot tell, and it keeps the messages small.
      send('aim', { on: true, a: Math.round(aim.angle * 1000) / 1000, p: Math.round(aim.power * 1000) / 1000 });
    },
    /** Returns true if the reaction went out (false if sent too soon after the last). */
    sendReact(i) {
      const t = now();
      if (!Number.isInteger(i) || i < 0 || i >= REACTIONS.length || t - lastReactAt < REACT_EVERY) return false;
      lastReactAt = t;
      send('react', { i });
      return true;
    },
    get joined() { return joined; },
  };
}
