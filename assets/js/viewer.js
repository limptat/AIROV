/* ──────────────────────────────────────────────────────────────────────────
   Fleet viewer (prototype)

   Angular: FleetViewerPage
     <app-fleet-globe [streams] [selectedIds] (select)>  — photo globe (WebGL, globe-gl.js) + D3 badges on canvas
     <app-vehicle-compare [streams]="selected" (close) (clearAll) (watch)>
                                                         — one card per selected vehicle, in a panel on the right of the globe
     <app-stream-list [streams] [selectedIds] (select) (watch)>
     <app-stream-filters [(filters)]>                    — Region, Depth and Task menus above the list
     <app-face-detection>                                — FaceDetectionService
     <app-watch-dialog [stream]>                         — wraps <app-stream-player>
   ────────────────────────────────────────────────────────────────────────── */
(() => {
  AIROV.initShell({ page: 'viewer', defaultRole: 'viewer' });

  const { STREAMS } = AIROV;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const reduced = AIROV.prefersReducedMotion();
  const { esc } = AIROV;

  const since = (ts) => { const m = Math.floor((Date.now() - ts) / 60000); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };

  // Selected vehicles, in the order their cards opened. Selecting another adds a card; nothing closes on its own.
  // Up to MAX_COMPARE at once: past that, a message asks to close one first.
  const MAX_COMPARE = 8;
  let selected = [];
  let hoverId = null;
  const isSelected = (id) => selected.includes(id);

  /* ── Stream filters (state) ───────────────────────────────────────────────
     Region (s.area), Depth (bands) and Task (s.scene). Within a filter any ticked option matches; across filters all must.
     The search box narrows the same way. The list, the live count and the globe (non-matching vehicles dim) follow them. */
  const AREAS = ['Southeast Asia', 'East Asia', 'South Asia', 'Australia', 'Middle East & Africa', 'Europe', 'Americas'];
  const DEPTHS = [
    { id: 'shallow', label: 'Shallow', hint: 'under 200 m', test: (d) => d < 200 },
    { id: 'mid', label: 'Mid-water', hint: '200–1,000 m', test: (d) => d >= 200 && d <= 1000 },
    { id: 'deep', label: 'Deep', hint: 'over 1,000 m', test: (d) => d > 1000 },
  ];
  const TASKS = { pipeline: 'Pipeline inspection', riser: 'Riser inspection', structure: 'Structure inspection', seabed: 'Seabed survey' };
  const FILTERS = {
    area: { options: AREAS.map((a) => ({ id: a, label: a })), test: (s, on) => on.has(s.area) },
    depth: { options: DEPTHS, test: (s, on) => DEPTHS.some((d) => on.has(d.id) && d.test(s.depth)) },
    task: { options: Object.entries(TASKS).map(([id, label]) => ({ id, label })), test: (s, on) => on.has(s.scene) },
  };
  const filterOn = { area: new Set(), depth: new Set(), task: new Set() };
  const searchBox = $('[data-search]');
  const searchText = () => searchBox.value.trim().toLowerCase();
  const filtering = () => Boolean(searchText()) || Object.values(filterOn).some((on) => on.size);
  // Does a stream pass the search and every filter (optionally leaving one filter out, for that menu's counts)?
  function matches(s, except) {
    const q = searchText();
    if (q && ![s.name, s.field, s.region, s.area, s.id, s.pilot].join(' ').toLowerCase().includes(q)) return false;
    return Object.entries(FILTERS).every(([key, f]) => key === except || !filterOn[key].size || f.test(s, filterOn[key]));
  }

  /* ════════════════════════════════════════════════════════════════════════
     Globe
     ════════════════════════════════════════════════════════════════════════ */
  const canvas = $('[data-globe]');
  const ctx = canvas.getContext('2d');
  // Photo globe underneath (WebGL, NASA imagery); null if WebGL2 isn't available
  const glCanvas = $('[data-globe-gl]');
  const photoGlobe = AIROV.createGlobeGL?.(glCanvas);
  const tooltip = $('[data-tooltip]');
  const backdrop = canvas.parentElement; // stars / dot grid behind the globe (.globe-backdrop)
  const land = topojson.feature(window.AIROV_LAND, window.AIROV_LAND.objects.land);
  const graticule = d3.geoGraticule10();
  const sphere = { type: 'Sphere' };
  const projection = d3.geoOrthographic().clipAngle(90).precision(0.4);
  const path = d3.geoPath(projection, ctx);

  const HOME = [-112, -4, 0]; // centred on South-East Asia, where most of the fleet is
  let rotation = [...HOME];
  let zoom = 1;
  let autoRotate = !reduced;
  let flight = null; // active rotate-to animation
  let dpr = 1;
  let lastFrame = 0;
  let changed = false; // something moved: the loop draws on the next frame, however many events came in before it

  // Globe colours (canvas can't read CSS tokens, so they're listed here): one set per colour mode, plus GLOBE.photo
  // for light mode over the satellite photo, where the sea is deep blue and the dark inks of the plain map get lost.
  const GLOBE = {
    dark: {
      glow: ['rgba(2,107,227,0.38)', 'rgba(2,107,227,0)'],
      ocean: ['#0F55C4', '#063A8F', '#021B4E'],
      graticule: 'rgba(234,242,245,0.07)',
      land: '#04112B', coast: 'rgba(0,204,255,0.32)', rim: 'rgba(0,204,255,0.35)',
      live: '#45D6C5', pulse: '69,214,197', selected: '#00CCFF', markerEdge: '#020A1C',
      badge: 'rgba(5,22,50,0.85)', badgeRing: 'rgba(0,204,255,0.6)', icon: '#EAF2F5',
      badgeSelected: '#026BE3', iconSelected: '#FFFFFF', badgeShadow: 'rgba(0,0,0,0.5)',
      // Map layers (see LAYER_GROUPS)
      night: 'rgba(0,4,16,0.42)', twilight: 'rgba(0,4,16,0.18)', sun: '#F5B544', grid: 'rgba(234,242,245,0.14)',
      cable: 'rgba(0,204,255,0.55)', ais: 'rgba(234,242,245,0.72)', platform: '#8FA3BF', port: '#EAF2F5', choke: '#F5B544',
      storm: '#F5B544', stormFill: 'rgba(245,181,68,0.09)', quake: '#FF7A85', quakeFill: 'rgba(255,122,133,0.22)',
      mosaic: '69,214,197', label: '#EAF2F5', halo: 'rgba(2,10,28,0.85)',
      wind: ['rgba(234,242,245,0.55)', 'rgba(0,204,255,0.85)', 'rgba(245,181,68,0.95)'],
      wave: ['rgba(69,214,197,0.16)', 'rgba(245,181,68,0.24)', 'rgba(255,122,133,0.3)'],
      rain: ['rgba(0,204,255,0.13)', 'rgba(0,204,255,0.22)', 'rgba(234,242,245,0.42)'],
      warning: '#F5B544', flare: '245,181,68', heli: '#00CCFF', jet: 'rgba(234,242,245,0.8)',
      sat: '#00CCFF', satFar: 'rgba(0,204,255,0.35)', orbit: 'rgba(0,204,255,0.22)',
    },
    light: {
      glow: ['rgba(2,107,227,0.16)', 'rgba(2,107,227,0)'],
      ocean: ['#D9EAFB', '#B4D3F4', '#8DB8EA'],
      graticule: 'rgba(0,51,143,0.08)',
      land: '#FFFFFF', coast: 'rgba(2,107,227,0.45)', rim: 'rgba(2,107,227,0.45)',
      live: '#00A08E', pulse: '0,160,142', selected: '#FFFFFF', markerEdge: '#FFFFFF',
      badge: 'rgba(255,255,255,0.95)', badgeRing: 'rgba(2,107,227,0.6)', icon: '#00338F',
      badgeSelected: '#026BE3', iconSelected: '#FFFFFF', badgeShadow: 'rgba(0,30,80,0.4)',
      night: 'rgba(0,25,70,0.26)', twilight: 'rgba(0,25,70,0.11)', sun: '#D98A00', grid: 'rgba(0,51,143,0.16)',
      cable: 'rgba(2,107,227,0.7)', ais: 'rgba(0,51,143,0.6)', platform: '#5A6E8A', port: '#00338F', choke: '#B36F00',
      storm: '#B36F00', stormFill: 'rgba(217,138,0,0.16)', quake: '#C8323F', quakeFill: 'rgba(200,50,63,0.18)',
      mosaic: '0,160,142', label: '#0B1E3F', halo: 'rgba(255,255,255,0.9)',
      wind: ['rgba(0,51,143,0.4)', 'rgba(2,107,227,0.85)', 'rgba(179,111,0,0.95)'],
      wave: ['rgba(0,160,142,0.2)', 'rgba(217,138,0,0.26)', 'rgba(200,50,63,0.28)'],
      rain: ['rgba(2,107,227,0.14)', 'rgba(2,107,227,0.24)', 'rgba(0,51,143,0.38)'],
      warning: '#B36F00', flare: '217,108,0', heli: '#026BE3', jet: 'rgba(0,51,143,0.75)',
      sat: '#026BE3', satFar: 'rgba(2,107,227,0.35)', orbit: 'rgba(2,107,227,0.3)',
    },
  };
  // Light mode with Satellite imagery on. Bright inks for the deep blue sea, each on a thin navy `casing` that keeps it
  // readable over cloud, ice and desert too. Past the globe's edge is the pale page, so satellites there stay blue (`sky`).
  GLOBE.photo = {
    ...GLOBE.light,
    pulse: '69,214,197', casing: 'rgba(0,16,48,0.55)', bandEdge: true, key: '#0C2350',
    night: 'rgba(0,6,24,0.5)', twilight: 'rgba(0,6,24,0.22)', sun: '#FFC53D', grid: 'rgba(255,255,255,0.24)',
    cable: '#4DDCFF', ais: '#FFFFFF', platform: '#C9DCF2', port: '#026BE3', choke: '#D98A00',
    storm: '#FFC04D', stormFill: 'rgba(255,192,77,0.24)', quake: '#FF8F98', quakeFill: 'rgba(255,122,133,0.34)',
    mosaic: '69,214,197', mosaicEdge: '#04204A', label: '#FFFFFF', halo: 'rgba(0,16,48,0.85)',
    wind: ['rgba(255,255,255,0.8)', '#3DD8FF', '#FFB62E'],
    wave: ['rgba(69,214,197,0.26)', 'rgba(255,176,32,0.54)', 'rgba(255,92,108,0.62)'],
    rain: ['rgba(0,204,255,0.24)', 'rgba(0,204,255,0.36)', 'rgba(214,246,255,0.58)'],
    flare: '255,150,40', heli: '#4DDCFF', jet: '#FFFFFF',
    sat: '#4DDCFF', orbit: 'rgba(77,220,255,0.6)', sky: { sat: GLOBE.light.sat, orbit: 'rgba(2,107,227,0.45)' },
  };
  let photoShown = false; // the last frame drew the photo globe (its images have loaded and Satellite imagery is on)
  const palette = () => (AIROV.colorMode.get() === 'light' && photoShown ? GLOBE.photo : GLOBE[AIROV.colorMode.get()]);

  /* ── Map layers ───────────────────────────────────────────────────────────
     Context drawn on the globe under the vehicles. Each layer is a switch in the Map layers panel (bottom left of the
     globe); choices are remembered on this device. Counts come from the data each layer draws (map-data.js). */
  const { MAP, MOSAICS } = AIROV;
  const LAYER_GROUPS = [
    { title: 'Survey', layers: [
      { id: 'mosaics', label: 'Seabed mosaics', hint: 'Side-scan sonar, from XTF files', count: MOSAICS.length },
    ] },
    { title: 'Sea & weather', layers: [
      { id: 'wind', label: 'Wind', hint: 'Surface wind, GFS model · every 3 h' },
      { id: 'waves', label: 'Sea state', hint: 'Wave height, WAVEWATCH III · every 3 h' },
      { id: 'rain', label: 'Rain radar', hint: 'Showers and storms · every 10 min' },
      { id: 'storms', label: 'Tropical cyclones', hint: 'Track and 72 h forecast', count: MAP.storms.length },
    ] },
    { title: 'Maritime', layers: [
      { id: 'ais', label: 'AIS vessels', hint: 'Ship positions, moving along their routes', count: MAP.vessels.length },
      { id: 'platforms', label: 'Offshore platforms', hint: 'Fixed and floating installations', count: MAP.platforms.length },
      { id: 'ports', label: 'Ports & chokepoints', hint: 'Supply bases and narrow straits', count: MAP.ports.length },
      { id: 'cables', label: 'Submarine cables', hint: 'Fibre routes on the seabed', count: MAP.cables.length },
      { id: 'warnings', label: 'Navigational warnings', hint: 'NAVAREA and NAVTEX notices in force', count: MAP.warnings.length },
    ] },
    { title: 'Air & space', layers: [
      { id: 'flights', label: 'Air traffic', hint: 'Offshore helicopters and airliners (ADS-B)', count: MAP.flights.length },
      { id: 'sats', label: 'Comms satellites', hint: 'LEO broadband and GEO VSAT', count: MAP.satellites.length + MAP.geo.length },
    ] },
    { title: 'Hazards', layers: [
      { id: 'quakes', label: 'Earthquakes', hint: 'M4.5 and above, past 7 days', count: MAP.quakes.length },
      { id: 'flares', label: 'Gas flares & fires', hint: 'VIIRS hotspots, past 24 h', count: MAP.flares.length },
    ] },
    { title: 'Display', layers: [
      { id: 'imagery', label: 'Satellite imagery', hint: 'Photo of the Earth; off shows a plain map' },
      { id: 'daynight', label: 'Day and night', hint: 'Where the sun is up right now' },
      { id: 'grid', label: 'Grid', hint: 'Every 10° of latitude and longitude' },
      { id: 'labels', label: 'Vehicle names', hint: 'Beside each badge' },
    ] },
  ];
  // Layers that explain themselves with a key under their row while they're on
  const LEGENDS = {
    wind: { title: 'Wind speed', ramp: true, stops: ['Calm', '15 kn', '30 kn +'] },
    waves: { title: 'Wave height', swatches: [['1.5–2.5 m', 0], ['2.5–4 m: over ROV launch limit', 1], ['4 m and more', 2]] },
    rain: { title: 'Rain rate', swatches: [['Light', 0], ['Moderate', 1], ['Heavy', 2]] },
  };
  const LAYER_KEY = 'airov.layers';
  const LAYER_DEFAULTS = {
    mosaics: true, wind: false, waves: false, rain: false, storms: true, ais: false, platforms: true, ports: false, cables: false, warnings: false,
    flights: false, sats: false, quakes: false, flares: false, imagery: true, daynight: false, grid: false, labels: false,
  };
  const layerOn = { ...LAYER_DEFAULTS };
  let mosaicOpacity = 0.7;
  try {
    const saved = JSON.parse(localStorage.getItem(LAYER_KEY) || 'null');
    if (saved?.on) Object.keys(layerOn).forEach((k) => { if (k in saved.on) layerOn[k] = Boolean(saved.on[k]); });
    if (typeof saved?.opacity === 'number') mosaicOpacity = Math.min(1, Math.max(0.1, saved.opacity));
  } catch {}
  const saveLayers = () => { try { localStorage.setItem(LAYER_KEY, JSON.stringify({ on: layerOn, opacity: mosaicOpacity })); } catch {} };

  // AIS lanes as great-circle segments, so vessels can be placed (and moved) along them
  const LANES = MAP.lanes.map((pts) => {
    const segs = pts.slice(1).map((b, i) => ({ a: pts[i], len: d3.geoDistance(pts[i], b), at: d3.geoInterpolate(pts[i], b) }));
    return { segs, total: segs.reduce((n, s) => n + s.len, 0) };
  });
  function vesselPos(v) {
    const lane = LANES[v.lane];
    let d = (((v.t % 1) + 1) % 1) * lane.total;
    const seg = lane.segs.find((s) => (d -= s.len) <= 0) || lane.segs.at(-1);
    const [lon, lat] = seg.at(1 + d / seg.len);
    return [lon + v.off[0], lat + v.off[1] * 0.6];
  }

  // Mosaic footprints: a rectangle lengthKm × widthKm turned to its heading; d3 wants small polygons wound clockwise
  const KM = 111.32;
  MOSAICS.forEach((m) => {
    const h = (m.heading * Math.PI) / 180;
    const along = [Math.sin(h), Math.cos(h)], across = [Math.cos(h), -Math.sin(h)];
    const at = (u, v) => {
      const east = along[0] * u + across[0] * v, north = along[1] * u + across[1] * v;
      return [m.lon + east / (KM * Math.cos((m.lat * Math.PI) / 180)), m.lat + north / KM];
    };
    const L = m.lengthKm / 2, W = m.widthKm / 2;
    let ring = [at(-L, -W), at(L, -W), at(L, W), at(-L, W), at(-L, -W)];
    if (d3.geoArea({ type: 'Polygon', coordinates: [ring] }) > 2 * Math.PI) ring = ring.reverse();
    m.footprint = { type: 'Polygon', coordinates: [ring] };
    // Survey lines run along the footprint, evenly spaced across it (up to 9 drawn)
    const n = Math.min(9, m.lines);
    m.lineGeo = { type: 'MultiLineString', coordinates: Array.from({ length: n }, (_, i) => { const v = -W + ((i + 0.5) / n) * 2 * W; return [at(-L, v), at(L, v)]; }) };
  });

  // Where the sun is overhead now (ignores the equation of time; close enough to shade the globe)
  function subsolar(date = new Date()) {
    const start = Date.UTC(date.getUTCFullYear(), 0, 0);
    const day = (date - start) / 864e5;
    const decl = 23.44 * Math.sin(((2 * Math.PI) / 365) * (day - 81));
    const hours = date.getUTCHours() + date.getUTCMinutes() / 60;
    return [(12 - hours) * 15, decl];
  }

  /* ── Sea state and Rain radar: filled bands ───────────────────────────────
     Worked out once from the gridded fields in map-data.js (d3.contours), the first time each layer is turned on.
     Each band is a MultiPolygon in [lon, lat], wound so d3 fills the small side of every ring. */
  const D2R = Math.PI / 180;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  function contourBands(grid, cols, rows, step, thresholds) {
    const toLonLat = ([x, y]) => [clamp(-180 + (x - 0.5) * step, -180, 180), clamp(90 - (y - 0.5) * step, -90, 90)];
    return d3.contours().size([cols, rows]).thresholds(thresholds)(grid).map((band) => ({
      type: 'MultiPolygon',
      coordinates: band.coordinates.map((poly) => {
        const rings = poly.map((ring) => ring.map(toLonLat));
        return d3.geoArea({ type: 'Polygon', coordinates: rings }) > 2 * Math.PI ? rings.map((r) => r.reverse()) : rings;
      }),
    }));
  }
  let waveBands = null, rainBands = null;
  // Wave height on a 1° grid; bands from 1.5 m, from 2.5 m (over the ROV launch limit) and from 4 m
  const getWaveBands = () => waveBands ??= (() => {
    const cols = 361, rows = 181, g = new Float64Array(cols * rows);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) g[j * cols + i] = MAP.waves(-180 + i, 90 - j);
    return contourBands(g, cols, rows, 1, [1.5, 2.5, 4]);
  })();
  // Rain rate (mm/h) on a 0.5° grid, summed from the shower cells; bands for light, moderate and heavy rain
  const getRainBands = () => rainBands ??= (() => {
    const step = 0.5, cols = 721, rows = 361, g = new Float64Array(cols * rows);
    MAP.rain.forEach(({ lon, lat, r, mm }) => {
      const k = Math.max(0.2, Math.cos(lat * D2R)), reach = r * 2.6;
      for (let la = lat - reach; la <= lat + reach; la += step) {
        const j = Math.round((90 - la) / step);
        if (j < 0 || j >= rows) continue;
        for (let lo = lon - reach / k; lo <= lon + reach / k; lo += step) {
          const i = Math.round(((((lo + 180) % 360) + 360) % 360) / step);
          g[j * cols + i] += mm * Math.exp(-(((lo - lon) * k) ** 2 + (la - lat) ** 2) / (r * r));
        }
      }
    });
    return contourBands(g, cols, rows, step, [0.6, 2.5, 7]);
  })();

  // Stroke or fill the current path; over the photo, on a thin dark casing first (`grow`: how far it shows, CSS px)
  function strokeOn(pal, grow = 1) {
    if (pal.casing) {
      const { strokeStyle, lineWidth } = ctx;
      ctx.strokeStyle = pal.casing; ctx.lineWidth = lineWidth + 2 * grow * dpr; ctx.stroke();
      ctx.strokeStyle = strokeStyle; ctx.lineWidth = lineWidth;
    }
    ctx.stroke();
  }
  function fillOn(pal, grow = 1) {
    if (pal.casing) { ctx.strokeStyle = pal.casing; ctx.lineWidth = 2 * grow * dpr; ctx.stroke(); }
    ctx.fill();
  }

  // Where a [lon, lat] lands on screen at `alt` globe radii (1 = the surface): [x, y, z, distance from the centre in
  // globe radii]. z > 0 faces the viewer; a point behind the globe still shows if it is out past its edge.
  function place(rot, lon, lat, alt = 1) {
    const [l, f] = rot([lon, lat]);
    const cf = Math.cos(f * D2R), X = cf * Math.sin(l * D2R), Y = Math.sin(f * D2R), Z = cf * Math.cos(l * D2R);
    const [tx, ty] = projection.translate(), k = projection.scale() * alt;
    return [tx + k * X, ty - k * Y, Z, Math.hypot(X, Y) * alt];
  }

  /* ── Wind: particles drift with the wind and leave short streaks, coloured by speed ──
     Each streak is the path the wind would take from the particle, so it reads as flow even when still
     (reduced motion keeps them still). Particles start anywhere on the visible globe, fade in, then fade out. */
  const KN = 1.944; // m/s → knots
  const particles = Array.from({ length: 1100 }, () => ({ lon: 0, lat: 0, age: 0, life: 0 }));
  let windTick = 0;
  function spawnParticle(p, first) {
    for (let k = 0; k < 10; k++) {
      const ll = projection.invert([Math.random() * canvas.width, Math.random() * canvas.height]);
      if (ll && Number.isFinite(ll[0]) && d3.geoDistance(ll, [-rotation[0], -rotation[1]]) < Math.PI / 2 - 0.1) {
        [p.lon, p.lat] = ll;
        break;
      }
    }
    p.life = 60 + Math.random() * 90;
    p.age = first || reduced ? Math.random() * p.life : 0;
  }
  function drawWind(pal, now) {
    const dt = Math.min(64, now - (windTick || now)); windTick = now;
    const rot = d3.geoRotation(rotation);
    const h = 0.09 / zoom; // degrees a streak runs per (m/s) per step
    const bins = [[], [], []];
    particles.forEach((p) => {
      if (!p.life || p.age >= p.life) spawnParticle(p, !p.life);
      const pts = [];
      let lon = p.lon, lat = p.lat, speed = 0;
      for (let i = 0; i < 7; i++) {
        const [x, y, z] = place(rot, lon, lat);
        if (z < 0.05) break;
        pts.push(x, y);
        const w = MAP.wind(lon, lat);
        if (!i) speed = Math.hypot(w.u, w.v);
        lat += w.v * h; lon += (w.u * h) / Math.max(0.2, Math.cos(lat * D2R));
      }
      if (pts.length < 6) { p.age = p.life; return; }
      if (!reduced) {
        const w = MAP.wind(p.lon, p.lat), k = h * 0.3 * (dt / 33);
        p.lat += w.v * k; p.lon += (w.u * k) / Math.max(0.2, Math.cos(p.lat * D2R)); p.age += dt / 33;
      }
      const fade = reduced ? 0.8 : Math.min(1, p.age / 10, (p.life - p.age) / 14);
      bins[speed * KN < 15 ? 0 : speed * KN < 30 ? 1 : 2].push([pts, fade]);
    });
    ctx.save();
    ctx.lineWidth = (pal.casing ? 1.3 : 1.15) * dpr; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    bins.forEach((list, b) => {
      ctx.strokeStyle = pal.wind[b];
      list.forEach(([pts, fade]) => {
        ctx.globalAlpha = Math.max(0, fade);
        ctx.beginPath(); ctx.moveTo(pts[0], pts[1]);
        for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
        strokeOn(pal, 0.6);
      });
    });
    ctx.restore();
  }

  /* ── Comms satellites: a LEO shell close to the surface and the GEO belt over the equator ──
     The GEO belt really sits about 6.6 Earth radii out; it is drawn at 1.5 so it stays on screen.
     Orbits run SAT_SPEED times faster than real time, so they visibly move. */
  const SAT_SPEED = 12, LEO_ALT = 1.09, GEO_ALT = 1.5;
  function drawSatellites(pal) {
    const rot = d3.geoRotation(rotation);
    const time = (reduced ? 0 : Date.now() / 1000) * SAT_SPEED;
    const shows = (z, rr) => z > 0 || rr > 1;
    // In front of the globe, past its edge, or behind it
    const { sat: skySat = pal.sat, orbit: skyOrbit = pal.orbit } = pal.sky || {};
    const ink = (z, rr) => (z <= 0 ? pal.satFar : rr > 1 ? skySat : pal.sat);
    ctx.save();
    ctx.lineWidth = 1 * dpr; ctx.setLineDash([2 * dpr, 4 * dpr]);
    // The belt in one stroke per side of the globe's edge, as its colour changes there
    let pen = null;
    for (let lon = -180; lon <= 180; lon += 2) {
      const [x, y, z, rr] = place(rot, lon, 0, GEO_ALT);
      const next = shows(z, rr) ? (rr > 1 ? skyOrbit : pal.orbit) : null;
      if (pen && next) ctx.lineTo(x, y);
      if (pen !== next) {
        if (pen) ctx.stroke();
        if (next) { ctx.beginPath(); ctx.moveTo(x, y); ctx.strokeStyle = next; }
        pen = next;
      }
    }
    if (pen) ctx.stroke();
    ctx.setLineDash([]);
    MAP.geo.forEach((g) => {
      const [x, y, z, rr] = place(rot, g.lon, 0, GEO_ALT);
      if (!shows(z, rr)) return;
      const s = 2.6 * dpr;
      ctx.fillStyle = ink(z, rr);
      ctx.beginPath(); ctx.moveTo(x, y - s); ctx.lineTo(x + s, y); ctx.lineTo(x, y + s); ctx.lineTo(x - s, y); ctx.closePath(); ctx.fill();
    });
    MAP.satellites.forEach((sat) => {
      const u = sat.phase + sat.rate * time;
      const cu = Math.cos(u), su = Math.sin(u), ci = Math.cos(sat.inc), si = Math.sin(sat.inc);
      const cn = Math.cos(sat.node), sn = Math.sin(sat.node);
      const X = cn * cu - sn * su * ci, Y = sn * cu + cn * su * ci, Z = su * si;
      const [x, y, z, rr] = place(rot, Math.atan2(Y, X) / D2R, Math.asin(Z) / D2R, LEO_ALT);
      if (!shows(z, rr)) return;
      ctx.fillStyle = ink(z, rr);
      ctx.beginPath(); ctx.arc(x, y, 1.25 * dpr, 0, Math.PI * 2); ctx.fill();
    });
    ctx.restore();
  }

  // Air traffic position: helicopters shuttle out and back; airliners fly one way round
  const flightAt = (f, t) => f.at(f.kind === 'heli' ? 1 - Math.abs((((t % 2) + 2) % 2) - 1) : (((t % 1) + 1) % 1));

  // One band of Sea state or Rain radar. Over the photo it also gets a fine edge in its own colour, so it stands off cloud
  function drawBand(band, colour, pal) {
    ctx.beginPath(); path(band); ctx.fillStyle = colour; ctx.fill();
    if (pal.bandEdge) { ctx.strokeStyle = colour; ctx.lineWidth = 1.2 * dpr; ctx.stroke(); }
  }

  let hoverWarning = null;
  let focusMosaic = null; // { id, until } — a Located mosaic pulses for a few seconds
  let hoverMosaic = null;

  function drawLayers(pal, now) {
    const center = [-rotation[0], -rotation[1]];
    const seen = (lon, lat) => d3.geoDistance([lon, lat], center) < Math.PI / 2 - 0.01;
    ctx.save();

    if (layerOn.daynight) {
      const [slon, slat] = subsolar();
      const anti = [slon + 180, -slat];
      ctx.beginPath(); path(d3.geoCircle().center(anti).radius(96)()); ctx.fillStyle = pal.twilight; ctx.fill();
      ctx.beginPath(); path(d3.geoCircle().center(anti).radius(90)()); ctx.fillStyle = pal.night; ctx.fill();
      if (seen(slon, slat)) {
        const [x, y] = projection([slon, slat]);
        ctx.beginPath(); ctx.arc(x, y, 4.5 * dpr, 0, Math.PI * 2); ctx.fillStyle = pal.sun; ctx.fill();
        ctx.beginPath(); ctx.arc(x, y, 9 * dpr, 0, Math.PI * 2); ctx.strokeStyle = pal.sun; ctx.globalAlpha = 0.45; ctx.lineWidth = 1.2 * dpr; ctx.stroke(); ctx.globalAlpha = 1;
      }
    }

    if (layerOn.waves) {
      getWaveBands().forEach((band, i) => drawBand(band, pal.wave[i], pal));
    }

    if (layerOn.rain) {
      getRainBands().forEach((band, i) => drawBand(band, pal.rain[i], pal));
    }

    if (layerOn.grid) {
      ctx.beginPath(); path(graticule); ctx.strokeStyle = pal.grid; ctx.lineWidth = 0.8 * dpr; ctx.stroke();
    }

    if (layerOn.cables) {
      ctx.lineWidth = 1.3 * dpr; ctx.strokeStyle = pal.cable; ctx.setLineDash([]);
      MAP.cables.forEach((c) => { ctx.beginPath(); path({ type: 'LineString', coordinates: c.route }); strokeOn(pal, 0.6); });
    }

    if (layerOn.wind) drawWind(pal, now);

    if (layerOn.storms) {
      MAP.storms.forEach((s) => {
        // Forecast cone: circles that widen along the forecast, filled as one shape
        ctx.beginPath();
        s.forecast.forEach((p, i) => path(d3.geoCircle().center(p).radius(0.5 + i * 0.5)()));
        ctx.fillStyle = pal.stormFill; ctx.fill();
        ctx.lineWidth = 1.6 * dpr; ctx.strokeStyle = pal.storm;
        ctx.beginPath(); path({ type: 'LineString', coordinates: s.track }); ctx.setLineDash([]); strokeOn(pal);
        ctx.beginPath(); path({ type: 'LineString', coordinates: s.forecast }); ctx.setLineDash([4 * dpr, 4 * dpr]); strokeOn(pal, 0.6); ctx.setLineDash([]);
        const [lon, lat] = s.track.at(-1);
        if (!seen(lon, lat)) return;
        const [x, y] = projection([lon, lat]);
        // Cyclone symbol: a ring with two curled arms, slowly turning
        const spin = reduced ? 0 : (now / 1800) % (Math.PI * 2);
        ctx.save(); ctx.translate(x, y); ctx.rotate(-spin);
        ctx.lineWidth = 2 * dpr; ctx.strokeStyle = pal.storm;
        ctx.beginPath(); ctx.arc(0, 0, 4.5 * dpr, 0, Math.PI * 2);
        ctx.moveTo(0, 2.5 * dpr); ctx.arc(0, -4.5 * dpr, 7 * dpr, Math.PI * 0.5, Math.PI * 1.05);
        ctx.moveTo(0, -2.5 * dpr); ctx.arc(0, 4.5 * dpr, 7 * dpr, Math.PI * 1.5, Math.PI * 2.05);
        strokeOn(pal);
        ctx.restore();
        label(s.name, x + 13 * dpr, y + 4 * dpr, pal);
      });
    }

    if (layerOn.mosaics) {
      const pulse = reduced ? 0 : ((now / 1600) % 1);
      MOSAICS.forEach((m) => {
        if (!seen(m.lon, m.lat)) return;
        const [x, y] = projection([m.lon, m.lat]);
        const b = path.bounds(m.footprint);
        const big = Math.hypot(b[1][0] - b[0][0], b[1][1] - b[0][1]) > 16 * dpr;
        const focused = (focusMosaic?.id === m.id && now < focusMosaic.until) || hoverMosaic === m.id;
        if (big) {
          ctx.beginPath(); path(m.footprint);
          ctx.fillStyle = `rgba(${pal.mosaic},${0.38 * mosaicOpacity})`; ctx.fill();
          ctx.strokeStyle = `rgba(${pal.mosaic},${Math.min(1, 0.4 + mosaicOpacity)})`; ctx.lineWidth = 1.2 * dpr; strokeOn(pal, 0.8);
          ctx.beginPath(); path(m.lineGeo); ctx.strokeStyle = `rgba(${pal.mosaic},${0.55 * mosaicOpacity})`; ctx.lineWidth = 0.8 * dpr; ctx.stroke();
        } else {
          // Too small to see at this zoom: a marker stands in for the footprint, turned to its heading,
          // with three stripes for the survey lines
          const s = 5.5 * dpr;
          ctx.save(); ctx.translate(x, y); ctx.rotate(((m.heading - 90) * Math.PI) / 180);
          ctx.beginPath(); ctx.roundRect(-s * 1.6, -s, s * 3.2, s * 2, 2.5 * dpr);
          ctx.fillStyle = `rgba(${pal.mosaic},${0.4 + 0.5 * mosaicOpacity})`; ctx.fill();
          ctx.strokeStyle = pal.mosaicEdge || pal.markerEdge; ctx.lineWidth = 1.5 * dpr; ctx.stroke();
          ctx.globalAlpha = 0.55; ctx.lineWidth = 1 * dpr;
          [-0.45, 0, 0.45].forEach((v) => { ctx.beginPath(); ctx.moveTo(-s * 1.15, v * s); ctx.lineTo(s * 1.15, v * s); ctx.stroke(); });
          ctx.restore();
        }
        if (focused) {
          const R = (big ? Math.max(b[1][0] - b[0][0], b[1][1] - b[0][1]) / 2 : 9 * dpr) + 6 * dpr;
          ctx.beginPath(); ctx.arc(x, y, R + pulse * 12 * dpr, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(${pal.mosaic},${0.8 * (1 - pulse)})`; ctx.lineWidth = 2 * dpr; ctx.stroke();
        }
      });
    }

    if (layerOn.platforms) {
      ctx.fillStyle = pal.platform;
      MAP.platforms.forEach((p) => {
        if (!seen(p.lon, p.lat)) return;
        const [x, y] = projection([p.lon, p.lat]);
        const s = (pal.casing ? 2 : 1.6) * dpr;
        ctx.beginPath(); ctx.rect(x - s, y - s, s * 2, s * 2); fillOn(pal);
      });
    }

    if (layerOn.flares) {
      MAP.flares.forEach((f) => {
        if (!seen(f.lon, f.lat)) return;
        const [x, y] = projection([f.lon, f.lat]);
        const r = (1.1 + Math.sqrt(f.frp) / 10) * dpr;
        ctx.beginPath(); ctx.arc(x, y, r * 2.4, 0, Math.PI * 2); ctx.fillStyle = `rgba(${pal.flare},${pal.casing ? 0.32 : 0.16})`; ctx.fill();
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = `rgba(${pal.flare},0.95)`; fillOn(pal, 0.8);
      });
    }

    if (layerOn.ais) {
      ctx.fillStyle = pal.ais;
      MAP.vessels.forEach((v) => {
        const [lon, lat] = vesselPos(v);
        if (!seen(lon, lat)) return;
        const [x, y] = projection([lon, lat]);
        ctx.beginPath(); ctx.arc(x, y, (pal.casing ? 1.5 : 1.3) * dpr, 0, Math.PI * 2); fillOn(pal, 0.8);
      });
    }

    if (layerOn.ports) {
      MAP.ports.forEach((p) => {
        if (!seen(p.lon, p.lat)) return;
        const [x, y] = projection([p.lon, p.lat]);
        const s = 4 * dpr;
        ctx.beginPath();
        if (p.kind === 'chokepoint') { ctx.moveTo(x, y - s); ctx.lineTo(x + s, y); ctx.lineTo(x, y + s); ctx.lineTo(x - s, y); ctx.closePath(); ctx.fillStyle = pal.choke; }
        else { ctx.arc(x, y, s * 0.8, 0, Math.PI * 2); ctx.fillStyle = pal.port; }
        ctx.fill(); ctx.strokeStyle = pal.markerEdge; ctx.lineWidth = 1.2 * dpr; ctx.stroke();
      });
    }

    if (layerOn.quakes) {
      const pulse = reduced ? 0 : ((now / 2000) % 1);
      MAP.quakes.forEach((q) => {
        if (!seen(q.lon, q.lat)) return;
        const [x, y] = projection([q.lon, q.lat]);
        const R = (2.5 + (q.mag - 4.5) * 3.2) * dpr;
        ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2);
        ctx.fillStyle = pal.quakeFill; ctx.fill(); ctx.strokeStyle = pal.quake; ctx.lineWidth = 1.2 * dpr; strokeOn(pal, 0.8);
        if (pulse && q.hoursAgo < 24) { // past day: a ripple
          ctx.beginPath(); ctx.arc(x, y, R + pulse * 10 * dpr, 0, Math.PI * 2);
          ctx.globalAlpha = 1 - pulse; ctx.stroke(); ctx.globalAlpha = 1;
        }
      });
    }

    if (layerOn.warnings) {
      MAP.warnings.forEach((w) => {
        if (!seen(w.lon, w.lat)) return;
        const [x, y] = projection([w.lon, w.lat]);
        const s = (hoverWarning === w.id ? 7 : 5.6) * dpr;
        ctx.beginPath(); ctx.moveTo(x, y - s); ctx.lineTo(x + s * 0.98, y + s * 0.74); ctx.lineTo(x - s * 0.98, y + s * 0.74); ctx.closePath();
        ctx.fillStyle = pal.warning; ctx.fill(); ctx.strokeStyle = pal.markerEdge; ctx.lineWidth = 1.2 * dpr; ctx.lineJoin = 'round'; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x, y - s * 0.32); ctx.lineTo(x, y + s * 0.18); ctx.lineWidth = 1.4 * dpr; ctx.lineCap = 'round'; ctx.stroke();
        ctx.beginPath(); ctx.arc(x, y + s * 0.45, 0.8 * dpr, 0, Math.PI * 2); ctx.fillStyle = pal.markerEdge; ctx.fill();
      });
    }

    if (layerOn.flights) {
      const spin = reduced ? 0 : now / 60;
      MAP.flights.forEach((f) => {
        const a = flightAt(f, f.t);
        if (!seen(a[0], a[1])) return;
        const b = flightAt(f, f.t + Math.sign(f.speed) * (f.kind === 'heli' ? 0.01 : 0.002));
        const [x, y] = projection(a), [x2, y2] = projection(b);
        if (f.kind === 'heli') {
          // Helicopter: a dot with a turning rotor
          ctx.save(); ctx.translate(x, y); ctx.rotate(spin); ctx.strokeStyle = pal.heli; ctx.lineWidth = 1 * dpr;
          ctx.beginPath(); ctx.moveTo(-4.5 * dpr, 0); ctx.lineTo(4.5 * dpr, 0); ctx.moveTo(0, -4.5 * dpr); ctx.lineTo(0, 4.5 * dpr); strokeOn(pal, 0.8);
          ctx.fillStyle = pal.heli; ctx.beginPath(); ctx.arc(0, 0, 2.1 * dpr, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        } else {
          // Airliner: a small arrowhead pointing where it's going
          ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(y2 - y, x2 - x));
          ctx.fillStyle = pal.jet; ctx.beginPath();
          ctx.moveTo(3.6 * dpr, 0); ctx.lineTo(-2.6 * dpr, 2.3 * dpr); ctx.lineTo(-1.4 * dpr, 0); ctx.lineTo(-2.6 * dpr, -2.3 * dpr); ctx.closePath(); fillOn(pal, 0.8);
          ctx.restore();
        }
      });
    }

    if (layerOn.sats) drawSatellites(pal);
    ctx.restore();
  }

  // Small text on the globe with a halo, so it reads over imagery
  function label(text, x, y, pal) {
    ctx.save();
    ctx.font = `600 ${11 * dpr}px Archivo, system-ui, sans-serif`;
    ctx.lineJoin = 'round'; ctx.lineWidth = 3 * dpr; ctx.strokeStyle = pal.halo; ctx.strokeText(text, x, y);
    ctx.fillStyle = pal.label; ctx.fillText(text, x, y);
    ctx.restore();
  }

  // Ship icon for the vehicle badges (Lucide "ship", 24 x 24)
  const SHIP = new Path2D('M12 10.189V14M12 2v3M19 13V7a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v6M19.38 20A11.6 11.6 0 0 0 21 14l-8.188-3.639a2 2 0 0 0-1.624 0L3 14a11.6 11.6 0 0 0 2.81 7.76M2 21c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1s1.2 1 2.5 1c2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1');

  // The globe's top edge sits a small gap (CSS px) below the hint text. While vehicle cards are open they sit in a panel
  // on the right, and the globe slides left to stay centred in the space beside it.
  // `compareT` eases between the two states (0 = no cards, 1 = cards open). Measured on resize and when cards change.
  const hint = $('[data-globe-hint]');
  const compare = $('[data-compare]');
  const compareScroll = $('[data-compare-scroll]');
  const compareRow = $('[data-compare-row]');
  const HINT_GAP = 32;
  let restTop = 0;
  let panelWidth = 0; // the compare panel's width (CSS px)
  let compareT = 0;
  let lastTick = 0;
  const measureInsets = () => {
    restTop = hint ? hint.offsetTop + hint.offsetHeight + HINT_GAP : 0;
    // Keep the last width while the panel is hidden, so the globe eases back from where it was
    if (!compare.hidden) panelWidth = compare.offsetWidth;
  };
  measureInsets();

  function layout() {
    const fit = AIROV.fitCanvas(canvas);
    dpr = fit.dpr;
    const w = fit.w - panelWidth * dpr * compareT; // room left beside the compare panel
    const top = Math.min(restTop * dpr, fit.h * 0.3);
    const base = Math.min(w * 0.44, fit.h * 0.44, (fit.h - top) * 0.47);
    projection.translate([w / 2, top + base]).scale(base * zoom).rotate(rotation);
    return fit;
  }

  function isVisible(s) {
    return d3.geoDistance([s.lon, s.lat], [-rotation[0], -rotation[1]]) < Math.PI / 2 - 0.02;
  }

  function draw(now = performance.now()) {
    const { w, h } = layout();
    const [cx, cy] = projection.translate();
    const r = projection.scale();
    ctx.clearRect(0, 0, w, h);

    // Let the backdrop drift a little as the globe turns, for depth
    const skyX = `${(rotation[0] * 0.6).toFixed(1)}px`, skyY = `${(-rotation[1] * 0.6).toFixed(1)}px`;
    if (backdrop.style.getPropertyValue('--sky-x') !== skyX) backdrop.style.setProperty('--sky-x', skyX);
    if (backdrop.style.getPropertyValue('--sky-y') !== skyY) backdrop.style.setProperty('--sky-y', skyY);

    // Photo globe when its images are ready and Satellite imagery is on; otherwise (or without WebGL) the vector globe
    if (!layerOn.imagery && photoGlobe) glCanvas.style.opacity = '0';
    const photo = Boolean(layerOn.imagery && photoGlobe?.render({ mode: AIROV.colorMode.get(), cx, cy, r, rotation }));
    if (photo !== photoShown) { photoShown = photo; syncLegends(); }
    const pal = palette();
    if (!photo) {
      // Atmosphere
      const glow = ctx.createRadialGradient(cx, cy, r * 0.9, cx, cy, r * 1.3);
      glow.addColorStop(0, pal.glow[0]);
      glow.addColorStop(1, pal.glow[1]);
      ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);

      // Ocean, lit from the upper left
      const ocean = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.05, cx, cy, r);
      ocean.addColorStop(0, pal.ocean[0]);
      ocean.addColorStop(0.5, pal.ocean[1]);
      ocean.addColorStop(1, pal.ocean[2]);
      ctx.beginPath(); path(sphere); ctx.fillStyle = ocean; ctx.fill();

      ctx.beginPath(); path(graticule);
      ctx.strokeStyle = pal.graticule; ctx.lineWidth = 1 * dpr; ctx.stroke();

      // Land as flat silhouettes (dark at night, white by day) so the oceans carry the light
      ctx.beginPath(); path(land);
      ctx.fillStyle = pal.land; ctx.fill();
      ctx.strokeStyle = pal.coast; ctx.lineWidth = 0.8 * dpr; ctx.stroke();

      // Rim light
      ctx.beginPath(); path(sphere);
      ctx.strokeStyle = pal.rim; ctx.lineWidth = 1.2 * dpr; ctx.stroke();
    }

    drawLayers(pal, now);

    // Vehicles: a round badge with a ship icon and a live dot. Hovered and selected draw on top;
    // a selected badge grows a little more while its card (or row) is hovered.
    const pulse = reduced ? 0 : ((now / 2400) % 1);
    // Vehicles that don't match the stream filters (or search) dim and draw underneath, without the live pulse.
    const rank = (s) => (isSelected(s.id) ? 2 : 0) + (s.id === hoverId ? 1 : 0);
    const shown = new Set(STREAMS.filter((s) => matches(s)).map((s) => s.id));
    const order = (s) => (shown.has(s.id) || isSelected(s.id) ? 10 : 0) + rank(s);
    STREAMS.filter(isVisible).sort((a, b) => order(a) - order(b)).forEach((s) => {
      const [x, y] = projection([s.lon, s.lat]);
      const selected = isSelected(s.id);
      const dim = !shown.has(s.id) && !selected;
      const R = (rank(s) === 3 ? 17 : rank(s) ? 15 : 13) * dpr;
      ctx.save();
      ctx.globalAlpha = dim ? 0.3 : 1;
      if (pulse && !dim) {
        ctx.beginPath(); ctx.arc(x, y, R + pulse * 14 * dpr, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${pal.pulse},${0.55 * (1 - pulse)})`; ctx.lineWidth = 1.5 * dpr; ctx.stroke();
      }
      if (selected) {
        ctx.beginPath(); ctx.arc(x, y, R + 4.5 * dpr, 0, Math.PI * 2);
        ctx.strokeStyle = pal.selected; ctx.lineWidth = 2 * dpr; ctx.stroke();
      }
      ctx.save();
      ctx.shadowColor = pal.badgeShadow; ctx.shadowBlur = 10 * dpr; ctx.shadowOffsetY = 2 * dpr;
      ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2);
      ctx.fillStyle = selected ? pal.badgeSelected : pal.badge; ctx.fill();
      ctx.restore();
      ctx.lineWidth = 1.5 * dpr; ctx.strokeStyle = selected ? pal.selected : pal.badgeRing; ctx.stroke();
      const k = (R * 1.08) / 24;
      ctx.save(); ctx.translate(x - 12 * k, y - 12.5 * k); ctx.scale(k, k);
      ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.strokeStyle = selected ? pal.iconSelected : pal.icon; ctx.stroke(SHIP);
      ctx.restore();
      ctx.beginPath(); ctx.arc(x + R * 0.74, y - R * 0.74, 3.5 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = pal.live; ctx.fill();
      ctx.lineWidth = 1.5 * dpr; ctx.strokeStyle = pal.markerEdge; ctx.stroke();
      ctx.restore();
      if (layerOn.labels && !dim) label(s.name, x + R + 6 * dpr, y + 4 * dpr, pal);
    });

    positionTooltip();
  }

  function loop(now) {
    // Ease the globe left beside the panel (or back) when the first card opens or the last one closes
    const want = selected.length ? 1 : 0;
    const easing = compareT !== want;
    const dt = Math.min(64, now - (lastTick || now));
    if (easing) {
      compareT = reduced ? want : compareT + (want - compareT) * (1 - Math.exp(-dt / 110));
      if (Math.abs(want - compareT) < 0.002) compareT = want;
    }
    // AIS vessels drift along their lanes
    if (layerOn.ais && !reduced) MAP.vessels.forEach((v) => { v.t += v.speed * dt; });
    if (layerOn.flights && !reduced) MAP.flights.forEach((f) => { f.t += f.speed * dt; });
    lastTick = now;
    if (flight) {
      const t = Math.min(1, (now - flight.start) / flight.duration);
      rotation = flight.interp(d3.easeCubicInOut(t));
      if (flight.zoom) zoom = flight.zoom(d3.easeCubicInOut(t));
      if (t >= 1) flight = null;
    } else if (autoRotate) {
      rotation[0] += 0.0024 * dt; // 2.4° a second, on any screen
    }
    // Full rate while moving, ~30 fps when only the live pulses animate
    if (changed || flight || autoRotate || easing || now - lastFrame > 32) { changed = false; draw(now); lastFrame = now; }
    requestAnimationFrame(loop);
  }

  // Turns the globe to `target` (a rotation), the short way round however far it has turned by itself
  function turnTo(target, { zoomTo, duration = 900 } = {}) {
    const from = [...rotation];
    const to = [from[0] + ((((target[0] - from[0] + 180) % 360) + 360) % 360) - 180, target[1], 0];
    if (reduced) { rotation = to; if (zoomTo) zoom = zoomTo; changed = true; return; }
    flight = { start: performance.now(), duration, interp: d3.interpolate(from, to), zoom: zoomTo ? d3.interpolate(zoom, zoomTo) : null };
  }
  function flyTo(place, { zoomTo } = {}) {
    autoRotate = false;
    turnTo([-place.lon, -clamp(place.lat, -50, 50), 0], { zoomTo, duration: zoomTo ? 1400 : 900 });
  }

  function streamAt(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const px = (clientX - rect.left) * dpr, py = (clientY - rect.top) * dpr;
    let best = null; let bestD = 18 * dpr;
    STREAMS.forEach((s) => {
      if (!isVisible(s)) return;
      const [x, y] = projection([s.lon, s.lat]);
      const d = Math.hypot(x - px, y - py);
      if (d < bestD) { best = s; bestD = d; }
    });
    return best;
  }

  function positionTooltip() {
    const s = STREAMS.find((x) => x.id === hoverId) || MOSAICS.find((m) => m.id === hoverMosaic)
      || (layerOn.warnings && MAP.warnings.find((w) => w.id === hoverWarning));
    if (!s || !isVisible(s)) { tooltip.hidden = true; return; }
    const [x, y] = projection([s.lon, s.lat]);
    tooltip.hidden = false;
    // A navigational warning shows its notice number and text, wrapped; everything else is one line
    const wide = Boolean(s.text);
    tooltip.classList.toggle('whitespace-nowrap', !wide);
    tooltip.classList.toggle('w-64', wide);
    // Written only when it is about something else: this runs on every frame
    if (tooltip.dataset.about !== s.id) {
      tooltip.dataset.about = s.id;
      if (wide) tooltip.innerHTML = `<span class="block font-mono text-[11px] text-warn">${s.id}</span><span class="mt-0.5 block leading-snug font-normal">${s.text}</span>`;
      else tooltip.textContent = s.lines ? `${s.name} · seabed mosaic` : s.name;
    }
    tooltip.style.left = `${x / dpr}px`;
    tooltip.style.top = `${y / dpr - 22}px`;
  }

  d3.select(canvas).call(
    d3.drag()
      .clickDistance(4) // a click with an unsteady hand is still a click
      .on('start', () => { autoRotate = false; flight = null; })
      .on('drag', (event) => {
        if (pinch) return; // two fingers zoom
        const k = 70 / (projection.scale() / dpr);
        rotation = [rotation[0] + event.dx * k, Math.max(-75, Math.min(75, rotation[1] - event.dy * k)), 0];
        changed = true;
      }),
  );

  // Two fingers on a touch screen: pinch to zoom
  const touches = new Map();
  let pinch = null; // { span, zoom } when the second finger came down
  const span = () => { const [a, b] = [...touches.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2) pinch = { span: Math.max(1, span()), zoom };
  });
  window.addEventListener('pointermove', (e) => {
    if (!touches.has(e.pointerId)) return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && touches.size === 2) setZoom(pinch.zoom * (span() / pinch.span));
  });
  ['pointerup', 'pointercancel'].forEach((type) => window.addEventListener(type, (e) => {
    if (touches.delete(e.pointerId) && touches.size < 2) pinch = null;
  }));

  // A mosaic under the pointer: inside its footprint, or near its marker when it is too small to see
  function mosaicAt(clientX, clientY) {
    if (!layerOn.mosaics) return null;
    const rect = canvas.getBoundingClientRect();
    const px = (clientX - rect.left) * dpr, py = (clientY - rect.top) * dpr;
    const lonlat = projection.invert([px, py]);
    return MOSAICS.find((m) => {
      if (d3.geoDistance([m.lon, m.lat], [-rotation[0], -rotation[1]]) > Math.PI / 2 - 0.01) return false;
      if (lonlat && d3.geoContains(m.footprint, lonlat)) return true;
      const [x, y] = projection([m.lon, m.lat]);
      return Math.hypot(x - px, y - py) < 12 * dpr;
    }) || null;
  }

  // A navigational warning under the pointer (they only explain themselves, on hover)
  function warningAt(clientX, clientY) {
    if (!layerOn.warnings) return null;
    const rect = canvas.getBoundingClientRect();
    const px = (clientX - rect.left) * dpr, py = (clientY - rect.top) * dpr;
    return MAP.warnings.find((w) => {
      if (d3.geoDistance([w.lon, w.lat], [-rotation[0], -rotation[1]]) > Math.PI / 2 - 0.01) return false;
      const [x, y] = projection([w.lon, w.lat]);
      return Math.hypot(x - px, y - py) < 10 * dpr;
    }) || null;
  }

  canvas.addEventListener('click', (e) => {
    const s = streamAt(e.clientX, e.clientY);
    if (s) { select(s.id, { fly: false }); return; }
    const m = mosaicAt(e.clientX, e.clientY);
    if (m) openMosaic(m.id);
  });
  canvas.addEventListener('pointermove', (e) => {
    const s = streamAt(e.clientX, e.clientY);
    const id = s?.id ?? null;
    if (id !== hoverId) { hoverId = id; highlightList(); }
    hoverMosaic = s ? null : (mosaicAt(e.clientX, e.clientY)?.id ?? null);
    hoverWarning = s || hoverMosaic ? null : (warningAt(e.clientX, e.clientY)?.id ?? null);
    canvas.style.cursor = s || hoverMosaic ? 'pointer' : hoverWarning ? 'help' : '';
  });
  canvas.addEventListener('pointerleave', () => { hoverId = null; hoverMosaic = null; hoverWarning = null; highlightList(); });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    // By how far it scrolled, so a trackpad zooms as evenly as a mouse wheel; a pinch on a trackpad comes with ctrlKey
    const dy = e.deltaY * (e.deltaMode === 1 ? 33 : 1);
    if (dy) setZoom(zoom * Math.exp(-(e.ctrlKey ? clamp(dy, -20, 20) * 0.01 : clamp(dy, -120, 120) * 0.0012)));
  }, { passive: false });

  const MAX_ZOOM = 5; // past this the globe imagery turns soft
  function setZoom(value) { flight = null; zoom = clamp(value, 0.7, MAX_ZOOM); changed = true; }
  $$('[data-zoom]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.zoom === 'in') setZoom(zoom * 1.25);
    if (b.dataset.zoom === 'out') setZoom(zoom / 1.25);
    if (b.dataset.zoom === 'reset') turnTo(HOME, { zoomTo: 1 });
  }));

  const resized = new ResizeObserver(() => { measureInsets(); draw(); });
  resized.observe(canvas);
  resized.observe(compare);
  AIROV.colorMode.subscribe(() => draw());
  requestAnimationFrame(loop);

  /* ════════════════════════════════════════════════════════════════════════
     Stream list + selection
     ════════════════════════════════════════════════════════════════════════ */
  const list = $('[data-stream-list]');
  const search = searchBox;
  const empty = $('[data-empty]');
  const results = $('[data-results]');

  const WARN_ICON = '<svg class="size-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/></svg>';
  function renderList() {
    const shown = STREAMS.filter((s) => matches(s));
    list.innerHTML = shown.map((s) => `
      <li>
        <div class="flex items-center gap-3 rounded-xl border border-transparent px-2.5 py-2 transition-colors hover:bg-ice/[0.04] data-[active]:bg-ice/[0.04] data-[selected]:border-electric/50 data-[selected]:bg-signature/25 light:data-[selected]:border-sea/50 light:data-[selected]:bg-sea/[0.07]" data-row="${s.id}">
          <button type="button" class="min-w-0 flex-1 cursor-pointer rounded-md text-left outline-offset-2 focus-visible:outline-2 focus-visible:outline-electric" data-select="${s.id}">
            <span class="flex items-center gap-2">
              <span class="live-dot text-aqua" aria-hidden="true"></span>
              <span class="truncate text-sm font-semibold">${s.name}</span>
              ${s.site.status === 'ok' ? '' : `<span class="flex shrink-0 items-center gap-1 text-xs font-medium ${SITE_STATUS[s.site.status].text}" data-note="${LIMITS_NOTE}">${WARN_ICON}${SITE_STATUS[s.site.status].label}</span>`}
            </span>
            <span class="mt-0.5 flex gap-2 pl-4 text-[13px] text-ice/55"><span class="truncate">${s.region}</span><span class="shrink-0 font-mono text-ice/45">${AIROV.fmtNumber(s.depth)} m</span></span>
            <span class="mt-0.5 block truncate pl-4 font-mono text-[11px] text-ice/35">${s.id.slice(0, 12)}</span>
          </button>
          <button type="button" class="btn btn-secondary btn-sm" data-watch="${s.id}" aria-label="Watch ${s.name}"><svg class="size-3 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 8 5.5Z"/></svg>Watch</button>
        </div>
      </li>`).join('');
    const typed = search.value.trim(), anyFilter = Object.values(filterOn).some((on) => on.size);
    empty.hidden = shown.length > 0;
    empty.textContent = typed && anyFilter ? `No live streams match “${typed}” with these filters.`
      : anyFilter ? 'No live streams match these filters.' : `No live streams match “${typed}”.`;
    results.textContent = filtering() ? `${shown.length} of ${STREAMS.length} live` : `${STREAMS.length} live`;
    highlightList();
    renderFilters();
  }

  /* ── Stream filters (menus) ───────────────────────────────────────────── */
  const filtersBar = $('[data-filters]');
  const filtersClear = $('[data-filters-clear]');
  const sidebar = filtersBar.closest('aside');
  const CHECK = '<svg class="size-3 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
  const filterMenus = {};
  $$('[data-filter]', filtersBar).forEach((root) => {
    const key = root.dataset.filter;
    const panel = $('[data-menu-panel]', root);
    // Keep the open menu inside the sidebar (the last chip's menu would run off its right edge)
    const fit = () => {
      panel.style.left = '';
      const over = panel.getBoundingClientRect().right - (sidebar.getBoundingClientRect().right - 8);
      if (over > 0) panel.style.left = `${-over}px`;
    };
    filterMenus[key] = { root, panel, menu: AIROV.initMenu(root, { onOpen: fit }) };
    // Ticking an option keeps the menu open, so several can be ticked in a row
    panel.addEventListener('click', (e) => {
      const item = e.target.closest('[data-option]');
      if (!item) return;
      const on = filterOn[key];
      on.has(item.dataset.option) ? on.delete(item.dataset.option) : on.add(item.dataset.option);
      renderList();
      $(`[data-option="${CSS.escape(item.dataset.option)}"]`, panel)?.focus();
    });
  });

  function renderFilters() {
    Object.entries(FILTERS).forEach(([key, f]) => {
      const { root, panel } = filterMenus[key];
      const on = filterOn[key];
      const chip = $('[data-menu-trigger]', root);
      const name = panel.getAttribute('aria-label');
      const only = f.options.find((o) => on.has(o.id));
      $('[data-filter-label]', chip).textContent = on.size === 1 ? only.label : name;
      const countBadge = $('[data-filter-count]', chip);   // two or more ticked: the menu's name and a count badge
      countBadge.hidden = on.size < 2;
      countBadge.textContent = on.size;
      chip.toggleAttribute('data-active', on.size > 0);
      // The name starts with the words on the chip ("Depth 2"), so voice control finds it by what it says
      chip.setAttribute('aria-label', on.size ? `${name}${on.size > 1 ? ` ${on.size}` : ''}: ${f.options.filter((o) => on.has(o.id)).map((o) => o.label).join(', ')}` : name);
      // How many streams each option would leave, given the search and the other filters
      const base = STREAMS.filter((s) => matches(s, key));
      panel.innerHTML = f.options.map((o) => {
        const count = base.filter((s) => f.test(s, new Set([o.id]))).length;
        const checked = on.has(o.id);
        return `<button type="button" role="menuitemcheckbox" aria-checked="${checked}" class="menu-item group ${count || checked ? '' : 'opacity-50'}" data-option="${o.id}">
          <span class="grid size-4 shrink-0 place-items-center rounded border border-ice/30 transition-colors group-aria-checked:border-sea group-aria-checked:bg-sea light:border-ice/40" aria-hidden="true">${checked ? CHECK : ''}</span>
          <span class="min-w-0 flex-1 truncate">${o.label}${o.hint ? ` <span class="text-ice/45">${o.hint}</span>` : ''}</span>
          <span class="shrink-0 font-mono text-xs text-ice/45">${count}</span>
        </button>`;
      }).join('');
    });
    filtersClear.hidden = !Object.values(filterOn).some((on) => on.size);
  }
  filtersClear.addEventListener('click', () => {
    Object.values(filterOn).forEach((on) => on.clear());
    renderList();
    search.focus();
  });

  function highlightList() {
    $$('[data-row]').forEach((row) => {
      row.toggleAttribute('data-selected', isSelected(row.dataset.row));
      row.toggleAttribute('data-active', row.dataset.row === hoverId);
    });
    $$('[data-card]', compareRow).forEach((c) => c.toggleAttribute('data-active', c.dataset.card === hoverId));
  }

  /* ── Compare cards: one per selected vehicle, side by side at the top centre of the globe ── */
  const clearAll = $('[data-compare-clear]');
  const compareStatus = $('[data-compare-status]');
  const cardTemplate = $('[data-card-template]');
  const globeSection = $('[data-globe-section]');
  const cardFor = (id) => $$('[data-card]', compareRow).find((c) => c.dataset.card === id);

  /* ── On site: wind, waves and current at a vehicle, against launch and recovery limits ──
     Typical limits for a work-class ROV launched over the side (prototype; in production they come from each vessel's
     operating manual). Near limit: 80% of any limit or more. */
  const LIMITS = { waves: 2.5, wind: 30, current: 2 };
  const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const compass = (deg) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
  function siteConditions(s) {
    const w = MAP.wind(s.lon, s.lat);
    const wind = Math.hypot(w.u, w.v) * KN;
    const from = (Math.atan2(-w.u, -w.v) / D2R + 360) % 360; // wind is named for where it blows from
    const waves = MAP.waves(s.lon, s.lat);
    const cur = MAP.current(s.lon, s.lat);
    const ratios = { waves: waves / LIMITS.waves, wind: wind / LIMITS.wind, current: cur.speed / LIMITS.current };
    const worst = Object.keys(ratios).reduce((a, b) => (ratios[b] > ratios[a] ? b : a));
    const status = ratios[worst] > 1 ? 'over' : ratios[worst] >= 0.8 ? 'near' : 'ok';
    return { wind, from, waves, current: cur.speed, toward: cur.toward, worst, status };
  }
  const SITE_STATUS = {
    ok: { label: 'Within limits', pill: 'pill-live', text: '' },
    near: { label: 'Near limit', pill: 'pill-warn', text: 'text-warn' },
    over: { label: 'Over limit', pill: 'pill-alert', text: 'text-alert' },
  };
  const LIMITS_NOTE = `Launch and recovery limits: waves ${LIMITS.waves} m, wind ${LIMITS.wind} kn, current ${LIMITS.current} kn`;
  STREAMS.forEach((s) => { s.site = siteConditions(s); });

  function makeCard(s) {
    const c = cardTemplate.content.firstElementChild.cloneNode(true);
    c.dataset.card = s.id;
    c.setAttribute('aria-label', s.name);
    const set = (k, v) => { $(`[data-c="${k}"]`, c).textContent = v; };
    set('name', s.name); set('region', `${s.field}, ${s.region}`);
    set('depth', `${AIROV.fmtNumber(s.depth)} m`); set('pilot', s.pilot);
    set('uptime', since(s.started));
    // Long names and regions are cut short to keep the cards one width; the full text shows on hover (data-note-cut)
    Object.assign($('[data-c="name"]', c).dataset, { note: s.name, noteCut: '' });
    Object.assign($('[data-c="region"]', c).dataset, { note: `${s.field}, ${s.region}`, noteCut: '' });
    $('[data-c-close]', c).setAttribute('aria-label', `Close ${s.name}`);
    const site = s.site, st = SITE_STATUS[site.status];
    const note = (k, text) => { const el = $(`[data-c="${k}"]`, c); el.dataset.note = text; el.setAttribute('aria-description', text); };
    set('wind', `${Math.round(site.wind)} kn ${compass(site.from)}`);
    set('waves', `${site.waves.toFixed(1)} m`);
    set('current', `${site.current.toFixed(1)} kn`);
    const pill = $('[data-c="site-status"]', c);
    pill.textContent = st.label; pill.classList.add(st.pill); note('site-status', LIMITS_NOTE);
    // The value that sets the status takes its colour (the others stay neutral)
    if (st.text) $(`[data-c="${site.worst}"]`, c).classList.add(st.text);
    note('wind', `From the ${compass(site.from)} at ${Math.round(site.wind)} knots`);
    note('waves', 'Significant wave height');
    note('current', `Setting ${compass(site.toward)}`);
    return c;
  }

  function syncCompare() {
    compare.hidden = selected.length === 0;
    clearAll.hidden = selected.length < 2;
    compareStatus.textContent = !selected.length ? ''
      : selected.length === 1 ? '1 vehicle selected'
      : selected.length >= MAX_COMPARE ? `${MAX_COMPARE} vehicles selected (max)`
      : `${selected.length} vehicles selected`;
    globeSection.toggleAttribute('data-comparing', selected.length > 0);
    measureInsets();
  }

  // Bring a card into view in the panel (it scrolls when the cards don't all fit). One taller than the panel shows from its top.
  function revealCard(c) {
    const r = c.getBoundingClientRect(); const box = compareScroll.getBoundingClientRect();
    const pad = parseFloat(getComputedStyle(compareScroll).paddingBottom) || 0;
    const dy = r.top < box.top ? r.top - box.top - 8 : r.bottom > box.bottom - pad ? Math.min(r.bottom - box.bottom + pad, r.top - box.top - 8) : 0;
    if (dy) compareScroll.scrollBy({ top: dy, behavior: reduced ? 'auto' : 'smooth' });
  }

  // Selecting a vehicle adds its card; selecting one that is already open just points it out again.
  // With MAX_COMPARE cards open, nothing is added (and nothing closes): a message asks to close one first.
  function select(id, { fly = true } = {}) {
    const s = STREAMS.find((x) => x.id === id);
    if (!s) return;
    let c = cardFor(id);
    if (!c && selected.length >= MAX_COMPARE) {
      AIROV.toast(`You can select up to ${MAX_COMPARE} vehicles. Close one to add ${s.name}.`);
      return;
    }
    if (fly) flyTo(s); else autoRotate = false;
    if (c) {
      c.removeAttribute('data-flash'); void c.offsetWidth; c.setAttribute('data-flash', '');
      clearTimeout(c.flashTimer); c.flashTimer = setTimeout(() => c.removeAttribute('data-flash'), 900);
    } else {
      c = makeCard(s);
      compareRow.append(c);
      selected.push(id);
      syncCompare();
    }
    revealCard(c);
    highlightList();
    $(`[data-row="${id}"]`)?.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
  }

  function deselect(id) {
    const c = cardFor(id);
    if (!c) return;
    selected = selected.filter((x) => x !== id);
    c.remove();
    if (hoverId === id) hoverId = null;
    syncCompare();
    highlightList();
  }

  compareRow.addEventListener('click', (e) => {
    const c = e.target.closest('[data-card]');
    if (e.target.closest('[data-c-close]') && c) {
      // Keep keyboard focus nearby: the next card's close button, else the previous one, else the vehicle's row in the list
      const neighbour = [c.nextElementSibling, c.previousElementSibling].find((el) => el?.matches('[data-card]'));
      const id = c.dataset.card;
      deselect(id);
      (neighbour ? $('[data-c-close]', neighbour) : $(`[data-select="${id}"]`))?.focus();
    }
    if (e.target.closest('[data-c-watch]') && c) openWatch(c.dataset.card);
  });
  clearAll.addEventListener('click', () => {
    [...selected].forEach(deselect);
    search.focus();
  });
  compareRow.addEventListener('pointerover', (e) => {
    const id = e.target.closest('[data-card]')?.dataset.card ?? null;
    if (id !== hoverId) { hoverId = id; highlightList(); }
  });
  compareRow.addEventListener('pointerleave', () => { hoverId = null; highlightList(); });
  // "Live for" keeps counting on open cards
  setInterval(() => {
    $$('[data-card]', compareRow).forEach((c) => {
      const s = STREAMS.find((x) => x.id === c.dataset.card);
      if (s) $('[data-c="uptime"]', c).textContent = since(s.started);
    });
  }, 30000);

  list.addEventListener('click', (e) => {
    const sel = e.target.closest('[data-select]');
    const watch = e.target.closest('[data-watch]');
    if (sel) select(sel.dataset.select);
    if (watch) openWatch(watch.dataset.watch);
  });
  list.addEventListener('pointerover', (e) => {
    const row = e.target.closest('[data-row]');
    const id = row?.dataset.row ?? null;
    if (id !== hoverId) { hoverId = id; highlightList(); }
  });
  list.addEventListener('pointerleave', () => { hoverId = null; highlightList(); });
  search.addEventListener('input', renderList);
  renderList();

  /* ════════════════════════════════════════════════════════════════════════
     Watch dialog
     ════════════════════════════════════════════════════════════════════════ */
  const watchDialog = $('[data-watch-dialog]');
  const watchCanvas = $('[data-watch-feed]');
  let watchFeed = null; let watching = null; let watchTimer = 0;

  function openWatch(id) {
    const s = STREAMS.find((x) => x.id === id);
    if (!s) return;
    watching = s;
    const set = (k, v) => { $(`[data-w="${k}"]`).textContent = v; };
    set('name', s.name); set('region', `${s.field}, ${s.region}`);
    set('pilot', s.pilot); set('field', s.field); set('id', s.id);
    set('coords', AIROV.fmtCoord(s.lat, s.lon));
    AIROV.openDialog(watchDialog);
    watchFeed = AIROV.createFeed(watchCanvas, { seed: s.id, scene: s.scene }).start();
    updateWatch();
    watchTimer = setInterval(updateWatch, 1000);
  }

  function updateWatch() {
    const s = watching; if (!s) return;
    const t = Date.now() / 1000;
    const set = (k, v) => { $(`[data-w="${k}"]`).textContent = v; };
    set('clock', AIROV.fmtClock());
    set('uptime', AIROV.fmtDuration(Date.now() - s.started));
    set('bitrate', `${(s.bitrate + Math.sin(t) * 0.2).toFixed(1)} Mbps`);
    set('depth', `${AIROV.fmtNumber((s.depth + Math.sin(t / 6) * 1.5).toFixed(1))} m`);
    set('heading', `${Math.round(s.heading + Math.sin(t / 9) * 3)}°`);
    set('pitch', `${(-1.5 + Math.sin(t / 4) * 0.7).toFixed(1)}°`);
  }

  $('[data-watch-close]').addEventListener('click', () => watchDialog.close());
  watchDialog.addEventListener('click', (e) => { if (e.target === watchDialog) watchDialog.close(); });
  watchDialog.addEventListener('close', () => { watchFeed?.stop(); clearInterval(watchTimer); watching = null; });
  $('[data-w-copy]').addEventListener('click', (e) => AIROV.copy(watching?.id || '', e.currentTarget));

  /* ════════════════════════════════════════════════════════════════════════
     Map layers panel
     ════════════════════════════════════════════════════════════════════════ */
  const layersPanel = $('[data-layers-panel]');
  const layersToggle = $('[data-layers-toggle]');
  const layersBody = $('[data-layers-body]');
  const LOCATE_ICON = '<svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>';

  function mosaicList() {
    return `<div data-mosaic-list class="mb-2 ml-[1.375rem] border-l border-ice/10 pl-2 light:border-ice/15" ${layerOn.mosaics ? '' : 'hidden'}>
      ${MOSAICS.map((m) => `
        <div class="flex items-center gap-1.5 rounded-lg py-1.5 pr-1 pl-2 transition-colors hover:bg-ice/[0.04]" data-mosaic-row="${m.id}">
          <span class="min-w-0 flex-1 leading-tight">
            <span class="block truncate text-[13px] font-medium" data-note="${m.name}" data-note-cut>${m.name}</span>
            <span class="mt-0.5 block truncate font-mono text-[11px] text-ice/50">${m.lines} lines · ${m.res} m/px</span>
          </span>
          <button type="button" class="btn btn-ghost btn-sm btn-icon" data-mosaic-locate="${m.id}" aria-label="Locate ${m.name} on the globe" data-tip="Locate">${LOCATE_ICON}</button>
          <button type="button" class="btn btn-secondary btn-sm px-2.5" data-mosaic-view="${m.id}" aria-label="View ${m.name}">View</button>
        </div>`).join('')}
      <label class="flex items-center gap-3 py-2 pr-1 pl-2 text-xs text-ice/60">
        <span class="shrink-0">Opacity</span>
        <input type="range" class="range" min="10" max="100" step="5" value="${Math.round(mosaicOpacity * 100)}" style="--value:${((mosaicOpacity * 100 - 10) / 90) * 100}%" data-mosaic-opacity aria-label="Mosaic opacity" />
        <span class="w-9 shrink-0 text-right font-mono text-ice/70" data-mosaic-opacity-value>${Math.round(mosaicOpacity * 100)}%</span>
      </label>
    </div>`;
  }

  // A key under a layer's row while it's on (colours from the globe palette for the current mode)
  function legend(id) {
    const g = LEGENDS[id], pal = palette();
    const colors = { wind: pal.wind, waves: pal.wave, rain: pal.rain }[id];
    const solid = (c) => c.replace(/[\d.]+\)$/, (a) => `${Math.min(1, Number(a.slice(0, -1)) * (id === 'wind' ? 1 : 2.6))})`);
    // Over the photo the inks are bright, so the key shows them on sea colour (`key`), each band laid over the ones under it as on the globe
    const flat = (c) => `linear-gradient(${c}, ${c})`;
    const swatch = (i) => (pal.key ? `${colors.slice(0, i + 1).reverse().map(flat).join(', ')}, ${pal.key}` : solid(colors[i]));
    const ramp = `linear-gradient(90deg, ${colors.map(solid).join(', ')})`;
    const body = g.ramp
      ? `<span class="block rounded-full ${pal.key ? 'p-1' : ''}" ${pal.key ? `style="background:${pal.key}"` : ''}><span class="block h-1.5 rounded-full" style="background:${ramp}"></span></span>
         <span class="mt-1 flex justify-between font-mono text-[11px] text-ice/55">${g.stops.map((t) => `<span>${t}</span>`).join('')}</span>`
      : `<span class="flex flex-col gap-1">${g.swatches.map(([t, i]) => `<span class="flex items-center gap-2 text-[11px] text-ice/60"><span class="size-2.5 shrink-0 rounded-sm" style="background:${swatch(i)}"></span>${t}</span>`).join('')}</span>`;
    return `<div data-legend="${id}" class="mb-2 ml-[1.375rem] border-l border-ice/10 py-1 pr-2 pl-3 light:border-ice/15" ${layerOn[id] ? '' : 'hidden'} aria-label="${g.title} key">${body}</div>`;
  }

  function renderLayers() {
    layersBody.innerHTML = LAYER_GROUPS.map((g, gi) => `
      <section class="pt-3" aria-labelledby="layer-group-${gi}">
        <h3 id="layer-group-${gi}" class="group-label px-2 pb-1">${g.title}</h3>
        <ul class="flex flex-col">
          ${g.layers.map((l) => `
          <li>
            <div class="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-ice/[0.04]" data-layer-row="${l.id}">
              <button type="button" role="switch" aria-checked="${layerOn[l.id]}" class="switch" data-layer="${l.id}" aria-labelledby="layer-${l.id}" ${l.hint ? `aria-describedby="layer-${l.id}-hint"` : ''}></button>
              <span class="min-w-0 flex-1 leading-tight">
                <span id="layer-${l.id}" class="block truncate text-sm font-medium">${l.label}</span>
                ${l.hint ? `<span id="layer-${l.id}-hint" class="mt-0.5 block truncate text-xs text-ice/50">${l.hint}</span>` : ''}
              </span>
              ${l.count != null ? `<span class="shrink-0 font-mono text-xs text-ice/55">${AIROV.fmtNumber(l.count)}</span>` : ''}
            </div>
            ${l.id === 'mosaics' ? mosaicList() : ''}
            ${LEGENDS[l.id] ? legend(l.id) : ''}
          </li>`).join('')}
        </ul>
      </section>`).join('');
    syncLayerCount();
  }

  function syncLayerCount() {
    const n = Object.values(layerOn).filter(Boolean).length;
    $('[data-layers-count]').textContent = n;
    $('[data-layers-on]').textContent = `${n} on`;
    layersToggle.setAttribute('aria-label', `Map layers, ${n} on`);
  }

  function setLayer(id, on) {
    layerOn[id] = on;
    $(`[data-layer="${id}"]`, layersBody)?.setAttribute('aria-checked', String(on));
    if (id === 'mosaics') $('[data-mosaic-list]', layersBody).hidden = !on;
    const key = $(`[data-legend="${id}"]`, layersBody);
    if (key) key.hidden = !on;
    saveLayers(); syncLayerCount(); draw();
  }
  $('[data-layers-reset]').addEventListener('click', () => {
    Object.assign(layerOn, LAYER_DEFAULTS); mosaicOpacity = 0.7;
    saveLayers(); renderLayers(); draw();
    AIROV.toast('Map layers are back to the defaults.');
  });
  // Keys use the globe's colours, which change with the colour mode and with Satellite imagery
  function syncLegends() { $$('[data-legend]', layersBody).forEach((el) => { el.outerHTML = legend(el.dataset.legend); }); }
  AIROV.colorMode.subscribe(syncLegends);

  // Opened from the keyboard (Enter / Space: click detail 0), focus moves to the first switch
  function openLayers(open, { focus = false } = {}) {
    layersPanel.hidden = !open;
    layersToggle.setAttribute('aria-expanded', String(open));
    if (open && focus) $('[data-layer]', layersBody)?.focus();
  }
  layersToggle.addEventListener('click', (e) => openLayers(layersPanel.hidden, { focus: e.detail === 0 }));
  $('[data-layers-close]').addEventListener('click', () => { openLayers(false); layersToggle.focus(); });
  // Esc closes the panel from anywhere on the page, unless a dialog or a menu is open: then it closes that
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented || layersPanel.hidden || document.querySelector('dialog[open]')) return;
    const inside = layersPanel.contains(document.activeElement);
    openLayers(false);
    if (inside) layersToggle.focus();
  });

  layersBody.addEventListener('click', (e) => {
    const locate = e.target.closest('[data-mosaic-locate]');
    const view = e.target.closest('[data-mosaic-view]');
    if (locate) { locateMosaic(locate.dataset.mosaicLocate); return; }
    if (view) { openMosaic(view.dataset.mosaicView); return; }
    // The switch, or anywhere else on its row, turns a layer on or off
    const row = e.target.closest('[data-layer-row]');
    if (row) setLayer(row.dataset.layerRow, !layerOn[row.dataset.layerRow]);
  });
  layersBody.addEventListener('input', (e) => {
    if (!e.target.matches('[data-mosaic-opacity]')) return;
    const v = Number(e.target.value);
    mosaicOpacity = v / 100;
    e.target.style.setProperty('--value', `${((v - 10) / 90) * 100}%`);
    $('[data-mosaic-opacity-value]', layersBody).textContent = `${v}%`;
    saveLayers(); draw();
  });
  layersBody.addEventListener('pointerover', (e) => {
    const id = e.target.closest('[data-mosaic-row]')?.dataset.mosaicRow ?? null;
    if (id !== hoverMosaic) { hoverMosaic = id; draw(); }
  });
  layersBody.addEventListener('pointerleave', () => { hoverMosaic = null; });
  renderLayers();

  /* ── Seabed mosaics: locate on the globe, or open one ─────────────────── */
  function locateMosaic(id) {
    const m = MOSAICS.find((x) => x.id === id);
    if (!m) return;
    if (!layerOn.mosaics) setLayer('mosaics', true);
    if (mosaicDialog.open) mosaicDialog.close();
    flyTo(m, { zoomTo: 4.5 });
    focusMosaic = { id, until: performance.now() + 6000 };
    AIROV.toast(`${m.name}: ${m.lines} survey lines over ${AIROV.fmtNumber(m.area)} km²`);
  }

  const mosaicDialog = $('[data-mosaic-dialog]');
  const mosaicStrips = $$('[data-mosaic-strips] canvas');
  let mosaicShown = null;
  function openMosaic(id) {
    const m = MOSAICS.find((x) => x.id === id);
    if (!m) return;
    mosaicShown = m;
    const set = (k, v) => { $(`[data-m="${k}"]`).textContent = v; };
    set('name', m.name); set('region', `${m.field}, ${m.region}`);
    set('lines', AIROV.fmtNumber(m.lines)); set('lines-short', `${m.lines} lines · ${m.freq}`);
    set('res', `${m.res} m/px`); set('freq', m.freq); set('area', `${AIROV.fmtNumber(m.area)} km²`);
    set('targets', AIROV.fmtNumber(m.targets)); set('acquired', m.acquired); set('by', m.by);
    set('file', m.file); set('size', m.size);
    set('scale', `${Math.round(96 * m.res)} m`);
    set('coords', AIROV.fmtCoord(m.lat, m.lon));
    AIROV.openDialog(mosaicDialog);
    // Prototype: three side-scan swaths stand in for the mosaic; flagged targets get boxes (T1, T2 …)
    requestAnimationFrame(() => {
      const r = AIROV.rng(m.id);
      let n = 0;
      mosaicStrips.forEach((canvas, i) => {
        const pts = Array.from({ length: Math.ceil(Math.min(9, m.targets) / 3) }, () => {
          const side = r() < 0.5 ? 0.12 + r() * 0.3 : 0.58 + r() * 0.3; // either side of the nadir gap
          return [side, 0.1 + r() * 0.8, 0.02 + r() * 0.025];
        });
        const boxes = pts.slice(0, i === 1 ? 1 : 2).map(([x, y, s]) => ({ x: x - s * 1.6, y: y - s * 0.9, w: s * 4.6, h: s * 1.8, label: `T${++n}` }));
        AIROV.drawSonar(canvas, { seed: `${m.id}-${i}`, targets: pts, boxes });
      });
    });
  }
  $('[data-mosaic-close]').addEventListener('click', () => mosaicDialog.close());
  mosaicDialog.addEventListener('click', (e) => { if (e.target === mosaicDialog) mosaicDialog.close(); });
  $('[data-mosaic-locate]').addEventListener('click', () => mosaicShown && locateMosaic(mosaicShown.id));

  /* ════════════════════════════════════════════════════════════════════════
     Face detection
     ════════════════════════════════════════════════════════════════════════ */
  const fdToggle = $('[data-fd-toggle]');
  const fdStatus = $('[data-fd-status]');
  const fdList = $('[data-fd-list]');
  const faces = AIROV.FACES; // the same list as on the Faces page
  const detections = [];
  let scanTimer = 0;

  function renderFaces() {
    const on = fdToggle.getAttribute('aria-checked') === 'true';
    $('[data-fd-registered]').textContent = faces.length;
    $('[data-fd-detected]').textContent = detections.length;
    fdStatus.innerHTML = on
      ? `<span class="inline-flex items-center gap-2 text-aqua"><span class="live-dot"></span>Scanning ${STREAMS.length} streams</span>`
      : (detections.length ? 'Detection is off. Earlier matches are below.' : 'Turn on detection to start scanning.');
    fdList.innerHTML = detections.map((d) => `
      <li class="flex items-center gap-3 rounded-lg border border-ice/[0.07] bg-abyss/50 p-2.5">
        <span class="grid size-9 shrink-0 place-items-center rounded-full bg-sea/30 text-xs font-semibold text-electric light:bg-sea/10 light:text-signature">${esc(AIROV.initials(d.name))}</span>
        <span class="min-w-0 flex-1 leading-tight">
          <span class="block truncate text-sm font-semibold">${esc(d.name)}</span>
          <span class="block truncate text-xs text-ice/55">${d.stream.name}</span>
          <span class="block text-xs text-ice/45">${Math.round(d.confidence * 100)}% match at ${d.time}</span>
        </span>
        <button type="button" class="btn btn-ghost btn-sm" data-fd-view="${d.stream.id}">View</button>
      </li>`).join('');
  }

  fdToggle.addEventListener('click', () => {
    const on = fdToggle.getAttribute('aria-checked') !== 'true';
    fdToggle.setAttribute('aria-checked', String(on));
    clearTimeout(scanTimer);
    if (on && faces.length) {
      // Prototype: a registered face shows up on one stream after a few seconds
      scanTimer = setTimeout(() => {
        const stream = STREAMS[1];
        const face = faces[0];
        detections.unshift({ name: face.name, stream, confidence: 0.92, time: AIROV.fmtClock().slice(0, 5) });
        renderFaces();
        AIROV.toast(`Face match: ${face.name} on ${stream.name}`, { tone: 'success' });
      }, 4000);
    }
    renderFaces();
  });
  fdList.addEventListener('click', (e) => {
    const b = e.target.closest('[data-fd-view]');
    if (b) { select(b.dataset.fdView); openWatch(b.dataset.fdView); }
  });

  // Register dialog
  const regDialog = $('[data-register-dialog]');
  const regForm = $('[data-register-form]');
  const regError = $('[data-register-error]');
  const photo = $('[data-photo]');
  // Face detection opens and closes from the slim strip across its top; it starts closed so the stream list gets the room.
  const fdExpand = $('[data-fd-expand]');
  fdExpand.addEventListener('click', () => {
    const open = fdExpand.getAttribute('aria-expanded') !== 'true';
    fdExpand.setAttribute('aria-expanded', String(open));
    fdExpand.setAttribute('aria-label', open ? 'Hide face detection details' : 'Show face detection details');
    fdExpand.dataset.tip = open ? 'Hide details' : 'Show details';
    $('[data-fd-body]').hidden = !open;
  });

  $('[data-fd-register]').addEventListener('click', () => {
    regForm.reset(); regError.hidden = true;
    regForm.elements.name.removeAttribute('aria-invalid');
    setPhoto(null);
    AIROV.openDialog(regDialog);
  });
  let photoUrl = null; // the chosen photo, cropped for the registry
  function setPhoto(file) {
    photoUrl = null;
    $('[data-photo-label]').textContent = file?.name || 'Choose a clear, front-facing photo';
    if (!file) return;
    const img = new Image();
    const done = (url) => { URL.revokeObjectURL(img.src); if (photo.files[0] === file) photoUrl = url; return url; };
    const failed = () => { AIROV.toast('That photo couldn\'t be opened. Choose a JPG or PNG.', { tone: 'alert' }); if (photo.files[0] === file) { photo.value = ''; setPhoto(null); } };
    img.onload = () => { if (!done(AIROV.thumbnail(img))) failed(); };
    img.onerror = () => { done(null); failed(); };
    img.src = URL.createObjectURL(file);
  }
  photo.addEventListener('change', () => setPhoto(photo.files[0]));
  regForm.elements.name.addEventListener('input', () => { regError.hidden = true; regForm.elements.name.removeAttribute('aria-invalid'); });
  regForm.addEventListener('submit', (e) => {
    const name = regForm.elements.name.value.trim();
    if (!name) {
      e.preventDefault();
      regError.hidden = false;
      regForm.elements.name.setAttribute('aria-invalid', 'true');
      regForm.elements.name.focus();
      return;
    }
    AIROV.addFace({ name, note: regForm.elements.note.value.trim(), photo: photoUrl });
    renderFaces();
    AIROV.toast(`${name} registered. Detection now looks for them on every live stream.`, { tone: 'success' });
  });
  renderFaces();
})();
