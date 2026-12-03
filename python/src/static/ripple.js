// The page is a sheet of water. Moving the cursor, or leaving the page alone for
// a while, disturbs the surface, and a damped wave equation carries the ripples
// outward. Diamonds sit at fixed, scattered spots and only show while a wave
// crest is passing through them, so what moves is the wave, not the diamonds.
// Clicks and key presses leave small marks of their own on top.
(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const P = {
    c: 520,       // wave speed, px/s
    fade: 4.5,    // damping per second (bigger = ripples die sooner)
    push: 0.3,    // how hard the moving cursor pushes the surface
    gap: 17,      // px between diamond spots (bigger = sparser)
    keep: 0.65,   // share of spots that actually hold a diamond
    size: 4.5,    // biggest diamond, centre to corner, px
    th: 0.3,      // wave height at which a diamond appears
    sat: 0.9,     // wave height at which it reaches full size
    rain: 5,           // height of the bump an idle raindrop makes
    idle: 10,          // seconds without input before the first raindrop
    rainEvery: 30,     // seconds between raindrops
    rainSpeed: 0.7,    // raindrop ripples play at this share of normal speed
    clickReach: 46,    // px each of the four click diamonds travels
    clickSize: 4.4,    // their size as they set off, centre to corner, px
    keySize: 8,        // biggest size of the key diamond, centre to corner, px
    markTime: 0.55,    // seconds a click or key mark lasts
  };
  const CELL = 8, SUB = 1 / 120;   // simulation cell in px, simulation time step in s

  function createWake(w, h) {
    const s = CELL, nx = Math.ceil(w / s) + 3, ny = Math.ceil(h / s) + 3, n = nx * ny;
    let u = new Float32Array(n), up = new Float32Array(n), un = new Float32Array(n);
    const edge = new Float32Array(n);   // soaks up waves at the border so they do not bounce back
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const d = Math.min(i, j, nx - 1 - i, ny - 1 - j);
      edge[j * nx + i] = d >= 6 ? 1 : 0.8 + 0.2 * (d / 6);
    }
    const pts = [];
    for (let y = P.gap / 2; y < h; y += P.gap) for (let x = P.gap / 2; x < w; x += P.gap) {
      if (Math.random() > P.keep) continue;
      const jx = x + (Math.random() - 0.5) * P.gap * 0.9, jy = y + (Math.random() - 0.5) * P.gap * 0.9;
      pts.push(Math.min(w - 1, Math.max(0, jx)), Math.min(h - 1, Math.max(0, jy)), 0.6 + Math.random() * 0.6);   // keep every spot on the grid
    }
    const later = [];   // the second and third ring of each drop, waiting for their moment
    let clock = 0;

    // Raise the surface in a smooth bump. Sharp bumps leave grid noise behind the wave.
    function bump(x, y, amt, reach) {
      const cx = x / s + 1, cy = y / s + 1, i0 = Math.round(cx), j0 = Math.round(cy);
      for (let j = j0 - reach; j <= j0 + reach; j++) for (let i = i0 - reach; i <= i0 + reach; i++) {
        if (i < 1 || j < 1 || i >= nx - 1 || j >= ny - 1) continue;
        const v = Math.exp(-((i - cx) ** 2 + (j - cy) ** 2) / 4.5) * amt;
        u[j * nx + i] += v; up[j * nx + i] += v;
      }
    }
    // The cursor raises the surface along the segment it just covered. A hand moving
    // slower than the waves spreads its push in every direction, so it gets a
    // stronger push to stay visible.
    function push(x0, y0, x1, y1, speed) {
      const d = Math.hypot(x1 - x0, y1 - y0), k = Math.max(1, Math.ceil(d / (s * 0.5)));
      const amt = P.push * Math.min(3, Math.max(1, P.c / Math.max(speed, 1))) * d / k / s;
      for (let m = 1; m <= k; m++) bump(x0 + (x1 - x0) * m / k, y0 + (y1 - y0) * m / k, amt, 4);
    }
    // A drop: one bump now and two weaker ones right after, which gives three rings.
    function drop(x, y, amp) {
      bump(x, y, amp, 5);
      later.push({ x, y, amp: amp * 0.6, at: clock + 0.12 }, { x, y, amp: amp * 0.35, at: clock + 0.24 });
    }
    function step(dt) {
      clock += dt;
      for (let q = later.length - 1; q >= 0; q--) {
        if (later[q].at <= clock) { bump(later[q].x, later[q].y, later[q].amp, 5); later.splice(q, 1); }
      }
      const k = (P.c * dt / s) ** 2, f = P.fade * dt, a = 1 / (1 + f), b = 1 - f;
      for (let j = 1; j < ny - 1; j++) {
        let o = j * nx + 1;
        for (let i = 1; i < nx - 1; i++, o++) {
          const lap = (4 * (u[o - 1] + u[o + 1] + u[o - nx] + u[o + nx]) + u[o - nx - 1] + u[o - nx + 1] + u[o + nx - 1] + u[o + nx + 1] - 20 * u[o]) / 6;
          un[o] = (2 * u[o] - b * up[o] + k * lap) * a * edge[o];
        }
      }
      const t = up; up = u; u = un; un = t;
    }
    function height(x, y) {
      const fx = x / s + 1, fy = y / s + 1, i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j, o = j * nx + i;
      return (u[o] * (1 - tx) + u[o + 1] * tx) * (1 - ty) + (u[o + nx] * (1 - tx) + u[o + nx + 1] * tx) * ty;
    }
    // Adds a diamond (square turned 45 degrees, corners up and down) wherever a crest is passing.
    function draw(g) {
      let any = false;
      g.beginPath();
      for (let p = 0; p < pts.length; p += 3) {
        const x = pts[p], y = pts[p + 1], v = height(x, y);
        if (!(v > P.th)) continue;
        any = true;
        const r = P.size * pts[p + 2] * (0.3 + 0.7 * Math.sqrt(Math.min(1, (v - P.th) / (P.sat - P.th))));   // never dust-sized
        g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath();
      }
      g.fill();
      return any || later.length > 0;
    }
    function reset() { u.fill(0); up.fill(0); un.fill(0); later.length = 0; }
    return { push, drop, step, draw, reset };
  }

  const c = document.createElement('canvas');
  c.setAttribute('aria-hidden', 'true');
  c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;mix-blend-mode:difference';
  document.body.appendChild(c);
  const g = c.getContext('2d');
  let w = 0, h = 0, dpr = 1, sim = null, rainSim = null;   // rain gets its own surface so it can run slower
  const fit = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = innerWidth; h = innerHeight;
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    sim = createWake(w, h); rainSim = createWake(w, h);
  };
  fit();
  addEventListener('resize', fit);

  // Click and key marks are drawn straight onto the page, not through the water.
  const marks = [];
  function diamond(x, y, r) { g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath(); }
  function drawMarks(dt) {
    g.beginPath();
    for (let i = marks.length - 1; i >= 0; i--) {
      const m = marks[i];
      m.age += dt;
      const p = m.age / P.markTime;
      if (p >= 1) { marks.splice(i, 1); continue; }
      if (m.key) {
        diamond(m.x, m.y, P.keySize * (p < 0.16 ? p / 0.16 : Math.pow(1 - (p - 0.16) / 0.84, 1.4)));   // pops, then shrinks away
      } else {
        const d = P.clickReach * (1 - Math.pow(1 - p, 2.2)), r = P.clickSize * Math.pow(1 - p, 0.7);   // quick at first, slowing and shrinking
        diamond(m.x + d, m.y, r); diamond(m.x - d, m.y, r); diamond(m.x, m.y + d, r); diamond(m.x, m.y - d, r);
      }
    }
    g.fill();
    return marks.length > 0;
  }

  let px = null, py = 0, pt = 0, running = false, last = 0, acc = 0, still = 0, active = performance.now();
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now; acc += dt;
    let k = 0;
    while (acc >= SUB && k < 8) { sim.step(SUB); rainSim.step(SUB * P.rainSpeed); acc -= SUB; k++; }
    if (k === 8) acc = 0;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#fff';               // difference blend: black on the white page, white over the black type
    const moving = sim.draw(g), raining = rainSim.draw(g), marking = drawMarks(dt);
    still = moving || raining || marking ? 0 : still + dt;
    if (still < 0.4) requestAnimationFrame(frame);
    else { running = false; sim.reset(); rainSim.reset(); }
  }
  function wake() {
    if (running) return;
    running = true; last = performance.now(); acc = 0; still = 0;
    requestAnimationFrame(frame);
  }

  // Dragging a hand through the water.
  addEventListener('pointermove', (e) => {
    const now = performance.now(), x = e.clientX, y = e.clientY;
    if (px !== null && now - pt <= 120) {
      const d = Math.hypot(x - px, y - py);
      if (d >= 0.5 && d < 300) { sim.push(px, py, x, y, d / (Math.max(now - pt, 1) / 1000)); wake(); }
    }
    px = x; py = y; pt = now; active = now;
  }, { passive: true });
  document.addEventListener('pointerleave', () => { px = null; });

  // A click throws four diamonds out in a plus shape.
  addEventListener('pointerdown', (e) => {
    active = performance.now();
    marks.push({ x: e.clientX, y: e.clientY, key: false, age: 0 });
    wake();
  }, { passive: true });

  // Typing pops one small diamond where that key sits on a keyboard laid over the page.
  const ROWS = ['`1234567890-=', 'qwertyuiop[]', "asdfghjkl;'", 'zxcvbnm,./'];
  addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.key.length !== 1) return;
    active = performance.now();
    const key = e.key.toLowerCase();
    let x = 0.1 + 0.8 * Math.random(), y = 0.2 + 0.6 * Math.random();
    if (key === ' ') { x = 0.5; y = 0.8; }
    for (let r = 0; r < ROWS.length; r++) {
      const i = ROWS[r].indexOf(key);
      if (i >= 0) { x = 0.1 + 0.8 * (i + r * 0.45) / 13.5; y = 0.2 + 0.15 * r; }
    }
    marks.push({ x: x * w, y: y * h, key: true, age: 0 });
    wake();
  });

  // Left alone for a while, it starts to rain: one slow drop every so often.
  let rained = -Infinity;
  setInterval(() => {
    const now = performance.now(), stalled = running && now - last > 500;   // frames paused, e.g. window covered
    if (document.hidden || stalled || now - active < P.idle * 1000 || now - rained < P.rainEvery * 1000) return;
    rained = now;
    rainSim.drop((0.08 + 0.84 * Math.random()) * w, (0.1 + 0.8 * Math.random()) * h, P.rain);
    wake();
  }, 1000);
})();
