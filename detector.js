// Event viewer demo with invented events. Nothing here is XENONnT data.
// Detector facts are the published ones: a cylinder about 133 cm wide and 149 cm deep,
// with electrons taking roughly 2.2 ms to drift from bottom to top.
{
  const RADIUS = 66.4; // cm
  const DEPTH = 148.6; // cm
  const FULL_DRIFT = 2.2; // ms
  const LENGTH = 100; // ms shown per event
  const ELECTRON = 31; // light from one extracted electron, in photoelectrons (PE)
  const INK = '#17130a';

  const kinds = {
    S1: 'First flash (S1)',
    S2: 'Main electron signal (S2)',
    photo: 'Photoionisation',
    late: 'Delayed electrons',
  };
  const shown = { S1: true, S2: true, photo: true, late: true };

  const scene = document.getElementById('tpc');
  const chart = document.getElementById('peaks');
  const story = document.getElementById('event-story');
  const picked = document.getElementById('event-peak');
  const play = document.getElementById('event-play');

  const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
  function anywhere(limit = RADIUS) {
    const r = limit * Math.sqrt(Math.random());
    const a = 2 * Math.PI * Math.random();
    return [r * Math.cos(a), r * Math.sin(a)];
  }
  function nearby([x, y], spread) {
    for (;;) {
      const p = [x + spread * gauss(), y + spread * gauss()];
      if (Math.hypot(...p) < RADIUS) return p;
    }
  }

  function invent(type) {
    const peaks = [];
    const add = (kind, t, area, xy) => peaks.push({ kind, t, area: Math.max(3, area), x: xy ? xy[0] : null, y: xy ? xy[1] : null });
    const sites = Array.from({ length: type === 'double' ? 2 : 1 }, () => ({ xy: anywhere(56), drift: 0.35 + 1.7 * Math.random() }));
    if (sites[1] && Math.abs(sites[1].drift - sites[0].drift) < 0.4) sites[1].drift = sites[0].drift > 1.2 ? sites[0].drift - 0.6 : sites[0].drift + 0.6;
    sites.sort((a, b) => a.drift - b.drift);

    if (type !== 's2only') add('S1', 0, 40 + 300 * Math.random());
    for (const site of sites) {
      add('S2', site.drift, ELECTRON * 10 ** (2.3 + 0.9 * Math.random()), site.xy);
      // Light from the S2 frees electrons throughout the liquid within one drift time.
      for (let i = 0; i < 16; i++) add('photo', site.drift + 0.02 + FULL_DRIFT * Math.random(), ELECTRON * (1 + Math.floor(3 * Math.random() ** 2)) + 8 * gauss(), anywhere());
      // Stragglers: thinning out roughly as one over time, mostly above the same spot.
      for (let i = 0; i < 60; i++) {
        const t = site.drift + FULL_DRIFT * (LENGTH / FULL_DRIFT) ** Math.random();
        if (t < LENGTH) add('late', t, ELECTRON * (1 + Math.floor(3 * Math.random() ** 3)) + 8 * gauss(), Math.random() < 0.7 ? nearby(site.xy, 5) : anywhere());
      }
    }
    peaks.sort((a, b) => a.t - b.t);
    return { type, peaks, sites };
  }

  let event = invent('single');
  let end = 5;
  let clock = null; // playback time in ms, or null when everything is shown
  let selected = null;
  let yaw = 25;
  let tilt = 24;
  let hits = { tpc: [], peaks: [] };
  let queued = false;
  let visible = false;
  let last = 0;

  const sensors = [];
  for (let row = -9; row <= 9; row++) {
    for (let col = -9; col <= 9; col++) {
      const x = 7.8 * (col + row / 2);
      const y = 7.8 * row * Math.sqrt(0.75);
      if (Math.hypot(x, y) < RADIUS - 3) sensors.push([x, y]);
    }
  }

  const number = (v) => Math.round(v).toLocaleString('en-GB');
  const live = () => event.peaks.filter((p) => shown[p.kind] && p.t <= Math.min(end, clock ?? end));

  function prepare(canvas) {
    const W = canvas.clientWidth;
    const H = canvas.clientHeight;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(W * ratio) || canvas.height !== Math.round(H * ratio)) {
      canvas.width = Math.round(W * ratio);
      canvas.height = Math.round(H * ratio);
    }
    const c = canvas.getContext('2d');
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.clearRect(0, 0, W, H);
    c.font = '15px "Familjen Grotesk", Arial, sans-serif';
    c.strokeStyle = INK;
    c.fillStyle = INK;
    c.lineWidth = 1;
    return { c, W, H };
  }

  // One symbol per kind, the same in both views and in the key.
  function symbol(c, kind, x, y, area) {
    c.beginPath();
    c.lineWidth = 1.5;
    if (kind === 'S1') {
      c.moveTo(x, y - 7); c.lineTo(x + 6, y + 5); c.lineTo(x - 6, y + 5); c.closePath();
      c.fillStyle = '#fff'; c.fill(); c.stroke();
    } else {
      c.arc(x, y, kind === 'S2' ? 4 + 2 * Math.log10(area / 100) : 2 + 1.5 * Math.log10(Math.max(area, 10) / 10), 0, 7);
      c.fillStyle = kind === 'photo' ? '#fff' : INK;
      c.fill();
      c.stroke();
    }
    c.fillStyle = INK;
  }

  function halo(c, text, x, y) {
    c.strokeStyle = '#ffc21a';
    c.lineWidth = 5;
    c.lineJoin = 'round';
    c.strokeText(text, x, y);
    c.strokeStyle = INK;
    c.fillText(text, x, y);
  }

  const ticks = () => (end === 5 ? [0, 1, 2, 3, 4, 5] : [0, 20, 40, 60, 80, 100]);

  function drawScene() {
    const { c, W, H } = prepare(scene);
    const cy = Math.cos((yaw * Math.PI) / 180), sy = Math.sin((yaw * Math.PI) / 180);
    const ct = Math.cos((tilt * Math.PI) / 180), st = Math.sin((tilt * Math.PI) / 180);
    const TALL = 175; // drawn height of the time axis, in cm of the same scale
    const s = Math.min((W - 118) / (2 * RADIUS), (H - 44) / (TALL * ct + 2 * RADIUS * st));
    const ox = W / 2 + 26;
    const at = (x, y, t) => [
      ox + s * (cy * x - sy * y),
      H / 2 + s * (st * (sy * x + cy * y) - ct * TALL * (t / end - 0.5)),
    ];
    const ring = (t) => { c.beginPath(); c.ellipse(ox, at(0, 0, t)[1], s * RADIUS, s * RADIUS * st, 0, 0, 7); };

    c.globalAlpha = 0.4;
    for (const [x, y] of sensors) {
      const [u, v] = at(x, y, 0);
      c.beginPath();
      c.ellipse(u, v, 3.4 * s, 3.4 * s * st, 0, 0, 7);
      c.stroke();
    }
    c.globalAlpha = 1;
    c.lineWidth = 2;
    ring(0); c.stroke();
    ring(end); c.stroke();
    const floor = at(0, 0, 0)[1];
    const roof = at(0, 0, end)[1];
    c.beginPath();
    for (const side of [-1, 1]) { c.moveTo(ox + side * s * RADIUS, floor); c.lineTo(ox + side * s * RADIUS, roof); }
    c.stroke();

    c.textAlign = 'right';
    c.textBaseline = 'middle';
    for (const t of ticks()) {
      const v = at(0, 0, t)[1];
      c.beginPath(); c.moveTo(ox - s * RADIUS - 6, v); c.lineTo(ox - s * RADIUS, v); c.stroke();
      if (ct > 0.35 || t === 0 || t === end) c.fillText(t === end ? `${t} ms` : String(t), ox - s * RADIUS - 10, v);
    }

    if (clock !== null && clock < end) { c.globalAlpha = 0.5; ring(clock); c.fillStyle = '#ffe9a8'; c.fill(); c.globalAlpha = 1; c.stroke(); c.fillStyle = INK; }

    hits.tpc = [];
    const names = [];
    const peaks = live().map((p) => ({ p, depth: p.x === null ? 0 : sy * p.x + cy * p.y })).sort((a, b) => a.depth - b.depth);
    for (const { p } of peaks) {
      if (p.kind === 'S1') {
        // Every sensor sees the first flash, so it gets a ring and not a point.
        c.setLineDash([7, 5]); c.lineWidth = 3; ring(p.t); c.stroke(); c.setLineDash([]);
        const spot = [ox + s * RADIUS, at(0, 0, p.t)[1]];
        hits.tpc.push([...spot, p]);
        names.push(['S1', spot[0] + 8, spot[1]]);
        continue;
      }
      const [u, v] = at(p.x, p.y, p.t);
      if (p.kind === 'S2' && end === 5) {
        // The electron cloud drifts straight up from the interaction to the surface.
        const from = at(p.x, p.y, 0);
        c.setLineDash([2, 4]); c.lineWidth = 1.5; c.beginPath(); c.moveTo(...from); c.lineTo(u, v); c.stroke(); c.setLineDash([]);
      }
      symbol(c, p.kind, u, v, p.area);
      hits.tpc.push([u, v, p]);
      if (p.kind === 'S2') names.push(['S2', u + 15, v]);
      if (p === selected) { c.lineWidth = 2; c.beginPath(); c.arc(u, v, 13, 0, 7); c.stroke(); }
    }
    c.textAlign = 'left';
    for (const n of names) halo(c, ...n);
  }

  function drawChart() {
    const { c, W, H } = prepare(chart);
    const box = { l: 62, r: W - 18, t: 34, b: H - 50 };
    const X = (t) => box.l + ((box.r - box.l) * t) / end;
    const Y = (area) => box.b - ((box.b - box.t) * Math.log10(Math.max(area, 3) / 3)) / Math.log10(1e5 / 3);
    c.textBaseline = 'middle';
    c.textAlign = 'right';
    for (const area of [10, 100, 1000, 10000, 100000]) {
      c.globalAlpha = 0.3; c.beginPath(); c.moveTo(box.l, Y(area)); c.lineTo(box.r, Y(area)); c.stroke(); c.globalAlpha = 1;
      c.fillText(area >= 1000 ? `${area / 1000}k` : String(area), box.l - 8, Y(area));
    }
    c.lineWidth = 2; c.beginPath(); c.moveTo(box.l, box.b); c.lineTo(box.r, box.b); c.stroke();
    c.textAlign = 'left';
    c.fillText('Size of the signal (PE)', 8, 12);
    c.textAlign = 'center';
    for (const t of ticks()) c.fillText(String(t), X(t), box.b + 15);
    c.fillText('Time (ms)', (box.l + box.r) / 2, H - 11);
    if (clock !== null && clock < end) { c.beginPath(); c.moveTo(X(clock), box.t); c.lineTo(X(clock), box.b); c.stroke(); }
    hits.peaks = [];
    for (const p of live()) {
      const x = X(p.t), y = Y(p.area);
      symbol(c, p.kind, x, y, p.area);
      hits.peaks.push([x, y, p]);
      if (p === selected) { c.lineWidth = 2; c.beginPath(); c.arc(x, y, 13, 0, 7); c.stroke(); }
    }
  }

  function words() {
    const depth = (site) => Math.round((site.drift / FULL_DRIFT) * DEPTH);
    const [a, b] = event.sites;
    story.textContent = {
      single: `The S2 came ${a.drift.toFixed(2)} ms after the S1, so the particle hit about ${depth(a)} cm below the surface.`,
      double: b ? `One S1 but two S2s, ${a.drift.toFixed(2)} and ${b.drift.toFixed(2)} ms later: the particle hit twice, about ${depth(a)} and ${depth(b)} cm down.` : '',
      s2only: 'The first flash was too faint to see. Without an S1 there is no start time, so the depth is unknown.',
    }[event.type];
    picked.textContent = selected
      ? `${kinds[selected.kind]}: ${number(selected.area)} PE at ${selected.t.toFixed(2)} ms${selected.x === null ? '' : `, x ${Math.round(selected.x)} and y ${Math.round(selected.y)} cm`}`
      : 'Tap a signal in either picture to read it.';
  }

  function request() {
    if (queued || !visible) return;
    queued = true;
    requestAnimationFrame((now) => {
      queued = false;
      if (clock !== null) {
        clock += (Math.min(50, now - last) / 7000) * end;
        if (clock >= end) stop();
      }
      last = now;
      drawScene();
      drawChart();
      if (clock !== null) request();
    });
  }
  function stop() { clock = null; play.textContent = 'Play'; }
  function update() { words(); request(); }

  for (const input of document.querySelectorAll('input[name="event-type"]')) {
    input.addEventListener('change', () => { event = invent(input.value); selected = null; stop(); update(); });
  }
  for (const input of document.querySelectorAll('input[name="event-span"]')) {
    input.addEventListener('change', () => { end = Number(input.value); selected = null; stop(); update(); });
  }
  for (const input of document.querySelectorAll('input[name="peak-kind"]')) {
    input.addEventListener('change', () => {
      shown[input.value] = input.checked;
      if (selected && !shown[selected.kind]) selected = null;
      update();
    });
  }
  document.getElementById('event-new').addEventListener('click', () => { event = invent(event.type); selected = null; stop(); update(); });
  play.addEventListener('click', () => {
    if (clock !== null) stop();
    else { clock = 0; last = performance.now(); play.textContent = 'Stop'; }
    request();
  });

  function pick(canvas, list, e) {
    const area = canvas.getBoundingClientRect();
    const x = e.clientX - area.left;
    const y = e.clientY - area.top;
    let best = null;
    for (const [u, v, p] of list) {
      const d = Math.hypot(u - x, v - y);
      if (d < 26 && (!best || d < best.d)) best = { d, p };
    }
    selected = best ? best.p : null;
    update();
  }
  const turn = (dx, dy) => { yaw += dx; tilt = Math.max(4, Math.min(90, tilt + dy)); request(); };
  let grip = null;
  scene.addEventListener('pointerdown', (e) => { grip = { x: e.clientX, y: e.clientY, moved: 0 }; scene.setPointerCapture(e.pointerId); });
  scene.addEventListener('pointermove', (e) => {
    if (!grip) return;
    const dx = e.clientX - grip.x, dy = e.clientY - grip.y;
    grip = { x: e.clientX, y: e.clientY, moved: grip.moved + Math.abs(dx) + Math.abs(dy) };
    if (grip.moved > 8) turn(-dx * 0.4, dy * 0.4);
  });
  scene.addEventListener('pointerup', (e) => { if (grip && grip.moved <= 8) pick(scene, hits.tpc, e); grip = null; });
  scene.addEventListener('pointercancel', () => { grip = null; });
  scene.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: [6, 0], ArrowRight: [-6, 0], ArrowUp: [0, 6], ArrowDown: [0, -6] }[e.key];
    if (!step) return;
    e.preventDefault();
    turn(...step);
  });
  chart.addEventListener('click', (e) => pick(chart, hits.peaks, e));

  const resized = new ResizeObserver(request);
  resized.observe(scene);
  resized.observe(chart);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; last = performance.now(); request(); }, { rootMargin: '100px' }).observe(document.getElementById('event-views'));
  document.fonts.ready.then(request);
  words();
}
