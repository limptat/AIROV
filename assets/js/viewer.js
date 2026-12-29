/* ──────────────────────────────────────────────────────────────────────────
   Fleet viewer (prototype)

   Angular: FleetViewerPage
     <app-fleet-globe [streams] [selectedIds] (select)>  — photo globe (WebGL, globe-gl.js) + D3 badges on canvas
     <app-vehicle-compare [streams]="selected" (close) (clearAll) (watch)>
                                                         — one card per selected vehicle, in a panel on the right of the globe
     <app-stream-list [streams] [selectedIds] (select) (watch)>
     <app-stream-filters [(filters)]>                    — Region, Depth and Task menus above the list
     <app-globe-layers [(layers)]>                       — what is drawn on the globe under the vehicles
     <app-seabed-mosaics [mosaics] (goTo) (view)>        — survey mosaics, between the streams and Face detection
     <app-face-detection>                                — FaceDetectionService
     <app-stream-window [stream]>                        — one per stream being watched, wraps <app-stream-player>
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
  const globeArea = $('[data-globe-section]');
  const backdrop = canvas.parentElement; // stars / dot grid behind the globe (.globe-backdrop)
  // The land, a polygon at a time, each with the middle and reach (radians) of a circle round it, so only what is near the
  // view is drawn. `far` is the same land with only the points that can be told apart on the whole globe.
  const land = (() => {
    const f = topojson.feature(window.AIROV_LAND, window.AIROV_LAND.objects.land);
    return (f.features || [f]).flatMap(({ geometry: g }) => (g.type === 'MultiPolygon' ? g.coordinates : [g.coordinates])).map((coordinates) => {
      const near = { type: 'Polygon', coordinates }, middle = d3.geoCentroid(near);
      return { near, middle, reach: d3.max(coordinates[0], (p) => d3.geoDistance(p, middle)) };
    });
  })();
  const farLand = land.filter((l) => l.reach > 0.004).map((l) => ({ ...l, near: { type: 'Polygon', coordinates: l.near.coordinates.map((ring) => {
    const out = [ring[0]];
    ring.forEach((p, i) => { const q = out.at(-1); if (i === ring.length - 1 || Math.hypot((p[0] - q[0]) * Math.cos((p[1] * Math.PI) / 180), p[1] - q[1]) > 0.35) out.push(p); });
    return out.length > 4 ? out : ring;
  }) } }));
  const landInView = () => {
    const center = [-rotation[0], -rotation[1]], view = projection.clipAngle() * (Math.PI / 180);
    return (zoom < 2.5 ? farLand : land).filter((l) => l.reach > 1 || d3.geoDistance(l.middle, center) < view + l.reach).map((l) => l.near);
  };
  const graticule = d3.geoGraticule10();
  const sphere = { type: 'Sphere' };
  const projection = d3.geoOrthographic().clipAngle(90).precision(0.4);
  const path = d3.geoPath(projection, ctx);

  const PHOTO_ZOOM = 5; // past this the satellite photo turns soft, and the plain map takes over
  const MAX_ZOOM = 600; // close enough for a survey a few km long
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
      ocean: ['#0F55C4', '#063A8F', '#021B4E'], chart: { sea: '#08234F' },
      graticule: 'rgba(234,242,245,0.07)',
      land: '#04112B', coast: 'rgba(0,204,255,0.32)', rim: 'rgba(0,204,255,0.35)',
      live: '#45D6C5', pulse: '69,214,197', selected: '#00CCFF', markerEdge: '#020A1C',
      badge: 'rgba(5,22,50,0.85)', badgeRing: 'rgba(0,204,255,0.6)', icon: '#EAF2F5',
      badgeSelected: '#026BE3', iconSelected: '#FFFFFF', badgeShadow: 'rgba(0,0,0,0.5)',
      // Globe layers (see LAYER_GROUPS)
      night: 'rgba(0,4,16,0.42)', twilight: 'rgba(0,4,16,0.18)', sun: '#F5B544', grid: 'rgba(234,242,245,0.14)',
      cable: 'rgba(0,204,255,0.55)', ais: 'rgba(234,242,245,0.72)', port: '#EAF2F5', choke: '#F5B544',
      storm: '#F5B544', stormFill: 'rgba(245,181,68,0.09)', quake: '#FF7A85', quakeFill: 'rgba(255,122,133,0.22)',
      mosaic: '69,214,197', label: '#EAF2F5', halo: 'rgba(2,10,28,0.85)',
      wind: ['rgba(234,242,245,0.55)', 'rgba(0,204,255,0.85)', 'rgba(245,181,68,0.95)'],
      rain: ['rgba(0,204,255,0.13)', 'rgba(0,204,255,0.22)', 'rgba(234,242,245,0.42)'],
      cloud: 'rgba(234,242,245,0.13)', fire: '255,140,60', heli: '#00CCFF',
      air: { commercial: 'rgba(234,242,245,0.85)', private: '#45D6C5', jets: '#00CCFF', military: '#FF7A85' },
      sats: ['#45D6C5', '#00CCFF', '#FF7A85', '#5B9DFF'], satAlpha: 0.62,
      transit: '#45D6C5', camera: '#8FA3BF', news: '#00CCFF', nuclear: '#F5B544', levels: ['#45D6C5', '#F5B544', '#FF7A85'], event: 'rgba(234,242,245,0.7)',
      conflict: '#FF7A85', conflictFill: 'rgba(255,122,133,0.17)', contact: ['#F5B544', '#FF8A4C'], contactEdge: '#020A1C', place: 'rgba(234,242,245,0.62)',
    },
    light: {
      glow: ['rgba(2,107,227,0.16)', 'rgba(2,107,227,0)'],
      ocean: ['#D9EAFB', '#B4D3F4', '#8DB8EA'], chart: { sea: '#CFE1F5' },
      graticule: 'rgba(0,51,143,0.08)',
      land: '#FFFFFF', coast: 'rgba(2,107,227,0.45)', rim: 'rgba(2,107,227,0.45)',
      live: '#00A08E', pulse: '0,160,142', selected: '#FFFFFF', markerEdge: '#FFFFFF',
      badge: 'rgba(255,255,255,0.95)', badgeRing: 'rgba(2,107,227,0.6)', icon: '#00338F',
      badgeSelected: '#026BE3', iconSelected: '#FFFFFF', badgeShadow: 'rgba(0,30,80,0.4)',
      night: 'rgba(0,25,70,0.26)', twilight: 'rgba(0,25,70,0.11)', sun: '#D98A00', grid: 'rgba(0,51,143,0.16)',
      cable: 'rgba(2,107,227,0.7)', ais: 'rgba(0,51,143,0.6)', port: '#00338F', choke: '#B36F00',
      storm: '#B36F00', stormFill: 'rgba(217,138,0,0.16)', quake: '#C8323F', quakeFill: 'rgba(200,50,63,0.18)',
      mosaic: '0,160,142', label: '#0B1E3F', halo: 'rgba(255,255,255,0.9)',
      wind: ['rgba(0,51,143,0.4)', 'rgba(2,107,227,0.85)', 'rgba(179,111,0,0.95)'],
      rain: ['rgba(2,107,227,0.14)', 'rgba(2,107,227,0.24)', 'rgba(0,51,143,0.38)'],
      cloud: 'rgba(11,30,63,0.08)', fire: '217,90,0', heli: '#026BE3',
      air: { commercial: 'rgba(0,51,143,0.8)', private: '#00857A', jets: '#026BE3', military: '#C8323F' },
      sats: ['#00A08E', '#026BE3', '#C8323F', '#00338F'], satAlpha: 0.7,
      transit: '#00857A', camera: '#5A6E8A', news: '#026BE3', nuclear: '#B36F00', levels: ['#00857A', '#B36F00', '#C8323F'], event: 'rgba(0,51,143,0.6)',
      conflict: '#C8323F', conflictFill: 'rgba(200,50,63,0.15)', contact: ['#F59A23', '#E8622A'], contactEdge: '#0B1E3F', place: 'rgba(11,30,63,0.66)',
    },
  };
  // Light mode with Satellite imagery on. Bright inks for the deep blue sea, each on a thin navy `casing` that keeps it
  // readable over cloud, ice and desert too. Past the globe's edge is the pale page, so satellites there keep the plain map's colours (`skySats`).
  GLOBE.photo = {
    ...GLOBE.light,
    pulse: '69,214,197', casing: 'rgba(0,16,48,0.55)', bandEdge: true, key: '#0C2350',
    night: 'rgba(0,6,24,0.5)', twilight: 'rgba(0,6,24,0.22)', sun: '#FFC53D', grid: 'rgba(255,255,255,0.24)',
    cable: '#4DDCFF', ais: '#FFFFFF', port: '#026BE3', choke: '#D98A00',
    storm: '#FFC04D', stormFill: 'rgba(255,192,77,0.24)', quake: '#FF8F98', quakeFill: 'rgba(255,122,133,0.34)',
    mosaic: '69,214,197', mosaicEdge: '#04204A', label: '#FFFFFF', halo: 'rgba(0,16,48,0.85)',
    wind: ['rgba(255,255,255,0.8)', '#3DD8FF', '#FFB62E'],
    rain: ['rgba(0,204,255,0.24)', 'rgba(0,204,255,0.36)', 'rgba(214,246,255,0.58)'],
    fire: '255,120,30', heli: '#4DDCFF', air: { commercial: '#FFFFFF', private: '#6FF0DF', jets: '#4DDCFF', military: '#FF8F98' },
    sats: ['#6FF0DF', '#4DDCFF', '#FF8F98', '#9CC4FF'], satAlpha: 0.75, skySats: GLOBE.light.sats,
    transit: '#6FF0DF', camera: '#DCE8F4', news: '#4DDCFF', nuclear: '#FFC53D', levels: ['#6FF0DF', '#FFB62E', '#FF8F98'], event: '#FFFFFF',
    conflict: '#FF8F98', conflictFill: 'rgba(255,92,108,0.3)', place: '#FFFFFF',
  };
  let photoShown = false; // the last frame drew the photo globe (its images have loaded, Satellite imagery is on, not zoomed far in)
  const palette = () => (AIROV.colorMode.get() === 'light' && photoShown ? GLOBE.photo : GLOBE[AIROV.colorMode.get()]);

  /* ── Globe layers ─────────────────────────────────────────────────────────
     Context drawn on the globe under the vehicles. Each layer is a switch in the Globe layers panel (top left of the
     globe); choices are remembered on this device. A layer's count shows while it is on, and comes from the data it draws
     (map-data.js): Live AIS vessels and Live buses & transit count what is in view. */
  const { MAP, MOSAICS } = AIROV;
  const TRANSIT_ZOOM = 2.5; // buses and trains show from this zoom on
  const inView = { ais: null, transit: null }; // counted as they are drawn; null: none drawn yet
  const flightsOf = Object.groupBy ? Object.groupBy(MAP.flights, (f) => f.kind) : MAP.flights.reduce((g, f) => { (g[f.kind] ??= []).push(f); return g; }, {});
  const LAYER_GROUPS = [
    { title: 'Weather', layers: [
      { id: 'clouds', label: 'Live clouds', hint: 'NOAA satellites · hourly' },
      { id: 'wind', label: 'Wind', hint: 'NOAA GFS · surface wind' },
      { id: 'rain', label: 'Rain radar', hint: 'RainViewer · every 10 min' },
    ] },
    { title: 'Aviation', layers: [
      { id: 'commercial', label: 'Commercial', count: () => flightsOf.commercial.length },
      { id: 'private', label: 'Private', count: () => flightsOf.private.length },
      { id: 'jets', label: 'Private jets', count: () => flightsOf.jets.length },
      { id: 'military', label: 'Military', count: () => flightsOf.military.length },
    ] },
    { title: 'Maritime', layers: [
      { id: 'ais', label: 'Live AIS vessels', hint: 'Pelyr · vessels in view', count: () => inView.ais },
      { id: 'ports', label: 'Ports & chokepoints', count: () => MAP.ports.length },
      { id: 'cables', label: 'Submarine cables', count: () => MAP.cables.length },
    ] },
    { title: 'Transit', layers: [
      { id: 'transit', label: 'Live buses & transit', hint: 'Operator GPS feeds · zoom in', count: () => inView.transit },
    ] },
    { title: 'Space', layers: [
      { id: 'sats', label: 'All satellites', count: () => MAP.satellites.count },
    ] },
    { title: 'Surveillance', layers: [
      { id: 'cctv', label: 'CCTV cameras', count: () => MAP.cameras.length },
      { id: 'news', label: 'Live news feeds', count: () => MAP.news.length },
    ] },
    { title: 'Hazard', layers: [
      { id: 'quakes', label: 'Earthquakes', count: () => MAP.quakes.length },
      { id: 'fires', label: 'Active fires', count: () => MAP.fires.length },
      { id: 'severe', label: 'Severe weather', count: () => MAP.storms.length + MAP.severe.length },
    ] },
    { title: 'Threat', layers: [
      { id: 'conflicts', label: 'Conflict zones', count: () => MAP.conflicts.length },
      { id: 'nuclear', label: 'Nuclear facilities', count: () => MAP.nuclear.length },
      { id: 'incidents', label: 'Global incidents', hint: 'GDACS disaster alerts', count: () => MAP.incidents.length },
      { id: 'events', label: 'GDELT events', count: () => MAP.events.length },
    ] },
    { title: 'Display', layers: [
      { id: 'daynight', label: 'Day / night' },
      { id: 'imagery', label: 'Satellite imagery', hint: 'Esri World Imagery basemap' },
    ] },
  ];
  // Layers that explain themselves with a key under their row while they're on
  const LEGENDS = {
    wind: { title: 'Wind speed', ramp: true, stops: ['Calm', '15 kn', '30 kn +'] },
    rain: { title: 'Rain rate', swatches: [['Light', 0], ['Moderate', 1], ['Heavy', 2]] },
  };
  const LAYER_KEY = 'airov.globeLayers';
  const LAYER_DEFAULTS = Object.fromEntries(LAYER_GROUPS.flatMap((g) => g.layers.map((l) => [l.id, ['clouds', 'cables', 'sats', 'quakes', 'daynight', 'imagery'].includes(l.id)])));
  const layerOn = { ...LAYER_DEFAULTS };
  const mosaicOn = Object.fromEntries(MOSAICS.map((m) => [m.id, true])); // each mosaic has a switch of its own
  let mosaicOpacity = 0.8;
  try {
    const saved = JSON.parse(localStorage.getItem(LAYER_KEY) || 'null');
    if (saved?.on) Object.keys(layerOn).forEach((k) => { if (k in saved.on) layerOn[k] = Boolean(saved.on[k]); });
    if (saved?.mosaics) Object.keys(mosaicOn).forEach((k) => { if (k in saved.mosaics) mosaicOn[k] = Boolean(saved.mosaics[k]); });
    if (typeof saved?.opacity === 'number') mosaicOpacity = Math.min(1, Math.max(0.1, saved.opacity));
  } catch {}
  const saveLayers = () => { try { localStorage.setItem(LAYER_KEY, JSON.stringify({ on: layerOn, mosaics: mosaicOn, opacity: mosaicOpacity })); } catch {} };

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

  /* Mosaic geometry. The survey's route is worked out in km from its centre, turning evenly by `bend` degrees; at(u, v) is
     the place u along it (0 … 1) and v km to its side. Each strip becomes a ring (its outline) and lanes of sonar image. */
  const KM = 111.32, EARTH_KM = 6371;
  MOSAICS.forEach((m) => {
    const steps = 64, step = m.lengthKm / steps;
    const line = [{ x: 0, y: 0 }];
    const turn = (i) => ((m.heading + m.bend * (i / steps - 0.5)) * Math.PI) / 180;
    for (let i = 0; i < steps; i++) { const a = turn(i + 0.5), p = line[i]; line.push({ x: p.x + Math.sin(a) * step, y: p.y + Math.cos(a) * step }); }
    // u along the route, v km to its side → km east and north of the route's own middle
    const km = (u, v) => {
      const f = Math.min(steps - 1e-6, Math.max(0, u * steps)), i = Math.floor(f), t = f - i, a = turn(f);
      return [line[i].x + (line[i + 1].x - line[i].x) * t + Math.cos(a) * v, line[i].y + (line[i + 1].y - line[i].y) * t - Math.sin(a) * v];
    };
    // Centre everything it covers on the mosaic's position; spanKm is how wide and tall that is
    const edge = m.strips.flatMap((st) => d3.range(0, 1.01, 0.05).flatMap((t) => [-1, 1].map((side) => km(st.from + (st.to - st.from) * t, st.at + (side * st.widthKm) / 2))));
    const [x0, x1] = d3.extent(edge, (p) => p[0]), [y0, y1] = d3.extent(edge, (p) => p[1]);
    m.spanKm = [x1 - x0, y1 - y0];
    m.at = (u, v) => {
      const [x, y] = km(u, v);
      return [m.lon + (x - (x0 + x1) / 2) / (KM * Math.cos((m.lat * Math.PI) / 180)), m.lat + (y - (y0 + y1) / 2) / KM];
    };
    m.footprint = { type: 'MultiPolygon', coordinates: m.strips.map((st) => {
      const us = Array.from({ length: 25 }, (_, i) => st.from + ((st.to - st.from) * i) / 24), w = st.widthKm / 2;
      let ring = [...us.map((u) => m.at(u, st.at - w)), ...us.reverse().map((u) => m.at(u, st.at + w))];
      ring.push(ring[0]);
      // d3 wants small polygons wound clockwise
      if (d3.geoArea({ type: 'Polygon', coordinates: [ring] }) > 2 * Math.PI) ring = ring.reverse();
      return [ring];
    }) };
    // Contacts gather in places along the strips; `strong` ones are drawn in the deeper colour
    const r = AIROV.rng(`${m.id}-contacts`);
    const size = m.strips.map((st) => (st.to - st.from) * st.widthKm), all = size.reduce((a, b) => a + b, 0);
    const knots = Array.from({ length: 9 }, () => r());
    m.marks = Array.from({ length: m.contacts }, () => {
      let k = r() * all; const st = m.strips[Math.max(0, size.findIndex((n) => (k -= n) <= 0))];
      const u = r() < 0.55 ? Math.min(1, Math.max(0, knots[Math.floor(r() * 9)] + (r() + r() - 1) * 0.12)) : r();
      return { at: m.at(st.from + (st.to - st.from) * u, st.at + (r() - 0.5) * 0.9 * st.widthKm), strong: r() < 0.22 };
    });
  });

  // Where the sun is overhead now (ignores the equation of time; close enough to shade the globe)
  function subsolar(date = new Date()) {
    const start = Date.UTC(date.getUTCFullYear(), 0, 0);
    const day = (date - start) / 864e5;
    const decl = 23.44 * Math.sin(((2 * Math.PI) / 365) * (day - 81));
    const hours = date.getUTCHours() + date.getUTCMinutes() / 60;
    return [(12 - hours) * 15, decl];
  }

  /* ── Rain radar, and Live clouds on the plain map: filled bands ───────────
     Worked out once from a grid (d3.contours), the first time each is needed. The photo globe draws its own clouds.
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
  let rainBands = null, cloudBands = null;
  // Clouds from the globe's own cloud image on a 2° grid; empty until that has loaded
  function getCloudBands() {
    if (!cloudBands) {
      cloudBands = [];
      AIROV.loadCloudGrid?.(180, 90).then((px) => {
        const cols = 181, rows = 90; // the first column again at the end, so the bands close at the 180th meridian
        const g = Float64Array.from({ length: cols * rows }, (_, i) => px[Math.floor(i / cols) * 180 + ((i % cols) % 180)]);
        cloudBands = contourBands(g, cols, rows, 2, [0.3, 0.45, 0.62]);
        changed = true;
      }).catch(() => {});
    }
    return cloudBands;
  }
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

  // The globe's turn as a 3 × 3 matrix: a place as a unit vector (x: 0° E, y: 90° E, z: north) → right, up, toward the viewer
  function turnMatrix() {
    const [l, f] = [rotation[0] * D2R, rotation[1] * D2R];
    const cl = Math.cos(l), sl = Math.sin(l), cf = Math.cos(f), sf = Math.sin(f);
    return [sl, cl, 0, -sf * cl, sf * sl, cf, cf * cl, -cf * sl, sf];
  }

  /* ── All satellites: 18,556 of them, each a dot a pixel or so wide, in low orbits, navigation orbits and the GEO belt ──
     Orbits run SAT_SPEED times faster than real time, so they visibly move. Dots are sorted by colour first and drawn a
     colour at a time, which keeps a frame quick. One behind the globe shows only past its edge, fainter. */
  const SAT_SPEED = 12;
  const satBins = Array.from({ length: 12 }, () => ({ n: 0, xy: new Float32Array(MAP.satellites.count * 2) })); // 4 groups × over the globe, past its edge, behind
  function drawSatellites(pal) {
    const { count, P, Q, phase, rate, alt, group } = MAP.satellites;
    const time = (reduced ? 0 : Date.now() / 1000) * SAT_SPEED;
    const [a, b, , d, e, f, g, h, i] = turnMatrix();
    const [tx, ty] = projection.translate(), R = projection.scale();
    const W = canvas.width, H = canvas.height;
    satBins.forEach((bin) => { bin.n = 0; });
    for (let k = 0; k < count; k++) {
      const j = k * 3, u = phase[k] + ((rate[k] * time) % (Math.PI * 2)), cu = Math.cos(u), su = Math.sin(u);
      const X = P[j] * cu + Q[j] * su, Y = P[j + 1] * cu + Q[j + 1] * su, Z = P[j + 2] * cu + Q[j + 2] * su;
      const right = (a * X + b * Y) * alt[k], up = (d * X + e * Y + f * Z) * alt[k], front = g * X + h * Y + i * Z > 0;
      const past = right * right + up * up > 1;
      if (!front && !past) continue;
      const x = tx + R * right, y = ty - R * up;
      if (x < 0 || y < 0 || x > W || y > H) continue;
      const bin = satBins[group[k] * 3 + (front ? (past ? 1 : 0) : 2)];
      bin.xy[bin.n++] = x; bin.xy[bin.n++] = y;
    }
    ctx.save();
    const side = (zoom > 3 ? 1.8 : 1.35) * dpr;
    satBins.forEach((bin, k) => {
      const where = k % 3, colors = where === 0 ? pal.sats : pal.skySats || pal.sats;
      ctx.fillStyle = colors[Math.floor(k / 3)];
      ctx.globalAlpha = where === 2 ? pal.satAlpha * 0.5 : pal.satAlpha;
      for (let n = 0; n < bin.n; n += 2) ctx.fillRect(bin.xy[n], bin.xy[n + 1], side, side);
    });
    ctx.restore();
  }

  /* ── Small marks ──────────────────────────────────────────────────────────
     Layers with many of the same mark draw it once, on a small canvas (`paint` gets one with 0, 0 in the middle, in CSS px),
     then stamp it at every place, on whole pixels: a plain copy, which is quick. Over the photo each mark gets the thin
     dark casing in its own drawing. */
  const stamps = new Map();
  function stampOf(key, size, paint, angle = 0) {
    const id = `${key}@${dpr}`;
    let c = stamps.get(id);
    if (!c) {
      const px = Math.ceil((size * dpr) / 2) * 2;
      c = Object.assign(document.createElement('canvas'), { width: px, height: px });
      const g = c.getContext('2d');
      g.translate(px / 2, px / 2); g.rotate(angle); g.scale(dpr, dpr);
      paint(g);
      stamps.set(id, c);
    }
    return c;
  }
  const stamp = (c, x, y) => ctx.drawImage(c, Math.round(x - c.width / 2), Math.round(y - c.height / 2));
  // Stamps every point that faces the viewer and is on screen; `mark` is one stamp, or a function that picks one. Returns how many
  function stampAll(points, mark) {
    const m = turnMatrix(), [tx, ty] = projection.translate(), R = projection.scale();
    let n = 0;
    points.forEach((p) => {
      if (!p.v) { const cf = Math.cos(p.lat * D2R); p.v = [cf * Math.cos(p.lon * D2R), cf * Math.sin(p.lon * D2R), Math.sin(p.lat * D2R)]; }
      const [X, Y, Z] = p.v;
      if (m[6] * X + m[7] * Y + m[8] * Z < 0.01) return;
      const x = tx + R * (m[0] * X + m[1] * Y), y = ty - R * (m[3] * X + m[4] * Y + m[5] * Z);
      if (x < -20 || y < -20 || x > canvas.width + 20 || y > canvas.height + 20) return;
      stamp(typeof mark === 'function' ? mark(p) : mark, x, y); n++;
    });
    return n;
  }
  const casing = (g, pal, width) => { if (pal.casing) { g.strokeStyle = pal.casing; g.lineWidth = width; g.lineJoin = 'round'; g.stroke(); } };
  const TURNS = 48;
  const MARKS = {
    camera: (pal) => stampOf(`camera${pal.camera}`, 12, (g) => { // a camera seen from the side
      g.beginPath(); g.roundRect(-4, -2.4, 5.6, 4.8, 1.2); g.moveTo(2.2, -0.4); g.lineTo(4.4, -2); g.lineTo(4.4, 2); g.lineTo(2.2, 0.4); g.closePath();
      casing(g, pal, 1.8); g.fillStyle = pal.camera; g.fill();
    }),
    news: (pal) => stampOf(`news${pal.news}`, 18, (g) => { // a dot with broadcast waves either side
      g.beginPath(); g.arc(0, 0, 2, 0, 7); casing(g, pal, 1.8); g.fillStyle = pal.news; g.fill();
      g.beginPath(); [4.2, 6.8].forEach((r) => { g.moveTo(r * Math.cos(0.75), r * Math.sin(-0.75)); g.arc(0, 0, r, -0.75, 0.75); g.moveTo(-r * Math.cos(0.75), r * Math.sin(0.75)); g.arc(0, 0, r, Math.PI - 0.75, Math.PI + 0.75); });
      casing(g, pal, 2.8); g.strokeStyle = pal.news; g.lineWidth = 1.2; g.lineCap = 'round'; g.stroke();
    }),
    nuclear: (pal) => stampOf(`nuclear${pal.nuclear}`, 16, (g) => { // three blades round a dot
      g.beginPath(); g.arc(0, 0, 6.2, 0, 7); g.fillStyle = pal.casing || pal.halo; g.fill();
      g.fillStyle = pal.nuclear;
      for (let k = 0; k < 3; k++) { const a = -Math.PI / 2 + Math.PI / 3 + (k * Math.PI * 2) / 3; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 5.4, a - 0.52, a + 0.52); g.closePath(); g.fill(); }
      g.beginPath(); g.arc(0, 0, 1.9, 0, 7); g.fillStyle = pal.markerEdge; g.fill(); g.beginPath(); g.arc(0, 0, 1.2, 0, 7); g.fillStyle = pal.nuclear; g.fill();
    }),
    incident: (pal, level) => stampOf(`incident${pal.levels[level]}`, 16, (g) => { // a warning triangle, in the alert's level
      const r = 5 + level * 0.8;
      g.beginPath(); g.moveTo(0, -r); g.lineTo(r * 0.98, r * 0.74); g.lineTo(-r * 0.98, r * 0.74); g.closePath();
      g.fillStyle = pal.levels[level]; g.fill(); g.strokeStyle = pal.markerEdge; g.lineWidth = 1.2; g.lineJoin = 'round'; g.stroke();
      g.beginPath(); g.moveTo(0, -r * 0.32); g.lineTo(0, r * 0.18); g.lineWidth = 1.4; g.lineCap = 'round'; g.stroke();
      g.beginPath(); g.arc(0, r * 0.45, 0.8, 0, 7); g.fillStyle = pal.markerEdge; g.fill();
    }),
    event: (pal) => stampOf(`event${pal.event}`, 8, (g) => { g.beginPath(); g.arc(0, 0, 1.9, 0, 7); casing(g, pal, 2.4); g.strokeStyle = pal.event; g.lineWidth = 1.1; g.stroke(); }),
    transit: (pal) => stampOf(`transit${pal.transit}`, 8, (g) => { g.beginPath(); g.roundRect(-1.9, -1.9, 3.8, 3.8, 1); casing(g, pal, 1.6); g.fillStyle = pal.transit; g.fill(); }),
    fire: (pal, big) => stampOf(`fire${pal.fire}${big}`, 14, (g) => {
      const r = [1.2, 1.7, 2.4][big];
      g.beginPath(); g.arc(0, 0, r * 2.3, 0, 7); g.fillStyle = `rgba(${pal.fire},${pal.casing ? 0.34 : 0.2})`; g.fill();
      g.beginPath(); g.arc(0, 0, r, 0, 7); casing(g, pal, 1.2); g.fillStyle = `rgba(${pal.fire},0.95)`; g.fill();
    }),
    // Aircraft: an arrowhead, in one of TURNS directions
    plane: (pal, kind, turn) => stampOf(`plane${pal.air[kind]}${kind}${turn}`, 14, (g) => {
      const k = { commercial: 0.86, private: 0.86, jets: 1.3, military: 1.4 }[kind];
      g.beginPath(); g.moveTo(3.6 * k, 0); g.lineTo(-2.6 * k, 2.3 * k); g.lineTo(-1.4 * k, 0); g.lineTo(-2.6 * k, -2.3 * k); g.closePath();
      casing(g, pal, 1.4); g.fillStyle = pal.air[kind]; g.fill();
    }, (turn / TURNS) * Math.PI * 2),
  };

  /* ── Air traffic ── each aircraft on its great circle (see flight() in map-data.js), pointing where it flies */
  function drawFlights(pal, now) {
    const m = turnMatrix(), [tx, ty] = projection.translate(), R = projection.scale();
    const spin = reduced ? 0 : now / 60;
    ['commercial', 'private', 'jets', 'military'].filter((kind) => layerOn[kind]).forEach((kind) => {
      const marks = Array.from({ length: TURNS }, (_, i) => MARKS.plane(pal, kind, i));
      flightsOf[kind].forEach((f) => {
        let t = f.back ? ((f.t % 2) + 2) % 2 : f.t % 1, way = 1;
        if (t > 1) { t = 2 - t; way = -1; }
        const p = (1 - t) * f.w, q = t * f.w, sp = Math.sin(p) / f.sin, sq = Math.sin(q) / f.sin;
        const { A, B } = f, X = sp * A[0] + sq * B[0], Y = sp * A[1] + sq * B[1], Z = sp * A[2] + sq * B[2];
        if (m[6] * X + m[7] * Y + m[8] * Z < 0.01) return;
        const x = tx + R * (m[0] * X + m[1] * Y), y = ty - R * (m[3] * X + m[4] * Y + m[5] * Z);
        if (x < -10 || y < -10 || x > canvas.width + 10 || y > canvas.height + 10) return;
        if (f.heli) { // helicopter: a dot with a turning rotor
          ctx.setTransform(Math.cos(spin), Math.sin(spin), -Math.sin(spin), Math.cos(spin), x, y); ctx.strokeStyle = pal.heli; ctx.lineWidth = dpr;
          ctx.beginPath(); ctx.moveTo(-4.5 * dpr, 0); ctx.lineTo(4.5 * dpr, 0); ctx.moveTo(0, -4.5 * dpr); ctx.lineTo(0, 4.5 * dpr); strokeOn(pal, 0.8);
          ctx.fillStyle = pal.heli; ctx.beginPath(); ctx.arc(0, 0, 2.1 * dpr, 0, Math.PI * 2); ctx.fill();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          return;
        }
        // Which way it flies: the great circle's direction at t, on screen
        const cp = -Math.cos(p) * way, cq = Math.cos(q) * way, dx = cp * A[0] + cq * B[0], dy = cp * A[1] + cq * B[1], dz = cp * A[2] + cq * B[2];
        const angle = Math.atan2(-(m[3] * dx + m[4] * dy + m[5] * dz), m[0] * dx + m[1] * dy);
        stamp(marks[(Math.round((angle / (Math.PI * 2)) * TURNS) + TURNS) % TURNS], x, y);
      });
    });
  }

  // One band of rain or cloud. Over the photo it also gets a fine edge in its own colour, so it stands off cloud
  function drawBand(band, colour, pal) {
    ctx.beginPath(); path(band); ctx.fillStyle = colour; ctx.fill();
    if (pal.bandEdge) { ctx.strokeStyle = colour; ctx.lineWidth = 1.2 * dpr; ctx.stroke(); }
  }

  let focusMosaic = null; // { id, until } — a mosaic you went to pulses for a few seconds
  let hoverMosaic = null;

  /* ── Seabed mosaics ── far out, a marker turned to the survey's heading; closer, the strips' outline; closer still, the
     sonar image laid along each strip, with its contacts as dots. Opacity is the image's; contacts always show clearly. */
  let sonarTiles = null;
  const getSonarTiles = () => sonarTiles ??= Array.from({ length: 4 }, (_, i) => {
    const c = document.createElement('canvas');
    AIROV.drawSonar(c, { seed: `lane-${i}`, size: [72, 720] });
    return c;
  });
  // The strips are put together at full strength on a canvas of their own, then laid on the map at the chosen opacity
  const sheet = document.createElement('canvas'), sheetCtx = sheet.getContext('2d');
  function drawStrips(m) {
    if (sheet.width !== canvas.width || sheet.height !== canvas.height) { sheet.width = canvas.width; sheet.height = canvas.height; }
    sheetCtx.setTransform(1, 0, 0, 1, 0, 0); sheetCtx.clearRect(0, 0, sheet.width, sheet.height);
    m.strips.forEach((st) => {
      const n = Math.max(1, Math.round((m.bend ? 64 : 4) * (st.to - st.from))), laneKm = st.widthKm / st.lanes;
      const w = (laneKm * projection.scale()) / EARTH_KM;
      for (let l = 0; l < st.lanes; l++) {
        const tile = getSonarTiles()[l % 4], v = st.at - st.widthKm / 2 + laneKm * (l + 0.5), sh = tile.height / n;
        let p = projection(m.at(st.from, v));
        for (let i = 0; i < n; i++) {
          const q = projection(m.at(st.from + ((st.to - st.from) * (i + 1)) / n, v));
          const dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy) || 1, c = dy / len, sn = -dx / len; // the tile runs along +y
          if (Math.min(p[0], q[0]) < canvas.width + w && Math.max(p[0], q[0]) > -w && Math.min(p[1], q[1]) < canvas.height + w && Math.max(p[1], q[1]) > -w) {
            sheetCtx.setTransform(c, sn, -sn, c, p[0], p[1]);
            sheetCtx.drawImage(tile, 0, sh * i, tile.width, sh, -w / 2 - 0.5, -0.5, w + 1, len + 1.5);
          }
          p = q;
        }
      }
    });
    ctx.globalAlpha = mosaicOpacity; ctx.drawImage(sheet, 0, 0); ctx.globalAlpha = 1;
  }
  function drawContacts(m, pal, sizePx) {
    const r = clamp(sizePx / 190, 1.1, 4) * dpr;
    [false, true].forEach((strong) => {
      ctx.beginPath();
      m.marks.forEach((c) => {
        if (c.strong !== strong) return;
        const [x, y] = projection(c.at);
        if (x < -r || y < -r || x > canvas.width + r || y > canvas.height + r) return;
        ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2);
      });
      ctx.fillStyle = pal.contact[strong ? 1 : 0]; ctx.strokeStyle = pal.contactEdge; ctx.lineWidth = Math.min(1.2 * dpr, r * 0.6);
      ctx.fill(); if (r > 1.9 * dpr) ctx.stroke(); // small dots without an edge, or they would all be edge
    });
  }
  function drawMosaics(pal, now, seen) {
    const pulse = reduced ? 0 : ((now / 1600) % 1);
    const pxPerKm = projection.scale() / EARTH_KM;
    MOSAICS.forEach((m) => {
      if (!mosaicOn[m.id] || !seen(m.lon, m.lat)) return;
      const [x, y] = projection([m.lon, m.lat]);
      const size = Math.hypot(...m.spanKm) * pxPerKm; // across the survey, device px
      if (x < -size || y < -size || x > canvas.width + size || y > canvas.height + size) return;
      const big = size > 26 * dpr, close = size > 150 * dpr;
      const focused = (focusMosaic?.id === m.id && now < focusMosaic.until) || hoverMosaic === m.id;
      if (big) {
        if (close) drawStrips(m);
        ctx.beginPath(); path(m.footprint);
        if (!close) { ctx.fillStyle = `rgba(${pal.mosaic},${0.55 * mosaicOpacity})`; ctx.fill(); }
        ctx.strokeStyle = `rgba(${pal.mosaic},${close ? (focused ? 0.95 : 0.55) : Math.min(1, 0.4 + mosaicOpacity)})`; ctx.lineWidth = 1.2 * dpr; strokeOn(pal, close ? 0 : 0.8);
        if (close) {
          drawContacts(m, pal, size / dpr);
          // Its name, above its highest point: off the survey, whichever way that runs
          const top = m.footprint.coordinates.flat(2).map((c) => projection(c)).reduce((a, b) => (b[1] < a[1] ? b : a));
          label(m.name, clamp(top[0], 16 * dpr, canvas.width - 16 * dpr), Math.max(top[1] - 12 * dpr, 24 * dpr), pal, { size: 12, align: top[0] > x ? 'right' : 'left' });
        }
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
      if (focused && !close) {
        const R = (big ? size / 2 : 9 * dpr) + 6 * dpr;
        ctx.beginPath(); ctx.arc(x, y, R + pulse * 12 * dpr, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${pal.mosaic},${0.8 * (1 - pulse)})`; ctx.lineWidth = 2 * dpr; ctx.stroke();
      }
    });
  }

  function drawLayers(pal, now) {
    const center = [-rotation[0], -rotation[1]];
    const seen = (lon, lat) => d3.geoDistance([lon, lat], center) < Math.PI / 2 - 0.01;
    const area = (a, fill, line, dash) => { // a round area on the ground
      if (d3.geoDistance([a.lon, a.lat], center) > Math.PI / 2 + a.r * D2R) return;
      ctx.beginPath(); path(a.shape ??= d3.geoCircle().center([a.lon, a.lat]).radius(a.r)());
      ctx.fillStyle = fill; ctx.fill();
      ctx.strokeStyle = line; ctx.lineWidth = 1.2 * dpr; ctx.setLineDash(dash.map((n) => n * dpr)); strokeOn(pal, 0.6); ctx.setLineDash([]);
    };
    ctx.save();

    // Clouds: the photo globe draws them itself
    if (layerOn.clouds && !photoShown && zoom < 12) getCloudBands().forEach((band) => drawBand(band, pal.cloud, {}));

    const shade = 1 - smooth(PHOTO_ZOOM, PHOTO_ZOOM * 3, zoom); // day and night belong to the globe: the shading goes close up
    if (layerOn.daynight && shade > 0) {
      ctx.globalAlpha = shade;
      const [slon, slat] = subsolar();
      const anti = [slon + 180, -slat];
      ctx.beginPath(); path(d3.geoCircle().center(anti).radius(96)()); ctx.fillStyle = pal.twilight; ctx.fill();
      ctx.beginPath(); path(d3.geoCircle().center(anti).radius(90)()); ctx.fillStyle = pal.night; ctx.fill();
      if (seen(slon, slat)) {
        const [x, y] = projection([slon, slat]);
        ctx.beginPath(); ctx.arc(x, y, 4.5 * dpr, 0, Math.PI * 2); ctx.fillStyle = pal.sun; ctx.fill();
        ctx.beginPath(); ctx.arc(x, y, 9 * dpr, 0, Math.PI * 2); ctx.strokeStyle = pal.sun; ctx.globalAlpha = 0.45 * shade; ctx.lineWidth = 1.2 * dpr; ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    if (layerOn.rain) getRainBands().forEach((band, i) => drawBand(band, pal.rain[i], pal));
    if (layerOn.severe) MAP.severe.forEach((a) => area(a, pal.stormFill, pal.storm, [3, 3]));
    if (layerOn.conflicts) MAP.conflicts.forEach((a) => area(a, pal.conflictFill, pal.conflict, []));

    if (layerOn.cables) {
      ctx.lineWidth = 1.3 * dpr; ctx.strokeStyle = pal.cable; ctx.setLineDash([]);
      MAP.cables.forEach((c) => { ctx.beginPath(); path({ type: 'LineString', coordinates: c.route }); strokeOn(pal, 0.6); });
    }

    if (layerOn.wind) drawWind(pal, now);

    if (layerOn.severe) {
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

    drawMosaics(pal, now, seen);

    if (layerOn.fires) stampAll(MAP.fires, (f) => MARKS.fire(pal, f.frp > 90 ? 2 : f.frp > 30 ? 1 : 0));
    if (layerOn.events) stampAll(MAP.events, MARKS.event(pal));
    if (layerOn.cctv) stampAll(MAP.cameras, MARKS.camera(pal));
    if (layerOn.nuclear) stampAll(MAP.nuclear, MARKS.nuclear(pal));

    if (layerOn.transit) {
      if (zoom < TRANSIT_ZOOM) inView.transit = null;
      else {
        // Each one shuttles a short way back and forth along its line
        const t = reduced ? 0 : now / 9000;
        MAP.transit.forEach((b) => { const lon = b.lon + Math.cos(b.phase) * Math.sin(t + b.phase) * b.reach, lat = b.lat + Math.sin(b.phase) * Math.sin(t + b.phase) * b.reach, cf = Math.cos(lat * D2R); b.v = [cf * Math.cos(lon * D2R), cf * Math.sin(lon * D2R), Math.sin(lat * D2R)]; });
        inView.transit = stampAll(MAP.transit, MARKS.transit(pal));
      }
    }

    if (layerOn.ais) {
      ctx.fillStyle = pal.ais;
      let n = 0;
      MAP.vessels.forEach((v) => {
        const [lon, lat] = vesselPos(v);
        if (!seen(lon, lat)) return;
        const [x, y] = projection([lon, lat]);
        if (x < 0 || y < 0 || x > canvas.width || y > canvas.height) return;
        n++;
        ctx.beginPath(); ctx.arc(x, y, (pal.casing ? 1.5 : 1.3) * dpr, 0, Math.PI * 2); fillOn(pal, 0.8);
      });
      inView.ais = n;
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
        // Its magnitude: the stronger ones always, all of them closer in
        if (q.mag >= 5.5 || zoom > 3) label(`M${q.mag.toFixed(1)}`, x + R + 4 * dpr, y + 3.5 * dpr, pal, { size: 10, color: pal.quake });
      });
    }

    if (layerOn.news) stampAll(MAP.news, MARKS.news(pal));
    if (layerOn.incidents) stampAll(MAP.incidents, (d) => MARKS.incident(pal, d.level));

    drawFlights(pal, now);
    if (layerOn.sats) drawSatellites(pal);
    ctx.restore();
  }

  /* ── Names on the plain map ── countries and seas on the globe, towns once it is close. Over the photo there are none,
     as in satellite imagery. One that would land on another is left out. */
  function drawPlaces(pal) {
    if (photoShown) return;
    const boxes = [], center = [-rotation[0], -rotation[1]];
    const put = (list, { size, weight = 600, spacing = 0, italic = false, dot = false, reach = 1.25 }) => {
      ctx.save();
      ctx.font = `${italic ? 'italic ' : ''}${weight} ${size * dpr}px Archivo, system-ui, sans-serif`;
      if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing * dpr}px`;
      ctx.textAlign = dot ? 'left' : 'center'; ctx.lineJoin = 'round'; ctx.lineWidth = 3 * dpr;
      list.forEach(([name, lon, lat]) => {
        if (d3.geoDistance([lon, lat], center) > reach) return; // not where the globe curves away
        const [x, y] = projection([lon, lat]);
        if (x < 0 || y < 0 || x > canvas.width || y > canvas.height) return;
        const w = ctx.measureText(name).width, h = size * dpr, left = dot ? x + 7 * dpr : x - w / 2;
        if (boxes.some((b) => left < b[2] && left + w > b[0] && y - h < b[3] && y + h * 0.5 > b[1])) return;
        boxes.push([left - 4 * dpr, y - h, left + w + 4 * dpr, y + h * 0.5]);
        if (dot) { ctx.beginPath(); ctx.arc(x, y, 2 * dpr, 0, Math.PI * 2); ctx.fillStyle = pal.place; ctx.fill(); }
        ctx.strokeStyle = pal.halo; ctx.globalAlpha = 0.55; ctx.strokeText(name, dot ? left : x, y + size * 0.35 * dpr); ctx.globalAlpha = 1;
        ctx.fillStyle = pal.place; ctx.fillText(name, dot ? left : x, y + size * 0.35 * dpr);
      });
      ctx.restore();
    };
    if (zoom < 14) put(MAP.places.country, { size: zoom > 3 ? 11.5 : 10, spacing: 0.8 });
    if (zoom >= 14) put(MAP.places.town, { size: 12, weight: 500, dot: true });
    if (zoom < 24) put(MAP.places.sea, { size: zoom > 3 ? 12 : 10.5, weight: 500, italic: true, spacing: 0.3 });
  }

  // Small text on the globe with a halo, so it reads over imagery
  function label(text, x, y, pal, { size = 11, color = pal.label, align = 'left' } = {}) {
    ctx.save();
    ctx.textAlign = align;
    ctx.font = `600 ${size * dpr}px Archivo, system-ui, sans-serif`;
    ctx.lineJoin = 'round'; ctx.lineWidth = 3 * dpr; ctx.strokeStyle = pal.halo; ctx.strokeText(text, x, y);
    ctx.fillStyle = color; ctx.fillText(text, x, y);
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
  let viewW = 1, viewH = 1, baseR = 1; // the room the globe has and its radius at zoom 1 (CSS px)
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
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
    viewW = w / dpr; viewH = fit.h / dpr; baseR = base / dpr;
    // Past the globe's size the view moves to the middle of the space, where Go to puts what it goes to
    const deep = smooth(1.6, 6, zoom);
    const R = base * zoom, cx = w / 2, cy = top + base + (fit.h / 2 - top - base) * deep;
    // Zoomed in, only the part of the globe near the view is worked out
    const across = Math.hypot(Math.max(cx, fit.w - cx), Math.max(cy, fit.h - cy)) / R;
    projection.translate([cx, cy]).scale(R).rotate(rotation).clipAngle(across < 0.9 ? Math.asin(across) / D2R + 1 : 90);
    return fit;
  }

  function isVisible(s) {
    return d3.geoDistance([s.lon, s.lat], [-rotation[0], -rotation[1]]) < Math.PI / 2 - 0.02;
  }

  /* The plain map: atmosphere, sea, grid and land. Kept on a canvas of its own and drawn again only when the globe has
     turned, zoomed or changed size or colours, so close up, where it stands still, it costs nothing. */
  const plainCanvas = document.createElement('canvas');
  let plainFor = '';
  function plainMap(pal, { w, h, cx, cy, r }) {
    const key = [w, h, cx, cy, r, ...rotation, pal.land].join();
    if (key === plainFor) return plainCanvas;
    plainFor = key;
    if (plainCanvas.width !== w || plainCanvas.height !== h) { plainCanvas.width = w; plainCanvas.height = h; }
    const g = plainCanvas.getContext('2d');
    g.clearRect(0, 0, w, h);
    path.context(g);

    // Atmosphere
    if (zoom < 20) {
      const glow = g.createRadialGradient(cx, cy, r * 0.9, cx, cy, r * 1.3);
      glow.addColorStop(0, pal.glow[0]);
      glow.addColorStop(1, pal.glow[1]);
      g.fillStyle = glow; g.fillRect(0, 0, w, h);
    }

    // Ocean, lit from the upper left. Close up there is no globe to light: one even sea colour, like a chart
    const ocean = g.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.05, cx, cy, r);
    pal.ocean.forEach((c, i) => ocean.addColorStop(i / 2, c));
    g.beginPath(); path(sphere); g.fillStyle = ocean; g.fill();
    const chart = smooth(3, 10, zoom);
    if (chart) { g.globalAlpha = chart; g.fillStyle = pal.chart.sea; g.fill(); g.globalAlpha = 1; }

    g.beginPath(); path(graticule);
    if (zoom > 12) path(d3.geoGraticule().step(zoom > 60 ? [0.5, 0.5] : [2, 2]).extent([[-rotation[0] - 14, clamp(-rotation[1] - 14, -89, 80)], [-rotation[0] + 14, clamp(-rotation[1] + 14, -80, 89)]])());
    g.strokeStyle = pal.graticule; g.lineWidth = 1 * dpr; g.stroke();

    // Land as flat silhouettes (dark at night, white by day) so the oceans carry the light
    g.beginPath(); landInView().forEach((l) => path(l));
    g.fillStyle = pal.land; g.fill();
    g.strokeStyle = pal.coast; g.lineWidth = 0.8 * dpr; g.stroke();

    // Rim light
    g.beginPath(); path(sphere);
    g.strokeStyle = pal.rim; g.lineWidth = 1.2 * dpr; g.stroke();
    path.context(ctx);
    return plainCanvas;
  }

  function draw(now = performance.now()) {
    const { w, h } = layout();
    const [cx, cy] = projection.translate();
    const r = projection.scale();
    ctx.clearRect(0, 0, w, h);
    globeArea.toggleAttribute('data-close', zoom > PHOTO_ZOOM);

    // Let the backdrop drift a little as the globe turns, for depth
    const skyX = `${(rotation[0] * 0.6).toFixed(1)}px`, skyY = `${(-rotation[1] * 0.6).toFixed(1)}px`;
    if (backdrop.style.getPropertyValue('--sky-x') !== skyX) backdrop.style.setProperty('--sky-x', skyX);
    if (backdrop.style.getPropertyValue('--sky-y') !== skyY) backdrop.style.setProperty('--sky-y', skyY);

    // Photo globe when its images are ready and Satellite imagery is on; otherwise (or without WebGL) the vector globe
    // Zoomed far in, past what the photo can show sharply, the plain map takes over, with names and a finer grid
    const plain = layerOn.imagery ? smooth(PHOTO_ZOOM, PHOTO_ZOOM * 1.7, zoom) : 1;
    if (plain === 1 && photoGlobe) glCanvas.style.opacity = '0';
    const photoDrawn = Boolean(plain < 1 && photoGlobe?.render({ mode: AIROV.colorMode.get(), cx, cy, r, rotation, clouds: layerOn.clouds }));
    const photo = photoDrawn && plain < 0.5;
    if (photo !== photoShown) { photoShown = photo; syncLegends(); }
    const pal = palette();
    if (!photoDrawn || plain > 0) {
      ctx.save();
      if (photoDrawn) ctx.globalAlpha = plain;
      ctx.drawImage(plainMap(GLOBE[AIROV.colorMode.get()], { w, h, cx, cy, r }), 0, 0);
      ctx.restore();
    }

    drawPlaces(pal);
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
      if (zoom > PHOTO_ZOOM && !dim) label(s.name, x + R + 6 * dpr, y + 4 * dpr, pal);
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
    if (!reduced && (layerOn.commercial || layerOn.private || layerOn.jets || layerOn.military)) MAP.flights.forEach((f) => { f.t += f.speed * dt; });
    lastTick = now;
    if (flight) {
      const t = Math.min(1, (now - flight.start) / flight.duration);
      flight.move(d3.easeCubicInOut(t));
      if (t >= 1) flight = null;
    } else if (autoRotate) {
      rotation[0] += (0.0024 * dt) / Math.max(1, zoom); // 2.4° a second, on any screen; slower zoomed in, so it looks as calm
    }
    // Full rate while moving, ~30 fps when only the live pulses animate
    if (changed || flight || autoRotate || easing || now - lastFrame > 32) { changed = false; draw(now); lastFrame = now; }
    requestAnimationFrame(loop);
  }

  // Turns the globe to `target` (a rotation), the short way round however far it has turned by itself. With a zoom as well,
  // it flies: out far enough to see where it is going, across, and down (d3.interpolateZoom)
  function turnTo(target, { zoomTo } = {}) {
    const from = [...rotation];
    const to = [from[0] + ((((target[0] - from[0] + 180) % 360) + 360) % 360) - 180, target[1], 0];
    if (reduced) { rotation = to; if (zoomTo) zoom = zoomTo; changed = true; return; }
    const turn = d3.interpolate(from, to);
    if (!zoomTo) { flight = { start: performance.now(), duration: 900, move: (t) => { rotation = turn(t); } }; return; }
    const way = d3.geoDistance([-from[0], -from[1]], [-to[0], -to[1]]);
    const across = (z) => viewW / (baseR * z); // how much of the globe fits the view, radians
    const fly = d3.interpolateZoom([0, 0, across(zoom)], [way, 0, across(zoomTo)]);
    flight = { start: performance.now(), duration: clamp(fly.duration * 0.9, 900, 4200), move: (t) => {
      const [x, , w] = t < 1 ? fly(t) : [way, 0, across(zoomTo)];
      rotation = turn(way > 1e-9 ? x / way : t); zoom = clamp(viewW / (baseR * w), 0.7, MAX_ZOOM);
    } };
  }
  function flyTo(place, { zoomTo } = {}) {
    autoRotate = false;
    turnTo([-place.lon, -clamp(place.lat, ...(zoomTo > 6 ? [-75, 75] : [-50, 50])), 0], { zoomTo });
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
    const s = STREAMS.find((x) => x.id === hoverId) || MOSAICS.find((m) => m.id === hoverMosaic && mosaicOn[m.id]);
    // Close up a mosaic has its name beside it, so no label covers it
    if (!s || !isVisible(s) || (s.contacts && zoom > PHOTO_ZOOM * 2)) { tooltip.hidden = true; return; }
    const [x, y] = projection([s.lon, s.lat]);
    tooltip.hidden = false;
    // Written only when it is about something else: this runs on every frame
    if (tooltip.dataset.about !== s.id) {
      tooltip.dataset.about = s.id;
      tooltip.textContent = s.contacts ? `${s.name} · ${AIROV.fmtNumber(s.contacts)} contacts` : s.name;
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
    const rect = canvas.getBoundingClientRect();
    const px = (clientX - rect.left) * dpr, py = (clientY - rect.top) * dpr;
    const lonlat = projection.invert([px, py]);
    return MOSAICS.find((m) => {
      if (!mosaicOn[m.id]) return false;
      if (d3.geoDistance([m.lon, m.lat], [-rotation[0], -rotation[1]]) > Math.PI / 2 - 0.01) return false;
      if (lonlat && d3.geoContains(m.footprint, lonlat)) return true;
      const [x, y] = projection([m.lon, m.lat]);
      return Math.hypot(x - px, y - py) < 12 * dpr;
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
    canvas.style.cursor = s || hoverMosaic ? 'pointer' : '';
  });
  canvas.addEventListener('pointerleave', () => { hoverId = null; hoverMosaic = null; highlightList(); });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    // By how far it scrolled, so a trackpad zooms as evenly as a mouse wheel; a pinch on a trackpad comes with ctrlKey
    const dy = e.deltaY * (e.deltaMode === 1 ? 33 : 1);
    const pace = zoom > 4 ? 2 : 1; // quicker once it is close
    if (dy) setZoom(zoom * Math.exp(-pace * (e.ctrlKey ? clamp(dy, -20, 20) * 0.01 : clamp(dy, -120, 120) * 0.0012)));
  }, { passive: false });

  function setZoom(value) { flight = null; zoom = clamp(value, 0.7, MAX_ZOOM); changed = true; }
  $$('[data-zoom]').forEach((b) => b.addEventListener('click', () => {
    const step = zoom > 4 ? 2 : 1.25; // bigger steps once it is close: there is a long way to go
    if (b.dataset.zoom === 'in') setZoom(zoom * step);
    if (b.dataset.zoom === 'out') setZoom(zoom / step);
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
  // Watch opens a stream window; while that is open the button says Open, and a press brings the window to the front
  const PLAY_ICON = '<svg class="size-3 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 8 5.5Z"/></svg>';
  const windows = new Map(); // stream id → its open window (see Stream windows)
  function syncWatchButton(btn, s, text = 'Watch') {
    const open = windows.has(s.id);
    btn.toggleAttribute('data-open', open);
    btn.innerHTML = open ? 'Open' : `${PLAY_ICON}${text}`;
    btn.setAttribute('aria-label', open ? `Open: bring ${s.name} to the front` : `${text === 'Watch' ? 'Watch' : 'Watch stream:'} ${s.name}`);
  }
  const syncWatchButtons = () => {
    $$('[data-watch]', list).forEach((b) => syncWatchButton(b, STREAMS.find((s) => s.id === b.dataset.watch)));
    $$('[data-card]', $('[data-compare-row]')).forEach((c) => syncWatchButton($('[data-c-watch]', c), STREAMS.find((s) => s.id === c.dataset.card), 'Watch stream'));
  };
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
          <button type="button" class="btn btn-secondary btn-sm min-w-[5.25rem] data-open:border-transparent data-open:bg-ice/[0.05] data-open:text-ice/60 light:data-open:bg-sea/[0.08]" data-watch="${s.id}"></button>
        </div>
      </li>`).join('');
    const typed = search.value.trim(), anyFilter = Object.values(filterOn).some((on) => on.size);
    empty.hidden = shown.length > 0;
    empty.textContent = typed && anyFilter ? `No live streams match “${typed}” with these filters.`
      : anyFilter ? 'No live streams match these filters.' : `No live streams match “${typed}”.`;
    results.textContent = filtering() ? `${shown.length} of ${STREAMS.length} live` : `${STREAMS.length} live`;
    syncWatchButtons();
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
    globeArea.toggleAttribute('data-comparing', selected.length > 0);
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
    if (fly) flyTo(s, zoom > PHOTO_ZOOM ? { zoomTo: 2 } : {}); else autoRotate = false; // from close up, back out to the globe
    if (c) {
      c.removeAttribute('data-flash'); void c.offsetWidth; c.setAttribute('data-flash', '');
      clearTimeout(c.flashTimer); c.flashTimer = setTimeout(() => c.removeAttribute('data-flash'), 900);
    } else {
      c = makeCard(s);
      compareRow.append(c);
      syncWatchButton($('[data-c-watch]', c), s, 'Watch stream');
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
     Stream windows
     Watch opens a stream in a window over the page: up to MAX_WINDOWS at once, each dragged by its bar and resized from its
     corner. `order` is back to front. Positions are in CSS px from the window's top left, under the app header.
     ════════════════════════════════════════════════════════════════════════ */
  const MAX_WINDOWS = 6, BAR = 44, EDGE = 8, MIN_W = 304, MIN_H = 180;
  const windowsRoot = $('[data-windows]');
  const windowTemplate = $('[data-window-template]');
  const openCount = $('[data-open-count]');
  const QUALITY = [['auto', 'Auto', '1080p'], ['1080', '1080p', ''], ['720', '720p', ''], ['480', '480p', '']];
  let order = [];
  const headerHeight = () => $('header').offsetHeight;

  function syncWindows() {
    openCount.hidden = !windows.size;
    openCount.textContent = `${windows.size} open`;
    syncWatchButtons();
  }
  function placeWindow(win) {
    win.w = clamp(win.w, Math.min(MIN_W, innerWidth - EDGE * 2), innerWidth - EDGE * 2);
    win.h = clamp(win.h, MIN_H, Math.max(MIN_H, innerHeight - headerHeight() - EDGE * 2 - BAR));
    win.x = clamp(win.x, EDGE, Math.max(EDGE, innerWidth - win.w - EDGE));
    win.y = clamp(win.y, headerHeight() + EDGE, Math.max(headerHeight() + EDGE, innerHeight - BAR - EDGE)); // the bar can always be reached
    Object.assign(win.el.style, { left: `${win.x}px`, top: `${win.y}px`, width: `${win.w}px` });
    win.player.style.height = `${win.h}px`;
  }
  function toFront(win, { flash = false } = {}) {
    order = [...order.filter((w) => w !== win), win];
    order.forEach((w, i) => { w.el.style.zIndex = 30 + i; w.el.toggleAttribute('data-front', w === win); });
    if (!flash) return;
    clearTimeout(win.flash);
    win.el.setAttribute('data-flash', '');
    win.flash = setTimeout(() => win.el.removeAttribute('data-flash'), 900);
  }

  function openWatch(id) {
    const s = STREAMS.find((x) => x.id === id);
    if (!s) return;
    const there = windows.get(id);
    if (there) { there.collapse(false); toFront(there, { flash: true }); there.el.focus({ preventScroll: true }); return; }
    if (windows.size >= MAX_WINDOWS) { AIROV.toast(`You can watch up to ${MAX_WINDOWS} streams. Close one to open ${s.name}.`); return; }

    const el = windowTemplate.content.firstElementChild.cloneNode(true);
    const q = (sel) => $(sel, el);
    const set = (k, v) => { q(`[data-v="${k}"]`).textContent = v; };
    el.setAttribute('aria-label', `${s.name} stream`);
    set('name', s.name); set('short', s.id.slice(0, 12)); set('pilot', s.pilot); set('field', s.field); set('id', s.id);
    set('coords', AIROV.fmtCoord(s.lat, s.lon)); set('talking', `Talking to ${s.pilot}`);
    q('h2').dataset.note = `${s.name}, ${s.region}`;

    // Each new window opens a step down and right of the last, clear of the Layers button at the top left: beside it (or
    // beside the Globe layers panel when that is open), or below it on smaller screens
    let step = 0;
    while (order.some((w) => w.step === step)) step++;
    const wide = innerWidth >= 1024;
    const beside = (layersPanel.hidden ? layersToggle : layersPanel).getBoundingClientRect().right + 16;
    const top = headerHeight() + 16;
    const w = Math.min(480, innerWidth - EDGE * 2);
    const win = {
      s, el, step, player: q('[data-win-player]'), body: q('[data-win-body]'), playing: true,
      w, h: Math.round((w * 9) / 16) + 45, x: (wide ? beside : EDGE) + step * 30, y: (wide ? top : Math.max(top, layersToggle.getBoundingClientRect().bottom + 8)) + step * BAR,
    };
    windows.set(id, win);
    windowsRoot.append(el);
    placeWindow(win);
    toFront(win);
    win.feed = AIROV.createFeed(q('[data-win-feed]'), { seed: s.id, scene: s.scene }).start();

    // The picture's readings
    const update = () => {
      const t = Date.now() / 1000;
      set('uptime', AIROV.fmtDuration(Date.now() - s.started));
      if (!win.playing) return;
      set('clock', AIROV.fmtClock());
      set('bitrate', `${(s.bitrate + Math.sin(t) * 0.2).toFixed(1)} Mbps`);
      set('depth', `${AIROV.fmtNumber((s.depth + Math.sin(t / 6) * 1.5).toFixed(1))} m`);
      set('heading', `${Math.round(s.heading + Math.sin(t / 9) * 3)}°`);
      set('pitch', `${(-1.5 + Math.sin(t / 4) * 0.7).toFixed(1)}°`);
    };
    update();
    win.timer = setInterval(update, 1000);

    // Bar: Talk, Collapse, Close
    const name = (btn, text, about = '') => { btn.setAttribute('aria-label', about ? `${text}: ${about}` : text); btn.dataset.tip = text; };
    const show = (btn, state) => $$('[data-when]', btn).forEach((icon) => icon.toggleAttribute('hidden', icon.dataset.when !== state));
    const talk = q('[data-win-talk]'), fold = q('[data-win-collapse]'), shut = q('[data-win-close]');
    win.talk = (on) => {
      talk.setAttribute('aria-pressed', String(on));
      name(talk, on ? 'Stop talking' : 'Talk to the pilot', s.name);
      q('[data-win-talking]').hidden = !on;
    };
    talk.addEventListener('click', () => {
      const on = talk.getAttribute('aria-pressed') !== 'true';
      windows.forEach((other) => other.talk(false)); // one pilot at a time
      win.talk(on);
    });
    win.collapse = (on) => {
      el.toggleAttribute('data-collapsed', on);
      win.body.hidden = on;
      fold.setAttribute('aria-expanded', String(!on));
      name(fold, on ? 'Expand' : 'Collapse', s.name);
    };
    fold.addEventListener('click', () => win.collapse(!el.hasAttribute('data-collapsed')));
    name(shut, 'Close', s.name);
    shut.addEventListener('click', () => closeWatch(id));
    win.talk(false); win.collapse(false);

    // Player: Pause, Sound, Details, Picture quality, Full screen
    const play = q('[data-win-play]'), sound = q('[data-win-sound]'), info = q('[data-win-info]'), full = q('[data-win-full]');
    play.addEventListener('click', () => {
      win.playing = !win.playing;
      win.playing ? win.feed.start() : win.feed.stop();
      q('[data-win-live]').hidden = !win.playing; q('[data-win-paused]').hidden = win.playing;
      show(play, win.playing ? 'playing' : 'paused'); name(play, win.playing ? 'Pause' : 'Back to live');
      update();
    });
    let muted = false;
    sound.addEventListener('click', () => { muted = !muted; show(sound, muted ? 'muted' : 'on'); name(sound, muted ? 'Unmute' : 'Mute'); });
    info.addEventListener('click', () => {
      const open = info.getAttribute('aria-expanded') !== 'true';
      info.setAttribute('aria-expanded', String(open));
      q('[data-win-details]').hidden = !open;
      // Keep the details on screen: move the window up by as much as they stick out
      if (open) { const over = el.getBoundingClientRect().bottom - (innerHeight - EDGE); if (over > 0) { win.y -= over; placeWindow(win); } }
    });
    q('[data-win-copy]').addEventListener('click', (e) => AIROV.copy(s.id, e.currentTarget));

    const quality = q('[data-win-quality]'), qualityPanel = $('[data-menu-panel]', quality);
    let picked = 'auto';
    const qualityMenu = AIROV.initMenu(quality);
    const renderQuality = () => {
      qualityPanel.innerHTML = QUALITY.map(([key, label, now]) => `<button type="button" role="menuitemradio" aria-checked="${key === picked}" class="menu-item group py-1.5" data-quality="${key}">
        <span class="min-w-0 flex-1">${label}${now ? ` <span class="text-ice/45">${now}</span>` : ''}</span><svg class="size-4 shrink-0 text-electric opacity-0 group-aria-checked:opacity-100" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg></button>`).join('');
    };
    renderQuality();
    qualityPanel.addEventListener('click', (e) => {
      const item = e.target.closest('[data-quality]');
      if (!item) return;
      picked = item.dataset.quality; renderQuality(); qualityMenu.close({ restoreFocus: true });
    });

    full.hidden = !document.fullscreenEnabled; // iPhones can't put a page's own player on the full screen
    full.addEventListener('click', () => (document.fullscreenElement ? document.exitFullscreen() : win.player.requestFullscreen()));
    win.player.addEventListener('fullscreenchange', () => {
      const on = document.fullscreenElement === win.player;
      show(full, on ? 'full' : 'window'); name(full, on ? 'Exit full screen' : 'Full screen');
    });

    // Drag by the bar, resize from the corner
    const drag = (handle, move) => handle.addEventListener('pointerdown', (e) => {
      if (e.button || e.target.closest('button')) return;
      e.preventDefault(); el.focus({ preventScroll: true });
      handle.setPointerCapture(e.pointerId);
      const from = { px: e.clientX, py: e.clientY, x: win.x, y: win.y, w: win.w, h: win.h };
      const step = (ev) => { move(from, ev.clientX - from.px, ev.clientY - from.py); placeWindow(win); };
      const stop = () => { handle.removeEventListener('pointermove', step); ['pointerup', 'pointercancel'].forEach((t) => handle.removeEventListener(t, stop)); };
      handle.addEventListener('pointermove', step);
      ['pointerup', 'pointercancel'].forEach((t) => handle.addEventListener(t, stop));
    });
    drag(q('[data-win-bar]'), (from, dx, dy) => { win.x = from.x + dx; win.y = from.y + dy; });
    drag(q('[data-win-grip]'), (from, dx, dy) => { win.w = Math.min(from.w + dx, innerWidth - EDGE - win.x); win.h = Math.min(from.h + dy, innerHeight - EDGE - win.y - BAR); });
    el.addEventListener('pointerdown', () => toFront(win), true);
    el.addEventListener('focusin', () => toFront(win));
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !document.fullscreenElement) { e.preventDefault(); closeWatch(id); return; }
      const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!by || e.target !== el) return;
      e.preventDefault();
      if (e.shiftKey) { win.w += by[0] * 24; win.h += by[1] * 24; } else { win.x += by[0] * 24; win.y += by[1] * 24; }
      placeWindow(win);
    });
    // A still picture (paused, or reduced motion) is drawn again when its size changes
    win.sized = new ResizeObserver(() => { if (!win.playing || reduced) win.feed.frame(); });
    win.sized.observe(q('[data-win-feed]'));

    syncWindows();
    el.focus({ preventScroll: true });
  }

  function closeWatch(id) {
    const win = windows.get(id);
    if (!win) return;
    const hadFocus = win.el.contains(document.activeElement);
    win.feed.stop(); clearInterval(win.timer); win.sized.disconnect();
    windows.delete(id);
    order = order.filter((w) => w !== win);
    win.el.remove();
    if (order.length) toFront(order.at(-1));
    syncWindows();
    if (hadFocus) (order.at(-1)?.el || $(`[data-watch="${id}"]`))?.focus({ preventScroll: true });
  }
  window.addEventListener('resize', () => windows.forEach(placeWindow));

  /* ════════════════════════════════════════════════════════════════════════
     Globe layers panel
     ════════════════════════════════════════════════════════════════════════ */
  const layersPanel = $('[data-layers-panel]');
  const layersToggle = $('[data-layers-toggle]');
  const layersBody = $('[data-layers-body]');
  const GOTO_ICON = '<svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>';

  // A key under a layer's row while it's on (colours from the globe palette for the current mode)
  function legend(id) {
    const g = LEGENDS[id], pal = palette();
    const colors = { wind: pal.wind, rain: pal.rain }[id];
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
            <div class="flex min-h-9 cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-ice/[0.04]" data-layer-row="${l.id}">
              <button type="button" role="switch" aria-checked="${layerOn[l.id]}" class="switch" data-layer="${l.id}" aria-labelledby="layer-${l.id}" ${l.hint ? `aria-describedby="layer-${l.id}-hint"` : ''}></button>
              <span class="min-w-0 flex-1 leading-tight">
                <span id="layer-${l.id}" class="block truncate text-sm font-medium">${l.label}</span>
                ${l.hint ? `<span id="layer-${l.id}-hint" class="mt-0.5 block truncate text-xs text-ice/50">${l.hint}</span>` : ''}
              </span>
              ${l.count ? `<span class="shrink-0 font-mono text-xs text-ice/60 tabular-nums" data-layer-count="${l.id}"></span>` : ''}
            </div>
            ${LEGENDS[l.id] ? legend(l.id) : ''}
          </li>`).join('')}
        </ul>
      </section>`).join('');
    syncLayerCount();
  }

  // How many layers are on, and beside each that is, how many of its things there are ("–": none to count yet)
  function syncLayerCount() {
    const n = Object.values(layerOn).filter(Boolean).length;
    $('[data-layers-count]').textContent = n;
    $('[data-layers-on]').textContent = `${n} on`;
    layersToggle.setAttribute('aria-label', `Layers, ${n} on`);
    LAYER_GROUPS.forEach((g) => g.layers.forEach((l) => {
      const el = l.count && $(`[data-layer-count="${l.id}"]`, layersBody);
      if (!el) return;
      const value = layerOn[l.id] ? l.count() : undefined;
      const text = value === undefined ? '' : value === null ? '–' : AIROV.fmtNumber(value);
      if (el.textContent !== text) el.textContent = text;
    }));
  }
  setInterval(() => { if (!layersPanel.hidden && (layerOn.ais || layerOn.transit)) syncLayerCount(); }, 1000); // what is in view changes as the globe turns

  function setLayer(id, on) {
    layerOn[id] = on;
    $(`[data-layer="${id}"]`, layersBody)?.setAttribute('aria-checked', String(on));
    const key = $(`[data-legend="${id}"]`, layersBody);
    if (key) key.hidden = !on;
    saveLayers(); draw(); syncLayerCount();
  }
  $('[data-layers-reset]').addEventListener('click', () => {
    Object.assign(layerOn, LAYER_DEFAULTS);
    saveLayers(); draw(); renderLayers();
    AIROV.toast('Globe layers are back to the defaults.');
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
    // The switch, or anywhere else on its row, turns a layer on or off
    const row = e.target.closest('[data-layer-row]');
    if (row) setLayer(row.dataset.layerRow, !layerOn[row.dataset.layerRow]);
  });
  renderLayers();

  /* ════════════════════════════════════════════════════════════════════════
     Seabed mosaics (right panel): show or hide each, open it, or go to it on the globe
     ════════════════════════════════════════════════════════════════════════ */
  const mosaicPanel = $('[data-mosaic-list]');
  const opacitySlider = $('[data-mosaic-opacity]');
  $('[data-mosaic-count]').textContent = MOSAICS.length;
  mosaicPanel.innerHTML = MOSAICS.map((m) => `
    <li class="flex items-center gap-3 rounded-xl px-2 py-1.5 transition-colors hover:bg-ice/[0.04] data-active:bg-ice/[0.04]" data-mosaic-row="${m.id}">
      <button type="button" role="switch" aria-checked="${mosaicOn[m.id]}" class="switch" data-mosaic-show="${m.id}" aria-label="Show ${m.name} on the globe"></button>
      <button type="button" class="min-w-0 flex-1 cursor-pointer rounded-md text-left leading-tight outline-offset-2 focus-visible:outline-2 focus-visible:outline-electric" data-mosaic-view="${m.id}">
        <span class="block truncate text-sm font-semibold" data-note="${m.name}" data-note-cut>${m.name}</span>
        <span class="mt-0.5 block truncate text-xs text-ice/55">${m.lines} lines · ${m.res} m/px · ${AIROV.fmtNumber(m.contacts)} contacts</span>
        <span class="mt-0.5 block truncate text-xs text-ice/45">${m.by} · ${m.acquired.replace(/ \d{4}$/, '')}, ${m.time}</span>
      </button>
      <button type="button" class="btn btn-secondary btn-sm min-w-[5.25rem]" data-mosaic-goto="${m.id}" aria-label="Go to ${m.name} on the globe">${GOTO_ICON}Go to</button>
    </li>`).join('');
  function setMosaic(id, on) {
    mosaicOn[id] = on;
    $(`[data-mosaic-show="${id}"]`).setAttribute('aria-checked', String(on));
    saveLayers(); draw();
  }
  function setOpacity(v) {
    mosaicOpacity = v / 100;
    opacitySlider.value = v;
    opacitySlider.style.setProperty('--value', `${((v - 10) / 90) * 100}%`);
    $('[data-mosaic-opacity-value]').textContent = `${v}%`;
  }
  setOpacity(Math.round(mosaicOpacity * 100));
  opacitySlider.addEventListener('input', () => { setOpacity(Number(opacitySlider.value)); saveLayers(); draw(); });
  mosaicPanel.addEventListener('click', (e) => {
    const show = e.target.closest('[data-mosaic-show]'), view = e.target.closest('[data-mosaic-view]'), go = e.target.closest('[data-mosaic-goto]');
    if (show) setMosaic(show.dataset.mosaicShow, !mosaicOn[show.dataset.mosaicShow]);
    if (view) openMosaic(view.dataset.mosaicView);
    if (go) goToMosaic(go.dataset.mosaicGoto);
  });
  mosaicPanel.addEventListener('pointerover', (e) => {
    const id = e.target.closest('[data-mosaic-row]')?.dataset.mosaicRow ?? null;
    if (id !== hoverMosaic) { hoverMosaic = id; changed = true; }
  });
  mosaicPanel.addEventListener('pointerleave', () => { hoverMosaic = null; });

  // Flies down to a mosaic until the whole survey fits the view, turning it on first if it was hidden
  function goToMosaic(id) {
    const m = MOSAICS.find((x) => x.id === id);
    if (!m) return;
    if (!mosaicOn[id]) setMosaic(id, true);
    if (mosaicDialog.open) mosaicDialog.close();
    const perKm = baseR / EARTH_KM; // CSS px a km takes at zoom 1
    flyTo(m, { zoomTo: clamp(Math.min((viewW * 0.76) / (m.spanKm[0] * perKm), (viewH * 0.6) / (m.spanKm[1] * perKm)), 1, MAX_ZOOM) });
    focusMosaic = { id, until: performance.now() + 6000 };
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
    set('contacts', AIROV.fmtNumber(m.contacts)); set('acquired', `${m.acquired}, ${m.time}`); set('by', m.by);
    set('file', m.file); set('size', m.size);
    set('scale', `${Math.round(96 * m.res)} m`);
    set('coords', AIROV.fmtCoord(m.lat, m.lon));
    AIROV.openDialog(mosaicDialog);
    // Prototype: three side-scan swaths stand in for the mosaic; a few contacts get boxes (T1, T2 …)
    requestAnimationFrame(() => {
      const r = AIROV.rng(m.id);
      let n = 0;
      mosaicStrips.forEach((canvas, i) => {
        const pts = Array.from({ length: Math.ceil(Math.min(9, m.contacts) / 3) }, () => {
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
  $('[data-mosaic-goto]', mosaicDialog).addEventListener('click', () => mosaicShown && goToMosaic(mosaicShown.id));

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
    $('[data-fd-counts]').textContent = `${faces.length} face${faces.length === 1 ? '' : 's'} registered · ${detections.length} detected`;
    fdStatus.innerHTML = on
      ? `<span class="inline-flex items-center gap-2 text-aqua"><span class="live-dot"></span>Scanning ${STREAMS.length} streams</span>`
      : (detections.length ? 'Detection is off. Earlier matches are below.' : 'Enable detection to start scanning');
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
