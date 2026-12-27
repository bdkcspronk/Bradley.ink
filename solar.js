'use strict';

// Browser demo of github.com/bdkcspronk/anycentric-solarsystem-background-live.
// The original reads JPL's DE440 ephemeris. This uses JPL's approximate Keplerian
// elements (1800-2050) and the project's own orbit for Ceres.
{
  const RAD = Math.PI / 180;
  const DAY = 86400000;
  const J2000 = Date.UTC(2000, 0, 1, 12);
  const EARLIEST = Date.UTC(1800, 0, 1);
  const LATEST = Date.UTC(2050, 0, 1);

  // a (AU), e, inclination, mean longitude, longitude of perihelion, node; then change per century.
  const elements = {
    Mercury: [0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593, 0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081],
    Venus: [0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255, 0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418],
    Earth: [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0, 0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0],
    Mars: [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891, 0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
  };
  // a, e, inclination, node, argument of perihelion, mean anomaly, epoch.
  const dwarfs = {
    Ceres: [2.7675, 0.0785, 10.6, 80.3, 73.6, 291.4, Date.UTC(2022, 0, 21)],
  };

  // Mean radius (km). At one scale the Sun would hide everything or the planets would vanish, so
  // the sizes are logarithmic, counted from 100 km: every step of ten times larger adds as much.
  const radius = { Sun: 695700, Mercury: 2440, Venus: 6052, Earth: 6371, Mars: 3390, Ceres: 470 };
  const size = (name) => Math.log(radius[name] / 100) / Math.log(radius.Sun / 100); // the Sun is 1
  // The bodies, with the years of trail to draw when that one is the centre.
  const years = { Sun: 4.6, Mercury: 1.2, Venus: 2, Earth: 2, Mars: 3.76, Ceres: 4.6 };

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

  // Heliocentric ecliptic position in AU at a time in milliseconds.
  function position(name, ms) {
    if (name === 'Sun') return [0, 0, 0];
    const T = (ms - J2000) / DAY / 36525;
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
    const centreText = document.getElementById('sky-centre');
    const hint = document.getElementById('sky-hint');
    const dateText = document.getElementById('sky-date');
    const picker = document.getElementById('sky-pick');
    const runButton = document.getElementById('sky-run');
    const nowButton = document.getElementById('sky-now');

    let centre = 'Earth';
    let offset = 0; // milliseconds away from the real present
    let yaw = 0;
    // Seen from the north, with north up. 0 is straight down on the orbits, -180 straight up.
    // Tall phone screens get a rounder view.
    let pitch = window.innerWidth < 700 ? -58 : -76;
    let trails = [];
    let running = false;
    let visible = false;
    let queued = false;
    let stale = true;
    let last = 0;
    let dots = [];
    let W = 0, H = 0;

    function choose(name) {
      centre = name;
      stale = true;
      request();
    }

    // Semi-major axis and eccentricity.
    const shape = (name) => (name === 'Sun' ? [0, 0] : elements[name] || dwarfs[name]);
    const from = (name, t) => {
      const p = position(name, t);
      const c = position(centre, t);
      return [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
    };

    // Trail points relative to the centre body, oldest first. They sit at fixed moments in
    // time, so a trail only gains points at its head and loses them at its tail.
    function compute() {
      const end = Date.now() + offset;
      const span = Math.min(years[centre] * 365.25 * DAY, end - EARLIEST);
      if (trails.centre !== centre) {
        trails = Object.keys(years).map((name) => {
          // 120 points in the shorter of the two orbits involved.
          const a = Math.min(...[name, centre].filter((n) => n !== 'Sun').map((n) => shape(n)[0]));
          return { name, step: name === centre ? Infinity : (365.25 * DAY * a ** 1.5) / 120, first: 0, points: [] };
        });
        trails.centre = centre;
      }
      for (const trail of trails) {
        trail.head = from(trail.name, end);
        if (trail.step === Infinity) continue;
        const { step, points } = trail;
        const oldest = Math.ceil((end - span) / step);
        const newest = Math.floor(end / step);
        const last = trail.first + points.length - 1;
        if (!points.length || oldest > last || oldest < trail.first || newest < last) {
          points.length = 0;
          trail.first = oldest;
        }
        points.splice(0, oldest - trail.first);
        trail.first = oldest;
        for (let k = trail.first + points.length; k <= newest; k++) points.push(from(trail.name, k * step));
      }
      Object.assign(trails, { end, span });
      stale = false;
    }

    // The original's colour rule: hue from the direction of motion around the centre (away or
    // onwards red, backwards green, inward blue), saturation from speed.
    function hue(dx, dy, x, y) {
      const r = Math.hypot(x, y) || 1;
      const out = (dx * x + dy * y) / r;
      const turn = (dx * y - dy * x) / r;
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
      const ink = [10, 26, 19];
      const a = s * Math.min(l, 1 - l);
      return `rgb(${[0, 8, 4].map((n, i) => {
        const k = (n + h / 30) % 12;
        const full = 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
        return Math.round(ink[i] + (full - ink[i]) * amount);
      }).join(' ')})`;
    }

    // How close every pair gets, at the closest until the clock stops in 2050, from now or from the earliest date
    // that was picked. That sets one size
    // for all that time, so that nothing grows or shrinks while it runs. Depth counts too: a body
    // may pass in front of another, just not through it.
    let closest = {};
    let since = Date.now();
    function closestPairs(names) {
      if (closest[centre]) return closest[centre];
      const pairs = names.flatMap((p, i) => names.slice(0, i).map((q, j) => ({ i, j, gap: Infinity, big: Math.max(size(p), size(q)), little: Math.min(size(p), size(q)) })));
      const step = 3 * DAY;
      for (let t = Math.min(since, LATEST - step); t <= LATEST; t += step) {
        const places = names.map((name) => spread(from(name, t)));
        for (const pair of pairs) {
          pair.gap = Math.min(pair.gap, Math.hypot(...places[pair.i].map((v, k) => v - places[pair.j][k])));
        }
      }
      return closest[centre] = pairs;
    }

    // A place in the space of the picture, where the square root shortens every distance.
    function spread(p) {
      const by = 1 / Math.sqrt(Math.max(1e-9, Math.hypot(...p)));
      return p.map((v) => v * by);
    }

    function draw() {
      if (W < 200 || H < 200) return;
      if (stale) compute();
      const cy = Math.cos(yaw * RAD), sy = Math.sin(yaw * RAD);
      const cp = Math.cos(pitch * RAD), sp = Math.sin(pitch * RAD);
      // Right, up and towards the viewer.
      const rotate = ([x, y, z]) => {
        const t = sy * x + cy * y;
        return [cy * x - sy * y, cp * t - sp * z, sp * t + cp * z];
      };
      // The furthest anything gets from the centre, and the fastest it goes (AU, AU per day).
      const [a0, e0] = shape(centre);
      const speedOf = ([a, e]) => (a ? (0.0172 * (1 + e)) / Math.sqrt(a) : 0);
      const others = trails.filter((t) => t.name !== centre).map((t) => shape(t.name));
      const reach = Math.max(...others.map(([a, e]) => a * (1 + e))) + a0 * (1 + e0);
      const fastest = Math.max(...others.map(speedOf)) + speedOf([a0, e0]);

      // From rotated coordinates to the flat picture, with mild perspective. As in the wallpapers,
      // the square root is taken of the distance on screen, after turning the view. That is what
      // bends orbits around the centre when they are seen from the side.
      const flatten = ([u, v, w]) => {
        const near = 1 / Math.max(0.3, 1 - w / (4 * reach));
        const bend = 1 / Math.sqrt(Math.max(1e-9, Math.hypot(u, v) * near));
        return [u * near * bend, v * near * bend, near];
      };

      // Fit a disc of that size in the frame. It looks the same from every side, so the
      // picture keeps its scale while it turns or while time runs.
      let wide = 1e-9;
      let tall = 1e-9;
      for (let i = 0; i < 72; i++) {
        const [u, v] = flatten(rotate([reach * Math.cos(i * 5 * RAD), reach * Math.sin(i * 5 * RAD), 0]));
        wide = Math.max(wide, Math.abs(u));
        tall = Math.max(tall, Math.abs(v));
      }
      const scale = Math.min((W / 2 - 24) / wide, (H / 2 - 26) / tall);
      ctx.clearRect(0, 0, W, H);
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.lineCap = 'round';
      // The Sun's radius (px): as large as it can be without two bodies ever touching. Nothing gets
      // smaller than a visible dot. The frame leaves about 24 px beyond the furthest orbit.
      const names = trails.map((trail) => trail.name);
      const dot = W < 700 ? 2.4 : 3.5;
      const outer = Math.max(...names.filter((name) => name !== 'Sun').map(size));
      const sunRadius = Math.min(0.08 * Math.min(W, H), 22 / outer, ...closestPairs(names).map(({ gap, big, little }) => {
        const room = 0.96 * gap * scale;
        const both = room / (big + little);
        return both * little < dot ? (room - dot) / big : both;
      }));
      dots = trails.map(({ name, head }) => {
        const here = rotate(head);
        const [u, v] = name === centre ? [0, 0] : flatten(here);
        return {
          name,
          x: u * scale,
          y: -v * scale,
          z: here[2],
          r: Math.max(dot, sunRadius * size(name)),
        };
      });

      const sun = dots.find((d) => d.name === 'Sun');
      const passing = []; // pieces of trail that run in front of the Sun

      // Where trails cross, the brighter one wins, so faded ones leave no dark cuts.
      ctx.globalCompositeOperation = 'lighten';
      trails.forEach(({ name, step, first, points, head }, n) => {
        dots[n].colour = name === 'Sun' ? '#ffc21a' : 'hsl(45 100% 96%)';
        if (points.length < 2) return;
        ctx.lineWidth = name === 'Sun' ? 2.8 : 1.9;
        const turnedPoints = points.map(rotate);
        turnedPoints.push(rotate(head));

        // Flat points, with extra ones close to the centre where the square root bends sharply.
        const line = [];
        turnedPoints.forEach((p, i) => {
          const q = turnedPoints[i - 1];
          if (q) {
            const move = Math.hypot(p[0] - q[0], p[1] - q[1]);
            const extra = Math.min(12, Math.floor(move / (0.12 * Math.min(Math.hypot(p[0], p[1]), Math.hypot(q[0], q[1])) + 1e-9)));
            for (let k = 1; k <= extra; k++) {
              const f = k / (extra + 1);
              line.push([i, ...flatten(p.map((x, j) => q[j] + (x - q[j]) * f))]);
            }
          }
          line.push([i, ...flatten(p)]);
        });

        // Smooth curves through the midpoints, in short pieces of one colour. The pieces are
        // tied to moments in time too, so they don't shimmer.
        const middle = (i) => [((line[i][1] + line[i + 1][1]) / 2) * scale, (-(line[i][2] + line[i + 1][2]) / 2) * scale];
        let piece = null;
        let over = null;
        for (let i = 1; i < line.length - 1; i++) {
          const at = line[i][0];
          if (piece !== Math.floor((first + at) / 2)) {
            if (piece !== null) ctx.stroke();
            piece = Math.floor((first + at) / 2);
            const k = Math.min(at, points.length - 1);
            const [p, q] = [turnedPoints[k - 1], turnedPoints[k]];
            const speed = Math.hypot(...points[k].map((x, j) => x - points[k - 1][j])) / (step / DAY) / fastest;
            const h = hue(q[0] - p[0], q[1] - p[1], q[0], q[1]);
            // Saturation as in the original (HSV at full value): from white when slow to a pure
            // colour at the highest speed. In HSL that is a lightness from 100% down to 50%.
            const l = 1 - Math.min(1, speed) / 2;
            const age = (trails.end - (first + at) * step) / trails.span;
            if (name !== 'Sun') dots[n].colour = `hsl(${h} 100% ${l * 100}%)`;
            ctx.strokeStyle = fade(h, 1, l, Math.max(0, Math.min(1, 1 - age)) ** 1.3);
            ctx.beginPath();
            ctx.moveTo(...middle(i - 1));
            over = null;
            if (name !== 'Sun' && q[2] > sun.z && Math.hypot(line[i][1] * scale - sun.x, -line[i][2] * scale - sun.y) < sun.r * 2.5) {
              over = { path: new Path2D(), colour: `hsl(${h} 100% ${l * 100}% / ${Math.max(0, Math.min(1, 1 - age)) ** 1.3})` };
              over.path.moveTo(...middle(i - 1));
              passing.push(over);
            }
          }
          const curve = [line[i][1] * scale, -line[i][2] * scale, ...middle(i)];
          ctx.quadraticCurveTo(...curve);
          if (over) over.path.quadraticCurveTo(...curve);
        }
        ctx.lineTo(dots[n].x, dots[n].y);
        ctx.stroke();
      });

      ctx.globalCompositeOperation = 'source-over';

      const shine = ctx.createRadialGradient(sun.x, sun.y, sun.r * 0.8, sun.x, sun.y, sun.r * 2.4);
      shine.addColorStop(0, 'rgb(255 194 26 / 0.5)');
      shine.addColorStop(0.35, 'rgb(255 194 26 / 0.14)');
      shine.addColorStop(1, 'rgb(255 194 26 / 0)');
      ctx.fillStyle = shine;
      ctx.fillRect(sun.x - sun.r * 2.4, sun.y - sun.r * 2.4, sun.r * 4.8, sun.r * 4.8);

      // From back to front: the Sun and all behind it, the trails before it, then the rest.
      const order = [...dots].sort((p, q) => p.z - q.z);
      const cut = order.indexOf(sun) + 1;
      order.slice(0, cut).forEach(marker);
      if (passing.length) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(sun.x, sun.y, sun.r, 0, 7);
        ctx.clip();
        ctx.lineWidth = 1.9;
        ctx.lineCap = 'butt';
        for (const { path, colour } of passing) { ctx.strokeStyle = colour; ctx.stroke(path); }
        ctx.restore();
      }
      order.slice(cut).forEach(marker);
      ctx.restore();

      const date = new Date(Date.now() + offset);
      dateText.textContent = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
      nowButton.disabled = offset === 0;
      const line = `${centre} in the centre`;
      if (centreText.textContent !== line) centreText.textContent = line;
      canvas.setAttribute('aria-label', `The solar system with ${line}, ${dateText.textContent}. Arrow keys turn the view, Enter puts the next body in the centre.`);

      // The hand points at a body away from the middle.
      const target = dots.find((d) => d.name === 'Mars');
      hint.style.transform = `translate(${W / 2 + target.x}px, ${H / 2 + target.y}px)`;
      hint.classList.add('ready');
    }

    // A plain disc, with a thin dark edge that sets it apart from what is behind it.
    function marker({ x, y, r, colour }) {
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 7);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgb(10 26 19)';
      ctx.stroke();
      ctx.fill();
    }

    function request() {
      if (queued || !visible) return;
      queued = true;
      requestAnimationFrame((now) => {
        queued = false;
        if (running) {
          // One full trail length passes in about 40 seconds.
          offset += (Math.min(50, now - last) / 40000) * years[centre] * 365.25 * DAY;
          if (Date.now() + offset > LATEST) { offset = LATEST - Date.now(); setRunning(false); }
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
      runButton.classList.toggle('running', on);
      runButton.title = on ? 'Pause' : 'Play';
      runButton.setAttribute('aria-label', runButton.title);
      request();
    }

    runButton.addEventListener('click', () => setRunning(!running));
    nowButton.addEventListener('click', () => { offset = 0; stale = true; setRunning(false); });

    // A click on the date turns it into a field to pick another one.
    const showPicker = (on) => { picker.hidden = !on; dateText.hidden = on; };
    dateText.addEventListener('click', () => {
      setRunning(false);
      picker.value = new Date(Date.now() + offset).toISOString().slice(0, 10);
      showPicker(true);
      picker.focus();
      // With a mouse the field stays free to type in. On a phone the calendar opens right away.
      if (window.matchMedia('(pointer: coarse)').matches) try { picker.showPicker(); } catch { /* it opens with another tap */ }
    });
    picker.addEventListener('input', () => {
      if (!picker.value || !picker.validity.valid) return; // still typing, or outside the range
      const today = picker.value === new Date().toISOString().slice(0, 10);
      const noon = Date.parse(`${picker.value}T12:00Z`);
      offset = today ? 0 : noon - Date.now();
      if (noon < since && !today) { since = EARLIEST; closest = {}; }
      stale = true;
      request();
    });
    picker.addEventListener('blur', () => showPicker(false));
    picker.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== 'Escape') return;
      e.preventDefault(); // or Enter would open it again
      showPicker(false);
      dateText.focus();
    });

    const turn = (dx, dy) => {
      yaw += dx;
      pitch = Math.max(-180, Math.min(0, pitch + dy));
      request();
    };
    function bodyAt(left, top) {
      const hit = dots.map((d) => ({ d, r: Math.hypot(d.x - left + W / 2, d.y - top + H / 2) })).sort((a, b) => a.r - b.r)[0];
      return hit && hit.r < Math.max(24, hit.d.r + 6) ? hit.d.name : null;
    }
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse' && !e.buttons) canvas.style.cursor = bodyAt(e.offsetX, e.offsetY) ? 'pointer' : '';
    });
    draggable(canvas, {
      move(x, y, dx, dy) { turn(dx * 0.35, -dy * 0.35); },
      tap(tapX, tapY) {
        const box = canvas.getBoundingClientRect();
        const name = bodyAt(tapX - box.left, tapY - box.top);
        if (!name) return;
        hint.hidden = true;
        choose(name);
      },
    });
    canvas.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] }[e.key];
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const names = Object.keys(years);
        hint.hidden = true;
        choose(names[(names.indexOf(centre) + 1) % names.length]);
      }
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
    new IntersectionObserver((entries) => { visible = entries.at(-1).isIntersecting; last = performance.now(); request(); }).observe(canvas);
    // The hand shows up once most of the picture is on the screen, and stops for good after a tap or a few tries.
    new IntersectionObserver((entries) => hint.classList.toggle('seen', entries.at(-1).isIntersecting), { threshold: 0.7 }).observe(canvas);
    hint.lastElementChild.addEventListener('animationend', () => { hint.hidden = true; });
    setInterval(() => { if (!running) { stale = true; request(); } }, 60000);
  }
}
