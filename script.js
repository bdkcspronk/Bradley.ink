'use strict';

// A small 2D raytracer. Units are tenths of a millimetre; y = 0 is the optical axis.
const svg = document.getElementById('bench');
const narrow = window.matchMedia('(max-width: 700px)');

const layouts = {
  wide: { w: 1280, h: 366, fan: 0.325, rays: 37, lamp: [130, 0], lenses: [[480, 222, 122]], screen: 985, bars: 200 },
  narrow: { w: 620, h: 350, fan: 0.345, rays: 25, lamp: [55, 0], lenses: [[232, 108, 68]], screen: 448, bars: 125 },
};

const FINE = 2401; // rays traced for the histogram, far more than are drawn
const BINS = 61;

let layout, lamp, lenses, screenX;
let n = 1.5187;

function reset() {
  layout = layouts[narrow.matches ? 'narrow' : 'wide'];
  lamp = { x: layout.lamp[0], y: layout.lamp[1] };
  lenses = layout.lenses.map(([x, R, h]) => {
    const sag = R - Math.sqrt(R * R - h * h);
    return { x, R, h, half: sag + 4 }; // half = half the thickness on the axis
  });
  screenX = layout.screen;
  build();
  draw();
}

// Nearest crossing of the ray p + t*d with any lens surface.
function nextHit(p, d) {
  let best = null;
  const keep = (t, hit) => { if (t > 1e-6 && (!best || t < best.t)) best = { t, ...hit }; };
  for (const L of lenses) {
    for (const side of [-1, 1]) {
      const cx = L.x + side * (L.half - L.R);
      const ox = p.x - cx;
      const b = ox * d.x + p.y * d.y;
      const disc = b * b - (ox * ox + p.y * p.y - L.R * L.R);
      if (disc < 0) continue;
      for (const t of [-b - Math.sqrt(disc), -b + Math.sqrt(disc)]) {
        const x = p.x + t * d.x;
        const y = p.y + t * d.y;
        if (Math.abs(y) <= L.h && (x - L.x) * side > 0) keep(t, { nx: (x - cx) / L.R, ny: y / L.R });
      }
    }
    // The ground rim of the lens absorbs light.
    for (const y of [-L.h, L.h]) {
      const t = (y - p.y) / d.y;
      if (Math.abs(p.x + t * d.x - L.x) < 4) keep(t, { stop: true });
    }
  }
  return best;
}

// Snell's law in vector form, with total internal reflection.
function bend(d, { nx, ny }) {
  let cos = -(d.x * nx + d.y * ny);
  const entering = cos > 0;
  if (!entering) { nx = -nx; ny = -ny; cos = -cos; }
  const r = entering ? 1 / n : n;
  const k = 1 - r * r * (1 - cos * cos);
  const m = k < 0 ? 2 * cos : r * cos - Math.sqrt(k);
  const s = k < 0 ? 1 : r;
  return { x: s * d.x + m * nx, y: s * d.y + m * ny };
}

function trace(angle) {
  let p = { ...lamp };
  let d = { x: Math.cos(angle), y: Math.sin(angle) };
  const path = [p];
  const reach = layout.h / 2 - 42;
  for (let i = 0; i < 14; i++) {
    const hit = nextHit(p, d);
    const toScreen = d.x > 0 ? (screenX - p.x) / d.x : Infinity;
    if (toScreen > 0 && toScreen < (hit ? hit.t : Infinity)) {
      const y = p.y + toScreen * d.y;
      if (Math.abs(y) <= reach) return { path: [...path, { x: screenX, y }], y };
    }
    const t = hit ? hit.t : 3000;
    p = { x: p.x + t * d.x, y: p.y + t * d.y };
    path.push(p);
    if (!hit || hit.stop) break;
    d = bend(d, hit);
  }
  return { path };
}

function el(tag, attrs, parent = svg) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const key in attrs) node.setAttribute(key, attrs[key]);
  parent.append(node);
  return node;
}

let rayGroup, hitGroup, barGroup, parts;

function build() {
  const { w, h } = layout;
  const label = (14 * w) / (svg.clientWidth || w); // names stay 14 px on any screen
  svg.replaceChildren();
  svg.setAttribute('viewBox', `0 ${-h / 2} ${w} ${h}`);
  svg.style.setProperty('--label', `${label}px`);
  el('line', { class: 'axis', x1: 0, x2: w, y1: 0, y2: 0 });
  const glassGroup = el('g', {});
  rayGroup = el('g', { 'aria-hidden': 'true' });
  hitGroup = el('g', { 'aria-hidden': 'true' });

  barGroup = el('g', { 'aria-hidden': 'true' });

  const part = (name, get, set, extra = '') => {
    const g = el('g', { role: 'slider', tabindex: 0, 'aria-label': `${name} position`, 'aria-valuemin': 0, 'aria-valuemax': w / 10, class: extra });
    drag(g, get, set, extra === 'lamp');
    return { g, get, set };
  };
  const between = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const first = lenses[0];
  const last = lenses[lenses.length - 1];
  parts = [];

  const source = part('Lamp', () => lamp, (x, y) => {
    lamp.x = between(x, 24, first.x - first.half - 24);
    lamp.y = between(y, -h / 2 + 50, h / 2 - 50);
  }, 'lamp');
  // Room for a finger: about 48 px wide on a phone
  const finger = narrow.matches ? (24 * w) / (svg.clientWidth || w) : 0;
  el('circle', { class: 'grab', r: Math.max(34, finger) }, source.g);
  el('circle', { class: 'solid', r: 9 }, source.g);
  el('text', { y: label + 18 }, source.g).textContent = 'Lamp';
  parts.push(source);

  lenses.forEach((L, i) => {
    const e = 4;
    const d = `M${-e} ${-L.h}A${L.R} ${L.R} 0 0 0 ${-e} ${L.h}H${e}A${L.R} ${L.R} 0 0 0 ${e} ${-L.h}Z`;
    // The glass sits under the rays; a clear copy on top takes the pointer.
    L.shape = el('path', { class: 'lens', d }, glassGroup);
    const p = part(lenses.length > 1 ? `Lens ${i + 1}` : 'Lens', () => ({ x: L.x, y: 0 }), (x) => {
      const before = i ? lenses[i - 1].x + lenses[i - 1].half : lamp.x + 20;
      const after = i < lenses.length - 1 ? lenses[i + 1].x - lenses[i + 1].half : screenX;
      L.x = between(x, before + L.half + 4, after - L.half - 4);
    });
    el('rect', { class: 'grab', x: -Math.max(L.half + 8, finger), y: -L.h - 4, width: 2 * Math.max(L.half + 8, finger), height: 2 * L.h + 8 }, p.g);
    el('text', { y: L.h + label + 8 }, p.g).textContent = 'Lens';
    parts.push(p);
  });

  const wall = part('Screen', () => ({ x: screenX, y: 0 }), (x) => {
    screenX = between(x, last.x + last.half + 4, w - layout.bars - 20);
  });
  const reach = h / 2 - 42;
  el('rect', { class: 'grab', x: -Math.max(24, finger), y: -reach, width: 2 * Math.max(24, finger), height: 2 * reach }, wall.g);
  el('rect', { class: 'solid', x: 0, y: -reach, width: 7, height: 2 * reach }, wall.g);
  el('text', { y: reach + label + 6 }, wall.g).textContent = 'Screen';
  parts.push(wall);

  el('text', { class: 'start', x: 0, y: -reach - 8 }, barGroup).textContent = 'Intensity';
  barGroup.bars = el('path', { class: 'bars' }, barGroup);
}

function drag(g, get, set, eager) {
  const at = (x, y) => new DOMPoint(x, y).matrixTransform(svg.getScreenCTM().inverse());
  let offset;
  draggable(g, {
    eager,
    start(x, y) { stopShow(); const p = at(x, y); offset = { x: get().x - p.x, y: get().y - p.y }; },
    move(x, y) { const p = at(x, y); set(p.x + offset.x, p.y + offset.y); draw(); },
  });
  g.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }[e.key];
    if (!step) return;
    e.preventDefault();
    set(get().x + step[0], get().y + step[1]);
    draw();
  });
}

// How much light lands on each part of the screen, drawn sideways next to it.
function drawBars() {
  const reach = layout.h / 2 - 42;
  const size = (2 * reach) / BINS;
  const count = new Array(BINS).fill(0);
  for (let i = 0; i < FINE; i++) {
    const { y } = trace(layout.fan * ((2 * i) / (FINE - 1) - 1));
    if (y !== undefined) count[Math.min(BINS - 1, Math.floor((y + reach) / size))]++;
  }
  const most = Math.max(...count, 1);
  barGroup.bars.setAttribute('d', count.map((c, i) => (c
    ? `M12 ${(i * size - reach + size * 0.1).toFixed(2)}h${((layout.bars - 12) * c / most).toFixed(2)}v${(size * 0.8).toFixed(2)}H12Z` : '')).join(''));
  barGroup.setAttribute('transform', `translate(${screenX} 0)`);
}

function draw() {
  rayGroup.replaceChildren();
  hitGroup.replaceChildren();
  for (let i = 0; i < layout.rays; i++) {
    const { path, y } = trace(layout.fan * ((2 * i) / (layout.rays - 1) - 1));
    el('polyline', { class: 'ray', points: path.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ') }, rayGroup);
    if (y !== undefined) {
      el('circle', { class: 'hit', cx: screenX, cy: y, r: 3.5 }, hitGroup);
    }
  }
  for (const L of lenses) L.shape.setAttribute('transform', `translate(${L.x} 0)`);
  for (const { g, get } of parts) {
    const { x, y } = get();
    g.setAttribute('transform', `translate(${x} ${y})`);
    g.setAttribute('aria-valuenow', (x / 10).toFixed(1));
    g.setAttribute('aria-valuetext', `${(x / 10).toFixed(1)} mm along the bench`);
  }
  drawBars();
}

for (const input of document.querySelectorAll('input[name="glass"]')) {
  if (input.checked) n = Number(input.value);
  input.addEventListener('change', () => { n = Number(input.value); draw(); });
}
document.getElementById('reset').addEventListener('click', () => {
  const crown = document.querySelector('input[name="glass"][value="1.5187"]');
  crown.checked = true;
  n = 1.5187;
  reset();
});

// Until someone touches the demo, the lamp, the lens and the screen take turns moving a little from side to side,
// to show that they can be moved.
const show = { on: !window.matchMedia('(prefers-reduced-motion: reduce)').matches, visible: false, held: false, turn: 0, time: -1200, last: 0, home: null };
const MOVE = 2600, REST = 500; // thousandths of a second

function stopShow() { show.on = false; }

function playShow(now) {
  if (!show.on || !show.visible) return;
  requestAnimationFrame(playShow);
  const passed = Math.min(50, now - show.last);
  show.last = now;
  if (show.held) return;
  show.time += passed;
  if (show.time < 0) return;
  const { get, set } = parts[show.turn];
  show.home ||= { x: get().x, y: get().y };
  const u = Math.min(1, show.time / MOVE);
  set(show.home.x + 34 * Math.sin(2 * Math.PI * u) * Math.sin(Math.PI * u), show.home.y);
  draw();
  if (u === 1) Object.assign(show, { turn: (show.turn + 1) % parts.length, time: -REST, home: null });
}

{
  const demo = document.querySelector('.bench');
  for (const type of ['click', 'keydown', 'input', 'focusin']) demo.addEventListener(type, stopShow);
  // It waits for a finger that may only be scrolling past.
  demo.addEventListener('pointerdown', () => { show.held = true; });
  for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => { show.held = false; });
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting === show.visible) return;
    show.visible = entry.isIntersecting;
    show.last = performance.now();
    if (show.visible) requestAnimationFrame(playShow);
  }, { threshold: 0.3 }).observe(svg);
}

narrow.addEventListener('change', () => {
  reset();
  Object.assign(show, { time: -REST, home: null });
});
// Only a new width matters. On a phone the height also changes when the address bar slides away.
let lastWidth = window.innerWidth;
window.addEventListener('resize', () => {
  if (window.innerWidth === lastWidth) return;
  lastWidth = window.innerWidth;
  build();
  draw();
});
reset();
