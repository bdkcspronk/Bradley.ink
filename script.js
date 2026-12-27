'use strict';

// A small raytracer: an LED shines on a frosted slide, and a lens makes an image of that on a camera sensor.
// y = 0 is the optical axis. Lengths are in units of the drawing, with mm of them in a millimetre.
const svg = document.getElementById('bench');
let photo = document.getElementById('photo');
const narrow = window.matchMedia('(max-width: 700px)');

const layouts = {
  wide: { w: 900, h: 290, mm: 20, rays: 9, lamp: [40, 0], slide: 205, lens: 495, screen: 855 },
  narrow: { w: 620, h: 210, mm: 13, rays: 7, lamp: [34, 0], slide: 146, lens: 334, screen: 568 },
};

const LENS = 3.4; // half the height of the lens, in mm
const SENSOR = [6.287, 4.712]; // size in mm of a real camera sensor
const BEAM = Math.log(0.5) / Math.log(Math.cos((62.5 * Math.PI) / 180)); // an LED with a beam of 125 degrees

// Refractive index of N-BK7 crown glass, for a wavelength in micrometres (Sellmeier equation)
const index = (l) => Math.sqrt(1 + (1.03961212 * l * l) / (l * l - 0.00600069867) + (0.231792344 * l * l) / (l * l - 0.0200179144) + (1.01046945 * l * l) / (l * l - 103.560653));
const GLASS = index(0.546);

let layout, lamp, slideX, lenses, screenX;
let aspheric = false;

// How deep a lens surface lies at height y, seen from its middle. k is the conic constant: 0 is a sphere.
const sag = ({ R, k }, y) => (y * y / R) / (1 + Math.sqrt(1 - (1 + k) * (y / R) ** 2));

// The two surfaces of the lens, front and back. The aspheric ones are hyperbolas with k = -n^2: the first turns the
// light from the middle of the slide into a parallel beam in the glass, the second brings that together on the screen. That is exact
// for crown glass, with everything in the place where it starts.
function surfaces(x, R, h) {
  const rim = 0.2 * layout.mm; // half the thickness at the edge
  if (!aspheric) return [0, 1].map(() => ({ R, k: 0, half: rim + sag({ R, k: 0 }, h) }));
  return [x - layout.slide, layout.screen - x].map((distance) => {
    const face = { R, k: -(GLASS ** 2), half: 0 };
    for (let i = 0; i < 30; i++) {
      face.half = rim + sag(face, h);
      face.R = (GLASS - 1) * (distance - face.half);
    }
    return face;
  });
}

// The radius of the spherical lens is such that light close to the axis comes together on the sensor.
function ball() {
  const { lens, slide, screen, mm } = layout;
  const f = 1 / (1 / (lens - slide) + 1 / (screen - lens));
  return surfaces(lens, 2 * (GLASS - 1) * f * 0.985, LENS * mm);
}

function reset() {
  layout = layouts[narrow.matches ? 'narrow' : 'wide'];
  lamp = { x: layout.lamp[0], y: layout.lamp[1] };
  aspheric = false;
  slideX = layout.slide;
  lenses = [{ x: layout.lens, h: LENS * layout.mm, faces: ball() }];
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

function trace(from, to) {
  let p = from;
  const size = Math.hypot(to.x - from.x, to.y - from.y);
  let d = { x: (to.x - from.x) / size, y: (to.y - from.y) / size };
  const path = [p];
  for (let i = 0; i < 14; i++) {
    const hit = nextHit(p, d);
    const toScreen = d.x > 0 ? (screenX - p.x) / d.x : Infinity;
    if (toScreen > 0 && toScreen < (hit ? hit.t : Infinity)) {
      const y = p.y + toScreen * d.y;
      return { path: [...path, { x: screenX, y }], y };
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

let rayGroup, parts, swap;

// The other kind of lens, in the same place.
function swapLens() {
  aspheric = !aspheric;
  show.swapped = true;
  lenses[0].faces = ball();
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

  const part = (name, get, set, extra = '') => {
    const g = el('g', { role: 'slider', tabindex: 0, 'aria-label': `${name} position`, 'aria-valuemin': 0, 'aria-valuemax': w / 10, class: extra });
    drag(g, get, set, extra === 'lamp');
    return { g, get, set };
  };
  const between = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const first = lenses[0];
  const last = lenses[lenses.length - 1];
  parts = [];

  const source = part('LED', () => lamp, (x, y) => {
    lamp.x = between(x, 20, slideX - 40);
    lamp.y = between(y, -h / 2 + 30, h / 2 - 30 - label - 12);
  }, 'lamp');
  // Room for a finger: about 48 px wide on a phone
  const finger = narrow.matches ? (24 * w) / (svg.clientWidth || w) : 0;
  el('circle', { class: 'grab', r: Math.max(34, finger) }, source.g);
  el('path', { class: 'solid', d: 'M-13 -17H-5V17H-13Z' }, source.g);
  el('path', { class: 'dome', d: 'M-5 -12A12 12 0 0 1 -5 12Z' }, source.g);
  el('text', { y: label + 24 }, source.g).textContent = 'LED';
  parts.push(source);

  const tall = slideSize();
  const picture = part('Slide', () => ({ x: slideX, y: 0 }), (x) => {
    slideX = between(x, lamp.x + 40, first.x - first.faces[0].half - 14);
  });
  el('rect', { class: 'grab', x: -Math.max(24, finger), y: -tall - 14, width: 2 * Math.max(24, finger), height: 2 * tall + 28 }, picture.g);
  for (const side of [-1, 1]) el('rect', { class: 'solid', x: -4, y: side > 0 ? tall : -tall - 14, width: 8, height: 14 }, picture.g);
  el('rect', { class: 'frosted', x: -2.5, y: -tall, width: 5, height: 2 * tall }, picture.g);
  el('text', { y: tall + 14 + label + 6 }, picture.g).textContent = 'Slide';
  parts.push(picture);

  lenses.forEach((L, i) => {
    const heights = Array.from({ length: 41 }, (_, k) => L.h * (k / 20 - 1));
    const [front, back] = L.faces.map((face, side) => heights.map((y) => `${((side ? 1 : -1) * (face.half - sag(face, y))).toFixed(2)} ${y.toFixed(2)}`));
    const d = `M${[...front, ...back.reverse()].join('L')}Z`;
    // The glass sits under the rays; a clear copy on top takes the pointer.
    L.shape = el('path', { class: 'lens', d }, glassGroup);
    const p = part(lenses.length > 1 ? `Lens ${i + 1}` : 'Lens', () => ({ x: L.x, y: 0 }), (x) => {
      const before = i ? lenses[i - 1].x + lenses[i - 1].faces[1].half : slideX + 6;
      const after = i < lenses.length - 1 ? lenses[i + 1].x - lenses[i + 1].faces[0].half : screenX;
      L.x = between(x, before + L.faces[0].half + 4, after - L.faces[1].half - 4);
    });
    const wide = Math.max(...L.faces.map(({ half }) => half + 8), finger);
    el('rect', { class: 'grab', x: -wide, y: -L.h - 4, width: 2 * wide, height: 2 * L.h + 8 }, p.g);
    el('text', { y: L.h + label + 8 }, p.g).textContent = aspheric ? 'Aspheric lens' : 'Spherical lens';
    parts.push(p);
  });

  const reach = (SENSOR[1] / 2) * layout.mm;
  const wall = part('Sensor', () => ({ x: screenX, y: 0 }), (x) => {
    screenX = between(x, last.x + last.faces[1].half + 4, w - 22);
  });
  el('rect', { class: 'grab', x: -Math.max(24, finger), y: -reach - 24, width: 2 * Math.max(24, finger), height: 2 * reach + 48 }, wall.g);
  el('rect', { class: 'solid', x: 5, y: -reach - 24, width: 9, height: 2 * reach + 48 }, wall.g);
  el('rect', { class: 'chip', x: 0, y: -reach, width: 6, height: 2 * reach }, wall.g);
  el('text', { y: reach + 24 + label + 6 }, wall.g).textContent = 'Sensor';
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

// The slide is a bit larger than what the sensor sees of it.
const slideSize = () => 0.56 * SENSOR[1] * layout.mm * (layout.lens - layout.slide) / (layout.screen - layout.lens);

// However often something moves, it is drawn once per frame.
let waiting = false;
function draw() {
  if (waiting) return;
  waiting = true;
  requestAnimationFrame(() => { waiting = false; paint(); });
}

function paint() {
  rayGroup.replaceChildren();
  const points = (path) => path.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
  const tall = slideSize();
  for (let i = 0; i < 9; i++) {
    el('polyline', { class: 'ray faint', points: points([lamp, { x: slideX, y: tall * (i / 4 - 1) }]) }, rayGroup);
  }
  // From two places on the slide: one end of the picture lands on the other end of the sensor.
  const L = lenses[0];
  for (const side of [-1, 1]) {
    for (let i = 0; i < layout.rays; i++) {
      const to = { x: L.x - L.faces[0].half + sag(L.faces[0], L.h * 0.97), y: 0.97 * L.h * ((2 * i) / (layout.rays - 1) - 1) };
      el('polyline', { class: `ray ${side < 0 ? 'white' : ''}`, points: points(trace({ x: slideX, y: side * tall * 0.6 }, to).path) }, rayGroup);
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
  expose();
}

// The photo. For every pixel of it, rays go back through the lens to the slide, each for a red, a green and a blue
// part of the light. What they find there is how much light arrives. While nothing moves, more and more rays are added.
const PASSES = 90;
let COLS = 160, ROWS = 120, slow = 0;
let sum = new Float32Array(COLS * ROWS * 3);
const chart = { w: 640, h: 480, data: null };
let passes = 0, exposing = false, white = 0;

// The slide: an eye chart
function drawChart() {
  const c = Object.assign(document.createElement('canvas'), { width: chart.w, height: chart.h }), g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff';
  g.fillRect(0, 0, chart.w, chart.h);
  g.fillStyle = '#0a1a13';
  g.textAlign = 'center';
  let y = 42;
  for (const [letters, size] of [['E', 124], ['F P', 88], ['T O Z', 60], ['L P E D', 40], ['P E C F D', 26]]) {
    y += size * 0.72;
    g.font = `700 ${size}px "Familjen Grotesk", sans-serif`;
    g.fillText(letters.split('').join('\u2009'), chart.w / 2, y);
    y += 24;
  }
  const { data } = g.getImageData(0, 0, chart.w, chart.h);
  chart.data = new Float32Array(chart.w * chart.h).map((_, i) => (data[4 * i + 1] / 255) ** 2.2);
}

// One ray per pixel and per colour, through a lens point that differs per pixel and per pass.
const BANDS = [[0.59, 0.05], [0.535, 0.045], [0.458, 0.025]]; // middle and width of what red, green and blue pixels see of the LED
function pass(n, target = sum, only = -1) {
  const { mm } = layout, L = lenses[0], [front, back] = L.faces, tall = slideSize(), scale = chart.h / (2 * tall);
  const width = SENSOR[0] * mm, height = SENSOR[1] * mm;
  const glass = BANDS.map(([l, w]) => index(l + w * (((n * 0.61803) % 1) - 0.5) * 1.6));
  const lampR = 0.7 * mm;
  for (let i = only < 0 ? 0 : only; i < (only < 0 ? COLS * ROWS : only + 1); i++) {
    const col = i % COLS, row = (i / COLS) | 0;
    // Evenly spread numbers (the golden ratio in two dimensions), shifted per pixel
    const u = (n * 0.7548776662 + ((col * 0.7548776662 + row * 0.5698402910) * 7.13)) % 1, v = (n * 0.5698402910 + ((col * 0.3819660113 + row * 0.7236067978) * 5.77)) % 1;
    const py = ((row + ((n * 0.83) % 1)) / ROWS - 0.5) * height, pz = ((col + ((n * 0.47) % 1)) / COLS - 0.5) * width;
    const ring = L.h * Math.sqrt(u), turn = 2 * Math.PI * v;
    const tx = L.x + back.half - sag(back, ring), ty = ring * Math.cos(turn), tz = ring * Math.sin(turn);
    let ax = tx - screenX, ay = ty - py, az = tz - pz;
    const far = 1 / Math.hypot(ax, ay, az);
    ax *= far; ay *= far; az *= far;
    // Normal of the back surface, pointing out of the glass
    const ub = back.half - (tx - L.x);
    let nx = back.R - (1 + back.k) * ub, size = 1 / Math.hypot(nx, ring);
    nx *= size;
    const ny = ty * size, nz = tz * size;
    const cos = -(ax * nx + ay * ny + az * nz);
    if (cos <= 0) continue;
    const got = -ax * far * far * cos / nx; // both ends of the ray seen at an angle
    for (let c = 0; c < 3; c++) {
      const ior = glass[c], q = 1 / ior;
      const m = q * cos - Math.sqrt(1 - q * q * (1 - cos * cos));
      const bx = q * ax + m * nx, by = q * ay + m * ny, bz = q * az + m * nz;
      // To the front surface
      const u0 = tx - L.x + front.half, R = front.R, k1 = 1 + front.k;
      const A = by * by + bz * bz + k1 * bx * bx, B = ty * by + tz * bz - R * bx + k1 * u0 * bx, C = ty * ty + tz * tz - 2 * R * u0 + k1 * u0 * u0;
      const D = B * B - A * C;
      if (D < 0) continue;
      const Q = -(B + (B < 0 ? -1 : 1) * Math.sqrt(D));
      let t = Infinity;
      for (let s = 0; s < 2; s++) {
        const x = s ? C / Q : Q / A, at = u0 + x * bx;
        if (x > 1e-6 && x < t && at > -1e-6 && at < front.half) t = x;
      }
      const hy = ty + t * by, hz = tz + t * bz, uf = u0 + t * bx;
      if (!(hy * hy + hz * hz <= L.h * L.h)) continue;
      let fx = R - k1 * uf;
      const fs = 1 / Math.hypot(fx, hy, hz);
      fx *= fs;
      const fy = -hy * fs, fz = -hz * fs; // points into the glass, against the ray
      const cf = -(bx * fx + by * fy + bz * fz), kf = 1 - ior * ior * (1 - cf * cf);
      if (kf < 0) continue; // reflected inside the glass
      const mf = ior * cf - Math.sqrt(kf);
      const ox = ior * bx + mf * fx, oy = ior * by + mf * fy, oz = ior * bz + mf * fz;
      if (ox >= 0) continue;
      const w = (slideX - (L.x - front.half + uf)) / ox;
      const sy = hy + w * oy, sz = hz + w * oz;
      const px = (sz * scale + chart.w / 2) | 0, pyy = (sy * scale + chart.h / 2) | 0;
      if (px < 0 || pyy < 0 || px >= chart.w || pyy >= chart.h) continue;
      // Light of the LED on that spot of the slide, which the frosted glass spreads in all directions
      const lx = slideX - lamp.x, r2 = lx * lx + (sy - lamp.y) ** 2 + sz * sz, tilt = lx / Math.sqrt(r2);
      target[3 * i + c] += (got * layout.mm ** 4 * tilt ** (1 + BEAM) * chart.data[pyy * chart.w + px]) / (r2 + lampR * lampR);
    }
  }
}

function develop() {
  const g = photo.getContext('2d'), image = g.createImageData(COLS, ROWS);
  // The image is upside down on the sensor. A camera turns it around, and so does this.
  for (let i = 0; i < COLS * ROWS; i++) {
    const j = COLS * ROWS - 1 - i;
    for (let c = 0; c < 3; c++) image.data[4 * i + c] = 255 * Math.min(1, (sum[3 * j + c] / passes) * white) ** (1 / 2.2);
    image.data[4 * i + 3] = 255;
  }
  g.putImageData(image, 0, 0);
}

// The same on the graphics card, which traces all the pixels at once: a few rays each while something moves,
// and many as soon as it stops. Without a graphics card the processor does it, with the functions above.
const SHADER = `#version 300 es
precision highp float;
uniform sampler2D chart;
uniform vec4 face[2]; // R, conic constant, half the thickness, for the front and the back
uniform vec4 place;   // x of the lens, the sensor and the slide, and half the height of the lens
uniform vec4 lamp;    // x, y, size, beam
uniform vec4 size;    // width and height of the sensor and of the slide
uniform vec3 glass[2]; // refractive index for red, green and blue: at the start and at the end of each band
uniform float white, mm;
uniform vec2 pixels;
uniform int rays;
out vec4 colour;
float sag(vec4 f, float y) { return y * y / f.x / (1. + sqrt(1. - (1. + f.y) * y * y / (f.x * f.x))); }
void main() {
  vec2 cell = floor(gl_FragCoord.xy);
  float shift = fract(52.9829189 * fract(dot(cell, vec2(.06711056, .00583715))));
  float other = fract(52.9829189 * fract(dot(cell + 47., vec2(.00583715, .06711056))));
  vec3 light = vec3(0);
  for (int i = 0; i < rays; i++) {
    float n = float(i);
    vec2 uv = fract(n * vec2(.7548776662, .5698402910) + vec2(shift, other));
    vec2 at = (cell + fract(n * vec2(.47, .83) + shift)) / pixels - .5;
    vec3 p = vec3(place.y, at.y * size.y, -at.x * size.x);
    float ring = place.w * sqrt(uv.x), turn = 6.2831853 * uv.y;
    float depth = sag(face[1], ring);
    vec3 q = vec3(place.x + face[1].z - depth, ring * cos(turn), ring * sin(turn));
    vec3 a = q - p;
    float far = 1. / length(a);
    a *= far;
    vec3 normal = normalize(vec3(face[1].x - (1. + face[1].y) * depth, q.yz));
    float cosine = -dot(a, normal);
    if (cosine <= 0.) continue;
    float got = -a.x * far * far * cosine / normal.x;
    vec3 ior = mix(glass[0], glass[1], fract(n * .61803 + other));
    for (int c = 0; c < 3; c++) {
      float e = 1. / ior[c];
      vec3 b = e * a + (e * cosine - sqrt(1. - e * e * (1. - cosine * cosine))) * normal;
      float u0 = q.x - place.x + face[0].z, R = face[0].x, k = 1. + face[0].y;
      float A = dot(b.yz, b.yz) + k * b.x * b.x, B = dot(q.yz, b.yz) - R * b.x + k * u0 * b.x, C = dot(q.yz, q.yz) - 2. * R * u0 + k * u0 * u0;
      float D = B * B - A * C;
      if (D < 0.) continue;
      float Q = -(B + (B < 0. ? -1. : 1.) * sqrt(D)), t = 1e9;
      for (int s = 0; s < 2; s++) {
        float x = s == 0 ? Q / A : C / Q, u = u0 + x * b.x;
        if (x > 1e-3 && x < t && u > -1e-3 && u < face[0].z) t = x;
      }
      if (t > 1e8) continue;
      vec3 h = q + t * b;
      if (dot(h.yz, h.yz) > place.w * place.w) continue;
      vec3 f = normalize(vec3(R - k * (u0 + t * b.x), -h.yz));
      float cf = -dot(b, f), kf = 1. - ior[c] * ior[c] * (1. - cf * cf);
      if (kf < 0.) continue;
      vec3 o = ior[c] * b + (ior[c] * cf - sqrt(kf)) * f;
      if (o.x >= 0.) continue;
      vec2 on = h.yz + (place.z - h.x) / o.x * o.yz;
      vec2 spot = on.yx / size.zw + .5;
      if (spot != clamp(spot, 0., 1.)) continue;
      vec3 way = vec3(place.z - lamp.x, on.x - lamp.y, on.y);
      float r2 = dot(way, way);
      light[c] += got * pow(way.x / sqrt(r2), 1. + lamp.w) * textureLod(chart, spot, 1.).r / (r2 + lamp.z * lamp.z);
    }
  }
  colour = vec4(pow(min(light * mm * mm * mm * mm * white / float(rays), 1.), vec3(1. / 2.2)), 1);
}`;

let gpu = null;
// A canvas keeps its first kind of context, so the processor needs a new one.
function newCanvas() {
  const fresh = photo.cloneNode();
  photo.replaceWith(fresh);
  photo = fresh;
}

function startGpu() {
  const gl = photo.getContext('webgl2', { alpha: false, antialias: false, failIfMajorPerformanceCaveat: true });
  if (!gl) return;
  // Some computers only imitate a graphics card, which is slower than the processor by itself.
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  if (/swiftshader|llvmpipe|software|basic render/i.test(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))) { newCanvas(); return; }
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, '#version 300 es\nvoid main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0, 1); }'], [gl.FRAGMENT_SHADER, SHADER]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    if (gl.isContextLost()) return;
    newCanvas();
    return;
  }
  gl.useProgram(program);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, chart.w, chart.h, 0, gl.RED, gl.UNSIGNED_BYTE, Uint8Array.from(chart.data, (v) => 255 * v));
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gpu = { gl, at: (name) => gl.getUniformLocation(program, name) };
  if (!photo.dataset.watched) {
    photo.dataset.watched = 'yes';
    photo.addEventListener('webglcontextlost', (e) => e.preventDefault());
    photo.addEventListener('webglcontextrestored', () => { startGpu(); expose(); });
  }
}

function shine(rays) {
  const { gl, at } = gpu, { mm } = layout, wide = quality.wide, high = wide * 0.75;
  if (photo.width !== wide || photo.height !== high) Object.assign(photo, { width: wide, height: high });
  gl.viewport(0, 0, wide, high);
  const L = lenses[0], tall = 2 * slideSize();
  const band = (side) => BANDS.map(([l, w]) => index(l + 0.8 * side * w));
  gl.uniform4fv(at('face'), L.faces.flatMap(({ R, k, half }) => [R, k, half, 0]));
  gl.uniform4f(at('place'), L.x, screenX, slideX, L.h);
  gl.uniform4f(at('lamp'), lamp.x, lamp.y, 0.7 * mm, BEAM);
  gl.uniform4f(at('size'), SENSOR[0] * mm, SENSOR[1] * mm, (tall * chart.w) / chart.h, tall);
  gl.uniform3fv(at('glass'), [...band(-1), ...band(1)]);
  gl.uniform1f(at('white'), white);
  gl.uniform1f(at('mm'), mm);
  gl.uniform2f(at('pixels'), wide, high);
  gl.uniform1i(at('rays'), rays);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

let settle;
const quality = { rays: 32, wide: 240, late: 0, last: 0 };
function expose() {
  if (!white) return;
  if (gpu) {
    clearTimeout(settle);
    // If the frames come too slowly while something moves, make do with fewer rays, and then with fewer pixels.
    const now = performance.now(), took = now - quality.last;
    quality.last = now;
    if (took < 120) quality.late = took > 24 ? quality.late + 1 : Math.max(0, quality.late - 1);
    if (quality.late > 4) {
      quality.late = 0;
      if (quality.rays > 12) quality.rays /= 2; else quality.wide = 160;
    }
    shine(quality.rays);
    settle = setTimeout(shine, 140, quality.rays * 8);
    return;
  }
  sum.fill(0);
  passes = 0;
  if (!exposing) { exposing = true; requestAnimationFrame(shoot); }
}

function shoot() {
  const start = performance.now();
  do pass(passes++); while (performance.now() - start < 6 && passes < PASSES);
  // A slow phone gets a photo with fewer pixels, so that everything keeps moving smoothly.
  slow = performance.now() - start > 12 ? slow + 1 : 0;
  if (slow > 5 && COLS > 80) {
    COLS = photo.width = COLS === 160 ? 112 : 80;
    ROWS = photo.height = COLS * 0.75;
    sum = new Float32Array(COLS * ROWS * 3);
    passes = slow = 0;
    pass(passes++);
  }
  develop();
  if (passes < PASSES) requestAnimationFrame(shoot); else exposing = false;
}

photo.width = COLS;
photo.height = ROWS;
document.fonts.load('700 40px "Familjen Grotesk"').finally(() => {
  drawChart();
  // Exposure: white on the slide comes out just white, with everything in its place.
  const now = chart.data, test = new Float32Array(sum.length), middle = 3 * (COLS * (ROWS >> 1) + (COLS >> 1));
  chart.data = new Float32Array(now.length).fill(1);
  for (let n = 0; n < 400; n++) pass(n, test, middle / 3);
  white = (0.86 * 400) / test[middle + 1];
  chart.data = now;
  startGpu();
  expose();
});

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
  new IntersectionObserver((entries) => {
    const entry = entries.at(-1);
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
