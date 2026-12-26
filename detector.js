'use strict';

// A cartoon of how a liquid xenon detector finds where a particle hit, and a timeline with simulated data.
// Size and speed are the published ones: 133 cm wide, 149 cm deep, about 2.2 ms from bottom to top.
{
  const RADIUS = 66.4; // cm
  const DEPTH = 148.6; // cm
  const FULL_DRIFT = 2.2; // thousandths of a second
  const SLOW = 4 / FULL_DRIFT; // seconds of animation per thousandth of a second
  const INK = '#0a1a13';
  // First flash, second flash, delayed electrons: the tank uses the same hues, a bit lighter for the flashes.
  const COLORS = ['#c98500', '#d55181', '#3987e5'];

  const tank = document.getElementById('tank');
  const steps = [...document.querySelectorAll('#tank-steps li')];
  const result = document.getElementById('tank-result');
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Animation times in seconds.
  const ARRIVE = 0.8;
  const FLASH = 1.3;

  // The timeline
  const log = document.getElementById('log');
  const SPAN = 60; // thousandths of a second
  // Simulated from textbook physics, not taken from any measurement. The light of each flash frees extra electrons all
  // through the tank. They drift up too, so the deeper one starts, the later it arrives. Long after that, delayed
  // electrons still come out of the surface near the second flash, ever more slowly.
  let seed = 7;
  const random = () => { // the same picture on every visit
    seed = (seed + 0x6d2b79f5) | 0;
    let n = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n;
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
  const oneElectron = () => 0.22 + 0.09 * (random() + random() + random() - 1.5);
  const inDisc = (radius) => { const r = radius * Math.sqrt(random()), a = 2 * Math.PI * random(); return [r * Math.cos(a), r * Math.sin(a)]; };
  // Every electron: when it arrives, its size, and where in the tank it starts
  function simulate(h) {
    h.at = h.time + (h.depth / DEPTH) * FULL_DRIFT;
    h.freed1 = Array.from({ length: h.early }, () => {
      const [x, y] = inDisc(RADIUS - 3), part = random();
      return { at: h.time + FULL_DRIFT * part, size: oneElectron(), x, y, depth: DEPTH * part };
    });
    h.freed2 = Array.from({ length: h.late }, () => {
      const [x, y] = inDisc(RADIUS - 3), part = random();
      return { at: h.at + FULL_DRIFT * part, size: oneElectron() + 0.6 * h.second * (1 - part) * random() ** 2, x, y, depth: DEPTH * part };
    });
    h.later = Array.from({ length: h.delayed }, () => {
      const [dx, dy] = inDisc(14);
      const near = Math.min(1, (RADIUS - 3) / Math.hypot(h.x + dx, h.y + dy));
      // A power law: about one over time
      return { at: h.at + FULL_DRIFT * (60 / FULL_DRIFT) ** (random() ** 1.3), size: oneElectron(), x: near * (h.x + dx), y: near * (h.y + dy), depth: 0 };
    });
    return h;
  }
  const hits = [
    { x: 24, y: 30, depth: 118, time: 3, first: 0.75, second: 0.8, early: 9, late: 120, delayed: 60 },
    { x: -34, y: 6, depth: 52, time: 21.5, first: 0.6, second: 1, early: 6, late: 190, delayed: 95 },
    { x: 8, y: -41, depth: 86, time: 41, first: 1, second: 0.65, early: 12, late: 80, delayed: 45 },
  ].map(simulate);
  const all = (kind) => hits.flatMap((h) => h[kind].map((e) => [e.at, e.size])).filter(([at]) => at < SPAN);
  const EARLY = all('freed1'), LATE = all('freed2'), DELAYED = all('later');
  let hit = hits[0];
  let chosen = 0; // the hit picked on the timeline
  let near = null; // the hit under the mouse
  let logView = null;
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
  // The first two drifts play at the same slow speed; the delayed electrons after that play faster.
  const LATER = 14; // thousandths of a second of delayed electrons
  const LATER_TIME = 4.5; // seconds of animation for them
  const driftedAt = () => surfaceAt() + FULL_DRIFT * SLOW;
  const finishedAt = () => driftedAt() + LATER_TIME;
  // From animation time to detector time after the hit, and back
  const toDetector = (s) => (s < driftedAt() ? (s - ARRIVE) / SLOW : wait() + FULL_DRIFT + ((s - driftedAt()) / LATER_TIME) * LATER);
  const toClock = (ms) => (ms < wait() + FULL_DRIFT ? ARRIVE + ms * SLOW : driftedAt() + ((ms - wait() - FULL_DRIFT) / LATER) * LATER_TIME);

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
    const burst = (x, y, progress, size, color) => {
      c.globalAlpha = 1 - progress;
      const light = c.createRadialGradient(x, y, 0, x, y, size * (0.25 + 0.75 * progress));
      light.addColorStop(0.45, '#fff');
      light.addColorStop(1, color);
      c.fillStyle = light;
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

    if (first) burst(hx, hy, 1 - first, rx * 0.8, '#ffc52e');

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

    // Electrons freed by the two flashes, drifting up from where they started
    const freed = [[hit.freed1, ARRIVE, COLORS[0]], [hit.freed2, surface, COLORS[1]]];
    for (const [electrons, from, color] of freed) {
      if (calm ? now !== Infinity : now < from || now > from + FULL_DRIFT * SLOW) continue;
      c.fillStyle = color;
      const up = calm ? 0 : ((now - from) / (FULL_DRIFT * SLOW)) * DEPTH;
      const grown = calm ? 1 : Math.min(1, (now - from) / 0.2);
      for (const e of electrons) {
        if (e.depth < up) continue;
        const [u, v] = at(e.x, e.y, e.depth - up);
        c.beginPath(); c.arc(u, v, 2.6 * grown, 0, 7); c.fill();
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
    if (glow(surface)) burst(...at(hit.x, hit.y, 0), 1 - glow(surface), rx * 0.5, '#f26a9a');
    // A small flash at the surface for every electron that arrives
    for (const [electrons, color] of [[hit.freed1, COLORS[0]], [hit.freed2, COLORS[1]], [hit.later, COLORS[2]]]) {
      if (now === Infinity) break;
      c.fillStyle = c.strokeStyle = color;
      c.lineWidth = 1.5;
      for (const e of electrons) {
        const age = (now - toClock(e.at - hit.time)) / 0.35;
        if (age < 0 || age > 1) continue;
        const [u, v] = at(e.x, e.y, 0);
        c.globalAlpha = 1 - age;
        c.beginPath(); c.arc(u, v, 3, 0, 7); c.fill();
        c.beginPath(); c.arc(u, v, 3 + 8 * age, 0, 7); c.stroke();
      }
      c.globalAlpha = 1;
    }

    // Size
    const left = ox - rx - 12;
    c.strokeStyle = INK;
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

  function drawLog() {
    const W = Math.min(2400, log.clientWidth);
    const H = Math.min(600, log.clientHeight);
    if (W < 200 || H < 200) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    if (log.width !== Math.round(W * ratio) || log.height !== Math.round(H * ratio)) {
      log.width = Math.round(W * ratio);
      log.height = Math.round(H * ratio);
    }
    const c = log.getContext('2d');
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.clearRect(0, 0, W, H);
    c.font = '15px "Familjen Grotesk", Arial, sans-serif';
    c.textBaseline = 'middle';
    c.fillStyle = c.strokeStyle = '#fff';

    const left = 1, right = W - 1;
    const px = (time) => left + (time / SPAN) * (right - left);
    logView = { left, width: right - left };
    const picked = hits.includes(hit) ? hit : null;
    const time = clock === Infinity || clock < ARRIVE ? NaN : hit.time + toDetector(clock);

    const laneTop = 100, lane = (H - 34 - laneTop) / 5;
    const floor = H - 34;
    // The chosen hit, and the one under the mouse
    for (const [h, color] of [[near, 'rgb(255 255 255 / 0.1)'], [picked, 'rgb(255 255 255 / 0.2)']]) {
      if (!h) continue;
      const a = Math.max(left, px(h.time - 0.5)), b = Math.min(right, px(h.at + 0.5));
      if (b <= a) continue;
      c.fillStyle = color;
      c.fillRect(a, 24, b - a, floor - 24);
    }

    const rows = [
      { name: 'First flash', color: COLORS[0], marks: hits.map((h) => [h.time, h.first]), width: 2.5 },
      { name: 'Electrons freed by it', color: COLORS[0], marks: EARLY },
      { name: 'Second flash', color: COLORS[1], marks: hits.map((h) => [h.at, h.second]), width: 5 },
      { name: 'Electrons freed by it', color: COLORS[1], marks: LATE },
      { name: 'Delayed electrons', color: COLORS[2], marks: DELAYED },
    ];

    // How many signals over time, in finer steps where there is room
    const fine = W > 450 ? 2 : 1; // bars per thousandth of a second
    const gap = fine > 1 ? 0.5 : 1;
    const bins = Array.from({ length: SPAN * fine }, () => [0, 0, 0, 0, 0]);
    rows.forEach((row, i) => { for (const [at] of row.marks) bins[Math.min(SPAN * fine - 1, Math.floor(at * fine))][i] += 1; });
    const busiest = Math.max(...bins.map((counts) => counts.reduce((sum, n) => sum + n)));
    const most = busiest;
    c.fillStyle = '#fff';
    c.textAlign = 'left';
    c.fillText('Number of signals', left, 11);
    c.textAlign = 'right';
    c.fillText(`up to ${busiest}`, right, 11);
    const base = 90, tall = 62;
    bins.forEach((counts, bin) => {
      let y = base;
      for (const i of [4, 3, 2, 1, 0]) {
        const h = (counts[i] / most) * tall;
        c.fillStyle = rows[i].color;
        c.fillRect(px(bin / fine) + gap, y - h, px(1 / fine) - px(0) - 2 * gap, h);
        y -= h;
      }
    });
    c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(left, base); c.lineTo(right, base); c.stroke();

    // One row for every type of signal
    rows.forEach(({ name, color, marks, width }, i) => {
      const y = laneTop + lane * (i + 1);
      const room = lane - 25;
      c.fillStyle = '#fff';
      c.textAlign = 'left';
      c.fillText(name, left, y - lane + 14);
      c.textAlign = 'right';
      c.fillText(String(marks.length), right, y - lane + 14);
      c.strokeStyle = '#fff';
      c.lineWidth = 1;
      c.globalAlpha = 0.45;
      c.beginPath(); c.moveTo(left, y); c.lineTo(right, y); c.stroke();
      c.globalAlpha = 1;
      c.fillStyle = color;
      for (const [at, size] of marks) {
        if (width) {
          c.fillRect(px(at) - width / 2, y - room * size, width, room * size);
        } else {
          // Higher up is bigger
          c.globalAlpha = 0.75;
          c.beginPath(); c.arc(px(at), y - 5 - (room - 6) * size, 1.8, 0, 7); c.fill();
          c.globalAlpha = 1;
        }
      }
    });

    if (picked && time <= SPAN) {
      c.lineWidth = 2;
      c.beginPath(); c.moveTo(px(time), 24); c.lineTo(px(time), floor); c.stroke();
    }

    c.fillStyle = '#fff';
    for (let v = 0; v <= SPAN; v += 10) {
      const text = String(v);
      const half = c.measureText(text).width / 2 + 1;
      c.textAlign = 'center';
      c.fillText(text, Math.max(half, Math.min(W - half, px(v))), floor + 14);
    }
  }

  const back = document.getElementById('log-back');
  const next = document.getElementById('log-next');
  const about = document.getElementById('log-hit');
  function tell() {
    back.disabled = chosen === 0;
    next.disabled = chosen === hits.length - 1;
    const line = hits.includes(hit)
      ? `Hit ${chosen + 1} of ${hits.length}: ${wait().toFixed(1)} thousandths of a second between the flashes.`
      : 'You made this hit yourself, so it isn’t on the timeline.';
    if (about.textContent !== line) about.textContent = line;

    const step = clock < ARRIVE ? 0 : clock < ARRIVE + Math.min(FLASH, (wait() * SLOW) / 2) ? 1 : clock < surfaceAt() ? 2 : clock < surfaceAt() + FLASH ? 3 : 4;
    steps.forEach((li, i) => li.toggleAttribute('data-now', clock < finishedAt() && i === step));
    const text = clock < surfaceAt() + FLASH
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
      drawLog();
      tell();
      if (clock !== Infinity) request();
    });
  }

  function send(x, y, depth) {
    const second = 0.6 + 0.4 * Math.random();
    play(simulate({ x, y, depth, time: 0, second, early: 5 + Math.floor(8 * Math.random()), late: Math.round(180 * second), delayed: 70 }));
  }
  function play(which) {
    hit = which;
    if (hits.includes(hit)) chosen = hits.indexOf(hit);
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

  const stepBy = (by) => {
    const to = hits[chosen + by];
    if (to) play(to);
  };
  back.addEventListener('click', () => stepBy(-1));
  next.addEventListener('click', () => stepBy(1));
  const nearest = (e) => {
    const time = ((e.clientX - log.getBoundingClientRect().left - logView.left) / logView.width) * SPAN;
    const far = (h) => Math.max(h.time - time, time - h.at, 0);
    return hits.reduce((a, b) => (far(b) < far(a) ? b : a));
  };
  log.addEventListener('click', (e) => { if (logView) play(nearest(e)); });
  log.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !logView) return;
    const h = nearest(e);
    if (h !== near) { near = h; request(); }
  });
  log.addEventListener('pointerleave', () => { near = null; request(); });

  const turn = (dx, dy) => { yaw += dx; tilt = Math.max(6, Math.min(50, tilt + dy)); request(); };
  draggable(tank, {
    move(x, y, dx, dy) { turn(-dx * 0.4, dy * 0.3); },
    tap(x, y) {
      if (!view) return;
      // Place the hit on the upright plane through the middle of the tank.
      const box = tank.getBoundingClientRect();
      const across = Math.max(-58, Math.min(58, (x - box.left - view.ox) / view.s));
      const depth = (y - box.top - view.mid) / (view.s * view.ct) + DEPTH / 2;
      send(across * view.cy, -across * view.sy, Math.max(8, Math.min(DEPTH - 8, depth)));
    },
  });
  tank.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: [6, 0], ArrowRight: [-6, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }[e.key];
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sendAnywhere(); }
    if (!step) return;
    e.preventDefault();
    turn(...step);
  });

  const sizes = new ResizeObserver(request);
  sizes.observe(tank);
  sizes.observe(log);
  const inSight = { tank: false, log: false };
  new IntersectionObserver(([entry]) => {
    inSight.log = entry.isIntersecting;
    visible = inSight.tank || inSight.log;
    request();
  }).observe(log);
  new IntersectionObserver(([entry]) => {
    inSight.tank = entry.isIntersecting;
    visible = inSight.tank || inSight.log;
    last = performance.now();
    request();
  }).observe(tank);

  // The first hit waits until the steps can be read along with it: all of them, or as many as
  // fit on the screen together with most of the tank.
  const startWhenReadable = () => {
    if (!started) {
      const box = tank.getBoundingClientRect();
      const screen = window.innerHeight;
      const most = 0.6 * Math.min(box.height, screen);
      // A bit less will do here, so that a quick scroll doesn't skip past the right moment.
      if (Math.min(box.bottom, screen) - Math.max(box.top, 0) < 0.6 * most) return;
      if (box.bottom > screen && box.height < screen) return;
      const ends = [...steps].map((li) => li.getBoundingClientRect().bottom);
      // Three steps are enough when the tank and all of them don't fit on the screen together.
      if (ends[4] - box.top > screen) ends.length = 3;
      if (ends.some((end) => end > screen && end - box.bottom <= screen - most)) return;
      play(hit);
    }
    window.removeEventListener('scroll', startWhenReadable);
    window.removeEventListener('resize', startWhenReadable);
  };
  window.addEventListener('scroll', startWhenReadable, { passive: true });
  window.addEventListener('resize', startWhenReadable);
  document.fonts.ready.then(startWhenReadable);
  document.fonts.ready.then(request);
  tell();
}
