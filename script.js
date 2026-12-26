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

const GLASS = 1.5187; // refractive index of crown glass at 546 nm

let layout, lamp, lenses, screenX;
let aspheric = false;

// How deep a lens surface lies at height y, seen from its middle. k is the conic constant: 0 is a sphere.
const sag = ({ R, k }, y) => (y * y / R) / (1 + Math.sqrt(1 - (1 + k) * (y / R) ** 2));

// The two surfaces of the lens, front and back. The aspheric ones are hyperbolas with k = -n^2: the first turns the
// light of the lamp into a parallel beam in the glass, the second brings that together on the screen. That is exact
// for crown glass, with everything in the place where it starts.
function surfaces(x, R, h) {
  const rim = 4; // half the thickness at the edge
  if (!aspheric) return [0, 1].map(() => ({ R, k: 0, half: rim + sag({ R, k: 0 }, h) }));
  return [x - layout.lamp[0], layout.screen - x].map((distance) => {
    const face = { R, k: -(GLASS ** 2), half: 0 };
    for (let i = 0; i < 30; i++) {
      face.half = rim + sag(face, h);
      face.R = (GLASS - 1) * (distance - face.half);
    }
    return face;
  });
}

function reset() {
  layout = layouts[narrow.matches ? 'narrow' : 'wide'];
  lamp = { x: layout.lamp[0], y: layout.lamp[1] };
  aspheric = false;
  lenses = layout.lenses.map(([x, R, h]) => ({ x, h, faces: surfaces(x, R, h) }));
  screenX = layout.screen;
  build();
  draw();
}

// Nearest crossing of the ray p + t*d with any lens surface.
function nextHit(p, d) {
  let best = null;
  const keep = (t, hit) => { if (t > 1e-6 && (!best || t < best.t)) best = { t, ...hit }; };
  for (const L of lenses) {
    L.faces.forEach(({ R, k, half }, back) => {
      const side = back ? -1 : 1; // which way the surface curves away from its middle
      // On the surface y^2 = 2 R u - (1 + k) u^2, with u the depth.
      const u0 = side * (p.x - L.x) + half;
      const du = side * d.x;
      const a = d.y * d.y + (1 + k) * du * du;
      const b = p.y * d.y - R * du + (1 + k) * u0 * du;
      const c = p.y * p.y - 2 * R * u0 + (1 + k) * u0 * u0;
      const disc = b * b - a * c;
      if (disc < 0) return;
      const q = -(b + (b < 0 ? -1 : 1) * Math.sqrt(disc));
      for (const t of [q / a, c / q]) {
        const y = p.y + t * d.y;
        const u = u0 + t * du;
        if (!(Math.abs(y) <= L.h && u > -1e-6 && u < half)) continue; // a hyperbola has a second branch, at u < 0
        const nx = side * ((1 + k) * u - R);
        const size = Math.hypot(nx, y);
        keep(t, { nx: nx / size, ny: y / size });
      }
    });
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
  const r = entering ? 1 / GLASS : GLASS;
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

let rayGroup, hitGroup, barGroup, parts, swap;

// The other kind of lens, in the same place.
function swapLens() {
  aspheric = !aspheric;
  show.swapped = true;
  lenses.forEach((L, i) => {
    const [x, R, h] = layout.lenses[i];
    L.faces = surfaces(x, R, h);
  });
  build();
  draw();
}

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
    lamp.x = between(x, 24, first.x - first.faces[0].half - 24);
    lamp.y = between(y, -h / 2 + 50, h / 2 - 50);
  }, 'lamp');
  // Room for a finger: about 48 px wide on a phone
  const finger = narrow.matches ? (24 * w) / (svg.clientWidth || w) : 0;
  el('circle', { class: 'grab', r: Math.max(34, finger) }, source.g);
  el('circle', { class: 'solid', r: 9 }, source.g);
  el('text', { y: label + 18 }, source.g).textContent = 'Lamp';
  parts.push(source);

  lenses.forEach((L, i) => {
    const heights = Array.from({ length: 41 }, (_, k) => L.h * (k / 20 - 1));
    const [front, back] = L.faces.map((face, side) => heights.map((y) => `${((side ? 1 : -1) * (face.half - sag(face, y))).toFixed(2)} ${y.toFixed(2)}`));
    const d = `M${[...front, ...back.reverse()].join('L')}Z`;
    // The glass sits under the rays; a clear copy on top takes the pointer.
    L.shape = el('path', { class: 'lens', d }, glassGroup);
    const p = part(lenses.length > 1 ? `Lens ${i + 1}` : 'Lens', () => ({ x: L.x, y: 0 }), (x) => {
      const before = i ? lenses[i - 1].x + lenses[i - 1].faces[1].half : lamp.x + 20;
      const after = i < lenses.length - 1 ? lenses[i + 1].x - lenses[i + 1].faces[0].half : screenX;
      L.x = between(x, before + L.faces[0].half + 4, after - L.faces[1].half - 4);
    });
    const wide = Math.max(...L.faces.map(({ half }) => half + 8), finger);
    el('rect', { class: 'grab', x: -wide, y: -L.h - 4, width: 2 * wide, height: 2 * L.h + 8 }, p.g);
    el('text', { y: L.h + label + 8 }, p.g).textContent = aspheric ? 'Aspheric lens' : 'Spherical lens';
    parts.push(p);
  });

  const wall = part('Screen', () => ({ x: screenX, y: 0 }), (x) => {
    screenX = between(x, last.x + last.faces[1].half + 4, w - layout.bars - 20);
  });
  const reach = h / 2 - 42;
  el('rect', { class: 'grab', x: -Math.max(24, finger), y: -reach, width: 2 * Math.max(24, finger), height: 2 * reach }, wall.g);
  el('rect', { class: 'solid', x: 0, y: -reach, width: 7, height: 2 * reach }, wall.g);
  el('text', { y: reach + label + 6 }, wall.g).textContent = 'Screen';
  parts.push(wall);

  // The button next to the name of the lens. It moves along with it.
  const px = label / 14;
  const other = `Swap for ${aspheric ? 'a spherical' : 'an aspheric'} lens`;
  swap = el('g', { class: 'swap', role: 'button', tabindex: 0, 'aria-label': other });
  el('title', {}, swap).textContent = other;
  const icon = el('g', { transform: `translate(${66 * px} ${first.h + label * 0.65 + 8}) scale(${px})` }, swap);
  el('rect', { class: 'grab', x: -16, y: -20, width: 44, height: 44 }, icon);
  for (const name of ['arrows edge', 'arrows']) el('path', { class: name, d: 'M-9 -4H8M4 -8L8 -4L4 0M9 4H-8M-4 0L-8 4L-4 8' }, icon);
  swap.addEventListener('click', swapLens);
  swap.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    swapLens();
    swap.focus();
  });

  el('text', { class: 'start', x: 0, y: -reach - 8 }, barGroup).textContent = 'Intensity';
  barGroup.bars = el('path', { class: 'bars' }, barGroup);
}

function drag(g, get, set, eager) {
  const at = (x, y) => new DOMPoint(x, y).matrixTransform(svg.getScreenCTM().inverse());
  let offset;
  draggable(g, {
    eager,
    start(x, y) { stopShow(g); const p = at(x, y); offset = { x: get().x - p.x, y: get().y - p.y }; },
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
  swap.setAttribute('transform', `translate(${lenses[0].x} 0)`);
  for (const { g, get } of parts) {
    const { x, y } = get();
    g.setAttribute('transform', `translate(${x} ${y})`);
    g.setAttribute('aria-valuenow', (x / 10).toFixed(1));
    g.setAttribute('aria-valuetext', `${(x / 10).toFixed(1)} mm along the bench`);
  }
  drawBars();
}

document.getElementById('reset').addEventListener('click', () => { show.swapped = false; reset(); });

// Until someone touches the demo, the lamp, the lens and the screen take turns moving a little from side to side,
// to show that they can be moved. After swapping the lens they do so again, once nobody has touched anything for a while.
const show = { on: !window.matchMedia('(prefers-reduced-motion: reduce)').matches, visible: false, held: false, swapped: false, turn: 0, time: -1200, last: 0, home: null };
const MOVE = 2600, REST = 500, IDLE = 10000; // thousandths of a second

// Whatever was moving goes back to its place, unless it is the part that was just picked up.
function stopShow(held) {
  if (!show.on) return;
  show.on = false;
  const { g, set } = parts[show.turn];
  if (!show.home || g === held) return;
  set(show.home.x, show.home.y);
  draw();
}

let idle;
function waitForRest() {
  clearTimeout(idle);
  if (!show.swapped || show.on || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  idle = setTimeout(() => {
    // Not while someone holds a part, or has one selected with the keyboard.
    if (show.held || svg.querySelector('[role="slider"]:focus-visible')) { waitForRest(); return; }
    Object.assign(show, { on: true, turn: 0, time: 0, home: null, last: performance.now() });
    requestAnimationFrame(playShow);
  }, IDLE);
}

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
  for (const type of ['click', 'keydown', 'input', 'focusin']) demo.addEventListener(type, () => { stopShow(); waitForRest(); });
  // It waits for a finger that may only be scrolling past.
  demo.addEventListener('pointerdown', () => { show.held = true; });
  for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => { show.held = false; });
  for (const type of ['pointerdown', 'pointermove', 'pointerup']) demo.addEventListener(type, waitForRest);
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
