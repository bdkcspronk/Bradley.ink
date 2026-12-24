'use strict';

// A small 2D raytracer. Units are tenths of a millimetre; y = 0 is the optical axis.
// Glass data: Schott N-BK7 (crown) and F2 (flint) at the hydrogen C and F lines.
const svg = document.getElementById('bench');
const readout = document.getElementById('readout');
const narrow = window.matchMedia('(max-width: 700px)');

const colours = ['red', 'blue']; // 656 nm and 486 nm
const crown = [1.51432, 1.52238];
const flint = [1.61503, 1.63208];

// A surface is [position from the middle of the lens, curvature, conic constant, a4, a6, a8].
// The numbers come from minimising the red and blue spot on the screen for each type of lens.
const designs = {
  achromat: [
    { glass: [flint, crown], surfaces: [
      [-50.2824, -0.00266784],
      [-41.2824, 0.003107889],
      [50.2824, -0.00860115, -0.8622246, -1.786055, -5.496953, -2.369262],
    ] },
    { glass: [crown, flint], surfaces: [
      [-52.54018, 0.006302565, -0.8184812, 6.426392, -1.196963, -0.5304352],
      [43.54018, -0.006169066],
      [52.54018, 0.001089694],
    ] },
  ],
  single: [
    { glass: [crown], surfaces: [
      [-25.01738, 0.0022],
      [25.01738, -0.006187883, -1.711213, 0.4808671, 5.463087],
    ] },
    { glass: [crown], surfaces: [
      [-16.66485, 0.001418508, 4.233771, 11.03469, -3.033967],
      [16.66485, -0.0016],
    ] },
  ],
};
const APERTURE = 112; // half the height of a lens
const FAN = 0.345; // steepest ray from the lamp, in radians
const RAYS = 13; // per colour
const REACH = 141; // half the height of the screen

// The part of the bench in view.
const frames = {
  wide: { left: 0, right: 1280, top: -183, bottom: 183 },
  narrow: { left: 36, right: 1250, top: -165, bottom: 215 },
};

let frame, lamp, lenses, screenX;
let design = 'achromat';

function reset() {
  frame = frames[narrow.matches ? 'narrow' : 'wide'];
  lamp = { x: 110, y: 0 };
  lenses = [{ x: 395 }, { x: 760 }];
  screenX = 1160;
  build();
  draw();
}

// How far a surface bends away from flat at height y, and its slope there.
function bulge([, c, conic = 0, a4 = 0, a6 = 0, a8 = 0], y) {
  const u = Math.max(-APERTURE, Math.min(APERTURE, y));
  const q = Math.sqrt(1 - (1 + conic) * c * c * u * u);
  const w = (u / APERTURE) ** 2;
  return {
    depth: (c * u * u) / (1 + q) + w * w * (a4 + w * (a6 + w * a8)),
    slope: (c * u) / q + (w * u * (4 * a4 + w * (6 * a6 + w * 8 * a8))) / APERTURE ** 2,
  };
}

// Follow one ray through every surface in turn, bending it with Snell's law.
function trace(angle, colour) {
  let x = lamp.x, y = lamp.y;
  let dx = Math.cos(angle), dy = Math.sin(angle);
  const path = [[x, y]];
  lenses.forEach((lens, k) => {
    const { surfaces, glass } = designs[design][k];
    const index = [1, ...glass.map((g) => g[colour]), 1];
    for (let i = 0; i < surfaces.length; i++) {
      if (path.done) return;
      const surface = surfaces[i];
      const vertex = lens.x + surface[0];
      let t = (vertex - x) / dx;
      for (let n = 0; n < 8; n++) {
        const { depth, slope } = bulge(surface, y + t * dy);
        t -= (x + t * dx - vertex - depth) / (dx - slope * dy);
      }
      const hy = y + t * dy;
      if (Math.abs(hy) > APERTURE) {
        if (i === 0) return; // misses this lens and carries on past it
        path.push([x + (Math.sign(dy) * APERTURE - y) / dy * dx, Math.sign(dy) * APERTURE]);
        path.done = true; // absorbed by the ground edge
        return;
      }
      x += t * dx;
      y = hy;
      path.push([x, y]);
      const { slope } = bulge(surface, y);
      const nx = 1 / Math.hypot(1, slope), ny = -slope * nx;
      const cos = dx * nx + dy * ny;
      const r = index[i] / index[i + 1];
      const k2 = 1 - r * r * (1 - cos * cos);
      if (k2 < 0) { path.done = true; return; } // totally reflected
      const m = Math.sqrt(k2) - r * cos;
      dx = r * dx + m * nx;
      dy = r * dy + m * ny;
    }
  });
  if (path.done) return { path };
  const end = y + ((screenX - x) * dy) / dx;
  if (Math.abs(end) <= REACH) return { path: [...path, [screenX, end]], y: end };
  return { path: [...path, [x + 3000 * dx, y + 3000 * dy]] };
}

function el(tag, attrs, parent = svg) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const key in attrs) node.setAttribute(key, attrs[key]);
  parent.append(node);
  return node;
}

let rayGroup, parts;

function build() {
  const w = frame.right - frame.left;
  const px = w / (svg.clientWidth || w); // bench units in one screen pixel
  const label = 14 * px; // names stay 14 px on any screen
  svg.replaceChildren();
  svg.setAttribute('viewBox', `${frame.left} ${frame.top} ${w} ${frame.bottom - frame.top}`);
  svg.style.setProperty('--label', `${label}px`);
  el('line', { class: 'axis', x1: frame.left, x2: frame.right, y1: 0, y2: 0 });
  const glassGroup = el('g', {});
  rayGroup = el('g', { 'aria-hidden': 'true' });

  const part = (name, get, set, extra = '') => {
    const g = el('g', { role: 'slider', tabindex: 0, 'aria-label': `${name} position`, 'aria-valuemin': 0, 'aria-valuemax': 128, class: extra });
    drag(g, get, set);
    return { g, get };
  };
  const between = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const ROOM = 66; // half the thickness of the thickest lens, plus a gap
  parts = [];

  const source = part('Lamp', () => lamp, (x, y) => {
    lamp.x = between(x, frame.left + 24 * px, lenses[0].x - ROOM - 20);
    lamp.y = between(y, -110, 110);
  }, 'lamp');
  el('circle', { class: 'grab', r: Math.max(34, 24 * px) }, source.g);
  el('circle', { class: 'solid', r: Math.max(9, 5 * px) }, source.g);
  el('text', { y: label + Math.max(18, 9 * px) }, source.g).textContent = 'Lamp';
  parts.push(source);

  lenses.forEach((lens, k) => {
    const { surfaces } = designs[design][k];
    const outline = (surface) => Array.from({ length: 41 }, (_, i) => {
      const y = APERTURE * (i / 20 - 1);
      return `${(surface[0] + bulge(surface, y).depth).toFixed(2)} ${y.toFixed(1)}`;
    });
    lens.shapes = surfaces.slice(1).map((back, i) => {
      const d = `M${[...outline(surfaces[i]), ...outline(back).reverse()].join('L')}Z`;
      return el('path', { class: designs[design][k].glass[i] === flint ? 'lens flint' : 'lens', d }, glassGroup);
    });
    // The glass sits under the rays; a clear copy on top takes the pointer.
    const p = part(`Lens ${k + 1}`, () => ({ x: lens.x, y: 0 }), (x) => {
      const before = k ? lenses[k - 1].x + 2 * ROOM : lamp.x + ROOM + 20;
      const after = k < lenses.length - 1 ? lenses[k + 1].x - 2 * ROOM : screenX - ROOM;
      lens.x = between(x, before, after);
    });
    el('rect', { class: 'grab', x: -ROOM, y: -APERTURE - 4, width: 2 * ROOM, height: 2 * APERTURE + 8 }, p.g);
    el('text', { y: APERTURE + label + 6 }, p.g).textContent = design === 'achromat' ? 'Achromat' : 'Lens';
    parts.push(p);
  });

  const wall = part('Screen', () => ({ x: screenX, y: 0 }), (x) => {
    screenX = between(x, lenses[1].x + ROOM, frame.right - 28 * px);
  });
  const grip = Math.max(24, 20 * px);
  el('rect', { class: 'grab', x: -grip, y: -REACH, width: 2 * grip, height: 2 * REACH }, wall.g);
  el('rect', { class: 'solid', x: 0, y: -REACH, width: 7, height: 2 * REACH }, wall.g);
  el('text', { y: REACH + label + 3 }, wall.g).textContent = 'Screen';
  parts.push(wall);
}

function drag(g, get, set) {
  let grip = null;
  const at = (e) => new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
  g.addEventListener('pointerdown', (e) => {
    const p = at(e);
    grip = { x: get().x - p.x, y: get().y - p.y };
    g.setPointerCapture(e.pointerId);
  });
  g.addEventListener('pointermove', (e) => {
    if (!grip) return;
    const p = at(e);
    set(p.x + grip.x, p.y + grip.y);
    draw();
  });
  for (const type of ['pointerup', 'pointercancel']) g.addEventListener(type, () => { grip = null; });
  g.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }[e.key];
    if (!step) return;
    e.preventDefault();
    set(get().x + step[0], get().y + step[1]);
    draw();
  });
}

function draw() {
  rayGroup.replaceChildren();
  const landed = [];
  for (let i = 0; i < RAYS; i++) {
    colours.forEach((name, colour) => {
      const { path, y } = trace(FAN * ((2 * i) / (RAYS - 1) - 1), colour);
      el('polyline', { class: `ray ${name}`, points: path.map((p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(' ') }, rayGroup);
      if (y !== undefined) landed.push(y);
    });
  }
  for (const lens of lenses) for (const shape of lens.shapes) shape.setAttribute('transform', `translate(${lens.x} 0)`);
  for (const { g, get } of parts) {
    const { x, y } = get();
    g.setAttribute('transform', `translate(${x} ${y})`);
    g.setAttribute('aria-valuenow', (x / 10).toFixed(1));
    g.setAttribute('aria-valuetext', `${(x / 10).toFixed(1)} mm along the bench`);
  }
  const low = Math.min(...landed), high = Math.max(...landed);
  readout.textContent = landed.length
    ? `${landed.length} of ${2 * RAYS} rays land within ${((high - low) / 10).toFixed(2)} mm`
    : 'No rays reach the screen';
}

for (const input of document.querySelectorAll('input[name="lens"]')) {
  if (input.checked) design = input.value;
  input.addEventListener('change', () => { design = input.value; build(); draw(); });
}
document.getElementById('reset').addEventListener('click', () => {
  design = 'achromat';
  document.querySelector('input[name="lens"][value="achromat"]').checked = true;
  reset();
});
narrow.addEventListener('change', reset);
window.addEventListener('resize', () => { build(); draw(); });
reset();
