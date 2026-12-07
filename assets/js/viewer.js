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
  const photoGlobe = AIROV.createGlobeGL?.($('[data-globe-gl]'));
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

  // Globe colours per colour mode (canvas can't read CSS tokens, so they're listed here)
  const GLOBE = {
    dark: {
      glow: ['rgba(2,107,227,0.38)', 'rgba(2,107,227,0)'],
      ocean: ['#0F55C4', '#063A8F', '#021B4E'],
      graticule: 'rgba(234,242,245,0.07)',
      land: '#04112B', coast: 'rgba(0,204,255,0.32)', rim: 'rgba(0,204,255,0.35)',
      live: '#45D6C5', pulse: '69,214,197', selected: '#00CCFF', markerEdge: '#020A1C',
      badge: 'rgba(5,22,50,0.85)', badgeRing: 'rgba(0,204,255,0.6)', icon: '#EAF2F5',
      badgeSelected: '#026BE3', iconSelected: '#FFFFFF', badgeShadow: 'rgba(0,0,0,0.5)',
    },
    light: {
      glow: ['rgba(2,107,227,0.16)', 'rgba(2,107,227,0)'],
      ocean: ['#D9EAFB', '#B4D3F4', '#8DB8EA'],
      graticule: 'rgba(0,51,143,0.08)',
      land: '#FFFFFF', coast: 'rgba(2,107,227,0.45)', rim: 'rgba(2,107,227,0.45)',
      live: '#00A08E', pulse: '0,160,142', selected: '#FFFFFF', markerEdge: '#FFFFFF',
      badge: 'rgba(255,255,255,0.95)', badgeRing: 'rgba(2,107,227,0.6)', icon: '#00338F',
      badgeSelected: '#026BE3', iconSelected: '#FFFFFF', badgeShadow: 'rgba(0,30,80,0.4)',
    },
  };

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
    const pal = GLOBE[AIROV.colorMode.get()];

    // Let the backdrop drift a little as the globe turns, for depth
    const skyX = `${(rotation[0] * 0.6).toFixed(1)}px`, skyY = `${(-rotation[1] * 0.6).toFixed(1)}px`;
    if (backdrop.style.getPropertyValue('--sky-x') !== skyX) backdrop.style.setProperty('--sky-x', skyX);
    if (backdrop.style.getPropertyValue('--sky-y') !== skyY) backdrop.style.setProperty('--sky-y', skyY);

    // Photo globe when its images are ready; until then (or without WebGL) the vector globe
    if (!photoGlobe?.render({ mode: AIROV.colorMode.get(), cx, cy, r, rotation })) {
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
    });

    positionTooltip();
  }

  function loop(now) {
    // Ease the globe left beside the panel (or back) when the first card opens or the last one closes
    const want = selected.length ? 1 : 0;
    const easing = compareT !== want;
    if (easing) {
      const dt = Math.min(64, now - (lastTick || now));
      compareT = reduced ? want : compareT + (want - compareT) * (1 - Math.exp(-dt / 110));
      if (Math.abs(want - compareT) < 0.002) compareT = want;
    }
    lastTick = now;
    if (flight) {
      const t = Math.min(1, (now - flight.start) / flight.duration);
      rotation = flight.interp(d3.easeCubicInOut(t));
      if (t >= 1) flight = null;
    } else if (autoRotate) {
      rotation[0] += 0.04;
    }
    // Full rate while moving, ~30 fps when only the live pulses animate
    if (flight || autoRotate || easing || now - lastFrame > 32) { draw(now); lastFrame = now; }
    requestAnimationFrame(loop);
  }

  function flyTo(stream) {
    autoRotate = false;
    const target = [-stream.lon, -Math.max(-50, Math.min(50, stream.lat)), 0];
    // Take the short way round
    const from = [...rotation];
    while (target[0] - from[0] > 180) target[0] -= 360;
    while (from[0] - target[0] > 180) target[0] += 360;
    if (reduced) { rotation = target; draw(); return; }
    flight = { start: performance.now(), duration: 900, interp: d3.interpolate(from, target) };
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
    const s = STREAMS.find((x) => x.id === hoverId);
    if (!s || !isVisible(s)) { tooltip.hidden = true; return; }
    const [x, y] = projection([s.lon, s.lat]);
    tooltip.hidden = false;
    tooltip.textContent = s.name;
    tooltip.style.left = `${x / dpr}px`;
    tooltip.style.top = `${y / dpr - 22}px`;
  }

  d3.select(canvas).call(
    d3.drag()
      .on('start', () => { autoRotate = false; flight = null; })
      .on('drag', (event) => {
        const k = 70 / (projection.scale() / dpr);
        rotation = [rotation[0] + event.dx * k, Math.max(-75, Math.min(75, rotation[1] - event.dy * k)), 0];
        draw();
      }),
  );

  canvas.addEventListener('click', (e) => {
    const s = streamAt(e.clientX, e.clientY);
    if (s) select(s.id, { fly: false });
  });
  canvas.addEventListener('pointermove', (e) => {
    const s = streamAt(e.clientX, e.clientY);
    const id = s?.id ?? null;
    if (id !== hoverId) { hoverId = id; highlightList(); }
    canvas.style.cursor = s ? 'pointer' : '';
  });
  canvas.addEventListener('pointerleave', () => { hoverId = null; highlightList(); });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    setZoom(zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
  }, { passive: false });

  function setZoom(value) { zoom = Math.max(0.7, Math.min(3, value)); draw(); }
  $$('[data-zoom]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.zoom === 'in') setZoom(zoom * 1.25);
    if (b.dataset.zoom === 'out') setZoom(zoom / 1.25);
    if (b.dataset.zoom === 'reset') { zoom = 1; flight = { start: performance.now(), duration: 700, interp: d3.interpolate([...rotation], HOME) }; }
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

  function renderList() {
    const shown = STREAMS.filter((s) => matches(s));
    list.innerHTML = shown.map((s) => `
      <li>
        <div class="flex items-center gap-3 rounded-xl border border-transparent px-2.5 py-2 transition-colors hover:bg-ice/[0.04] data-[active]:bg-ice/[0.04] data-[selected]:border-electric/50 data-[selected]:bg-signature/25 light:data-[selected]:border-sea/50 light:data-[selected]:bg-sea/[0.07]" data-row="${s.id}">
          <button type="button" class="min-w-0 flex-1 cursor-pointer rounded-md text-left outline-offset-2 focus-visible:outline-2 focus-visible:outline-electric" data-select="${s.id}">
            <span class="flex items-center gap-2">
              <span class="live-dot text-aqua" aria-hidden="true"></span>
              <span class="truncate text-sm font-semibold">${s.name}</span>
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
      $('[data-filter-label]', chip).textContent = !on.size ? name : on.size === 1 ? only.label : `${name} · ${on.size}`;
      chip.toggleAttribute('data-active', on.size > 0);
      chip.setAttribute('aria-label', on.size ? `${name}: ${f.options.filter((o) => on.has(o.id)).map((o) => o.label).join(', ')}` : name);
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

  function makeCard(s) {
    const c = cardTemplate.content.firstElementChild.cloneNode(true);
    c.dataset.card = s.id;
    c.setAttribute('aria-label', s.name);
    const set = (k, v) => { $(`[data-c="${k}"]`, c).textContent = v; };
    set('name', s.name); set('region', `${s.field}, ${s.region}`);
    set('depth', `${AIROV.fmtNumber(s.depth)} m`); set('pilot', s.pilot);
    set('uptime', since(s.started));
    // Long names and regions are cut short to keep the cards one width; the full text shows on hover
    $('[data-c="name"]', c).title = s.name;
    $('[data-c="region"]', c).title = `${s.field}, ${s.region}`;
    $('[data-c-close]', c).setAttribute('aria-label', `Close ${s.name}`);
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

  // Bring a card into view in the panel (it scrolls when the cards don't all fit)
  function revealCard(c) {
    const r = c.getBoundingClientRect(); const box = compareScroll.getBoundingClientRect();
    const pad = parseFloat(getComputedStyle(compareScroll).paddingBottom) || 0;
    const dy = r.top < box.top ? r.top - box.top - 8 : r.bottom > box.bottom - pad ? r.bottom - box.bottom + pad : 0;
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
    watchDialog.showModal();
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
     Face detection
     ════════════════════════════════════════════════════════════════════════ */
  const fdToggle = $('[data-fd-toggle]');
  const fdStatus = $('[data-fd-status]');
  const fdList = $('[data-fd-list]');
  const faces = [...AIROV.FACES];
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
        <span class="grid size-9 shrink-0 place-items-center rounded-full bg-sea/30 text-xs font-semibold text-electric">${AIROV.initials(d.name)}</span>
        <span class="min-w-0 flex-1 leading-tight">
          <span class="block truncate text-sm font-semibold">${d.name}</span>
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
    $('[data-photo-label]').textContent = 'Choose a clear, front-facing photo';
    regDialog.showModal();
  });
  photo.addEventListener('change', () => {
    $('[data-photo-label]').textContent = photo.files[0]?.name || 'Choose a clear, front-facing photo';
  });
  regForm.addEventListener('submit', (e) => {
    if (e.submitter?.value !== 'register') return;
    const name = regForm.elements.name.value.trim();
    if (!name) {
      e.preventDefault();
      regError.hidden = false;
      regForm.elements.name.setAttribute('aria-invalid', 'true');
      regForm.elements.name.focus();
      return;
    }
    faces.push({ name, note: regForm.elements.note.value.trim(), added: 'Today' });
    renderFaces();
    AIROV.toast(`${name} registered. Detection now looks for them on every live stream.`, { tone: 'success' });
  });
  renderFaces();
})();
