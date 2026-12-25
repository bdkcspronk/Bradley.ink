'use strict';

// Browser demo of github.com/bdkcspronk/anycentric-solarsystem-background-live.
// The original reads JPL's DE440 ephemeris. This uses JPL's approximate Keplerian
// elements (1800-2050) and the project's own orbit for Ceres. The trails are drawn in 2D,
// the bodies with three.js.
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
  };

  // Radius on a wide screen (px), not to scale. The body at the centre is drawn larger.
  const size = { Sun: 30, Mercury: 11, Venus: 17, Earth: 18, Mars: 14, Ceres: 9, Jupiter: 27, Saturn: 20, Uranus: 16, Neptune: 16 };
  // North pole (right ascension, declination), prime meridian at J2000 and turn per day, in degrees (IAU).
  const spin = {
    Sun: [286.13, 63.87, 84.176, 14.1844], Mercury: [281.01, 61.41, 329.5988, 6.1385108],
    Venus: [272.76, 67.16, 160.2, -1.4813688], Earth: [0, 90, 190.147, 360.9856235],
    Mars: [317.68, 52.89, 176.63, 350.89198226], Ceres: [291.418, 66.764, 170.65, 952.1532],
    Jupiter: [268.057, 64.495, 284.95, 870.536], Saturn: [40.589, 83.537, 38.9, 810.7939024],
    Uranus: [257.311, -15.175, 203.81, -501.1600928], Neptune: [299.36, 43.46, 249.978, 541.1397757],
  };
  // The members of each group, with the years of trail to draw when that one is the centre.
  const groups = {
    inner: { Sun: 4.6, Mercury: 1.2, Venus: 2, Earth: 2, Mars: 3.76, Ceres: 4.6 },
    outer: { Sun: 165, Jupiter: 23.7, Saturn: 58.9, Uranus: 84, Neptune: 165 },
  };

  // The pairs that come closest together, with the smallest distance between them (AU).
  const tight = {
    inner: [[0.31, 'Sun', 'Mercury'], [0.27, 'Venus', 'Earth'], [0.38, 'Earth', 'Mars'], [0.31, 'Mercury', 'Venus']],
    outer: [[4, 'Jupiter', 'Saturn'], [4.95, 'Sun', 'Jupiter'], [8.4, 'Saturn', 'Uranus'], [9, 'Sun', 'Saturn']],
  };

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

  // Directions in space of a body's axes: 0 degrees longitude, 90 degrees east, and the north pole.
  function axes(name, ms, extra) {
    const [ra, dec, w0, rate] = spin[name];
    const W = (w0 + (rate * (ms - J2000)) / DAY + extra) % 360 * RAD;
    const a = ra * RAD, d = dec * RAD, tilt = 23.4392911 * RAD;
    const ecliptic = ([x, y, z]) => [x, y * Math.cos(tilt) + z * Math.sin(tilt), z * Math.cos(tilt) - y * Math.sin(tilt)];
    const pole = ecliptic([Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)]);
    const node = ecliptic([-Math.sin(a), Math.cos(a), 0]);
    const side = cross(pole, node);
    const zero = node.map((n, i) => n * Math.cos(W) + side[i] * Math.sin(W));
    return [zero, cross(pole, zero), pole];
  }
  function cross(a, b) {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  }

  // The bodies as lit 3D globes, drawn on a hidden canvas that draw() copies into the picture.
  // Works in screen pixels: x right, y up, z towards the viewer, with the centre body at the origin.
  async function makeGlobes(changed) {
    const T = await import('./vendor/three-0.188.0.min.js');
    const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
    renderer.autoClear = false;
    renderer.setClearColor(0x000000, 0); // or the very first clear is solid black
    const scene = new T.Scene();
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 20000);
    camera.position.z = 10000;
    const loader = new T.TextureLoader();
    const ball = new T.SphereGeometry(1, 64, 40);
    const bodies = {};
    const state = { lost: false };
    renderer.domElement.addEventListener('webglcontextlost', () => { state.lost = true; changed(); });

    const vertex = `
      varying vec2 at; varying vec3 normal3; varying vec3 place;
      void main() {
        at = uv;
        normal3 = normalize(mat3(modelMatrix) * normal);
        place = mat3(modelMatrix) * position;
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
      }`;
    const surface = `
      uniform sampler2D map; uniform vec3 sun; uniform vec3 air; uniform float glow;
      varying vec2 at; varying vec3 normal3;
      void main() {
        vec3 n = normalize(normal3);
        vec3 colour = texture2D(map, at).rgb;
        float edge = 1.0 - max(n.z, 0.0);
        if (glow > 0.5) {
          colour = mix(vec3(1.0, 0.76, 0.1), colour * vec3(1.15, 1.25, 1.0), 0.45) * (1.12 - 0.35 * edge * edge);
        } else {
          float light = smoothstep(-0.12, 1.0, dot(n, sun));
          colour = colour * (0.25 + 0.87 * light) + air * pow(edge, 3.0) * (0.08 + light);
        }
        gl_FragColor = vec4(colour, 1.0);
      }`;
    const rings = `
      uniform sampler2D map; uniform vec3 sun; uniform float body;
      varying vec3 place;
      void main() {
        float r = length(place) / body;
        vec4 colour = texture2D(map, vec2((r - 1.236) / 1.091, 0.5));
        float along = dot(place, sun);
        float off = length(place - along * sun) / body;
        float shade = along < 0.0 ? smoothstep(0.96, 1.04, off) : 1.0;
        gl_FragColor = vec4(colour.rgb * (0.2 + 0.95 * shade), colour.a);
      }`;
    const air = { Earth: [0.25, 0.5, 1], Venus: [0.5, 0.4, 0.2], Mars: [0.35, 0.15, 0.08], Uranus: [0.1, 0.3, 0.35], Neptune: [0.1, 0.2, 0.6] };

    function texture(file, entry) {
      entry.waiting++;
      const map = loader.load(`assets/planets/${file}.webp`, () => { entry.waiting--; changed(); });
      map.anisotropy = 4;
      return map;
    }
    function body(name) {
      if (bodies[name]) return bodies[name];
      const entry = bodies[name] = { waiting: 0, sun: new T.Vector3(0, 0, 1) };
      entry.mesh = new T.Mesh(ball, new T.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: surface,
        uniforms: {
          map: { value: texture(name.toLowerCase(), entry) },
          sun: { value: entry.sun },
          air: { value: new T.Vector3(...(air[name] || [0, 0, 0])) },
          glow: { value: name === 'Sun' ? 1 : 0 },
        },
      }));
      entry.mesh.matrixAutoUpdate = false;
      if (name === 'Saturn') {
        entry.size = { value: 1 };
        const ring = new T.Mesh(new T.RingGeometry(1.236, 2.327, 128, 1), new T.ShaderMaterial({
          vertexShader: vertex,
          fragmentShader: rings,
          uniforms: { map: { value: texture('ring', entry) }, sun: { value: entry.sun }, body: entry.size },
          side: T.DoubleSide,
          transparent: true,
          depthWrite: false,
        }));
        ring.rotation.x = Math.PI / 2;
        entry.mesh.add(ring);
      }
      scene.add(entry.mesh);
      return entry;
    }

    // Each dot has x, y (down), z, r, its axes and the direction of the Sun, all as seen on screen.
    // They come sorted from back to front.
    state.draw = (dots, W, H, ratio) => {
      for (const name in bodies) bodies[name].mesh.visible = false;
      const wanted = dots.map((d) => ({ d, entry: body(d.name) }));
      if (state.W !== W || state.H !== H || state.ratio !== ratio) {
        Object.assign(state, { W, H, ratio });
        renderer.setPixelRatio(ratio);
        renderer.setSize(W, H, false);
        Object.assign(camera, { left: -W / 2, right: W / 2, top: H / 2, bottom: -H / 2 });
        camera.updateProjectionMatrix();
      }
      renderer.clear();
      // The globes are far too big for their distances, so they are painted one over the other.
      // They pass in front of one another in the right order, but never cut into each other.
      for (const { d, entry } of wanted) {
        const [zero, east, pole] = d.axes.map((v) => v.map((n) => n * d.r));
        entry.mesh.visible = true;
        // The sphere's own y axis is north, and its z axis points to 90 degrees west.
        entry.mesh.matrix.set(
          zero[0], pole[0], -east[0], d.x,
          zero[1], pole[1], -east[1], -d.y,
          zero[2], pole[2], -east[2], 0,
          0, 0, 0, 1,
        );
        entry.sun.set(...d.sun);
        if (entry.size) entry.size.value = d.r;
        renderer.clearDepth();
        renderer.render(scene, camera);
        entry.mesh.visible = false;
      }
      return renderer.domElement;
    };
    state.ready = (names) => !state.lost && names.map(body).every((entry) => !entry.waiting);
    return state;
  }

  if (typeof module !== 'undefined') module.exports = { position, axes };
  else start();

  function start() {
    const canvas = document.getElementById('sky');
    const ctx = canvas.getContext('2d');
    const list = document.getElementById('centres');
    const dateText = document.getElementById('sky-date');
    const runButton = document.getElementById('sky-run');
    const nowButton = document.getElementById('sky-now');

    let group = 'inner';
    let centre = 'Earth';
    let offset = 0; // milliseconds away from the real present
    let yaw = 0;
    // Seen from the north, with north up. 0 is straight down on the orbits, -180 straight up.
    // Tall phone screens get a rounder view.
    let pitch = window.innerWidth < 700 ? -58 : -76;
    let globes = null;
    let root = true; // draw the square root of distances
    let turned = 0; // extra degrees of rotation while time runs, as real days would only flicker
    let trails = [];
    let running = false;
    let visible = false;
    let queued = false;
    let stale = true;
    let last = 0;
    let dots = [];
    let W = 0, H = 0;

    function buttons() {
      list.querySelectorAll('label').forEach((label) => label.remove());
      for (const name of Object.keys(groups[group])) {
        const label = document.createElement('label');
        const input = document.createElement('input');
        const text = document.createElement('span');
        Object.assign(input, { type: 'radio', name: 'centre', value: name, checked: name === centre });
        input.addEventListener('change', () => choose(name));
        text.textContent = name;
        label.append(input, text);
        list.append(label);
      }
    }
    for (const input of document.querySelectorAll('input[name="planets"]')) {
      input.addEventListener('change', () => {
        group = input.value;
        centre = group === 'inner' ? 'Earth' : 'Neptune';
        aim();
        buttons();
        choose(centre);
      });
    }
    for (const input of document.querySelectorAll('input[name="distances"]')) {
      input.addEventListener('change', () => { root = input.value === 'root'; request(); });
    }
    buttons();

    function choose(name) {
      centre = name;
      list.querySelector(`input[value="${name}"]`).checked = true;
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
      const span = Math.min(groups[group][centre] * 365.25 * DAY, end - EARLIEST);
      if (trails.group !== group || trails.centre !== centre) {
        trails = Object.keys(groups[group]).map((name) => {
          // 120 points in the shorter of the two orbits involved.
          const a = Math.min(...[name, centre].filter((n) => n !== 'Sun').map((n) => shape(n)[0]));
          return { name, step: name === centre ? Infinity : (365.25 * DAY * a ** 1.5) / 120, first: 0, points: [] };
        });
        Object.assign(trails, { group, centre });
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
        const bend = root ? 1 / Math.sqrt(Math.max(1e-9, Math.hypot(u, v) * near)) : 1;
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
      const scale = Math.min((W / 2 - 20) / wide, (H / 2 - 24) / tall);
      // Smaller globes in a small picture, so that neighbours rarely overlap.
      const small = Math.max(W < 700 ? 0.45 : 0.7, Math.min(1, ...tight[group].map(([gap, p, q]) => {
        const room = (name) => size[name] * (name === centre ? 1.5 : 1) * (name === 'Saturn' ? 2.33 : 1);
        const far = Math.max(shape(p)[0], shape(q)[0]) + a0;
        const seen = !root ? gap : p === centre || q === centre ? Math.sqrt(gap) : gap / (2 * Math.sqrt(far));
        return (seen * scale) / (room(p) + room(q));
      })));

      ctx.clearRect(0, 0, W, H);
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.lineCap = 'round';
      const now = Date.now();
      const sunAt = rotate(trails.find((t) => t.name === 'Sun').head);
      dots = trails.map(({ name, head }) => {
        const here = rotate(head);
        const [u, v, near] = name === centre ? [0, 0, 1] : flatten(here);
        const ray = sunAt.map((s, i) => s - here[i]);
        const far = Math.hypot(...ray) || 1;
        return {
          name,
          x: u * scale,
          y: -v * scale,
          z: here[2],
          r: size[name] * small * near * (name === centre ? 1.5 : 1) * (name === 'Sun' && group === 'outer' ? 0.7 : 1),
          axes: axes(name, now, turned * Math.sign(spin[name][3])).map(rotate),
          sun: ray.map((s) => s / far),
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
          if (q && root) {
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
            const s = 45 + 50 * Math.min(1, speed);
            const age = (trails.end - (first + at) * step) / trails.span;
            if (name !== 'Sun') dots[n].colour = `hsl(${h} ${s}% 74%)`;
            ctx.strokeStyle = fade(h, s / 100, 0.64, Math.max(0, Math.min(1, 1 - age)) ** 1.3);
            ctx.beginPath();
            ctx.moveTo(...middle(i - 1));
            over = null;
            if (name !== 'Sun' && q[2] > sun.z && Math.hypot(line[i][1] * scale - sun.x, -line[i][2] * scale - sun.y) < sun.r * 2.5) {
              over = { path: new Path2D(), colour: `hsl(${h} ${s}% 64% / ${Math.max(0, Math.min(1, 1 - age)) ** 1.3})` };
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
      const solid = globes && globes.ready(order.map((d) => d.name));
      const paint = (some) => {
        if (!some.length) return;
        if (solid) ctx.drawImage(globes.draw(some, W, H, canvas.width / W), -W / 2, -H / 2, W, H);
        else some.forEach(marker);
      };
      const cut = order.indexOf(sun) + 1;
      paint(order.slice(0, cut));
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
      paint(order.slice(cut));
      ctx.restore();

      const date = new Date(Date.now() + offset);
      dateText.textContent = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
      nowButton.disabled = offset === 0;
      canvas.setAttribute('aria-label', `The solar system seen with ${centre} held still, ${dateText.textContent}. Arrow keys turn the view.`);
    }

    // A plain disc, for as long as the globes are loading or if the browser can't draw them.
    function marker({ x, y, r, colour }) {
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 7);
      ctx.fill();
    }

    function request() {
      if (queued || !visible) return;
      queued = true;
      requestAnimationFrame((now) => {
        queued = false;
        if (running) {
          // One full trail length passes in about 40 seconds.
          turned += Math.min(50, now - last) * 0.03;
          offset += (Math.min(50, now - last) / 40000) * groups[group][centre] * 365.25 * DAY;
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
    nowButton.addEventListener('click', () => { offset = 0; turned = 0; stale = true; setRunning(false); });

    // Start from the side where the bodies show most of their sunlit half, and Saturn its rings.
    function aim() {
      const ms = Date.now() + offset;
      const bodies = Object.keys(groups[group]).filter((name) => name !== 'Sun').map((name) => {
        const p = position(name, ms);
        const far = Math.hypot(...p);
        return { name, sun: p.map((n) => -n / far) };
      });
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const score = (angle) => {
        const eye = [Math.sin(angle * RAD) * Math.sin(pitch * RAD), Math.cos(angle * RAD) * Math.sin(pitch * RAD), Math.cos(pitch * RAD)];
        return bodies.reduce((sum, { name, sun }) => sum
          + Math.min(0.5, dot(sun, eye)) * (name === centre ? 2 : 1)
          + (name === 'Saturn' ? 8 * Math.min(0.5, Math.abs(dot(axes(name, ms, 0)[2], eye))) : 0), 0);
      };
      yaw = Array.from({ length: 36 }, (_, i) => i * 10).reduce((best, angle) => (score(angle) > score(best) ? angle : best));
    }
    aim();

    const turn = (dx, dy) => {
      yaw += dx;
      pitch = Math.max(-180, Math.min(0, pitch + dy));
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
        if (hit && hit.r < Math.max(24, hit.d.r + 6)) choose(hit.d.name);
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
    // The globes need a fair amount of data, so fetch them only when the section comes near.
    const near = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      near.disconnect();
      makeGlobes(request).then((made) => { globes = made; request(); }, () => {});
    }, { rootMargin: '800px' });
    near.observe(canvas);
    setInterval(() => { if (!running) { stale = true; request(); } }, 60000);
  }
}
