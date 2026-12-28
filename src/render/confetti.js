// Confetti for a match win.
//
// Drawn on its own canvas above everything, including the match-over card,
// because the pitch canvas sits behind that card's blurred backdrop. It owns
// a short-lived animation loop of its own and removes itself when done.

export function burstConfetti(colors, { count = 150, seconds = 4.2 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'confetti';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = window.innerWidth, H = window.innerHeight;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  const ctx = canvas.getContext('2d');

  const bits = [];
  for (let i = 0; i < count; i++) {
    bits.push({
      x: Math.random() * W,
      y: -20 - Math.random() * H * 0.6,
      vx: (Math.random() - 0.5) * 120,
      vy: 140 + Math.random() * 260,
      w: 6 + Math.random() * 7,
      h: 9 + Math.random() * 9,
      spin: Math.random() * Math.PI * 2,
      vspin: (Math.random() - 0.5) * 12,
      sway: Math.random() * Math.PI * 2,
      color: colors[i % colors.length],
    });
  }

  let last = performance.now(), age = 0;
  function tick(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    age += dt;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.globalAlpha = Math.max(0, Math.min(1, (seconds - age) / 0.8));
    for (const b of bits) {
      b.sway += dt * 3;
      b.x += (b.vx + Math.sin(b.sway) * 60) * dt;
      b.y += b.vy * dt;
      b.spin += b.vspin * dt;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.spin);
      ctx.scale(1, Math.cos(b.sway * 1.7)); // tumbling: the piece turns edge-on
      ctx.fillStyle = b.color;
      ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
      ctx.restore();
    }
    if (age < seconds) requestAnimationFrame(tick);
    else canvas.remove();
  }
  requestAnimationFrame(tick);
}
