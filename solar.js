'use strict';

// Browser demo of github.com/bdkcspronk/anycentric-solarsystem-background-live.
// The original reads JPL's DE440 ephemeris. This uses JPL's approximate Keplerian
// elements (1800-2050), a short lunar series, and the project's own Ceres and Pluto orbits.
{
  const RAD = Math.PI / 180;
  const DAY = 86400000;
  const J2000 = Date.UTC(2000, 0, 1, 12);
  const EARLIEST = Date.UTC(1800, 0, 1);

  // a (AU), e, inclination, mean longitude, longitude of perihelion, node; then change per century.
  const elements = {
    Mercury: [0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593, 0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081],
    Venus: [0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255, 0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418],
    Earth: [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0, 0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0],
    Mars: [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891, 0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
    Jupiter: [5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909, -0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106],
    Saturn: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448, -0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794],
    Uranus: [19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.9542763, 74.01692503, -0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589],
    Neptune: [30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574, 0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.00508664],
  };
  // a, e, inclination, node, argument of perihelion, mean anomaly, epoch.
  const dwarfs = {
    Ceres: [2.7675, 0.0785, 10.6, 80.3, 73.6, 291.4, Date.UTC(2022, 0, 21)],
    Pluto: [39.482, 0.2488, 17.16, 110.299, 113.834, 14.53, J2000],
  };

  // Marker radius (px) and how far back a trail runs when this body is the centre (years).
  const bodies = {
    Sun: [11, 2], Mercury: [3.5, 0.48], Venus: [4.5, 1.23], Earth: [4.5, 2], Moon: [3.5, 2], Mars: [4, 3.76],
    Ceres: [3, 9.2], Jupiter: [7, 23.7], Saturn: [7, 58.9], Uranus: [6, 168], Neptune: [6, 165], Pluto: [3.5, 165],
  };
  const far = ['Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto'];
  const near = Object.keys(bodies).filter((name) => name !== 'Moon' && name !== 'Pluto');

  function orbit(a, e, incl, node, peri, M) {
    M = (M % 360) * RAD;
    let E = M;
    for (let i = 0; i < 6; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    const x = a * (Math.cos(E) - e);
    const y = a * Math.sqrt(1 - e * e) * Math.sin(E);
    const cw = Math.cos(peri * RAD), sw = Math.sin(peri * RAD);
    const co = Math.cos(node * RAD), so = Math.sin(node * RAD);
    const ci = Math.cos(incl * RAD), si = Math.sin(incl * RAD);
    const u = x * cw - y * sw;
    const v = x * sw + y * cw;
    return [u * co - v * ci * so, u * so + v * ci * co, v * si];
  }

  function moonFromEarth(T) {
    const s = (d, r) => Math.sin((d + r * T) * RAD);
    const c = (d, r) => Math.cos((d + r * T) * RAD);
    const lon = (218.32 - 1.397 * T + 481267.881 * T + 6.29 * s(135, 477198.87) - 1.27 * s(259.3, -413335.36)
      + 0.66 * s(235.7, 890534.22) + 0.21 * s(269.9, 954397.74) - 0.19 * s(357.5, 35999.05) - 0.11 * s(186.5, 966404.03)) * RAD;
    const lat = (5.13 * s(93.3, 483202.02) + 0.28 * s(228.2, 960400.89) - 0.28 * s(318.3, 6003.15) - 0.17 * s(217.6, -407332.21)) * RAD;
    const parallax = 0.9508 + 0.0518 * c(135, 477198.87) + 0.0095 * c(259.3, -413335.36) + 0.0078 * c(235.7, 890534.22) + 0.0028 * c(269.9, 954397.74);
    const r = 4.26352e-5 / Math.sin(parallax * RAD);
    return [r * Math.cos(lat) * Math.cos(lon), r * Math.cos(lat) * Math.sin(lon), r * Math.sin(lat)];
  }

  // Heliocentric ecliptic position in AU at a time in milliseconds.
  function position(name, ms) {
    if (name === 'Sun') return [0, 0, 0];
    const T = (ms - J2000) / DAY / 36525;
    if (name === 'Moon') {
      const earth = position('Earth', ms);
      return moonFromEarth(T).map((v, i) => v + earth[i]);
    }
    if (dwarfs[name]) {
      const [a, e, incl, node, peri, M, epoch] = dwarfs[name];
      return orbit(a, e, incl, node, peri, M + (0.01720209895 / RAD / a ** 1.5) * ((ms - epoch) / DAY));
    }
    const k = elements[name];
    const [a, e, incl, L, long, node] = [0, 1, 2, 3, 4, 5].map((i) => k[i] + k[i + 6] * T);
    return orbit(a, e, incl, node, long - node, L - long);
  }

  if (typeof module !== 'undefined') module.exports = { position };
  else start();

  function start() {
    const canvas = document.getElementById('sky');
    const ctx = canvas.getContext('2d');
    const list = document.getElementById('centres');
    const dateText = document.getElementById('sky-date');
    const runButton = document.getElementById('sky-run');
    const nowButton = document.getElementById('sky-now');

    let centre = 'Earth';
    let offset = 0; // milliseconds away from the real present
    let yaw = 20;
    let pitch = 128; // above 90 looks from the south side, as in the wallpapers
    let trails = [];
    let running = false;
    let visible = false;
    let queued = false;
    let stale = true;
    let last = 0;
    let dots = [];
    let W = 0, H = 0;

    for (const name of Object.keys(bodies)) {
      const label = document.createElement('label');
      const input = document.createElement('input');
      const text = document.createElement('span');
      Object.assign(input, { type: 'radio', name: 'centre', value: name, checked: name === centre });
      input.addEventListener('change', () => choose(name));
      text.textContent = name;
      label.append(input, text);
      list.append(label);
    }

    function choose(name) {
      centre = name;
      list.querySelector(`input[value="${name}"]`).checked = true;
      stale = true;
      request();
    }

    const shown = () => {
      if (centre === 'Earth' || centre === 'Moon') return [...near, 'Moon'];
      return far.includes(centre) ? ['Sun', ...far] : near;
    };

    // Trail vectors relative to the centre body, oldest first.
    function compute() {
      const end = Date.now() + offset;
      const years = bodies[centre][1];
      const steps = W < 700 ? 360 : 600;
      trails = shown().map((name) => {
        const lunar = (name === 'Moon' && centre === 'Earth') || (name === 'Earth' && centre === 'Moon');
        const span = Math.min(lunar ? 27.32 * DAY : years * 365.25 * DAY, end - EARLIEST);
        const count = name === centre ? 0 : lunar ? 90 : steps;
        const points = [];
        for (let i = 0; i <= count; i++) {
          const t = count ? end - span * (1 - i / count) : end;
          const p = position(name, t);
          const c = position(centre, t);
          points.push([p[0] - c[0], p[1] - c[1], p[2] - c[2]]);
        }
        return { name, points, dt: span / DAY / (count || 1) };
      });
      stale = false;
    }

    // The original's colour rule: hue from the direction of motion as seen from the
    // centre (away or clockwise red, anticlockwise green, inward blue), saturation from speed.
    function hue(dx, dy, x, y) {
      const r = Math.hypot(x, y) || 1;
      const out = (dx * x + dy * y) / r;
      const turn = (dy * x - dx * y) / r;
      const R = Math.max(0, out) + Math.max(0, -turn);
      const G = Math.max(0, turn);
      const B = Math.max(0, -out);
      const max = Math.max(R, G, B) || 1;
      const min = Math.min(R, G, B);
      const d = max - min || 1;
      if (max === R) return 60 * (((G - B) / d + 6) % 6);
      return max === G ? 60 * ((B - R) / d + 2) : 60 * ((R - G) / d + 4);
    }

    // Opaque mix of a trail colour with the page's ink, so overlapping segments don't show.
    function fade(h, s, l, amount) {
      const ink = [23, 19, 10];
      const a = s * Math.min(l, 1 - l);
      return `rgb(${[0, 8, 4].map((n, i) => {
        const k = (n + h / 30) % 12;
        const full = 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
        return Math.round(ink[i] + (full - ink[i]) * amount);
      }).join(' ')})`;
    }

    function draw() {
      if (W < 200 || H < 200) return;
      if (stale) compute();
      const cy = Math.cos(yaw * RAD), sy = Math.sin(yaw * RAD);
      const cp = Math.cos(pitch * RAD), sp = Math.sin(pitch * RAD);
      const squeeze = 0.3; // distances are drawn as r^0.3 so Neptune and the Moon both fit
      let fastest = 0;
      for (const { points, dt } of trails) {
        points.forEach((p, i) => {
          if (i) fastest = Math.max(fastest, Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]) / dt);
        });
      }
      const project = ([x, y, z]) => {
        const u = cy * x - sy * y;
        const v = cp * (sy * x + cy * y) - sp * z;
        const r = Math.hypot(u, v);
        const k = r ? r ** (squeeze - 1) : 0;
        return [u * k, v * k];
      };

      // Fit every trail in the frame, leaving room for names.
      let wide = 1e-9;
      let tall = 1e-9;
      const flat = trails.map(({ points }) => points.map(project));
      for (const [u, v] of flat.flat()) { wide = Math.max(wide, Math.abs(u)); tall = Math.max(tall, Math.abs(v)); }
      const scale = Math.min((W / 2 - (W < 700 ? 36 : 90)) / wide, (H / 2 - 30) / tall);

      ctx.clearRect(0, 0, W, H);
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.lineCap = 'round';
      dots = [];

      trails.forEach(({ name, points, dt }, n) => {
        const at = flat[n].map(([u, v]) => [u * scale, v * scale]);
        let colour = 'hsl(45 100% 96%)';
        ctx.lineWidth = Math.sqrt(bodies[name][0]) * 0.85;
        for (let i = 2; i < at.length; i += 2) {
          const [a, b, c] = [at[i - 2], at[i - 1], at[i]];
          const speed = Math.hypot(points[i][0] - points[i - 2][0], points[i][1] - points[i - 2][1]) / (2 * dt) / fastest;
          const h = hue(c[0] - a[0], c[1] - a[1], c[0], c[1]);
          const s = 45 + 50 * Math.min(1, speed);
          colour = `hsl(${h} ${s}% 74%)`;
          ctx.strokeStyle = fade(h, s / 100, 0.64, (i / at.length) ** 1.3);
          ctx.beginPath();
          ctx.moveTo(a[0], -a[1]);
          ctx.lineTo(b[0], -b[1]);
          ctx.lineTo(c[0], -c[1]);
          ctx.stroke();
        }
        const end = at[at.length - 1];
        dots.push({ name, x: end[0], y: -end[1], r: bodies[name][0], colour: name === 'Sun' ? '#ffc21a' : colour });
      });

      for (const d of dots) marker(d);
      labels();
      ctx.restore();

      const date = new Date(Date.now() + offset);
      dateText.textContent = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
      nowButton.disabled = offset === 0;
      canvas.setAttribute('aria-label', `The solar system seen with ${centre} held still, ${dateText.textContent}. Arrow keys turn the view.`);
    }

    function marker({ name, x, y, r, colour }) {
      ctx.fillStyle = colour;
      ctx.beginPath();
      if (name === 'Sun') {
        for (let i = 0; i < 10; i++) {
          const q = i % 2 ? r * 0.45 : r;
          ctx.lineTo(x + q * Math.sin((i * Math.PI) / 5), y - q * Math.cos((i * Math.PI) / 5));
        }
      } else if (name === 'Moon') {
        ctx.moveTo(x, y - r * 1.2);
        ctx.lineTo(x + r * 1.1, y + r * 0.8);
        ctx.lineTo(x - r * 1.1, y + r * 0.8);
      } else if (dwarfs[name]) {
        ctx.rect(x - r, y - r, 2 * r, 2 * r);
      } else {
        ctx.arc(x, y, r, 0, 7);
      }
      ctx.fill();
    }

    // Put each name on the first side of its marker that is free.
    function labels() {
      const taken = dots.map((d) => [d.x - d.r, d.y - d.r, d.x + d.r, d.y + d.r]);
      ctx.font = '15px "Familjen Grotesk", Arial, sans-serif';
      ctx.textBaseline = 'middle';
      for (const d of dots) {
        const w = ctx.measureText(d.name).width;
        const g = d.r + 7;
        const spots = [[d.x + g, d.y], [d.x - g - w, d.y], [d.x - w / 2, d.y - g - 6], [d.x - w / 2, d.y + g + 6]];
        const ring = [];
        for (let far = 22; far < 70; far += 12) {
          for (let k = 0; k < 12; k++) {
            const a = (k * Math.PI) / 6;
            ring.push([d.x + far * Math.cos(a) - (Math.cos(a) < -0.1 ? w : Math.cos(a) < 0.1 ? w / 2 : 0), d.y + far * Math.sin(a)]);
          }
        }
        const spot = [...spots, ...ring].find(([x, y]) => x > -W / 2 + 4 && x + w < W / 2 - 4
          && !taken.some((b) => x < b[2] && x + w > b[0] && y - 9 < b[3] && y + 9 > b[1]))
          || [Math.min(spots[0][0], W / 2 - w - 4), d.y - 16];
        taken.push([spot[0], spot[1] - 9, spot[0] + w, spot[1] + 9]);
        ctx.strokeStyle = '#17130a';
        ctx.lineWidth = 5;
        ctx.lineJoin = 'round';
        ctx.strokeText(d.name, ...spot);
        ctx.fillStyle = d.colour;
        ctx.fillText(d.name, ...spot);
      }
    }

    function request() {
      if (queued || !visible) return;
      queued = true;
      requestAnimationFrame((now) => {
        queued = false;
        if (running) {
          // One full trail length passes in about 40 seconds.
          offset += (Math.min(50, now - last) / 40000) * bodies[centre][1] * 365.25 * DAY;
          if (Date.now() + offset > Date.UTC(2050, 0, 1)) { offset = Date.UTC(2050, 0, 1) - Date.now(); setRunning(false); }
          stale = true;
        }
        last = now;
        draw();
        if (running) request();
      });
    }

    function setRunning(on) {
      running = on;
      last = performance.now();
      runButton.textContent = on ? 'Pause' : 'Run time';
      request();
    }

    runButton.addEventListener('click', () => setRunning(!running));
    nowButton.addEventListener('click', () => { offset = 0; stale = true; setRunning(false); });

    const turn = (dx, dy) => {
      yaw += dx;
      pitch = Math.max(0, Math.min(180, pitch + dy));
      request();
    };
    let grip = null;
    canvas.addEventListener('pointerdown', (e) => {
      grip = { x: e.clientX, y: e.clientY, moved: 0 };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!grip) return;
      const dx = e.clientX - grip.x;
      const dy = e.clientY - grip.y;
      grip = { x: e.clientX, y: e.clientY, moved: grip.moved + Math.abs(dx) + Math.abs(dy) };
      if (grip.moved > 8) turn(dx * 0.35, -dy * 0.35);
    });
    canvas.addEventListener('pointerup', (e) => {
      if (grip && grip.moved <= 8) {
        const box = canvas.getBoundingClientRect();
        const x = e.clientX - box.left - W / 2;
        const y = e.clientY - box.top - H / 2;
        const hit = dots.map((d) => ({ d, r: Math.hypot(d.x - x, d.y - y) })).sort((a, b) => a.r - b.r)[0];
        if (hit && hit.r < 24) choose(hit.d.name);
      }
      grip = null;
    });
    canvas.addEventListener('pointercancel', () => { grip = null; });
    canvas.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] }[e.key];
      if (!step) return;
      e.preventDefault();
      turn(...step);
    });

    new ResizeObserver(() => {
      // The limits stop a canvas without its stylesheet from growing without end.
      W = Math.min(4000, canvas.clientWidth);
      H = Math.min(900, canvas.clientHeight);
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = W * ratio;
      canvas.height = H * ratio;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      stale = true;
      if (visible) draw();
    }).observe(canvas);
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; last = performance.now(); request(); }).observe(canvas);
    document.fonts.ready.then(request);
    setInterval(() => { if (!running) { stale = true; request(); } }, 60000);
  }
}
