'use strict';

// A cartoon of how a liquid xenon detector finds where a particle hit. No real data.
// Size and speed are the published ones: 133 cm wide, 149 cm deep, about 2.2 ms from bottom to top.
{
  const RADIUS = 66.4; // cm
  const DEPTH = 148.6; // cm
  const FULL_DRIFT = 2.2; // thousandths of a second
  const SLOW = 4 / FULL_DRIFT; // seconds of animation per thousandth of a second
  const INK = '#0a1a13';

  const tank = document.getElementById('tank');
  const steps = [...document.querySelectorAll('#tank-steps li')];
  const result = document.getElementById('tank-result');
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Animation times in seconds.
  const ARRIVE = 0.8;
  const FLASH = 1.3;

  let hit = { x: -18, y: 12, depth: 95 };
  let clock = Infinity; // seconds since the particle was sent; Infinity shows the finished picture
  let yaw = 20;
  let tilt = 20;
  let view = null;
  let queued = false;
  let visible = false;
  let started = false;
  let last = 0;

  const wait = () => (hit.depth / DEPTH) * FULL_DRIFT;
  const surfaceAt = () => ARRIVE + wait() * SLOW; // the electrons start rising at the hit
  const finishedAt = () => surfaceAt() + FLASH;

  const sensors = [];
  for (let row = -6; row <= 6; row++) {
    for (let col = -9; col <= 9; col++) {
      const x = 11.6 * (col + row / 2);
      const y = 11.6 * row * Math.sqrt(0.75);
      if (Math.hypot(x, y) < RADIUS - 5) sensors.push([x, y]);
    }
  }
  // The little cloud of freed electrons. Each one pops up somewhere in the cloud, wobbles, vanishes and pops up
  // somewhere else. The cloud widens while it drifts, and some electrons get caught on the way and stay gone.
  const ELECTRONS = 42;
  const chance = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
  const electron = (i, time, risen) => {
    const life = 0.45 + 0.5 * chance(i, 1);
    const age = time / life + chance(i, 2);
    const turn = Math.floor(age);
    if (risen > 0.35 + 1.3 * chance(i, 3)) return null;
    const part = age - turn;
    const seed = i + 97 * turn;
    const spread = (7 + 8 * risen) * Math.min(1, 0.3 + 0.7 * time);
    const r = spread * Math.sqrt(chance(seed, 4));
    const a = 2 * Math.PI * chance(seed, 5);
    const wobble = (k) => 0.9 * Math.sin(time * (9 + 7 * chance(i, k)) + 6.3 * chance(seed, k));
    // In with a little overshoot, out by shrinking.
    const size = part < 0.25 ? 1.25 * Math.sin((part / 0.25) * 2.2) : part > 0.75 ? (1 - part) / 0.25 : 1;
    return [r * Math.cos(a) + wobble(6), r * Math.sin(a) + wobble(7), spread * 1.3 * (chance(seed, 8) - 0.5) + wobble(9), Math.max(0, size) * Math.min(1, time / 0.15)];
  };

  function draw() {
    // The limits stop a canvas without its stylesheet from growing without end.
    const W = Math.min(2000, tank.clientWidth);
    const H = Math.min(900, tank.clientHeight);
    if (W < 200 || H < 200) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    if (tank.width !== Math.round(W * ratio) || tank.height !== Math.round(H * ratio)) {
      tank.width = Math.round(W * ratio);
      tank.height = Math.round(H * ratio);
    }
    const c = tank.getContext('2d');
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.clearRect(0, 0, W, H);
    c.font = '15px "Familjen Grotesk", Arial, sans-serif';
    c.textBaseline = 'middle';
    c.lineCap = 'round';

    const cy = Math.cos((yaw * Math.PI) / 180), sy = Math.sin((yaw * Math.PI) / 180);
    const ct = Math.cos((tilt * Math.PI) / 180), st = Math.sin((tilt * Math.PI) / 180);
    const s = Math.min((W - 100) / (2 * RADIUS), (H - 30) / (DEPTH * ct + 2 * RADIUS * st));
    const ox = W / 2 + 22;
    const at = (x, y, depth) => [ox + s * (cy * x - sy * y), H / 2 + s * (st * (sy * x + cy * y) + ct * (depth - DEPTH / 2))];
    view = { ox, s, cy, sy, ct, mid: H / 2 };
    const top = at(0, 0, 0)[1];
    const bottom = at(0, 0, DEPTH)[1];
    const rx = s * RADIUS;
    const ry = rx * st;
    const now = clock;
    const surface = surfaceAt();

    // Liquid
    c.fillStyle = '#c9f2db';
    c.beginPath();
    c.ellipse(ox, bottom, rx, ry, 0, 0, Math.PI);
    c.ellipse(ox, top, rx, ry, 0, Math.PI, 0);
    c.closePath();
    c.fill();

    const glow = (start) => (now < start || now > start + FLASH ? 0 : 1 - (now - start) / FLASH);
    const first = glow(ARRIVE);
    // Light sensors: everything glows at the first flash, then the ones above the hit at the second.
    const plate = (depth) => {
      for (const [x, y] of sensors) {
        const [u, v] = at(x, y, depth);
        const near = 1 / (1 + (Math.hypot(x - hit.x, y - hit.y) / 15) ** 3);
        const light = Math.max(first * 0.75, depth === 0 && now >= surface ? near : 0);
        c.beginPath();
        c.ellipse(u, v, 4.9 * s, 4.9 * s * st, 0, 0, 7);
        c.fillStyle = `rgb(255 255 255 / ${light.toFixed(2)})`;
        c.fill();
        c.strokeStyle = INK;
        c.globalAlpha = 0.35 + 0.65 * light;
        c.lineWidth = 1 + light;
        c.stroke();
        c.globalAlpha = 1;
      }
    };
    plate(DEPTH);

    const [hx, hy] = at(hit.x, hit.y, hit.depth);
    const burst = (x, y, progress, size) => {
      c.globalAlpha = 1 - progress;
      c.fillStyle = '#fff';
      c.beginPath(); c.arc(x, y, size * (0.25 + 0.75 * progress), 0, 7); c.fill();
      c.globalAlpha = 1;
      c.strokeStyle = INK;
      c.lineWidth = 2;
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6;
        const r = size * (0.3 + 0.7 * progress);
        c.globalAlpha = 1 - progress;
        c.beginPath();
        c.moveTo(x + r * Math.cos(a), y + r * Math.sin(a));
        c.lineTo(x + (r + size * 0.22) * Math.cos(a), y + (r + size * 0.22) * Math.sin(a));
        c.stroke();
      }
      c.globalAlpha = 1;
    };

    c.save();
    c.beginPath(); c.rect(0, 0, W, H); c.clip();

    // Incoming particle: slips in from the upper left without leaving a trace until it hits.
    const from = [hx - W, hy - W * 0.45];
    const p = Math.min(1, now / ARRIVE);
    c.strokeStyle = INK;
    c.lineWidth = 2;
    c.setLineDash([1, 7]);
    c.beginPath(); c.moveTo(...from); c.lineTo(from[0] + (hx - from[0]) * p, from[1] + (hy - from[1]) * p); c.stroke();
    c.setLineDash([]);
    c.fillStyle = INK;
    c.beginPath(); c.arc(from[0] + (hx - from[0]) * p, from[1] + (hy - from[1]) * p, 5, 0, 7); c.fill();

    if (first) burst(hx, hy, 1 - first, rx * 0.8);

    // Electrons: knocked loose at the hit, then rising
    if (now > ARRIVE) {
      const risen = Math.max(0, Math.min(1, (now - ARRIVE) / (wait() * SLOW)));
      const depth = hit.depth * (1 - risen);
      const [ex, ey] = at(hit.x, hit.y, depth);
      c.strokeStyle = INK;
      c.lineWidth = 2;
      if (risen > 0) { c.beginPath(); c.moveTo(hx, hy); c.lineTo(ex, ey); c.stroke(); }
      if (risen < 1) {
        c.fillStyle = '#fff';
        c.lineWidth = 1.5;
        for (let i = 0; i < ELECTRONS; i++) {
          const e = electron(i, now - ARRIVE, risen);
          if (!e || e[3] < 0.05) continue;
          const [u, v] = at(hit.x + e[0], hit.y + e[1], Math.max(0, depth + e[2]));
          c.beginPath(); c.arc(u, v, 3 * e[3], 0, 7); c.fill(); c.stroke();
        }
      }
    }
    c.restore();

    // Walls, drawn over the contents
    c.strokeStyle = INK;
    c.lineWidth = 2;
    plate(0);
    c.lineWidth = 2;
    for (const v of [top, bottom]) { c.beginPath(); c.ellipse(ox, v, rx, ry, 0, 0, 7); c.stroke(); }
    c.beginPath();
    for (const side of [-1, 1]) { c.moveTo(ox + side * rx, top); c.lineTo(ox + side * rx, bottom); }
    c.stroke();
    if (glow(surface)) burst(...at(hit.x, hit.y, 0), 1 - glow(surface), rx * 0.5);

    // Size
    const left = ox - rx - 12;
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(left - 5, top); c.lineTo(left + 5, top); c.moveTo(left, top); c.lineTo(left, bottom); c.moveTo(left - 5, bottom); c.lineTo(left + 5, bottom);
    c.stroke();
    const label = '1.5 m';
    c.textAlign = 'right';
    c.lineWidth = 6;
    c.strokeStyle = '#2fbf7a';
    c.lineJoin = 'round';
    c.strokeText(label, left - 8, (top + bottom) / 2);
    c.fillStyle = INK;
    c.fillText(label, left - 8, (top + bottom) / 2);
  }

  function tell() {
    const step = clock < ARRIVE ? 0 : clock < ARRIVE + Math.min(FLASH, (wait() * SLOW) / 2) ? 1 : clock < surfaceAt() ? 2 : 3;
    steps.forEach((li, i) => li.toggleAttribute('data-now', clock < finishedAt() && i === step));
    const text = clock < finishedAt()
      ? 'Measuring…'
      : `This wait was ${wait().toFixed(1)} thousandths of a second, so the hit was ${Math.round(hit.depth)} cm deep.`;
    if (result.textContent !== text) result.textContent = text;
  }

  function request() {
    if (queued || !visible) return;
    queued = true;
    requestAnimationFrame((time) => {
      queued = false;
      clock += Math.min(0.05, (time - last) / 1000);
      last = time;
      if (clock >= finishedAt()) clock = Infinity;
      draw();
      tell();
      if (clock !== Infinity) request();
    });
  }

  function send(x, y, depth) {
    hit = { x, y, depth };
    started = true;
    clock = calm ? Infinity : 0;
    last = performance.now();
    request();
  }
  function sendAnywhere() {
    const r = 54 * Math.sqrt(Math.random());
    const a = 2 * Math.PI * Math.random();
    send(r * Math.cos(a), r * Math.sin(a), 18 + 118 * Math.random());
  }
  document.getElementById('tank-send').addEventListener('click', sendAnywhere);

  const turn = (dx, dy) => { yaw += dx; tilt = Math.max(6, Math.min(50, tilt + dy)); request(); };
  let grip = null;
  tank.addEventListener('pointerdown', (e) => { grip = { x: e.clientX, y: e.clientY, moved: 0 }; tank.setPointerCapture(e.pointerId); });
  tank.addEventListener('pointermove', (e) => {
    if (!grip) return;
    const dx = e.clientX - grip.x, dy = e.clientY - grip.y;
    grip = { x: e.clientX, y: e.clientY, moved: grip.moved + Math.abs(dx) + Math.abs(dy) };
    if (grip.moved > 8) turn(-dx * 0.4, dy * 0.3);
  });
  tank.addEventListener('pointerup', (e) => {
    if (grip && grip.moved <= 8 && view) {
      // Place the hit on the upright plane through the middle of the tank.
      const box = tank.getBoundingClientRect();
      const across = Math.max(-58, Math.min(58, (e.clientX - box.left - view.ox) / view.s));
      const depth = (e.clientY - box.top - view.mid) / (view.s * view.ct) + DEPTH / 2;
      send(across * view.cy, -across * view.sy, Math.max(8, Math.min(DEPTH - 8, depth)));
    }
    grip = null;
  });
  tank.addEventListener('pointercancel', () => { grip = null; });
  tank.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: [6, 0], ArrowRight: [-6, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }[e.key];
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sendAnywhere(); }
    if (!step) return;
    e.preventDefault();
    turn(...step);
  });

  new ResizeObserver(request).observe(tank);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    last = performance.now();
    if (entry.intersectionRatio > 0.5 && !started) send(hit.x, hit.y, hit.depth);
    request();
  }, { threshold: [0, 0.6] }).observe(tank);
  document.fonts.ready.then(request);
  tell();
}
