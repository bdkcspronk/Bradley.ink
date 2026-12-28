'use strict';

// A particle hit in a tank of liquid xenon, with everything that follows shown at once: hit after hit in the same
// spot, so the light keeps flying out and the electrons keep drifting up. Drag the hit and all of it moves along.
// The size is the published one: 133 cm wide and 149 cm deep.
{
  const RADIUS = 66.4, DEPTH = 148.6;
  const FLAT = 0.2; // how flat the round ends look
  const svg = document.getElementById('tank');
  const LIT = [255, 255, 255], DARK = [13, 85, 53];
  const mix = (c, a) => `rgb(${c.map((v, i) => Math.round(DARK[i] + (v - DARK[i]) * a)).join(' ')})`;
  const hit = { x: 24, depth: 104 };
  // The picture has three layers: what changes with the hit, what flows all the time, and the close-ups.
  const [still, flow, front] = ['still', 'flow', 'front'].map((name) => {
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('class', name);
    return svg.appendChild(g);
  });
  let clock = 0; // seconds of flowing

  const sensors = [];
  for (let row = -6; row <= 6; row++) {
    for (let col = -9; col <= 9; col++) {
      const x = 11.6 * (col + row / 2), y = 11.6 * row * Math.sqrt(0.75);
      if (Math.hypot(x, y) < RADIUS - 5) sensors.push([x, y]);
    }
  }
  const chance = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

  let at; // the layout, in pixels
  function layout() {
    const W = Math.min(1400, svg.clientWidth);
    const small = W < 780;
    const width = small ? Math.min(230, W * 0.56) : Math.min(420, W * 0.42);
    const near = W < 310 ? 80 : W < 780 ? 94 : W < 900 ? 102 : 116; // size of the close-up of the hit
    const left = small ? 2 : Math.max(2 * near + 24, W * 0.255);
    const k = width / 2 / RADIUS; // pixels per cm
    const rx = width / 2, ry = rx * FLAT;
    const top = ry + (small ? 4 : 14);
    const gap = small ? 34 : 54; // the gas, drawn larger than it is
    const surface = top + gap;
    const bottom = surface + DEPTH * k;
    at = { W, H: Math.ceil(small ? bottom + ry + 4 * near + 206 : Math.max(576, bottom + ry + 10)), small, left, k, rx, ry, cx: left + rx, top, surface, bottom, right: left + width };
    const r = small ? near : 102;
    at.hit = small ? { x: r + 2, y: bottom + ry + 34 + r, r } : { x: near + 2, y: at.H - near - 118, r: near };
    at.gas = small ? { x: r + 2, y: bottom + ry + 202 + 3 * r, r } : { x: Math.min(W - r - 2, at.right + 50 + r), y: top + 92, r };
    at.light = small ? { x: 2, y: bottom + ry + 34 + 2 * r + 42, size: Math.min(1, (W - 6) / 286) } : { x: at.gas.x - r, y: at.gas.y + r + 122, size: Math.min(1, (W - at.gas.x + r - 4) / 286) };
  }
  const px = (x) => at.cx + x * at.k;
  const py = (depth, y = 0) => at.surface + depth * at.k + y * at.k * FLAT;
  const f = (v) => v.toFixed(1);
  // Light, drawn as a short wave from (x, y) in the direction (dx, dy)
  function wave(x, y, dx, dy, long = 26, high = 3.4, opacity = 1) {
    const size = Math.hypot(dx, dy) || 1, ux = dx / size, uy = dy / size, turns = Math.max(2, Math.round(long / 8.5));
    let d = '';
    for (let i = 0; i <= turns * 8; i++) {
      const part = i / (turns * 8), side = high * Math.sin(part * turns * 2 * Math.PI) * Math.sin(part * Math.PI) ** 0.5;
      d += `${i ? 'L' : 'M'}${f(x + part * long * ux - side * uy)} ${f(y + part * long * uy + side * ux)}`;
    }
    return `<path class="wave" d="${d}" opacity="${f(opacity)}"/>`;
  }

  const texts = (add) => (x, y, lines, more = '') => add(`<text ${more}>${lines.map((l, i) => `<tspan x="${f(x)}" y="${f(y + i * 21)}"${l.startsWith('*') ? ' font-weight="700"' : ''}>${l.replace('*', '')}</tspan>`).join('')}</text>`);
  // The same wave, made once and then only moved, because there are many of them
  const shapes = {};
  function ripple(x, y, angle, long, high, opacity) {
    const d = (shapes[`${long} ${high}`] ||= wave(0, 0, 1, 0, long, high).match(/ d="([^"]*)"/)[1]);
    return `<path class="wave" d="${d}" transform="translate(${f(x)} ${f(y)}) rotate(${f((angle * 180) / Math.PI)})" opacity="${opacity.toFixed(2)}"/>`;
  }
  // From 0 to 1 while v goes from low to high
  const ramp = (v, low, high) => Math.max(0, Math.min(1, (v - low) / (high - low)));

  // Everything that only changes when the hit moves
  function draw() {
    const { W, H, small, k, rx, ry, cx, top, surface, bottom } = at;
    const hx = px(hit.x), hy = py(hit.depth);
    const parts = [];
    const add = (s) => parts.push(s);
    const text = texts(add);
    const disc = (y, more) => `<ellipse cx="${f(cx)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(ry)}" ${more}/>`;

    add(`<defs>
      <radialGradient id="glow"><stop offset="0" stop-color="#fff"/><stop offset=".25" stop-color="#fff" stop-opacity=".95"/><stop offset=".55" stop-color="#fff" stop-opacity=".38"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
      <clipPath id="inside"><path d="M${f(cx - rx)} ${f(top)}A${f(rx)} ${f(ry)} 0 0 1 ${f(cx + rx)} ${f(top)}V${f(bottom)}A${f(rx)} ${f(ry)} 0 0 1 ${f(cx - rx)} ${f(bottom)}Z"/></clipPath></defs>`);
    // The tank
    add(`<path class="body" d="M${f(cx - rx)} ${f(top)}A${f(rx)} ${f(ry)} 0 0 1 ${f(cx + rx)} ${f(top)}V${f(bottom)}A${f(rx)} ${f(ry)} 0 0 1 ${f(cx - rx)} ${f(bottom)}Z"/>`);
    add(`<g clip-path="url(#inside)"><path fill="#fff" opacity=".07" d="M${f(cx - rx)} ${f(surface)}A${f(rx)} ${f(ry)} 0 0 0 ${f(cx + rx)} ${f(surface)}V${H}H${f(cx - rx)}Z"/>`);

    // Sensors at the bottom see the first flash: spread out, and a bit more below the hit.
    const below = DEPTH - hit.depth + 30;
    const dish = (x, y, base, colour, a) => add(`<ellipse cx="${f(px(x))}" cy="${f(base + y * k * FLAT)}" rx="${f(4.9 * k)}" ry="${f(4.9 * k * FLAT)}" fill="${mix(colour, a)}" stroke="#5fae88" stroke-width=".8"/>`);
    for (const [x, y] of sensors) {
      const r2 = (x - hit.x) ** 2 + y * y;
      dish(x, y, bottom, LIT, 0.08 + 0.5 * (below ** 3 / (below * below + r2) ** 1.5) * Math.min(1, 75 / below + 0.25));
    }
    // Sensors at the top see the second flash: very bright right above it.
    for (const [x, y] of sensors) {
      const r2 = (x - hit.x) ** 2 + y * y;
      dish(x, y, top, LIT, 0.03 + 0.97 / (1 + r2 / 230) ** 1.5);
    }
    add(disc(surface, 'class="surface"'));

    // The two flashes
    add(`<ellipse cx="${f(hx)}" cy="${f(surface - 6)}" rx="${f(27 * k)}" ry="${f(12 * k)}" fill="url(#glow)"/>`);
    add(`<circle cx="${f(hx)}" cy="${f(hy)}" r="${f(13 * k)}" fill="url(#glow)"/><circle class="ring" cx="${f(hx)}" cy="${f(hy)}" r="${small ? 17 : 22}"/></g>`);
    add(disc(top, 'class="rim"'));
    // The particle
    const from = small ? [Math.min(W - (W < 340 ? 62 : 74), at.right + 110), surface + 74] : [104, top + 118];
    at.from = from;
    add(`<circle cx="${f(from[0])}" cy="${f(from[1])}" r="${small ? 4 : 5.5}" fill="#fff"/>`);

    if (small) {
      const x = at.right + (W < 340 ? 8 : 14);
      text(x, Math.max(16, top - 4), W < 340 ? ['*The sensors', '*above the', '*hit glow', '*brightest'] : ['*The sensors', '*above the hit', '*glow brightest']);
      const side = hit.x > 0 ? -1 : 1;
      add(number(1, hx + side * 21, hy + 21) + number(2, hx + side * 38, surface - 6));
      text(from[0] - 14, from[1] + 28, ['*A particle', 'comes in']);
    } else {
      const middle = (hy + surface) / 2, right = hit.x < 0;
      text(0, top - 12, ['*The sensors above the', '*hit glow the brightest']);
      text(0, from[1] - 48, ['*A particle comes in', 'from outside the tank']);
      if (hy - surface > 100) text(hx + (right ? 1 : -1) * 13 * k, middle, ['*Loose electrons', 'are pulled up'], `class="on"${right ? '' : ' text-anchor="end"'}`);
    }
    if (!small) add(zoom(at.hit, hx, hy) + zoom(at.gas, hx, surface - 6));
    still.innerHTML = parts.join('');
    run();
    svg.setAttribute('aria-valuenow', Math.round(hit.depth));
    svg.setAttribute('aria-valuetext', `${Math.round(hit.depth)} cm below the surface`);
  }

  // Everything that flows: the light, the electrons and the particle that comes in
  const golden = Math.PI * (3 - Math.sqrt(5));
  function run() {
    const { small, k, rx, ry, cx, surface, bottom, from } = at;
    const hx = px(hit.x), hy = py(hit.depth);
    const parts = [];
    const add = (s) => parts.push(s);
    add('<g clip-path="url(#inside)">');
    // The first flash. It goes out in all directions, and weaker further away. Every wave is turned by the golden
    // angle from the one before, like the seeds of a sunflower: spread all around, but never in rows.
    const long = small ? 17 : 25, high = small ? 2.6 : 3.6, step = small ? 4.2 : 5.6, floor = bottom - 0.3 * ry;
    const middle = (surface + hy) / 2, labelled = !small && hy - surface > 100, side = hit.x < 0 ? 1 : -1;
    const born = Math.floor(clock * 7), since = clock * 7 - born;
    for (let i = 0; i < 80; i++) {
      const n = i + since, a = (((born - i) * golden) % (2 * Math.PI)), dx = Math.cos(a), dy = Math.sin(a);
      const gone = 7 * k + (n * n * step) / (n + 9); // the first ones start right at the flash
      const x = hx + gone * dx, y = hy + gone * dy, x2 = x + long * dx, y2 = y + long * dy;
      // They fade out at the wall, the bottom and the surface, below the electrons, and behind the words.
      let seen = Math.min(n, 1) * (1 - gone / (small ? 220 : 380));
      seen *= ramp(rx - Math.abs(x2 - cx), 6, 22) * ramp(floor - y2, 0, 14) * ramp(y2 - surface - 0.75 * ry, 0, 14);
      if (dy < 0) seen *= ramp(Math.abs(x - hx), 9 * k, 9 * k + 12);
      if (labelled) {
        for (const [v, w] of [[x, y], [x2, y2]]) {
          const out = Math.max(-side * (v - hx), side * (v - hx) - 150, middle - 26 - w, w - middle - 38);
          seen *= ramp(out, 0, 14);
        }
      }
      if (seen > 0.06) add(ripple(x, y, a, long, high, seen));
    }
    // The electrons: cloud after cloud on its way up, ever wider
    const rise = hit.depth * k, every = small ? 34 : 50, first = Math.floor(clock * 0.8), drift = clock * 0.8 - first;
    for (let i = 0; (i + drift) * every < rise - 4; i++) {
      const up = (i + drift) * every, wide = (0.9 + 7.6 * (up / (DEPTH * k))) * k, id = (first - i) % 1000;
      let d = '';
      for (let e = 0; e < 26; e++) {
        const r = wide * Math.sqrt(chance(e, id)), a = 2 * Math.PI * chance(e, id + 40);
        d += `M${f(hx + r * Math.cos(a))} ${f(hy - up + r * 0.8 * Math.sin(a))}h0`;
      }
      add(`<path class="cloud" d="${d}" stroke-width="${f((small ? 2 : 2.8) + (small ? 1 : 1.4) * Math.min(1, up / (70 * k)))}" opacity="${((0.5 + 0.5 * (up / rise)) * ramp(up, 0, 12)).toFixed(2)}"/>`);
    }
    // The second flash, in the gas
    for (const [n, side] of [-1.5, -0.75, 0, 0.75, 1.5].entries()) {
      const t = (clock * 1.1 + n * 0.382) % 1, size = Math.hypot(side * 0.5, 1), far = t * (small ? 12 : 20);
      add(ripple(hx + side * 11 * k + (far * side * 0.5) / size, surface - 5 * k - far / size, Math.atan2(-1, side * 0.5), small ? 15 : 24, small ? 2.4 : 3.4, Math.min(1, 3 * t, 3 * (1 - t))));
    }
    add('</g>');
    // The particle
    const way = Math.hypot(hx - from[0], hy - from[1]);
    add(`<path class="track" stroke-dashoffset="${f(-(clock * 40) % 10)}" d="M${f(from[0])} ${f(from[1])}L${f(hx - (9 * (hx - from[0])) / way)} ${f(hy - (9 * (hy - from[1])) / way)}"/>`);
    // In the close-up of the gas an electron goes faster and faster.
    flow.innerHTML = parts.join('');
    for (const [n, dot] of [...front.querySelectorAll('.runner')].entries()) {
      const t = (clock * 0.55 + n * 0.382) % 1;
      dot.setAttribute('transform', `translate(0 ${f(30 - 100 * t * t)})`);
      dot.setAttribute('opacity', Math.min(1, 8 * t, 8 * (1 - t)).toFixed(2));
    }
  }

  // The two close-ups and how light is made. These stay the same wherever the hit is.
  function drawFront() {
    const parts = [];
    const add = (s) => parts.push(s);
    atHit(add, texts(add));
    inGas(add, texts(add));
    howLight(add, texts(add));
    front.innerHTML = parts.join('');
  }

  // The two close-ups: a circle, with lines from the spot in the tank (tx, ty) to its edges
  // On a phone the close-ups are below the tank, so there it's numbers instead of lines.
  const lens = ({ x, y, r }) => `<g transform="translate(${f(x)} ${f(y)}) scale(${(r / 100).toFixed(3)})"><circle class="lens" r="100"/>`;
  const zoom = ({ x, y, r }, tx, ty) => {
    const far = Math.hypot(tx - x, ty - y), toward = Math.atan2(ty - y, tx - x), open = Math.acos(Math.min(1, r / far));
    return [-1, 1].map((side) => `<line class="zoom" x1="${f(tx)}" y1="${f(ty)}" x2="${f(x + r * Math.cos(toward + side * open))}" y2="${f(y + r * Math.sin(toward + side * open))}"/>`).join('');
  };
  const number = (n, x, y) => `<circle cx="${f(x)}" cy="${f(y)}" r="11" fill="#fff"/><text class="number" x="${f(x)}" y="${f(y + 5)}">${n}</text>`;
  const electron = (x, y) => `<circle cx="${x}" cy="${y}" r="6" fill="#fff"/><path class="minus" d="M${x - 3} ${y}h6"/>`;

  const arrow = (x1, y1, x2, y2, name = 'go') => {
    const far = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / far, uy = (y2 - y1) / far;
    return `<path class="${name}" d="M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}M${f(x2 - 6 * ux - 4 * uy)} ${f(y2 - 6 * uy + 4 * ux)}L${f(x2)} ${f(y2)}L${f(x2 - 6 * ux + 4 * uy)} ${f(y2 - 6 * uy - 4 * ux)}"/>`;
  };
  // A pair of xenon atoms, Xe2. It trembles, because it falls apart again soon. Not all of them at the same moment.
  const duo = (x, y, size, letters) => {
    const high = size * Math.sqrt(1 - 0.75 ** 2);
    return `<g class="lit"><path class="atom tremble" style="animation-delay:-${Math.round((x * 47 + y * 31 + 9999) % 900)}ms" d="M${x} ${f(y - high)}A${size} ${size} 0 1 0 ${x} ${f(y + high)}A${size} ${size} 0 1 0 ${x} ${f(y - high)}Z"/>`
      + (letters ? `<text class="xe" x="${x}" y="${y + letters * 0.36}" style="font-size:${letters}px">Xe<tspan dy="${letters * 0.22}" font-size="75%">2</tspan></text>` : '') + '</g>';
  };
  // A pair that splits when it's pressed: two normal atoms are hidden behind it, and its light (from (x, y) of the
  // wave, in the direction (dx, dy)) flies off, this far. Without light to show beforehand, shown is 0.
  const pair = (x, y, size, letters, [wx, wy, dx, dy, long, high], shown = 1, apart = 0.45, far = 90) => {
    const half = (side) => {
      const cx = x + side * 0.75 * size;
      return `<g class="half" opacity="0" data-side="${side}"><circle class="atom" cx="${cx}" cy="${y}" r="${size}"/>${letters ? `<text class="xe" x="${cx}" y="${y + size * 0.32}" style="font-size:${size * 0.9}px">Xe</text>` : ''}</g>`;
    };
    return `<g class="pair" data-apart="${apart * size}" data-way="${(dx * far) / Math.hypot(dx, dy)} ${(dy * far) / Math.hypot(dx, dy)}"><circle class="shine" cx="${x}" cy="${y}" r="${size * 2.6}" fill="url(#glow)" opacity=".6"/>`
      + `${half(-1)}${half(1)}<g class="whole">${duo(x, y, size, letters)}</g><g class="photon" opacity="${shown}">${wave(wx, wy, dx, dy, long, high)}</g></g>`;
  };
  const blob = (x, y, size, light) => pair(x, y, size, size > 8 ? 12 : 0, light);

  // Split a pair, let its light fly off, and put it back together.
  function split(group) {
    if (group.getAnimations({ subtree: true }).some((a) => a.id === 'split')) return;
    const part = (name) => group.querySelector(`.${name}`);
    const play = (element, frames) => element.animate(frames, { duration: 2200, id: 'split' });
    play(part('whole'), [{ opacity: 0 }, { opacity: 0, offset: 0.86 }, { opacity: 1 }]);
    play(part('shine'), [{ opacity: 1 }, { opacity: 0, offset: 0.2 }, { opacity: 0, offset: 0.8 }, { opacity: 0.6 }]);
    for (const half of group.querySelectorAll('.half')) {
      const apart = `translateX(${half.dataset.side * group.dataset.apart}px)`;
      play(half, [
        { opacity: 1, transform: 'none', easing: 'ease-out' }, { opacity: 1, transform: apart, offset: 0.14 },
        { opacity: 1, transform: apart, offset: 0.64, easing: 'ease-in' }, { opacity: 1, transform: 'none', offset: 0.86 }, { opacity: 0, transform: 'none' },
      ]);
    }
    const light = part('photon'), gone = `translate(${group.dataset.way.replace(' ', 'px, ')}px)`;
    play(light, [
      { opacity: 1, transform: 'none' }, { opacity: 1, offset: 0.25 }, { opacity: 0, transform: gone, offset: 0.45 },
      { opacity: 0, transform: 'none', offset: 0.451 }, { opacity: 0, transform: 'none', offset: 0.88 }, { opacity: light.getAttribute('opacity'), transform: 'none' },
    ]);
  }
  // The pair under a finger or the mouse, if any
  function pairAt(x, y) {
    let best = null, near = 24;
    for (const group of front.querySelectorAll('.pair')) {
      const b = group.querySelector('.whole').getBoundingClientRect(), away = Math.hypot(b.x + b.width / 2 - x, b.y + b.height / 2 - y);
      if (away < near) { near = away; best = group; }
    }
    return best;
  }

  // At the hit: a xenon atom shoots off through the others. Some lose an electron, others give off light.
  function atHit(add, text) {
    add(lens(at.hit));
    add('<path class="track" d="M-66 -67L-61 -25"/><circle cx="-67" cy="-72" r="5.5" fill="#fff"/>');
    add('<circle class="ghost" cx="-59" cy="-4" r="16"/>');
    add('<path class="way" d="M-43 2L-20 15L6 6L34 24L48 20"/>');
    add('<circle class="atom" cx="65" cy="17" r="17"/><text class="xe" x="65" y="22">Xe</text>');
    for (const [x, y] of [[-26, -13], [10, -22], [42, -14]]) {
      add(`<circle class="ion" cx="${x}" cy="${y}" r="12.5"/><text class="xe small" x="${x}" y="${y + 4}">Xe<tspan dy="-4">+</tspan></text>`);
      add(electron(x + 13, y - 17) + arrow(x + 13, y - 26, x + 13, y - 42, 'up'));
    }
    add(blob(-42, 38, 10, [-50, 50, -0.6, 1, 24, 3.6]));
    add(blob(0, 42, 10, [0, 55, 0, 1, 30, 3.6]));
    add(`${blob(40, 50, 10, [47, 62, 0.45, 1, 20, 3.6])}</g>`);
    const { x, y, r } = at.hit;
    if (at.small) {
      const left = x + r + (at.W < 310 ? 8 : 14);
      add(number(1, left + 11, y - 66));
      text(left, y - 32, at.W < 340 ? ['*It bumps into', '*an atom.', 'That hits others.', 'Some lose an', 'electron, others', 'give off light.'] : ['*It bumps into', '*a xenon atom.', 'That one shoots off', 'and hits others.', 'Some lose an', 'electron, others', 'give off light.']);
    } else text(0, y + r + 26, ['*It bumps into a xenon atom.', 'That one shoots off and hits', 'others. Some lose an electron', '(Xe+), others give off light', '(the waves): a small flash.']);
  }

  // In the gas: the electrons speed up, and make atoms light up all the way.
  function inGas(add, text) {
    add(lens(at.gas));
    add('<path fill="#fff" opacity=".13" d="M-94 34A100 100 0 0 0 94 34Z"/><path class="level" d="M-94 34H94"/>');
    add('<text class="word" x="-74" y="28">gas</text><text class="word" x="-70" y="49">liquid</text>');
    for (const [x, low, high] of [[-42, 66, -62], [-2, 76, -74], [38, 66, -62]]) {
      add(electron(x, low) + arrow(x, low - 10, x, 42));
      // The dots are further and further apart, because it goes faster and faster.
      for (let y = 28, gap = 4; y > high; y -= gap, gap += 0.9) add(`<circle cx="${x}" cy="${f(y)}" r="1.7" fill="#fff"/>`);
      for (const [n, y] of [[0, 10], [1, -22], [2, -54]]) {
        const side = n % 2 ? -1 : 1;
        add(blob(x, y, 5.5, [x + side * 11, y - 3, side, -0.6, 22, 3]));
      }
      add(`<g transform="translate(${x} 0)"><circle class="runner" r="4.5" fill="#fff"/></g>`);
    }
    add('</g>');
    const { x, y, r } = at.gas;
    if (at.small) {
      const left = x + r + (at.W < 310 ? 8 : 14);
      add(number(2, left + 11, y - 66));
      text(left, y - 32, at.W < 340 ? ['*In the gas', '*they speed up.', 'Atom after atom', 'lights up: a much', 'brighter flash.'] : ['*In the gas the', '*electrons speed up.', 'They make atoms', 'light up all the way:', 'a second, much', 'brighter flash.']);
    } else text(x - r, y + r + 26, ['*In the gas they speed up.', 'They make atoms light up all the', 'way: a second, brighter flash.']);
  }

  // How xenon gives off light: a hit atom and another one form a pair, and when that splits the light comes out.
  function howLight(add, text) {
    const { x, y, size } = at.light;
    text(x, y, ['*How xenon gives off light']);
    add(`<g transform="translate(${f(x)} ${f(y + 40)}) scale(${size.toFixed(3)})">`);
    const xe = (cx) => `<circle class="atom" cx="${cx}" cy="0" r="15"/><text class="xe" x="${cx}" y="5">Xe</text>`;
    add(`<circle cx="17" cy="0" r="26" fill="url(#glow)" opacity=".5"/><g class="lit">${xe(17)}</g><path class="ink" d="M39 0h10M44 -5v10"/>${xe(71)}`);
    add(arrow(93, 0, 111, 0, 'ink') + pair(145, 0, 15, 13, [155, -14, 1, -0.45, 26, 3.6], 0, 0.27, 60) + arrow(178, 0, 196, 0, 'ink'));
    add(`${xe(217)}${xe(255)}${wave(236, -13, 0.55, -1, 26, 3.6)}</g>`);
    text(x, y + 82, at.small ? ['A hit atom pairs up with another one.', 'When they split, light comes out.'] : ['A hit atom pairs up with another', 'one. When they split, light', 'comes out.']);
  }

  function put(x, depth) {
    hit.x = Math.max(-RADIUS + 14, Math.min(RADIUS - 14, x));
    hit.depth = Math.max(18, Math.min(DEPTH - 12, depth));
    draw();
  }
  function resize() { layout(); svg.setAttribute('viewBox', `0 0 ${at.W} ${at.H}`); svg.style.height = `${at.H}px`; drawFront(); draw(); }

  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const spot = (x, y) => { const b = svg.getBoundingClientRect(); return [(x - b.left - at.cx) / at.k, (y - b.top - at.surface) / at.k]; };
  // While nobody touches it, the hit wanders slowly, to show that it can be moved. It starts again after a while.
  const IDLE = 6; // seconds
  let rested = IDLE, wandered = 0, home = null, held = false;
  const touched = () => { rested = 0; home = null; };
  let grab;
  draggable(svg, {
    // On the hit itself a finger always drags. Anywhere else it can also scroll the page.
    eager(x, y) { const p = spot(x, y); return Math.hypot(p[0] - hit.x, p[1] - hit.depth) * at.k < 40; },
    start(x, y) { touched(); const p = spot(x, y); grab = [hit.x - p[0], hit.depth - p[1]]; },
    move(x, y) { touched(); const p = spot(x, y); put(p[0] + grab[0], p[1] + grab[1]); },
    tap(x, y) {
      touched();
      const group = pairAt(x, y);
      if (group) { split(group); return; }
      const p = spot(x, y); if (Math.abs(p[0]) < RADIUS && p[1] > 0 && p[1] < DEPTH + 8) put(...p);
    },
  });
  svg.addEventListener('pointerdown', () => { held = true; });
  for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => { held = false; });
  svg.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' && !e.buttons) svg.style.cursor = pairAt(e.clientX, e.clientY) ? 'pointer' : '';
  });
  let turn = 0;
  svg.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      const all = front.querySelectorAll('.pair');
      e.preventDefault(); touched(); split(all[turn++ % all.length]);
    }
    const step = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }[e.key];
    if (!step) return;
    e.preventDefault(); touched(); put(hit.x + step[0], hit.depth + step[1]);
  });
  resize();
  new ResizeObserver(() => { if (Math.min(1400, svg.clientWidth) !== at.W) resize(); }).observe(svg);

  // Everything only moves while it's on screen.
  let last = 0, seen = false, playing = false;
  function play(now) {
    playing = seen && !calm.matches;
    if (!playing) { last = 0; return; }
    requestAnimationFrame(play);
    const passed = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    clock += passed;
    rested = held || svg.matches(':focus-visible') ? 0 : rested + passed;
    if (rested < IDLE) { run(); return; }
    // From where the hit is now, gently onto its path
    if (!home) { home = { ...hit }; wandered = 0; }
    wandered += passed;
    const on = ramp(wandered, 0, 4), part = on * on * (3 - 2 * on);
    const x = 24 - 34 * Math.sin(wandered * 0.45), depth = 104 - 30 * Math.sin(wandered * 0.7);
    put(home.x + (x - home.x) * part, home.depth + (depth - home.depth) * part);
  }
  const begin = () => { if (!seen || playing || calm.matches) return; playing = true; requestAnimationFrame(play); };
  calm.addEventListener('change', begin);
  new IntersectionObserver((entries) => {
    const now = entries.at(-1).isIntersecting; // the newest one: a busy phone can report several at once
    if (now === seen) return;
    seen = now;
    svg.classList.toggle('seen', seen); // the trembling pauses too
    begin();
  }).observe(svg);
}
