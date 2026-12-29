/* ──────────────────────────────────────────────────────────────────────────
   Simulated media for the prototype
     createFeed(canvas, { seed, scene })  → stand-in for a live ROV video player
     drawSonar(canvas, { seed, targets }) → stand-in for a side-scan sonar image

   Angular: replace createFeed with the real player (e.g. OvenPlayer for OME
   low-latency streams) inside <app-stream-player>; keep the HUD overlay markup.
   ────────────────────────────────────────────────────────────────────────── */
(() => {
  const { rng } = window.AIROV;

  // unscaled: the canvas's own size, whatever zoom it is shown at (the sonar previews on the Vision canvas)
  function fitCanvas(canvas, { unscaled = false } = {}) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const { width, height } = unscaled ? { width: canvas.offsetWidth, height: canvas.offsetHeight } : canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(width * dpr));
    const h = Math.max(1, Math.round(height * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    return { w, h, dpr };
  }

  /* ── Underwater camera feed ──────────────────────────────────────────── */
  function createFeed(canvas, { seed = 'feed', scene = 'pipeline' } = {}) {
    const ctx = canvas.getContext('2d');
    const rand = rng(seed);
    const particles = Array.from({ length: 140 }, () => ({
      x: rand(), y: rand(), z: rand(), // z: 0 far … 1 near
      vx: (rand() - 0.5) * 0.00018, vy: -0.00004 - rand() * 0.00012,
    }));
    const seabed = Array.from({ length: 24 }, () => rand());
    const specks = Array.from({ length: 220 }, () => [rand(), rand(), rand()]);
    let raf = 0; let running = false; let t0 = performance.now();

    function draw(now) {
      const { w, h } = fitCanvas(canvas);
      const t = (now - t0) / 1000;
      const bobX = Math.sin(t * 0.35) * w * 0.004;
      const bobY = Math.sin(t * 0.5 + 1) * h * 0.006;

      // Water column
      const water = ctx.createLinearGradient(0, 0, 0, h);
      water.addColorStop(0, '#0B3550');
      water.addColorStop(0.45, '#072640');
      water.addColorStop(1, '#03101F');
      ctx.fillStyle = water; ctx.fillRect(0, 0, w, h);

      ctx.save(); ctx.translate(bobX, bobY);

      // Seabed
      const horizon = h * 0.58;
      ctx.beginPath(); ctx.moveTo(-w * 0.05, h * 1.05);
      seabed.forEach((v, i) => ctx.lineTo(-w * 0.05 + (i / (seabed.length - 1)) * w * 1.1, horizon + v * h * 0.05));
      ctx.lineTo(w * 1.05, h * 1.05); ctx.closePath();
      const sand = ctx.createLinearGradient(0, horizon, 0, h);
      sand.addColorStop(0, '#173238'); sand.addColorStop(1, '#2B4444');
      ctx.fillStyle = sand; ctx.fill();
      ctx.fillStyle = 'rgba(200,230,225,0.06)';
      specks.forEach(([x, y, s]) => {
        const yy = horizon + y * (h - horizon);
        ctx.fillRect(x * w, yy, 1 + s * 3 * (yy / h), 1 + s * 2 * (yy / h));
      });

      // Subject
      if (scene === 'pipeline') drawPipe(ctx, w, h);
      if (scene === 'riser') drawRiser(ctx, w, h);
      if (scene === 'structure') drawStructure(ctx, w, h);
      if (scene === 'seabed') drawRocks(ctx, w, h, seed);

      ctx.restore();

      // ROV lights
      const light = ctx.createRadialGradient(w * 0.5, h * 0.62, 0, w * 0.5, h * 0.62, w * 0.65);
      light.addColorStop(0, 'rgba(150,215,230,0.20)');
      light.addColorStop(0.5, 'rgba(90,170,200,0.07)');
      light.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = light; ctx.fillRect(0, 0, w, h);

      // Marine snow
      particles.forEach((pt) => {
        pt.x += pt.vx * (1 + pt.z * 2); pt.y += pt.vy * (1 + pt.z * 2);
        if (pt.y < -0.05) pt.y = 1.05; if (pt.x < -0.05) pt.x = 1.05; if (pt.x > 1.05) pt.x = -0.05;
        const r = (0.6 + pt.z * pt.z * 3.2) * (w / 900);
        ctx.fillStyle = `rgba(220,240,245,${0.08 + pt.z * 0.35})`;
        ctx.beginPath(); ctx.arc(pt.x * w, pt.y * h, r, 0, Math.PI * 2); ctx.fill();
      });

      // Vignette
      const v = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
      v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,4,12,0.75)');
      ctx.fillStyle = v; ctx.fillRect(0, 0, w, h);

      if (running) raf = requestAnimationFrame(draw);
    }

    const api = {
      start() {
        if (running) return api;
        if (window.AIROV.prefersReducedMotion()) { draw(performance.now()); return api; }
        running = true; t0 = performance.now(); raf = requestAnimationFrame(draw); return api;
      },
      stop() { running = false; cancelAnimationFrame(raf); return api; },
      frame() { draw(performance.now()); return api; },
    };
    return api;
  }

  function drawPipe(ctx, w, h) {
    // A coated pipeline lying on the seabed, running away from the camera
    const x0 = w * -0.12, y0 = h * 0.9, x1 = w * 0.82, y1 = h * 0.6;
    const r0 = h * 0.2, r1 = h * 0.022;
    const len = Math.hypot(x1 - x0, y1 - y0);
    const nx = -(y1 - y0) / len, ny = (x1 - x0) / len; // normal (points "down" the screen)
    const steps = 28;
    for (let i = steps - 1; i >= 0; i--) {
      const a = i / steps, b = (i + 1) / steps;
      const ax = x0 + (x1 - x0) * a, ay = y0 + (y1 - y0) * a, ra = r0 + (r1 - r0) * a;
      const bx = x0 + (x1 - x0) * b, by = y0 + (y1 - y0) * b, rb = r0 + (r1 - r0) * b;
      const g = ctx.createLinearGradient(ax - nx * ra, ay - ny * ra, ax + nx * ra, ay + ny * ra);
      g.addColorStop(0, '#1A2826'); g.addColorStop(0.22, '#6F8783'); g.addColorStop(0.45, '#465E5A');
      g.addColorStop(0.85, '#1B2725'); g.addColorStop(1, '#0E1614');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(ax - nx * ra, ay - ny * ra); ctx.lineTo(bx - nx * rb, by - ny * rb);
      ctx.lineTo(bx + nx * rb, by + ny * rb); ctx.lineTo(ax + nx * ra, ay + ny * ra);
      ctx.closePath(); ctx.fill();
      if (i % 4 === 0) { // field joints
        ctx.strokeStyle = 'rgba(8,14,12,0.6)'; ctx.lineWidth = Math.max(1, ra * 0.07);
        ctx.beginPath(); ctx.moveTo(ax - nx * ra, ay - ny * ra); ctx.lineTo(ax + nx * ra, ay + ny * ra); ctx.stroke();
      }
    }
    // Contact shadow on the seabed
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = h * 0.02;
    ctx.beginPath(); ctx.moveTo(x0 + nx * r0, y0 + ny * r0); ctx.lineTo(x1 + nx * r1, y1 + ny * r1); ctx.stroke();
  }

  function drawRiser(ctx, w, h) {
    const x = w * 0.6, top = -h * 0.1, bottom = h * 0.66, r = w * 0.06;
    const g = ctx.createLinearGradient(x - r, 0, x + r, 0);
    g.addColorStop(0, '#13201E'); g.addColorStop(0.35, '#4F6763'); g.addColorStop(1, '#0E1715');
    ctx.fillStyle = g; ctx.fillRect(x - r, top, r * 2, bottom - top);
    ctx.fillStyle = 'rgba(8,16,14,0.6)';
    for (let y = top; y < bottom; y += h * 0.11) ctx.fillRect(x - r * 1.12, y, r * 2.24, h * 0.018); // clamps
  }

  function drawStructure(ctx, w, h) {
    ctx.strokeStyle = '#3A504C'; ctx.lineCap = 'round';
    const legs = [[0.22, 0.12], [0.78, 0.18]];
    legs.forEach(([x, wd]) => { ctx.lineWidth = w * 0.035; ctx.beginPath(); ctx.moveTo(w * x, -h * 0.1); ctx.lineTo(w * (x + (x < 0.5 ? -0.04 : 0.04)), h * 0.7); ctx.stroke(); });
    ctx.lineWidth = w * 0.014; ctx.strokeStyle = '#2E413E';
    [[0.15, 0.55], [0.55, 0.2]].forEach(([a, b]) => {
      ctx.beginPath(); ctx.moveTo(w * 0.22, h * a); ctx.lineTo(w * 0.78, h * b); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(w * 0.22, h * b); ctx.lineTo(w * 0.78, h * a); ctx.stroke();
    });
  }

  function drawRocks(ctx, w, h, seed) {
    const rand = rng(seed + 'rocks');
    for (let i = 0; i < 9; i++) {
      const x = rand() * w, y = h * (0.66 + rand() * 0.3), r = h * (0.02 + rand() * 0.07);
      const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.4, r * 0.1, x, y, r);
      g.addColorStop(0, '#4E6461'); g.addColorStop(1, '#152220');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, r * 1.4, r, 0, 0, Math.PI * 2); ctx.fill();
    }
  }

  /* ── Side-scan sonar image ───────────────────────────────────────────── */
  // Brand ramp: abyss → signature → sea → electric → ice
  const RAMP = [[2, 10, 28], [0, 51, 143], [2, 107, 227], [0, 204, 255], [234, 242, 245]];
  function ramp(v) {
    const x = Math.min(0.9999, Math.max(0, v)) * (RAMP.length - 1);
    const i = Math.floor(x), f = x - i, a = RAMP[i], b = RAMP[i + 1];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
  }

  // `size` [w, h] draws an image of that many pixels on a canvas that isn't on the page (the mosaics on the Fleet globe)
  function drawSonar(canvas, { seed = 'sonar', targets = [], boxes = [], size = null } = {}) {
    if (!size && !canvas.getBoundingClientRect().width) return; // not laid out yet (e.g. inside a hidden tab)
    if (size) [canvas.width, canvas.height] = size;
    const { w, h, dpr } = size ? { w: size[0], h: size[1], dpr: 1 } : fitCanvas(canvas, { unscaled: true });
    const ctx = canvas.getContext('2d');
    const rand = rng(seed);
    const rowNoise = Array.from({ length: h }, () => rand());
    const cols = Array.from({ length: 64 }, () => rand());
    const img = ctx.createImageData(w, h);
    const tgt = targets.map(([tx, ty, ts]) => [tx * w, ty * h, ts * Math.min(w, h)]);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const d = Math.abs(x - w / 2) / (w / 2); // 0 nadir … 1 far range
        let v;
        if (d < 0.07) v = 0.04 + rand() * 0.05; // water column
        else {
          const ripple = 0.06 * Math.sin((x * 0.09) + Math.sin(y * 0.05) * 2);
          v = 0.62 - d * 0.32 + ripple + (rowNoise[y] - 0.5) * 0.12 + (cols[Math.floor(d * 63)] - 0.5) * 0.1 + (rand() - 0.5) * 0.22;
          tgt.forEach(([tx, ty, ts]) => {
            const dx = x - tx, dy = y - ty, dist = Math.hypot(dx, dy);
            if (dist < ts) v += 0.45 * (1 - dist / ts);
            const away = Math.sign(tx - w / 2); // acoustic shadow behind target
            if (Math.abs(dy) < ts * 0.7 && (x - tx) * away > ts * 0.6 && (x - tx) * away < ts * 3.2) v -= 0.35;
          });
        }
        const [r, g, b] = ramp(v * 0.85);
        const i = (y * w + x) * 4;
        img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    boxes.forEach(({ x, y, w: bw, h: bh, label }) => {
      ctx.strokeStyle = '#F5B544'; ctx.lineWidth = Math.max(1.5, w / 200);
      ctx.strokeRect(x * w, y * h, bw * w, bh * h);
      if (label) {
        // Label size follows the image, up to a cap so big viewers (the mosaic dialog) keep small tags
        const fs = Math.min(Math.max(10, w / 26), 12 * dpr), lh = Math.min(Math.max(14, w / 18), 17 * dpr);
        ctx.font = `600 ${fs}px "JetBrains Mono", monospace`;
        const tw = ctx.measureText(label).width + 8;
        ctx.fillStyle = '#F5B544'; ctx.fillRect(x * w, y * h - lh, tw, lh);
        ctx.fillStyle = '#020A1C'; ctx.fillText(label, x * w + 4, y * h - 4);
      }
    });
  }

  window.AIROV = { ...window.AIROV, createFeed, drawSonar, fitCanvas };
})();
