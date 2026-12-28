/* ──────────────────────────────────────────────────────────────────────────
   Vision workflow editor (prototype)

   Angular: VisionEditorPage
     <app-vision-sidebar>   workflows list, node library, models, faces, events
     <app-workflow-canvas>  nodes, edges, pan/zoom, connect, minimap
                            (consider @foblex/flow or ngx-vflow instead of hand-rolling)
     <app-run-panel>        stream / results / log tabs
     WorkflowStore          document state + undo/redo (signals or NgRx)
     WorkflowRunner         POST /workflows/:id/runs, then stream log events (SSE / WebSocket)
   ────────────────────────────────────────────────────────────────────────── */
(() => {
  const operator = AIROV.initShell({ page: 'vision', defaultRole: 'viewer' });

  const { NODE_TYPES, CATEGORIES, PORT_TYPES, WORKFLOWS, MODELS, FACES, STREAMS } = AIROV;
  const CAT = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));
  const WORKFLOW_CAT = { label: 'Workflow', color: 'var(--color-ice)' };
  // Category and port colours are CSS tokens; tint() makes a translucent fill from one.
  const tint = (color, pct) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;
  const NODE_W = 216;
  const reduced = AIROV.prefersReducedMotion();

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const { esc } = AIROV;
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const ICONS = {
    inputs: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3"/>',
    qc: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
    models: '<rect x="5" y="5" width="14" height="14" rx="2"/><path d="M9 9h6v6H9zM9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>',
    visualization: '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><rect x="7" y="8" width="10" height="8" rx="1"/>',
    filters: '<path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3z"/>',
    outputs: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    utilities: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
    llm: '<path d="M14 4l1.5 3.5L19 9l-3.5 1.5L14 14l-1.5-3.5L9 9l3.5-1.5zM6 14l.8 1.7 1.7.8-1.7.8L6 19l-.8-1.7L3.5 16.5l1.7-.8z"/>',
    workflow: '<circle cx="6" cy="6" r="3"/><circle cx="18" cy="18" r="3"/><path d="M9 6h4a3 3 0 0 1 3 3v6"/>',
  };
  const icon = (key, cls = 'size-3.5') =>
    `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[key]}</svg>`;

  /* ════════════════════════════════════════════════════════════════════════
     State
     ════════════════════════════════════════════════════════════════════════ */
  const defaultParams = (type) => Object.fromEntries((NODE_TYPES[type].params || []).map((p) => [p.id, p.value]));
  let edgeSeq = 0;
  const toEdge = ([from, to]) => {
    const [fn, fp] = from.split('.'); const [tn, tp] = to.split('.');
    return { id: `e${++edgeSeq}`, from: { node: fn, port: fp }, to: { node: tn, port: tp } };
  };

  const docs = new Map(WORKFLOWS.map((w) => [w.id, {
    ...w,
    nodes: w.nodes.map((n) => ({ ...n, params: defaultParams(n.type) })),
    edges: w.edges.map(toEdge),
    dirty: false, logs: [], results: null, lastRun: null, history: [], future: [],
  }]));
  let doc = null;
  let view = { x: 0, y: 0, k: 1 };
  let selection = null; // { kind: 'node' | 'edge', id }
  let running = null;
  let runningNode = null;
  let autoRun = false; let autoTimer = 0;
  let tempEdge = null;
  const openCats = new Set(['inputs']);
  const events = [
    { time: '09:12', text: 'Subsea survey published as version 3' },
    { time: '08:47', text: 'Vessel detector ran on Kikeh ROV-2: 2 vessels flagged' },
    { time: 'Yesterday', text: 'Debris classifier started training (v0.9)' },
  ];

  /* ── Elements ────────────────────────────────────────────────────────── */
  const canvas = $('[data-canvas]');
  const viewport = $('[data-viewport]');
  const edgesEl = $('[data-edges]');
  const nodesEl = $('[data-nodes]');
  const minimap = $('[data-minimap]');
  const nameInput = $('[data-wf-name]');
  const nameBtn = $('[data-name-btn]');
  const typeRoot = $('[data-wf-type]');
  const typeList = $('[data-type-list]', typeRoot);
  const typeOther = $('[data-type-other]', typeRoot);
  // Closing the menu clears anything left in its new-type field
  const typeMenu = AIROV.initMenu(typeRoot, { onClose: () => { typeOther.reset(); $('[data-other-btn]', typeOther).hidden = true; } });
  // Workflow types offered in the type menu. Types entered in its new-type field join the list for this session;
  // a workflow with any other type keeps it, listed last.
  const WF_TYPES = ['Object detection', 'Segmentation', 'Custom'];
  const customTypes = [];
  const runPanel = $('[data-run-panel]');
  const library = $('[data-library]');
  const nodeSearch = $('[data-node-search]');

  /* ════════════════════════════════════════════════════════════════════════
     History
     ════════════════════════════════════════════════════════════════════════ */
  const snapshot = () => JSON.stringify({ name: doc.name, kind: doc.kind, nodes: doc.nodes, edges: doc.edges });
  function restore(snap) {
    const s = JSON.parse(snap);
    doc.name = s.name; doc.kind = s.kind ?? doc.kind; doc.nodes = s.nodes; doc.edges = s.edges;
    selection = null; renderAll(); markDirty();
  }
  function commit(before = snapshot()) { doc.history.push(before); if (doc.history.length > 100) doc.history.shift(); doc.future = []; updateUndo(); }
  function undo() { if (!doc.history.length) return; doc.future.push(snapshot()); restore(doc.history.pop()); updateUndo(); }
  function redo() { if (!doc.future.length) return; doc.history.push(snapshot()); restore(doc.future.pop()); updateUndo(); }
  function updateUndo() { $('[data-undo]').disabled = !doc.history.length; $('[data-redo]').disabled = !doc.future.length; }

  function markDirty() {
    doc.dirty = true; doc.pubDirty = true; renderSaveState(); renderPublishState(); renderWorkflowList();
    if (autoRun) queueAutoRun();
  }
  // Auto-run: a moment after the last change. A change made during a run gets a run of its own after it.
  function queueAutoRun() {
    clearTimeout(autoTimer);
    autoTimer = setTimeout(() => { if (running) queueAutoRun(); else if (doc.nodes.length) run({ auto: true }); }, 900);
  }

  /* ════════════════════════════════════════════════════════════════════════
     Rendering
     ════════════════════════════════════════════════════════════════════════ */
  function portRow(n, p, dir) {
    const color = PORT_TYPES[p.type].color;
    const side = dir === 'in' ? '-left-[7px]' : '-right-[7px]';
    return `<div class="relative flex h-6 items-center ${dir === 'in' ? 'pl-3.5' : 'justify-end pr-3.5'} text-[11px] text-ice/60">
      <span class="absolute ${side} top-1/2 size-3.5 -translate-y-1/2 rounded-full border-2 border-hull transition-[scale,opacity] ${dir === 'out' ? 'cursor-crosshair hover:scale-125' : ''}"
        style="background:${color}" data-port data-node-id="${n.id}" data-port-id="${p.id}" data-dir="${dir}" data-type="${p.type}"></span>
      ${p.id}
    </div>`;
  }

  function nodeHTML(n) {
    const t = NODE_TYPES[n.type]; const cat = CAT[t.cat];
    const selected = selection?.kind === 'node' && selection.id === n.id;
    const params = (t.params || []).map((p) => `
      <label class="flex items-center justify-between gap-2 px-3 py-1 text-[11px] text-ice/60">
        <span>${p.label}</span>
        <input data-param="${p.id}" type="${p.kind === 'number' ? 'number' : 'text'}" value="${esc(n.params[p.id])}"
          ${p.step != null ? `step="${p.step}"` : ''} ${p.min != null ? `min="${p.min}"` : ''} ${p.max != null ? `max="${p.max}"` : ''}
          class="h-7 ${p.kind === 'number' ? 'w-16 text-right' : 'w-24'} rounded-md border border-ice/10 bg-abyss/70 px-2 font-mono text-[11px] text-ice outline-none focus:border-electric" />
      </label>`).join('');
    const preview = t.preview === 'sonar'
      ? `<div class="px-3 pt-2.5"><canvas data-sonar="${doc.id}-${n.id}" class="block h-20 w-full rounded-md"></canvas><p class="mt-1.5 font-mono text-[10px] text-ice/45">${t.meta}</p></div>` : '';
    return `<div class="absolute rounded-xl border border-ice/10 bg-hull/95 shadow-xl shadow-shade/30 transition-[border-color,box-shadow]
        data-[selected]:border-electric data-[selected]:ring-2 data-[selected]:ring-electric/25 data-[status=running]:border-warn/80"
        style="left:${n.x}px;top:${n.y}px;width:${NODE_W}px" data-node="${n.id}" ${selected ? 'data-selected' : ''}>
      <div class="flex cursor-grab items-center gap-2 rounded-t-xl border-b border-ice/[0.07] px-3 py-2 active:cursor-grabbing" data-drag>
        <span class="grid size-6 shrink-0 place-items-center rounded-md" style="color:${cat.color};background:${tint(cat.color, 12)}">${icon(t.cat)}</span>
        <span class="min-w-0 flex-1 leading-tight">
          <span class="block truncate text-[13px] font-semibold">${t.title}</span>
          <span class="block truncate text-[11px] text-ice/45">${t.sub || cat.label}</span>
        </span>
        <span data-node-status role="img" aria-label="Not run" class="size-2 shrink-0 rounded-full bg-ice/15"></span>
      </div>
      ${preview}${params ? `<div class="pt-1.5">${params}</div>` : ''}
      <div class="grid grid-cols-2 gap-x-2 py-2">
        <div class="flex flex-col">${(t.in || []).map((p) => portRow(n, p, 'in')).join('')}</div>
        <div class="flex flex-col">${(t.out || []).map((p) => portRow(n, p, 'out')).join('')}</div>
      </div>
    </div>`;
  }

  function renderNodes() {
    nodesEl.innerHTML = doc.nodes.map(nodeHTML).join('');
    $$('[data-sonar]', nodesEl).forEach((c) => AIROV.drawSonar(c, { seed: c.dataset.sonar, targets: [[0.73, 0.4, 0.05], [0.28, 0.72, 0.035]] }));
    $('[data-canvas-empty]').hidden = doc.nodes.length > 0;
    doc.nodes.forEach((n) => paintStatus(n.id));
  }

  function portCenter(nodeId, portId, dir) {
    const el = nodesEl.querySelector(`[data-port][data-node-id="${nodeId}"][data-port-id="${portId}"][data-dir="${dir}"]`);
    if (!el) return null;
    const r = el.getBoundingClientRect(); const v = viewport.getBoundingClientRect();
    return [(r.left + r.width / 2 - v.left) / view.k, (r.top + r.height / 2 - v.top) / view.k];
  }
  const portType = (nodeId, portId, dir) => {
    const n = doc.nodes.find((x) => x.id === nodeId);
    return (NODE_TYPES[n?.type]?.[dir] || []).find((p) => p.id === portId)?.type;
  };
  const curve = ([x1, y1], [x2, y2]) => {
    const dx = Math.max(40, Math.abs(x2 - x1) * 0.5);
    return `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`;
  };

  function renderEdges() {
    const parts = doc.edges.map((e) => {
      const a = portCenter(e.from.node, e.from.port, 'out');
      const b = portCenter(e.to.node, e.to.port, 'in');
      if (!a || !b) return '';
      const color = PORT_TYPES[portType(e.from.node, e.from.port, 'out')]?.color || 'var(--color-ice)';
      const selected = selection?.kind === 'edge' && selection.id === e.id;
      const flowing = runningNode === e.from.node;
      const d = curve(a, b);
      return `<g data-edge="${e.id}" class="cursor-pointer">
        <path d="${d}" fill="none" stroke="transparent" stroke-width="14" pointer-events="stroke"></path>
        <path d="${d}" fill="none" style="stroke:${color}" stroke-width="${selected ? 3 : 2}" stroke-opacity="${selected ? 1 : 0.7}"
          ${flowing ? 'stroke-dasharray="6 10" class="motion-safe:animate-flow"' : ''} pointer-events="none"></path>
      </g>`;
    });
    if (tempEdge) parts.push(`<path d="${tempEdge.d}" fill="none" style="stroke:${tempEdge.color}" stroke-width="2" stroke-dasharray="5 5" pointer-events="none"></path>`);
    edgesEl.innerHTML = parts.join('');
  }

  function applyView() {
    viewport.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.k})`;
    canvas.style.setProperty('--grid', `${24 * view.k}px`);
    canvas.style.setProperty('--grid-x', `${view.x}px`);
    canvas.style.setProperty('--grid-y', `${view.y}px`);
    $('[data-zoom-label]').textContent = `${Math.round(view.k * 100)}%`;
    renderMinimap();
  }

  function nodeBounds() {
    if (!doc.nodes.length) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    doc.nodes.forEach((n) => {
      const el = nodesEl.querySelector(`[data-node="${n.id}"]`);
      const h = el ? el.offsetHeight : 120;
      x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x + NODE_W); y1 = Math.max(y1, n.y + h);
    });
    return { x0, y0, x1, y1 };
  }

  function fit() {
    const b = nodeBounds(); const W = canvas.clientWidth; const H = canvas.clientHeight;
    if (!b) { view = { x: W / 2, y: H / 2, k: 1 }; applyView(); return; }
    // The margins shrink with the canvas, so the whole workflow always fits, down to a phone
    const mx = Math.min(120, W * 0.1), my = Math.min(140, H * 0.3);
    const k = Math.max(0.12, Math.min(1.1, Math.min((W - mx) / (b.x1 - b.x0), (H - my) / (b.y1 - b.y0))));
    view = { k, x: (W - (b.x1 - b.x0) * k) / 2 - b.x0 * k, y: (H - (b.y1 - b.y0) * k) / 2 - b.y0 * k };
    applyView();
  }

  function zoomAt(k, px = canvas.clientWidth / 2, py = canvas.clientHeight / 2) {
    const next = Math.max(Math.min(0.3, view.k), Math.min(2, k)); // a fitted view can be smaller than 30%
    view.x = px - (px - view.x) * (next / view.k);
    view.y = py - (py - view.y) * (next / view.k);
    view.k = next; applyView();
  }

  function renderMinimap() {
    const b = nodeBounds();
    minimap.parentElement.classList.toggle('minimap-on', Boolean(b));
    if (!b) { minimap.innerHTML = ''; return; }
    const vx = -view.x / view.k, vy = -view.y / view.k, vw = canvas.clientWidth / view.k, vh = canvas.clientHeight / view.k;
    const x0 = Math.min(b.x0, vx) - 40, y0 = Math.min(b.y0, vy) - 40;
    const x1 = Math.max(b.x1, vx + vw) + 40, y1 = Math.max(b.y1, vy + vh) + 40;
    minimap.setAttribute('viewBox', `${x0} ${y0} ${x1 - x0} ${y1 - y0}`);
    minimap.innerHTML = doc.nodes.map((n) => {
      const el = nodesEl.querySelector(`[data-node="${n.id}"]`);
      return `<rect x="${n.x}" y="${n.y}" width="${NODE_W}" height="${el ? el.offsetHeight : 120}" rx="12" style="fill:${CAT[NODE_TYPES[n.type].cat].color}" fill-opacity="0.55"></rect>`;
    }).join('') + `<rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" rx="8" style="fill:var(--color-electric);stroke:var(--color-electric)" fill-opacity="0.06" stroke-width="1.5" vector-effect="non-scaling-stroke"></rect>`;
  }

  function paintStatus(nodeId) {
    const el = nodesEl.querySelector(`[data-node="${nodeId}"]`); if (!el) return;
    const status = doc.status?.[nodeId] || 'idle';
    el.dataset.status = status;
    const dot = el.querySelector('[data-node-status]');
    dot.className = `size-2 shrink-0 rounded-full ${{ idle: 'bg-ice/15', running: 'bg-warn motion-safe:animate-pulse', done: 'bg-aqua' }[status]}`;
    dot.setAttribute('aria-label', { idle: 'Not run', running: 'Running', done: 'Done' }[status]);
  }

  function select(item) {
    selection = item;
    $$('[data-node]', nodesEl).forEach((el) => el.toggleAttribute('data-selected', item?.kind === 'node' && el.dataset.node === item.id));
    renderEdges();
  }

  // The floating Save CTA (canvas, top right) carries the save status: "✓ Saved" when all is saved, "● Unsaved" when there are unsaved changes.
  function renderSaveState() {
    const b = $('[data-save]');
    b.dataset.state = doc.dirty ? 'unsaved' : 'saved';
    b.dataset.tip = doc.dirty ? `Click to save (${AIROV.shortcut('Ctrl+S')})` : 'All changes saved';
    b.innerHTML = doc.dirty
      ? '<span class="size-2 rounded-full bg-warn" aria-hidden="true"></span>Unsaved'
      : '<svg class="-ml-0.5 size-3.5 text-aqua" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>Saved';
  }

  // The Publish button carries the publish status, like the Save button: "✓ Published" while the live
  // version is current, "● Unpublished" after edits (or before the first publish).
  // Workflow type: the pill at the canvas's top left and its menu (the current type ticked)
  function renderType() {
    $('[data-wf-kind]').textContent = doc.kind;
    const known = [...WF_TYPES, ...customTypes];
    const types = known.includes(doc.kind) ? known : [...known, doc.kind];
    typeList.innerHTML = types.map((t) => {
      const on = t === doc.kind;
      return `<button type="button" role="menuitemradio" aria-checked="${on}" class="menu-item" data-type="${esc(t)}">
        <svg class="size-4 shrink-0 text-electric light:text-sea ${on ? '' : 'invisible'}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>
        <span class="truncate">${esc(t)}</span>
      </button>`;
    }).join('');
  }

  function renderPublishState() {
    const b = $('[data-publish]'), live = doc.published && !doc.pubDirty;
    b.dataset.state = live ? 'published' : 'unpublished';
    b.dataset.tip = live ? `Version ${doc.version} is live` : 'Click to publish';
    b.innerHTML = live
      ? '<svg class="-ml-0.5 size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>Published'
      : '<span class="size-2 rounded-full bg-warn" aria-hidden="true"></span>Unpublished';
  }

  function renderAll() {
    nameInput.value = doc.name; renderNameBtn();
    renderType();
    renderNodes();
    requestAnimationFrame(() => { renderEdges(); renderMinimap(); });
    renderSaveState(); renderPublishState(); renderWorkflowList(); updateUndo();
    renderLog(); renderResults(); renderStream(); renderRunSummary();
  }

  /* ════════════════════════════════════════════════════════════════════════
     Sidebar
     ════════════════════════════════════════════════════════════════════════ */
  function renderWorkflowList() {
    $('[data-workflow-list]').innerHTML = [...docs.values()].map((w) => `
      <li><button type="button" data-open="${w.id}" aria-current="${w.id === doc.id}"
        class="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors hover:bg-ice/[0.05] outline-offset-1 focus-visible:outline-2 focus-visible:outline-electric aria-[current=true]:bg-signature/35 aria-[current=true]:ring-1 aria-[current=true]:ring-electric/40 light:aria-[current=true]:bg-sea/[0.08] light:aria-[current=true]:ring-sea/40">
        <span class="grid size-7 shrink-0 place-items-center rounded-md bg-ice/[0.06] text-electric">${icon('workflow')}</span>
        <span class="min-w-0 flex-1 leading-tight">
          <span class="block truncate text-[13px] font-semibold">${esc(w.name)}</span>
          <span class="block truncate text-[11px] text-ice/45">${esc(w.kind)}</span>
        </span>
        ${w.dirty ? '<span class="size-1.5 shrink-0 rounded-full bg-warn" role="img" data-tip="Unsaved" aria-label="Unsaved"></span>' : ''}
        <span class="shrink-0 text-[11px] ${w.published ? 'text-aqua' : 'text-ice/40'}">${w.published ? `v${w.version}` : 'Draft'}</span>
      </button></li>`).join('');
  }

  function renderLibrary() {
    const q = nodeSearch.value.trim().toLowerCase();
    const html = CATEGORIES.map((cat) => {
      const items = Object.entries(NODE_TYPES).filter(([, t]) => t.cat === cat.id && (!q || t.title.toLowerCase().includes(q)));
      if (!items.length) return '';
      return `<details class="group border-b border-ice/[0.05] last:border-0" data-cat="${cat.id}" ${q || openCats.has(cat.id) ? 'open' : ''}>
        <summary class="flex cursor-pointer list-none items-center gap-2 rounded-md px-1 py-2 text-[13px] font-medium text-ice/75 hover:text-ice [&::-webkit-details-marker]:hidden">
          <svg class="size-3.5 text-ice/40 transition-transform group-open:rotate-90" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>
          <span class="flex-1">${cat.label}</span>
          <span class="count">${items.length}</span>
        </summary>
        <ul class="flex flex-col gap-0.5 pb-2">${items.map(([id, t]) => `
          <li><button type="button" draggable="true" data-add="${id}"
            class="flex w-full cursor-grab items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[13px] text-ice/80 transition-colors hover:bg-ice/[0.05] hover:text-ice outline-offset-1 focus-visible:outline-2 focus-visible:outline-electric">
            <span class="grid size-6 shrink-0 place-items-center rounded-md" style="color:${cat.color};background:${tint(cat.color, 12)}">${icon(cat.id)}</span>
            <span class="truncate">${t.title}</span>${t.sub ? `<span class="ml-auto shrink-0 text-[11px] text-ice/35">${t.sub}</span>` : ''}
          </button></li>`).join('')}
        </ul>
      </details>`;
    }).join('');
    library.innerHTML = html || `<p class="px-1 py-4 text-sm text-ice/50">No nodes match “${esc(nodeSearch.value.trim())}”.</p>`;
  }

  function renderSideLists() {
    const statusCls = { Deployed: 'text-aqua', Training: 'text-warn', Paused: 'text-ice/45' };
    $('[data-model-list]').innerHTML = MODELS.map((m) => `
      <li class="rounded-xl bg-ice/[0.04] p-3 light:bg-sea/[0.05]">
        <div class="flex items-center justify-between gap-2"><span class="truncate text-[13px] font-semibold">${m.name}</span><span class="text-[11px] ${statusCls[m.status]}">${m.status}</span></div>
        <p class="mt-0.5 text-xs text-ice/50">${m.arch}, <span class="font-mono">${m.version}</span></p>
      </li>`).join('');
    $('[data-face-list]').innerHTML = FACES.map((f) => `
      <li class="flex items-center gap-3 rounded-xl bg-ice/[0.04] p-3 light:bg-sea/[0.05]">
        <span class="grid size-9 shrink-0 place-items-center rounded-full bg-sea/30 text-xs font-semibold text-electric light:bg-sea/10 light:text-signature">${esc(AIROV.initials(f.name))}</span>
        <span class="min-w-0 leading-tight"><span class="block truncate text-[13px] font-semibold">${esc(f.name)}</span><span class="block truncate text-xs text-ice/50">${f.note ? `${esc(f.note)}, added` : 'Added'} ${esc(f.added)}</span></span>
      </li>`).join('');
    $('[data-event-list]').innerHTML = events.map((e) => `
      <li class="rounded-xl bg-ice/[0.04] p-3 light:bg-sea/[0.05]">
        <p class="text-[13px] leading-snug text-ice/80">${esc(e.text)}</p>
        <p class="mt-1 font-mono text-[11px] text-ice/40">${e.time}</p>
      </li>`).join('');
  }

  /* ════════════════════════════════════════════════════════════════════════
     Run panel
     ════════════════════════════════════════════════════════════════════════ */
  const STATUS_CLS = { done: 'bg-aqua/15 text-aqua light:bg-aqua/[0.06]', running: 'bg-warn/15 text-warn', stopped: 'bg-alert/15 text-alert' };
  // Log cards take their status colour as a soft fill, like a callout (no border).
  const LOG_CARD_CLS = { done: 'bg-aqua/[0.08]', running: 'bg-warn/[0.09]', stopped: 'bg-alert/[0.09]' };

  function renderLog() {
    const logs = doc.logs;
    $('[data-log-count]').textContent = logs.length;
    $('[data-log-meta]').textContent = logs.length ? plural(logs.length, 'entry').replace('entrys', 'entries') : 'No entries';
    $('[data-log]').innerHTML = logs.length ? logs.slice().reverse().map((l) => {
      const cat = l.cat === 'workflow' ? WORKFLOW_CAT : CAT[l.cat];
      return `<li class="rounded-xl p-3 ${LOG_CARD_CLS[l.status]}">
        <div class="flex items-center gap-2">
          <span class="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium" style="color:${cat.color};background:${tint(cat.color, 10)}">${cat.label}</span>
          <span class="min-w-0 flex-1 truncate text-[13px] font-semibold">${esc(l.title)}</span>
        </div>
        <p class="mt-1.5 text-[13px] leading-snug text-ice/70">${esc(l.msg)}</p>
        <div class="mt-2 flex items-center gap-3 font-mono text-[11px] text-ice/40">
          <span>${l.time}</span>${l.ms != null ? `<span>${l.ms} ms</span>` : ''}
          <span class="ml-auto rounded px-1.5 py-px font-sans font-medium ${STATUS_CLS[l.status]}">${{ done: 'Done', running: 'Running', stopped: 'Stopped' }[l.status]}</span>
        </div>
      </li>`;
    }).join('') : '<li class="rounded-xl border border-dashed border-ice/10 p-4 text-sm text-ice/55">Run the workflow to see each step here.</li>';
  }

  function renderResults() {
    const view = $('[data-run-view="results"]');
    const r = doc.results;
    $('[data-results-count]').textContent = r ? r.length : 0;
    if (!r) { view.innerHTML = '<p class="rounded-xl border border-dashed border-ice/10 p-4 text-sm text-ice/55">Run the workflow to see detections here.</p>'; return; }
    if (!r.length) { view.innerHTML = '<p class="rounded-xl border border-dashed border-ice/10 p-4 text-sm text-ice/55">No detections passed the filters in the last run. Try lowering the minimum confidence.</p>'; return; }
    view.innerHTML = `<ul class="flex flex-col gap-3">${r.map((d, i) => `
      <li class="overflow-hidden rounded-xl border border-ice/[0.07] bg-abyss/50">
        <canvas data-result="${i}" class="block aspect-[16/9] w-full"></canvas>
        <div class="p-3">
          <div class="flex items-center justify-between gap-2">
            <span class="text-sm font-semibold">Target ${i + 1}: ${d.cls}</span>
            <span class="font-mono text-xs text-warn">${d.conf.toFixed(2)}</span>
          </div>
          <dl class="mt-2 grid grid-cols-2 gap-2 text-xs">
            <div><dt class="text-ice/45">Size</dt><dd class="mt-0.5 font-mono text-ice/80">${d.size}</dd></div>
            <div><dt class="text-ice/45">Position</dt><dd class="mt-0.5 font-mono text-ice/80">${d.pos.replace(', ', '<br />')}</dd></div>
          </dl>
          <!-- Review: tinted Approve (tick) / Reject (cross). The chosen one fills solid and reads "Approved"/"Rejected";
               the other dims but can still be clicked to change the decision. Click the chosen one again to undo. -->
          <div class="mt-3 flex gap-2">
            <button type="button" class="btn btn-sm flex-1 border border-aqua/30 bg-aqua/[0.06] text-aqua hover:border-aqua/50 hover:bg-aqua/15 aria-pressed:border-aqua aria-pressed:bg-aqua aria-pressed:text-abyss light:aria-pressed:text-white ${d.review === 'reject' ? 'opacity-50 hover:opacity-100' : ''}" data-review="approve" data-i="${i}" aria-pressed="${d.review === 'approve'}">
              <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>${d.review === 'approve' ? 'Approved' : 'Approve'}
            </button>
            <button type="button" class="btn btn-sm flex-1 border border-alert/30 bg-alert/[0.06] text-alert hover:border-alert/50 hover:bg-alert/15 aria-pressed:border-alert aria-pressed:bg-alert aria-pressed:text-abyss light:aria-pressed:text-white ${d.review === 'approve' ? 'opacity-50 hover:opacity-100' : ''}" data-review="reject" data-i="${i}" aria-pressed="${d.review === 'reject'}">
              <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>${d.review === 'reject' ? 'Rejected' : 'Reject'}
            </button>
          </div>
        </div>
      </li>`).join('')}</ul>`;
    requestAnimationFrame(() => $$('[data-result]', view).forEach((c) => {
      const d = r[Number(c.dataset.result)];
      AIROV.drawSonar(c, { seed: `${doc.id}-r${c.dataset.result}`, targets: [[d.box.x + d.box.w / 2, d.box.y + d.box.h / 2, 0.05]], boxes: [{ ...d.box, label: `${d.cls} ${d.conf.toFixed(2)}` }] });
    }));
  }

  let streamFeed = null;
  function renderStream() {
    const view = $('[data-run-view="stream"]');
    streamFeed?.stop(); streamFeed = null;
    const input = doc.nodes.find((n) => n.type === 'stream-input');
    if (!input) {
      view.innerHTML = `<div class="rounded-xl border border-dashed border-ice/10 p-4">
        <p class="text-sm font-semibold">No live stream in this workflow</p>
        <p class="mt-1 text-sm text-ice/55">It reads recorded files. Add a Stream input node to analyse live ROV video.</p>
        <button type="button" class="btn btn-secondary btn-sm mt-3" data-add-stream>Add stream input</button>
      </div>`;
      return;
    }
    const s = STREAMS.find((x) => x.name === input.params.stream) || STREAMS[0];
    view.innerHTML = `<div data-color-mode="dark" class="relative aspect-video overflow-hidden rounded-xl bg-black">
        <canvas data-stream-feed class="absolute inset-0 size-full"></canvas>
        <span class="absolute top-2 left-2 inline-flex items-center gap-1.5 rounded bg-alert px-1.5 py-0.5 text-[11px] font-bold text-abyss"><span class="live-dot"></span>LIVE</span>
      </div>
      <p class="mt-3 text-sm font-semibold">${esc(s.name)}</p>
      <p class="text-[13px] text-ice/55">${esc(s.field)}, ${esc(s.region)}</p>
      <p class="mt-3 text-[13px] text-ice/55">Detections are drawn on this stream while the workflow runs.</p>`;
    if (!$('[data-run-view="stream"]').hidden) startStreamFeed();
  }
  function startStreamFeed() {
    const c = $('[data-stream-feed]'); if (!c) return;
    const input = doc.nodes.find((n) => n.type === 'stream-input');
    const s = STREAMS.find((x) => x.name === input?.params.stream) || STREAMS[0];
    streamFeed?.stop();
    streamFeed = AIROV.createFeed(c, { seed: s.id, scene: s.scene }).start();
  }

  function renderRunSummary() {
    $('[data-run-summary]').textContent = doc.lastRun || 'Not run yet';
  }

  function showRunTab(name) {
    $$('[data-run-tab]').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.runTab === name)));
    $$('[data-run-view]').forEach((v) => { v.hidden = v.dataset.runView !== name; });
    if (name === 'stream') startStreamFeed(); else streamFeed?.stop();
    if (name === 'results') renderResults();
  }

  /* ════════════════════════════════════════════════════════════════════════
     Running a workflow (simulated)
     ════════════════════════════════════════════════════════════════════════ */
  function topoOrder() {
    const indeg = Object.fromEntries(doc.nodes.map((n) => [n.id, 0]));
    doc.edges.forEach((e) => { if (e.to.node in indeg) indeg[e.to.node]++; });
    const queue = doc.nodes.filter((n) => indeg[n.id] === 0).sort((a, b) => a.x - b.x);
    const order = [];
    while (queue.length) {
      const n = queue.shift(); order.push(n);
      doc.edges.filter((e) => e.from.node === n.id).forEach((e) => {
        if (--indeg[e.to.node] === 0) queue.push(doc.nodes.find((x) => x.id === e.to.node));
      });
    }
    return order.length === doc.nodes.length ? order : null;
  }

  const DETECTIONS = {
    sonar: [
      { cls: 'Debris', conf: 0.84, size: '12.4 × 3.1 m', pos: '6.3312° N, 114.1724° E', box: { x: 0.6, y: 0.26, w: 0.24, h: 0.26 } },
      { cls: 'Boulder', conf: 0.17, size: '2.2 × 1.9 m', pos: '6.3308° N, 114.1719° E', box: { x: 0.18, y: 0.55, w: 0.16, h: 0.2 } },
      { cls: 'Debris', conf: 0.09, size: '0.8 × 0.6 m', pos: '6.3305° N, 114.1716° E', box: { x: 0.7, y: 0.66, w: 0.12, h: 0.14 } },
    ],
    camera: [
      { cls: 'Vessel', conf: 0.91, size: '64 × 14 m', pos: '6.3420° N, 114.1801° E', box: { x: 0.58, y: 0.3, w: 0.26, h: 0.24 } },
      { cls: 'Buoy', conf: 0.42, size: '1.5 × 1.5 m', pos: '6.3398° N, 114.1777° E', box: { x: 0.22, y: 0.5, w: 0.12, h: 0.16 } },
      { cls: 'Vessel', conf: 0.12, size: '18 × 5 m', pos: '6.3377° N, 114.1760° E', box: { x: 0.68, y: 0.64, w: 0.14, h: 0.14 } },
    ],
  };

  function describe(n, ctx, ms) {
    const t = NODE_TYPES[n.type];
    const count = () => (ctx.passed ?? ctx.detections ?? []).length;
    switch (n.type) {
      case 'xtf-file': ctx.source = 'sonar'; return 'Loaded survey line 0142: 512 pings, 1024 samples';
      case 'segy-file': ctx.source = 'sonar'; return 'Loaded 1 SEG-Y file, 2,400 traces';
      case 'image-input': ctx.source = 'camera'; return 'Loaded 1 image at 1920 × 1080';
      case 'stream-input': ctx.source = 'camera'; return `Reading ${n.params.stream} at 1920 × 1080, 30 fps`;
      case 'xtf-qc': return 'QC passed: no ping gaps, 2 low-gain pings normalised';
      case 'sss-detector': case 'yolo': case 'anomaly-scorer': case 'pipeline-tracker':
        ctx.detections = DETECTIONS[ctx.source || 'sonar'].map((d) => ({ ...d })); ctx.passed = null;
        return `${t.title} returned ${plural(ctx.detections.length, 'detection')}`;
      case 'confidence-filter': {
        const min = Number(n.params.min) || 0; const input = ctx.passed ?? ctx.detections ?? [];
        ctx.passed = input.filter((d) => d.conf >= min);
        return `${input.length} in, ${ctx.passed.length} passed (minimum ${min.toFixed(2)})`;
      }
      case 'bounding-box': return `Drew ${plural(count(), 'box')}`.replace('boxs', 'boxes');
      case 'sam-refine': return `Refined ${plural(count(), 'mask')}`;
      case 'mask-overlay': return `Overlaid ${plural(count(), 'mask')}`;
      case 'candidate-review': return `${plural(count(), 'candidate')} queued for review`;
      case 'alert': return count() ? `Sent ${plural(count(), 'alert')} to the operations channel` : 'Nothing to alert on';
      case 'save-result': return `Saved ${plural(count(), 'detection')}`;
      default: return `Processed in ${ms} ms`;
    }
  }

  function log(target, entry) { // target: the workflow it is about, which may not be the open one any more
    const e = { time: `${AIROV.fmtClock()}.${String(new Date().getMilliseconds()).padStart(3, '0')}`, ...entry };
    target.logs.push(e); if (target === doc) renderLog(); return e;
  }

  function setRunUI(isRunning) {
    $$('[data-run-label]').forEach((el) => { el.textContent = isRunning ? 'Stop' : 'Run'; });
    $$('[data-run-icon]').forEach((el) => { el.innerHTML = isRunning
      ? '<rect x="6" y="6" width="12" height="12" rx="2"/>'
      : '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>'; }); // bolt = run, square = stop
    $$('[data-run]').forEach((b) => { b.classList.toggle('btn-danger', isRunning); b.classList.toggle('btn-primary', !isRunning); });
  }

  async function run({ auto = false } = {}) {
    if (running) { running.cancelled = true; return; }
    if (!doc.nodes.length) { AIROV.toast('Add nodes to this workflow before running it.', { tone: 'alert' }); return; }
    const order = topoOrder();
    if (!order) { AIROV.toast('This workflow has a loop. Remove one connection so data flows one way, then run again.', { tone: 'alert' }); return; }

    const current = doc;
    running = { cancelled: false, doc: current };
    setRunUI(true);
    if (!auto) { // Auto-run works in the background: the panel and its tab stay as they are
      if (runPanel.hidden) togglePanel(true);
      showRunTab('log');
    }
    current.status = {};
    current.nodes.forEach((n) => paintStatus(n.id));
    const started = performance.now();
    const head = log(current, { cat: 'workflow', title: current.name, msg: `Started a run with ${plural(order.length, 'node')}`, status: 'running' });
    const ctx = {};

    for (const n of order) {
      if (running.cancelled || doc !== current) break;
      current.status[n.id] = 'running'; runningNode = n.id; paintStatus(n.id); renderEdges();
      const ms = 120 + Math.round(Math.random() * 280);
      await sleep(reduced ? 60 : ms);
      if (running.cancelled || doc !== current) break;
      current.status[n.id] = 'done'; paintStatus(n.id);
      const t = NODE_TYPES[n.type];
      log(current, { cat: t.cat, title: t.title, msg: describe(n, ctx, ms), status: 'done', ms });
    }
    runningNode = null; if (doc === current) renderEdges();
    order.forEach((n) => { // the node it was stopped at didn't finish
      if (current.status[n.id] !== 'running') return;
      current.status[n.id] = 'idle'; if (doc === current) paintStatus(n.id);
    });

    const total = Math.round(performance.now() - started);
    head.status = 'done';
    if (running.cancelled) {
      log(current, { cat: 'workflow', title: current.name, msg: 'Stopped before every node finished', status: 'stopped' });
      current.lastRun = `Stopped at ${AIROV.fmtClock().slice(0, 5)}`;
    } else {
      const found = ctx.passed ?? ctx.detections ?? [];
      current.results = found;
      log(current, { cat: 'workflow', title: current.name, msg: `Finished in ${AIROV.fmtNumber(total)} ms`, status: 'done', ms: total });
      if (found.length || ctx.detections) log(current, { cat: 'outputs', title: 'Results', msg: `Saved ${plural(found.length, 'detection')}`, status: 'done' });
      current.lastRun = `Last run ${AIROV.fmtClock().slice(0, 5)}, ${AIROV.fmtNumber(total)} ms`;
      events.unshift({ time: AIROV.fmtClock().slice(0, 5), text: `${current.name} ran: ${plural(found.length, 'detection')}` });
      renderSideLists();
      // Below 1024 px there is no run panel to show the results in, so a message says what the run found
      if (!auto && !runPanel.offsetWidth) AIROV.toast(`Run finished: ${plural(found.length, 'detection')}. Open Vision on a larger screen to review.`, { tone: 'success', duration: 5000 });
    }
    running = null; setRunUI(false);
    if (doc === current) { renderLog(); renderResults(); renderRunSummary(); }
  }

  /* ════════════════════════════════════════════════════════════════════════
     Editing
     ════════════════════════════════════════════════════════════════════════ */
  function addNode(type, at) {
    const before = snapshot();
    const W = canvas.clientWidth; const H = canvas.clientHeight;
    let [x, y] = at || [(W / 2 - view.x) / view.k - NODE_W / 2, (H / 2 - view.y) / view.k - 60];
    while (doc.nodes.some((n) => Math.abs(n.x - x) < 24 && Math.abs(n.y - y) < 24)) { x += 32; y += 32; }
    const id = `n${Math.max(0, ...doc.nodes.map((n) => Number(n.id.slice(1)) || 0)) + 1}`;
    doc.nodes.push({ id, type, x: Math.round(x), y: Math.round(y), params: defaultParams(type) });
    commit(before);
    selection = { kind: 'node', id };
    renderNodes(); requestAnimationFrame(() => { renderEdges(); renderMinimap(); });
    if (type === 'stream-input') renderStream();
    markDirty();
  }

  function deleteSelection() {
    if (!selection) return;
    const before = snapshot();
    if (selection.kind === 'node') {
      doc.nodes = doc.nodes.filter((n) => n.id !== selection.id);
      doc.edges = doc.edges.filter((e) => e.from.node !== selection.id && e.to.node !== selection.id);
    } else {
      doc.edges = doc.edges.filter((e) => e.id !== selection.id);
    }
    commit(before); selection = null;
    renderNodes(); renderEdges(); renderMinimap(); renderStream(); markDirty();
  }

  function openWorkflow(id) {
    if (running) running.cancelled = true;
    clearTimeout(autoTimer);
    doc = docs.get(id); selection = null;
    renderAll();
    requestAnimationFrame(fit);
  }

  function newWorkflow() {
    const n = [...docs.keys()].filter((k) => k.startsWith('wf-')).length + 1;
    const id = `wf-${n}`;
    docs.set(id, { id, name: 'Untitled workflow', kind: 'Custom', version: 0, published: false, nodes: [], edges: [], dirty: true, logs: [], results: null, lastRun: null, history: [], future: [] });
    openWorkflow(id);
    nameInput.focus(); nameInput.select();
  }

  /* ── Pointer gestures on the canvas ──────────────────────────────────── */
  let gesture = null;
  const touches = new Map(); // fingers on the canvas
  // Between two fingers: how far apart they are, and the point halfway (canvas px)
  const pinchState = () => {
    const [a, b] = [...touches.values()], r = canvas.getBoundingClientRect();
    return { span: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top };
  };
  // Lets go of what a gesture was doing: a moved node stays where it is, an unfinished connection goes
  function dropGesture() {
    const g = gesture; gesture = null;
    if (!g) return;
    if (g.kind === 'node' && g.moved) { commit(g.before); markDirty(); }
    if (g.kind === 'connect') {
      tempEdge = null;
      $$('[data-port][data-dir="in"]', nodesEl).forEach((p) => p.classList.remove('scale-125', 'opacity-30'));
      renderEdges();
    }
  }
  const toCanvas = (clientX, clientY) => {
    const r = canvas.getBoundingClientRect();
    return [(clientX - r.left - view.x) / view.k, (clientY - r.top - view.y) / view.k];
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.button !== 1) return;
    if (e.target.closest('input')) { const nodeEl = e.target.closest('[data-node]'); if (nodeEl) select({ kind: 'node', id: nodeEl.dataset.node }); return; }
    if (e.target.closest('[data-minimap]')) return;
    if (e.target.closest('[data-canvas-ui]')) return; // floating controls (Save) keep their own clicks
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 2) { dropGesture(); gesture = { kind: 'pinch', ...pinchState() }; canvas.setPointerCapture(e.pointerId); return; }
      if (touches.size > 2) return;
    }
    canvas.focus({ preventScroll: true });
    const port = e.target.closest('[data-port][data-dir="out"]');
    const handle = e.target.closest('[data-drag]');
    const edge = e.target.closest('[data-edge]');
    const nodeEl = e.target.closest('[data-node]');

    if (port) {
      const type = port.dataset.type;
      gesture = { kind: 'connect', from: { node: port.dataset.nodeId, port: port.dataset.portId }, type };
      $$('[data-port][data-dir="in"]', nodesEl).forEach((p) => {
        const ok = p.dataset.type === type && p.dataset.nodeId !== port.dataset.nodeId;
        p.classList.toggle('scale-125', ok); p.classList.toggle('opacity-30', !ok);
      });
    } else if (handle) {
      const n = doc.nodes.find((x) => x.id === nodeEl.dataset.node);
      select({ kind: 'node', id: n.id });
      gesture = { kind: 'node', node: n, el: nodeEl, sx: e.clientX, sy: e.clientY, ox: n.x, oy: n.y, before: snapshot(), moved: false };
    } else if (edge) {
      select({ kind: 'edge', id: edge.dataset.edge }); return;
    } else if (nodeEl) {
      select({ kind: 'node', id: nodeEl.dataset.node }); return;
    } else {
      gesture = { kind: 'pan', sx: e.clientX, sy: e.clientY, ox: view.x, oy: view.y, moved: false };
    }
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!gesture) return;
    if (gesture.kind === 'pinch') {
      // Two fingers: spread to zoom, move together to pan
      if (touches.size !== 2) return;
      const now = pinchState();
      view.x += now.x - gesture.x; view.y += now.y - gesture.y;
      zoomAt(view.k * (now.span / gesture.span), now.x, now.y);
      Object.assign(gesture, now);
    } else if (gesture.kind === 'pan') {
      view.x = gesture.ox + (e.clientX - gesture.sx); view.y = gesture.oy + (e.clientY - gesture.sy);
      gesture.moved ||= Math.hypot(e.clientX - gesture.sx, e.clientY - gesture.sy) > 3;
      applyView();
    } else if (gesture.kind === 'node') {
      const n = gesture.node;
      gesture.moved ||= Math.hypot(e.clientX - gesture.sx, e.clientY - gesture.sy) > 3; // selecting it isn't moving it
      if (!gesture.moved) return;
      n.x = Math.round(gesture.ox + (e.clientX - gesture.sx) / view.k);
      n.y = Math.round(gesture.oy + (e.clientY - gesture.sy) / view.k);
      gesture.el.style.left = `${n.x}px`; gesture.el.style.top = `${n.y}px`;
      renderEdges(); renderMinimap();
    } else if (gesture.kind === 'connect') {
      const a = portCenter(gesture.from.node, gesture.from.port, 'out');
      tempEdge = { d: curve(a, toCanvas(e.clientX, e.clientY)), color: PORT_TYPES[gesture.type].color };
      renderEdges();
    }
  });

  ['pointerup', 'pointercancel'].forEach((type) => window.addEventListener(type, (e) => touches.delete(e.pointerId))); // also when it ends off the canvas
  // A call or a system gesture can end a touch without a pointerup
  canvas.addEventListener('pointercancel', (e) => { touches.delete(e.pointerId); dropGesture(); });
  canvas.addEventListener('pointerup', (e) => {
    touches.delete(e.pointerId);
    if (!gesture) return;
    const g = gesture;
    dropGesture();
    if (g.kind === 'pan' && !g.moved) select(null);
    if (g.kind === 'connect') {
      const target = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-port][data-dir="in"]');
      if (target && target.dataset.nodeId !== g.from.node) {
        if (target.dataset.type !== g.type) {
          AIROV.toast(`Can't connect ${g.type} to ${target.dataset.type}. Both ends must carry the same kind of data.`, { tone: 'alert' });
        } else {
          const before = snapshot();
          doc.edges = doc.edges.filter((x) => !(x.to.node === target.dataset.nodeId && x.to.port === target.dataset.portId));
          doc.edges.push({ id: `e${++edgeSeq}`, from: g.from, to: { node: target.dataset.nodeId, port: target.dataset.portId } });
          commit(before); markDirty();
        }
      }
      renderEdges();
    }
  });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) zoomAt(view.k * Math.exp(-e.deltaY * 0.0025), e.clientX - r.left, e.clientY - r.top);
    else { view.x -= e.deltaX; view.y -= e.deltaY; applyView(); }
  }, { passive: false });

  // Parameter edits inside nodes
  nodesEl.addEventListener('focusin', (e) => { if (e.target.matches('[data-param]')) e.target.dataset.before = snapshot(); });
  nodesEl.addEventListener('change', (e) => {
    const input = e.target.closest('[data-param]'); if (!input) return;
    const n = doc.nodes.find((x) => x.id === input.closest('[data-node]').dataset.node);
    const key = input.dataset.param;
    let value = input.value.trim();
    if (input.type === 'number') { // left empty: the value it had; outside its limits: the nearest one inside
      value = value === '' || !Number.isFinite(Number(value)) ? n.params[key] : Number(value);
      if (input.min !== '') value = Math.max(Number(input.min), value);
      if (input.max !== '') value = Math.min(Number(input.max), value);
    }
    input.value = value;
    if (value === n.params[key]) return;
    n.params[key] = value;
    commit(input.dataset.before || snapshot()); input.dataset.before = snapshot();
    if (n.type === 'stream-input') renderStream();
    markDirty();
  });

  // Drag from the library
  library.addEventListener('dragstart', (e) => {
    const item = e.target.closest('[data-add]'); if (!item) return;
    e.dataTransfer.setData('text/x-airov-node', item.dataset.add); e.dataTransfer.effectAllowed = 'copy';
  });
  canvas.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('text/x-airov-node')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  canvas.addEventListener('drop', (e) => {
    const type = e.dataTransfer.getData('text/x-airov-node'); if (!type) return;
    e.preventDefault();
    const [x, y] = toCanvas(e.clientX, e.clientY);
    addNode(type, [x - NODE_W / 2, y - 20]);
  });
  library.addEventListener('click', (e) => { const item = e.target.closest('[data-add]'); if (item) addNode(item.dataset.add); });
  library.addEventListener('toggle', (e) => {
    const d = e.target.closest('[data-cat]'); if (!d || nodeSearch.value) return;
    d.open ? openCats.add(d.dataset.cat) : openCats.delete(d.dataset.cat);
  }, true);
  nodeSearch.addEventListener('input', renderLibrary);

  minimap.addEventListener('click', (e) => {
    const pt = minimap.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(minimap.getScreenCTM().inverse());
    view.x = canvas.clientWidth / 2 - p.x * view.k; view.y = canvas.clientHeight / 2 - p.y * view.k; applyView();
  });

  // Keyboard
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented) return; // already handled, e.g. Esc closing the type menu
    const typing = e.target.closest('input, textarea, [contenteditable]');
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if (mod && e.key.toLowerCase() === 'y' && !typing) { e.preventDefault(); redo(); }
    else if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && !typing && selection) { e.preventDefault(); deleteSelection(); }
    else if (e.key === 'Escape' && !typing) select(null);
  });

  /* ── Toolbar ─────────────────────────────────────────────────────────── */
  /* Workflow name: typing only changes the field. The name is saved when the
     Save CTA beside it is clicked (or Enter); Esc puts the saved name back.
     Hovering the name shows an outline and a "Click to rename" tip. */
  const nameChanged = () => nameInput.value.trim() !== doc.name;
  function renderNameBtn() {
    const changed = nameChanged(), empty = !nameInput.value.trim();
    nameBtn.hidden = !changed;
    nameBtn.disabled = empty;
    nameBtn.dataset.tip = empty ? 'Enter a name to save' : 'Save name';
    nameInput.toggleAttribute('data-dirty', changed);
  }
  function applyName() {
    const v = nameInput.value.trim();
    if (!v || v === doc.name) return false;
    const before = snapshot();
    doc.name = v; commit(before); doc.pubDirty = true;
    nameInput.value = v; renderNameBtn(); renderPublishState(); renderWorkflowList();
    return true;
  }
  function saveName() {
    if (!applyName()) return false;
    AIROV.toast(`Renamed to “${doc.name}”.`, { tone: 'success' });
    return true;
  }
  function cancelName() { nameInput.value = doc.name; renderNameBtn(); }

  function save() { applyName(); doc.dirty = false; renderSaveState(); renderWorkflowList(); AIROV.toast(`Saved “${doc.name}”.`, { tone: 'success' }); }
  function togglePanel(force) {
    const show = force ?? runPanel.hidden;
    runPanel.hidden = !show;
    $('[data-panel-toggle]').setAttribute('aria-pressed', String(show));
    $('[data-panel-toggle]').setAttribute('aria-label', show ? 'Hide run panel' : 'Show run panel');
    $('[data-panel-toggle]').dataset.tip = show ? 'Hide run panel' : 'Show run panel';
    if (!show) streamFeed?.stop(); else if (!$('[data-run-view="stream"]').hidden) startStreamFeed();
    requestAnimationFrame(renderMinimap);
  }

  $$('[data-run]').forEach((b) => b.addEventListener('click', () => run()));
  $('[data-save]').addEventListener('click', save);
  $('[data-publish]').addEventListener('click', () => {
    if (!doc.nodes.length) { AIROV.toast('Add nodes before publishing this workflow.', { tone: 'alert' }); return; }
    applyName();
    if (doc.published && !doc.pubDirty) { AIROV.toast(`“${doc.name}” version ${doc.version} is already published.`); return; }
    doc.version += 1; doc.published = true; doc.dirty = false; doc.pubDirty = false;
    renderSaveState(); renderPublishState(); renderWorkflowList();
    events.unshift({ time: AIROV.fmtClock().slice(0, 5), text: `${doc.name} published as version ${doc.version}` }); renderSideLists();
    AIROV.toast(`Published “${doc.name}” as version ${doc.version}.`, { tone: 'success' });
  });
  $('[data-undo]').addEventListener('click', undo);
  $('[data-redo]').addEventListener('click', redo);
  $$('[data-zoom]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.zoom === 'in') zoomAt(view.k * 1.2);
    if (b.dataset.zoom === 'out') zoomAt(view.k / 1.2);
    if (b.dataset.zoom === 'fit') fit();
  }));
  $('[data-auto]').addEventListener('click', (e) => {
    autoRun = e.currentTarget.getAttribute('aria-checked') !== 'true';
    e.currentTarget.setAttribute('aria-checked', String(autoRun));
    if (!autoRun) clearTimeout(autoTimer);
    AIROV.toast(autoRun ? 'Auto-run is on. The workflow runs after each change.' : 'Auto-run is off.');
  });
  $('[data-panel-toggle]').addEventListener('click', () => togglePanel());
  nameInput.addEventListener('input', renderNameBtn);
  nameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); if (saveName()) nameInput.blur(); }
    else if (e.key === 'Escape') { e.preventDefault(); cancelName(); nameInput.blur(); }
  });
  nameBtn.addEventListener('click', () => { if (saveName()) nameInput.blur(); });
  // Picking a type changes it at once (the workflow shows Unsaved), and Undo puts the old type back
  function setType(type) {
    typeMenu.close({ restoreFocus: true });
    if (type === doc.kind) return;
    const before = snapshot();
    doc.kind = type; commit(before);
    renderType(); markDirty();
  }
  typeList.addEventListener('click', (e) => {
    const item = e.target.closest('[data-type]');
    if (item) setType(item.dataset.type);
  });
  // New type: any type typed in the field. A name that matches a listed type (any letter case) picks that one;
  // a new one joins the list for the rest of the session.
  // Like the workflow name's Save CTA, the tick inside the field shows only once something is typed
  const otherBtn = $('[data-other-btn]', typeOther);
  typeOther.addEventListener('input', () => { otherBtn.hidden = !typeOther.elements.other.value.trim(); });
  typeOther.addEventListener('submit', (e) => {
    e.preventDefault();
    const value = typeOther.elements.other.value.trim().replace(/\s+/g, ' ');
    if (!value) return;
    const match = [...WF_TYPES, ...customTypes, doc.kind].find((t) => t.toLowerCase() === value.toLowerCase());
    if (!match) customTypes.push(value);
    typeOther.reset(); otherBtn.hidden = true;
    renderType();
    setType(match || value);
  });

  $('[data-workflow-list]').addEventListener('click', (e) => { const b = e.target.closest('[data-open]'); if (b && b.dataset.open !== doc.id) openWorkflow(b.dataset.open); });
  $('[data-new-workflow]').addEventListener('click', newWorkflow);

  $$('[data-side-tab]').forEach((tab) => tab.addEventListener('click', () => {
    $$('[data-side-tab]').forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
    $$('[data-side-panel]').forEach((p) => { p.hidden = p.dataset.sidePanel !== tab.dataset.sideTab; });
  }));
  // Model owners register, approve and retire models, so they start on the Models tab.
  if (operator.role === 'model-owner') $('[data-side-tab="models"]').click();
  $$('[data-run-tab]').forEach((tab) => tab.addEventListener('click', () => showRunTab(tab.dataset.runTab)));
  $('[data-log-clear]').addEventListener('click', () => { doc.logs = []; renderLog(); });
  $('[data-run-view="results"]').addEventListener('click', (e) => {
    const b = e.target.closest('[data-review]'); if (!b) return;
    const d = doc.results[Number(b.dataset.i)];
    d.review = d.review === b.dataset.review ? null : b.dataset.review;
    renderResults();
  });
  $('[data-run-view="stream"]').addEventListener('click', (e) => { if (e.target.closest('[data-add-stream]')) { addNode('stream-input', [40, -160]); fit(); } });

  /* Canvas tools (undo, zoom, fit) sit centred over the canvas rather than the whole toolbar,
     so they stay in the middle of the workspace whether or not the side panels show. */
  const toolbarEl = $('[data-editor-toolbar]');
  const canvasTools = $('[data-canvas-tools]');
  function centerCanvasTools() {
    Object.assign(canvasTools.style, { position: '', left: '', top: '', transform: '' });
    if (getComputedStyle(canvasTools).display === 'none') return;
    const tb = toolbarEl.getBoundingClientRect(), cv = canvas.getBoundingClientRect();
    const half = canvasTools.offsetWidth / 2, gap = 12;
    const minX = toolbarEl.firstElementChild.getBoundingClientRect().right - tb.left + gap + half;
    const maxX = toolbarEl.lastElementChild.getBoundingClientRect().left - tb.left - gap - half;
    if (maxX < minX) return; // too tight: leave them in the normal flow
    const x = Math.min(Math.max(cv.left + cv.width / 2 - tb.left, minX), maxX);
    Object.assign(canvasTools.style, { position: 'absolute', left: `${x}px`, top: '50%', transform: 'translate(-50%, -50%)' });
  }
  /* While the run panel is open, the toolbar's right group spans the panel's width so the Run
     button lines up with the panel's "Run" title; Publish and the toggle stay on the right. */
  const toolbarActions = $('[data-toolbar-actions]');
  function alignToolbarActions() {
    const runBtn = $('[data-run]');
    toolbarActions.style.width = ''; runBtn.style.marginRight = '';
    if (!runPanel.offsetWidth) return;
    const g = toolbarActions.getBoundingClientRect();
    const width = g.right - $('#run-title').getBoundingClientRect().left + (runBtn.getBoundingClientRect().left - g.left);
    if (width <= g.width) return;
    toolbarActions.style.width = `${width}px`; runBtn.style.marginRight = 'auto';
  }
  new ResizeObserver(() => { renderMinimap(); alignToolbarActions(); centerCanvasTools(); }).observe(canvas);
  document.fonts?.ready.then(() => { alignToolbarActions(); centerCanvasTools(); });

  // Shortcuts as this computer writes them (⌘ on a Mac)
  if (AIROV.isMac) {
    $('[data-undo]').dataset.tip = `Undo (${AIROV.shortcut('Ctrl+Z')})`;
    $('[data-redo]').dataset.tip = `Redo (${AIROV.shortcut('Ctrl+Shift+Z')})`;
    $('[data-canvas-hint]').textContent = 'Drag the background to pan. Hold ⌘ and scroll to zoom.';
    canvas.setAttribute('aria-label', canvas.getAttribute('aria-label').replace('hold Ctrl', 'hold Command'));
  }

  /* ── Start ───────────────────────────────────────────────────────────── */
  renderLibrary();
  renderSideLists();
  openWorkflow('subsea-survey');
})();
