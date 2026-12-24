'use strict';

// A small 2D raytracer. Units are tenths of a millimetre; y = 0 is the optical axis.
// Glass data: Schott N-BK7 (crown) and F2 (flint) at the hydrogen C and F lines.
const svg = document.getElementById('bench');
const readout = document.getElementById('readout');
const narrow = window.matchMedia('(max-width: 700px)');

const colours = ['red', 'blue']; // 656 nm and 486 nm
const crown = [1.51432, 1.52238];
const flint = [1.61503, 1.63208];

// Surfaces are [position from the middle of the lens, radius]. The radii come from minimising
// the red and blue spot on the screen. Both sets are the best of their kind for this bench.
const designs = {
  achromat: [
    { surfaces: [[-46.55, -6743.06], [-37.55, 238.53], [46.55, -150.11]], glass: [flint, crown] },
    { surfaces: [[-60.92, 214.47], [51.92, -120.96], [60.92, -576.93]], glass: [crown, flint] },
  ],
  single: [
    { surfaces: [[-22.68, 328.59], [22.68, -328.59]], glass: [crown] },
    { surfaces: [[-18.47, 413.23], [18.47, -413.23]], glass: [crown] },
  ],
};
const APERTURE = 112; // half the height of a lens
const FAN = 0.345; // steepest ray from the lamp, in radians
const RAYS = 13; // per colour
const REACH = 141; // half the height of the screen

// The part of the bench in view, and where the close-up sits.
const frames = {
  wide: { left: 0, right: 1280, top: -183, bottom: 183, lens: { x: 1010, y: -117, r: 58, zoom: 4 } },
  narrow: { left: 36, right: 1250, top: -500, bottom: 215, lens: { x: 1040, y: -335, r: 150, zoom: 10 } },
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

const bulge = (R, y) => R - Math.sign(R) * Math.sqrt(R * R - y * y);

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
      const [offset, R] = surfaces[i];
      const cx = lens.x + offset + R;
      const ox = x - cx;
      const b = ox * dx + y * dy;
      const disc = b * b - (ox * ox + y * y - R * R);
      const t = -b - Math.sign(R) * Math.sqrt(Math.max(disc, 0));
      const hy = y + t * dy;
      if (disc < 0 || Math.abs(hy) > APERTURE) {
        if (i === 0) return; // misses this lens and carries on past it
        path.push([x + (Math.sign(dy) * APERTURE - y) / dy * dx, Math.sign(dy) * APERTURE]);
        path.done = true; // absorbed by the ground edge
        return;
      }
      x += t * dx;
      y = hy;
      path.push([x, y]);
      let nx = (x - cx) / R, ny = y / R;
      let cos = dx * nx + dy * ny;
      if (cos < 0) { nx = -nx; ny = -ny; cos = -cos; }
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

let rayGroup, closeUp, parts;

function build() {
  const w = frame.right - frame.left;
  const px = w / (svg.clientWidth || w); // bench units in one screen pixel
  const label = 14 * px; // names stay 14 px on any screen
  svg.replaceChildren();
  svg.setAttribute('viewBox', `${frame.left} ${frame.top} ${w} ${frame.bottom - frame.top}`);
  svg.style.setProperty('--label', `${label}px`);
  el('line', { class: 'axis', x1: frame.left, x2: frame.right, y1: 0, y2: 0 });
  const glassGroup = el('g', {});
  rayGroup = el('g', { id: 'rays', 'aria-hidden': 'true' });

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
    const edge = ([offset, R]) => (offset + bulge(R, APERTURE)).toFixed(2);
    const arc = ([, R], to) => `A${Math.abs(R)} ${Math.abs(R)} 0 0 ${(R > 0) === (to < 0) ? 1 : 0} `;
    lens.shapes = surfaces.slice(1).map((back, i) => {
      const front = surfaces[i];
      const d = `M${edge(front)} ${APERTURE}${arc(front, -1)}${edge(front)} ${-APERTURE}H${edge(back)}${arc(back, 1)}${edge(back)} ${APERTURE}Z`;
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

  // Close-up of where the rays meet the screen
  const c = frame.lens;
  const g = el('g', { class: 'closeup', 'aria-hidden': 'true' });
  el('circle', { cx: c.x, cy: c.y, r: c.r }, el('clipPath', { id: 'closeup-clip' }, g));
  closeUp = {
    leads: [el('line', {}, g), el('line', {}, g)],
    ring: el('circle', { class: 'ring', cx: c.x, cy: c.y, r: c.r }, g),
  };
  const inside = el('g', { 'clip-path': 'url(#closeup-clip)' }, g);
  closeUp.view = el('use', { href: '#rays' }, inside);
  el('rect', { class: 'solid', x: c.x + c.r * 0.5, y: c.y - c.r, width: c.r, height: 2 * c.r }, inside);
  el('circle', { class: 'rim', cx: c.x, cy: c.y, r: c.r }, g);
  el('text', { class: 'end', x: c.x - c.r - 8 * px, y: c.y - (narrow.matches ? 0 : 28) }, g).textContent = `Close-up, ${c.zoom}×`;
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
  const middle = landed.length ? (low + high) / 2 : 0;
  const c = frame.lens;
  const zoomed = c.r / c.zoom;
  closeUp.view.setAttribute('transform', `translate(${c.x + c.r * 0.5} ${c.y}) scale(${c.zoom}) translate(${-screenX} ${-middle})`);
  closeUp.leads.forEach((line, i) => {
    const attrs = { x1: c.x + (i ? c.r * 0.9 : -c.r * 0.3), y1: c.y + c.r * (i ? 0.43 : 0.95), x2: screenX, y2: middle + (i ? 1 : -1) * zoomed * 0.3 };
    for (const key in attrs) line.setAttribute(key, attrs[key]);
  });
  readout.textContent = landed.length
    ? `${landed.length} of ${2 * RAYS} rays land within ${((high - low) / 10).toFixed(1)} mm`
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
