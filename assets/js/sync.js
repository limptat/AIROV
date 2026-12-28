/* ──────────────────────────────────────────────────────────────────────────
   Sync page (prototype)

   Angular: SyncPage
     <app-sync-summary [status]>                       — this device, version, uptime, overall progress
     <app-sync-folders [folders] (pause) (pauseAll) (add)> — shared folders and their state; Pause all and Add folder in its header
     <app-sync-devices [devices] (add)>                — the other sites and how each is connected
     <app-sync-connectivity [connectivity]>            — relay, discovery, listen addresses
     <app-sync-events [events]>                        — newest first, with All / Devices / Folders / Problems tabs
     SyncService polls the sync service's REST API (or listens to its event stream) and exposes these as signals.

   Prototype: transfers move along every second; a few events arrive on their own.
   ────────────────────────────────────────────────────────────────────────── */
(() => {
  AIROV.initShell({ page: 'sync', defaultRole: 'viewer' });

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const S = structuredClone(AIROV.SYNC);
  S.device.started = AIROV.SYNC.device.started;
  const now = Date.now();
  S.events.forEach((e) => { e.at = now - e.ago * 60_000; });
  let eventFilter = 'all';

  const fmtGB = (gb) => (gb >= 100 ? `${AIROV.fmtNumber(Math.round(gb))} GB` : gb >= 1 ? `${gb.toFixed(1)} GB` : `${Math.max(1, Math.round(gb * 1024))} MB`);
  const fmtRate = (mb) => (mb >= 1 ? `${mb.toFixed(1)} MB/s` : `${Math.round(mb * 1024)} KB/s`);
  const fmtUptime = (ms) => { const m = Math.floor(ms / 60000); const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60); return d ? `${d}d ${h}h` : `${h}h ${m % 60}m`; };
  const fmtAgo = (ts) => { const m = Math.round((Date.now() - ts) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : `${Math.floor(m / 1440)} d ago`; };
  const { esc, morph } = AIROV;

  /* ── Summary ─────────────────────────────────────────────────────────── */
  $('[data-s="device-name"]').textContent = S.device.name;
  $('[data-s="device-id"]').textContent = S.device.id;
  Object.assign($('[data-s="device-id"]').dataset, { note: S.device.id, noteCut: '' });
  $('[data-s="version"]').textContent = S.device.version;
  $('[data-s="since"]').textContent = `Since ${new Date(S.device.started).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`;
  $('[data-copy-device]').addEventListener('click', (e) => AIROV.copy(S.device.id, e.currentTarget));

  function renderSummary() {
    $('[data-s="uptime"]').textContent = fmtUptime(Date.now() - S.device.started);
    const total = S.folders.reduce((n, f) => n + f.sizeGB, 0);
    const done = S.folders.reduce((n, f) => n + (f.sizeGB * f.progress) / 100, 0);
    const pct = total ? Math.floor((done / total) * 100) : 100;
    $('[data-s="overall"]').textContent = `${pct}%`;
    $('[data-s="remaining"]').textContent = pct >= 100 ? 'Everything up to date' : `${fmtGB(total - done)} to go`;
    const bar = $('[data-s="overall-bar"]');
    bar.querySelector('span').style.width = `${pct}%`;
    bar.setAttribute('aria-valuenow', pct);
    bar.dataset.tone = pct >= 100 ? 'done' : '';
  }

  /* ── Folders ─────────────────────────────────────────────────────────── */
  const STATUS = {
    synced: { pill: 'pill-live', label: 'Up to date' },
    syncing: { pill: 'pill-idle', label: 'Syncing' },
    paused: { pill: 'pill-idle', label: 'Paused' },
    error: { pill: 'pill-alert', label: 'Problem' },
  };
  const ICON = {
    folder: '<svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>',
    pause: '<svg class="size-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>',
    play: '<svg class="size-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 8 5.5Z"/></svg>',
    down: '<svg class="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M19 12l-7 7-7-7"/></svg>',
    up: '<svg class="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
  };

  const folderList = $('[data-folder-list]');
  function renderFolders() {
    $('[data-folder-count]').textContent = S.folders.length;
    $('[data-folders-empty]').hidden = S.folders.length > 0;
    morph(folderList, S.folders.map((f) => {
      const st = STATUS[f.status];
      const busy = f.status === 'syncing';
      const tone = f.status === 'synced' ? 'done' : f.status === 'error' ? 'alert' : f.status === 'paused' ? 'warn' : '';
      return `
      <li class="flex items-start gap-4 px-5 py-4" data-key="${f.id}">
        <span class="mt-0.5 grid size-10 shrink-0 place-items-center rounded-xl bg-sea/15 text-electric light:bg-sea/10 light:text-sea">${ICON.folder}</span>
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h3 class="truncate font-semibold">${esc(f.label)}</h3>
            <span class="pill ${st.pill} h-6 px-2.5 text-xs">${busy ? `<span class="live-dot text-electric light:text-sea"></span>` : ''}${st.label}${busy ? ` · ${Math.floor(f.progress)}%` : ''}</span>
          </div>
          <p class="mt-1 truncate font-mono text-xs text-ice/50">${esc(f.path)}</p>
          <div class="mt-3 progress" data-tone="${tone}" role="progressbar" aria-label="${esc(f.label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.floor(f.progress)}"><span style="width:${f.progress}%"></span></div>
          <p class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ice/55">
            <span>${fmtGB(f.sizeGB)}</span>
            <span>Shared with ${f.devices} device${f.devices === 1 ? '' : 's'}</span>
            ${busy ? `<span class="inline-flex items-center gap-1 font-mono text-electric light:text-sea">${ICON.down}${fmtRate(f.rate)}</span>` : ''}
            ${f.status === 'paused' ? '<span>Resume to carry on from where it stopped</span>' : ''}
          </p>
        </div>
        ${f.status === 'synced' ? '<span class="size-8 shrink-0" aria-hidden="true"></span>' : `<button type="button" class="btn btn-ghost btn-sm btn-icon shrink-0" data-folder-toggle="${f.id}" aria-label="${f.status === 'paused' ? 'Resume' : 'Pause'} ${esc(f.label)}" data-tip="${f.status === 'paused' ? 'Resume' : 'Pause'}">${f.status === 'paused' ? ICON.play : ICON.pause}</button>`}
      </li>`;
    }).join(''));
  }
  folderList.addEventListener('click', (e) => {
    const b = e.target.closest('[data-folder-toggle]');
    if (!b) return;
    const f = S.folders.find((x) => x.id === b.dataset.folderToggle);
    const resume = f.status === 'paused';
    f.status = resume ? 'syncing' : 'paused';
    f.rate = resume ? 8 + Math.random() * 20 : 0;
    addEvent('folder', 'StateChanged', `${f.label} ${resume ? 'resumed' : 'paused'}`);
    renderAll();
  });

  /* ── Devices ─────────────────────────────────────────────────────────── */
  const DEVICE = {
    online: { dot: 'bg-aqua light:bg-[#00A08E]', label: 'Online', pill: 'pill-live' },
    syncing: { dot: 'bg-electric light:bg-sea', label: 'Syncing', pill: 'pill-idle' },
    offline: { dot: 'bg-ice/30', label: 'Offline', pill: 'pill-idle' },
    waiting: { dot: 'bg-warn', label: 'Waiting', pill: 'pill-warn' },
  };
  function renderDevices() {
    $('[data-device-count]').textContent = S.devices.length;
    morph($('[data-device-list]'), S.devices.map((d) => {
      const st = DEVICE[d.status];
      const moving = d.status === 'syncing' || d.status === 'online';
      return `
      <li class="flex items-center gap-4 px-5 py-3.5" data-key="${esc(d.id)}">
        <span class="relative size-2.5 shrink-0 rounded-full ${st.dot}" aria-hidden="true"></span>
        <div class="min-w-0 flex-1">
          <p class="flex flex-wrap items-baseline gap-x-2"><span class="truncate font-semibold">${esc(d.name)}</span><span class="truncate text-[13px] text-ice/55">${esc(d.site)}</span></p>
          <p class="mt-0.5 flex flex-wrap gap-x-3 text-xs text-ice/50"><span class="font-mono">${esc(d.id)}</span><span>${d.status === 'offline' ? `Last seen ${d.lastSeen}` : d.status === 'waiting' ? 'Waiting for it to add this device' : esc(d.link)}</span></p>
        </div>
        ${moving ? `<span class="hidden shrink-0 gap-3 font-mono text-xs text-ice/60 sm:flex"><span class="inline-flex items-center gap-1" aria-label="Receiving ${fmtRate(d.down)}">${ICON.down}${fmtRate(d.down)}</span><span class="inline-flex items-center gap-1" aria-label="Sending ${fmtRate(d.up)}">${ICON.up}${fmtRate(d.up)}</span></span>` : ''}
        <span class="pill ${st.pill} h-6 shrink-0 px-2.5 text-xs">${st.label}</span>
      </li>`;
    }).join(''));
  }

  /* ── Connectivity ────────────────────────────────────────────────────── */
  const onOff = (on) => `<span class="pill ${on ? 'pill-live' : 'pill-idle'} h-6 px-2.5 text-xs">${on ? 'On' : 'Off'}</span>`;
  const C = S.connectivity;
  $('[data-c="relay"]').innerHTML = onOff(C.relay);
  $('[data-c="global"]').innerHTML = onOff(C.globalDiscovery);
  $('[data-c="local"]').innerHTML = onOff(C.localDiscovery);
  $('[data-c="listen-count"]').textContent = C.listen.length;
  $('[data-listen-list]').innerHTML = C.listen.map((a) => `<li class="truncate">${esc(a)}</li>`).join('');
  $('[data-listen-toggle]').addEventListener('click', (e) => {
    const open = e.currentTarget.getAttribute('aria-expanded') !== 'true';
    e.currentTarget.setAttribute('aria-expanded', String(open));
    $('[data-listen-panel]').hidden = !open;
  });

  /* ── Events ──────────────────────────────────────────────────────────── */
  const EVENT_TONE = { device: 'bg-electric light:bg-sea', folder: 'bg-aqua light:bg-[#00A08E]', system: 'bg-ice/35', error: 'bg-alert' };
  let eventSeq = S.events.length;
  S.events.forEach((e, i) => { e.id = `event-${i}`; });
  function addEvent(kind, type, text) {
    S.events.unshift({ id: `event-${eventSeq++}`, kind, type, text, at: Date.now() });
    S.events.length = Math.min(S.events.length, 60);
    renderEvents();
  }
  function renderEvents() {
    const shown = S.events.filter((e) => eventFilter === 'all' || e.kind === eventFilter);
    morph($('[data-event-list]'), shown.length ? shown.map((e) => `
      <li class="relative flex gap-3 py-2.5 pl-1" data-key="${e.id}">
        <span class="mt-1.5 size-2 shrink-0 rounded-full ${EVENT_TONE[e.kind]}" aria-hidden="true"></span>
        <div class="min-w-0 flex-1">
          <p class="text-sm leading-snug ${e.kind === 'error' ? 'text-alert' : ''}">${esc(e.text)}</p>
          <p class="mt-0.5 flex gap-2 text-xs text-ice/45"><span>${fmtAgo(e.at)}</span><span class="truncate font-mono">${esc(e.type)}</span></p>
        </div>
      </li>`).join('')
      : `<li class="py-8 text-center text-sm text-ice/50">${eventFilter === 'error' ? 'No problems. Everything is syncing as it should.' : 'Nothing here yet.'}</li>`);
  }
  $$('[data-event-filter]').forEach((tab) => tab.addEventListener('click', () => {
    eventFilter = tab.dataset.eventFilter;
    $$('[data-event-filter]').forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
    renderEvents();
  }));

  /* ── Pause all / Resume all ──────────────────────────────────────────────
     Follows the folders: while any is syncing it pauses them; once all that can move are paused it resumes them;
     with everything up to date there is nothing to pause, so it is greyed out. */
  const pauseAll = $('[data-pause-all]');
  const someFolder = (status) => S.folders.some((f) => f.status === status);
  function renderPauseAll() {
    const resume = !someFolder('syncing') && someFolder('paused');
    pauseAll.disabled = !someFolder('syncing') && !resume;
    $('[data-pause-label]').textContent = resume ? 'Resume all' : 'Pause all';
    $('[data-pause-icon]').toggleAttribute('hidden', resume); $('[data-resume-icon]').toggleAttribute('hidden', !resume);
  }
  pauseAll.addEventListener('click', () => {
    const pause = someFolder('syncing');
    S.folders.forEach((f) => {
      if (pause && f.status === 'syncing') { f.status = 'paused'; f.rate = 0; }
      if (!pause && f.status === 'paused') { f.status = 'syncing'; f.rate = 6 + Math.random() * 24; }
    });
    addEvent('system', 'StateChanged', pause ? 'All folders paused on this device' : 'All folders resumed');
    AIROV.toast(pause ? 'Sync paused. Nothing is sent or received until you resume.' : 'Sync resumed.', { tone: pause ? 'info' : 'success' });
    renderAll();
  });

  // A field's message, shown and hidden together with its red outline. `on` can also be the message itself.
  function fieldError(input, message, on) {
    message.hidden = !on;
    if (typeof on === 'string') message.textContent = on;
    on ? input.setAttribute('aria-invalid', 'true') : input.removeAttribute('aria-invalid');
    if (on) input.focus();
  }

  /* ── Add folder ──────────────────────────────────────────────────────── */
  const folderDialog = $('[data-folder-dialog]');
  const folderForm = $('[data-folder-form]');
  const folderError = (on) => fieldError(folderForm.elements.label, $('[data-folder-error]'), on);
  folderForm.elements.label.addEventListener('input', () => folderError(false));
  $('[data-add-folder]').addEventListener('click', () => {
    folderForm.reset();
    folderError(false);
    $('[data-folder-devices]').innerHTML = S.devices.map((d, i) => `
      <label class="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-ice/[0.04]">
        <input type="checkbox" name="device" value="${i}" ${d.status !== 'offline' ? 'checked' : ''} class="size-4 accent-sea" />
        <span class="min-w-0 flex-1 truncate">${esc(d.name)}</span>
        <span class="text-xs text-ice/45">${DEVICE[d.status].label}</span>
      </label>`).join('');
    AIROV.openDialog(folderDialog);
  });
  folderForm.addEventListener('submit', (e) => {
    const label = folderForm.elements.label.value.trim();
    if (!label) { e.preventDefault(); folderError(true); return; }
    const devices = $$('input[name="device"]:checked', folderForm).length;
    const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'folder';
    S.folders.unshift({ id: `${slug}-${Date.now()}`, label, path: folderForm.elements.path.value.trim() || `/data/airov/${slug}`, devices, sizeGB: 1.6 + Math.random() * 6, status: devices ? 'syncing' : 'synced', progress: devices ? 0 : 100, rate: devices ? 18 : 0 });
    addEvent('folder', 'FolderAdded', `${label} shared with ${devices} device${devices === 1 ? '' : 's'}`);
    AIROV.toast(`${label} added. ${devices ? 'Syncing has started.' : 'Tick a device to start syncing it.'}`, { tone: 'success' });
    renderAll();
  });

  /* ── Add device ──────────────────────────────────────────────────────── */
  const deviceDialog = $('[data-device-dialog]');
  const deviceForm = $('[data-device-form]');
  const ID_PATTERN = /^[A-Z2-7]{7}(-[A-Z2-7]{7}){7}$/;
  const deviceError = (on) => fieldError(deviceForm.elements.id, $('[data-device-error]'), on);
  deviceForm.elements.id.addEventListener('input', () => deviceError(false));
  // The ID field is two rows tall so a whole ID fits, but it is one value: Enter adds the device, as in any other field
  deviceForm.elements.id.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); deviceForm.requestSubmit(); } });
  $('[data-add-device]').addEventListener('click', () => {
    deviceForm.reset();
    deviceError(false);
    AIROV.openDialog(deviceDialog);
  });
  deviceForm.addEventListener('submit', (e) => {
    const id = deviceForm.elements.id.value.trim().toUpperCase().replace(/\s+/g, '');
    if (!ID_PATTERN.test(id)) { e.preventDefault(); deviceError('That doesn\'t look like a device ID: it\'s 8 groups of 7 letters and digits, separated by dashes.'); return; }
    const short = `${id.slice(0, 7)}-…-${id.slice(-4)}`;
    if (S.devices.some((d) => d.id === short)) { e.preventDefault(); deviceError('This device is already on the list.'); return; }
    const name = deviceForm.elements.name.value.trim() || `Device ${id.slice(0, 7)}`;
    S.devices.push({ id: short, name, site: 'New device', link: '—', status: 'waiting', down: 0, up: 0, lastSeen: 'never' });
    addEvent('device', 'DeviceAdded', `${name} added. Waiting for it to add this device`);
    AIROV.toast(`${name} added. Add this device on its Sync page to connect them.`, { tone: 'success' });
    renderAll();
  });

  /* ── Live simulation ─────────────────────────────────────────────────── */
  function tick() {
    S.folders.forEach((f) => {
      if (f.status !== 'syncing') return;
      f.rate = Math.max(2, f.rate + (Math.random() - 0.5) * 4);
      f.progress = Math.min(100, f.progress + ((f.rate / 1024) / f.sizeGB) * 100 * 6); // prototype: 6× real time
      if (f.progress >= 100) {
        f.status = 'synced'; f.rate = 0;
        addEvent('folder', 'FolderCompletion', `${f.label} is up to date on every device`);
      }
    });
    S.devices.forEach((d) => {
      if (d.status === 'syncing') d.down = Math.max(1, d.down + (Math.random() - 0.5) * 5);
    });
    renderAll();
  }
  // The devices that send files are Syncing while a folder is, and just Online once all are paused or up to date
  const senders = S.devices.filter((d) => d.status === 'syncing');
  function settleDevices() {
    const moving = someFolder('syncing');
    senders.forEach((d) => {
      if (moving === (d.status === 'syncing')) return;
      d.status = moving ? 'syncing' : 'online'; d.down = moving ? 8 + Math.random() * 24 : 0;
    });
  }
  function renderAll() { settleDevices(); renderSummary(); renderFolders(); renderPauseAll(); renderDevices(); renderEvents(); }

  renderAll();
  setInterval(tick, 1000);
  // A device comes back after a while, like a vessel regaining its satellite link
  setTimeout(() => {
    const d = S.devices.find((x) => x.status === 'offline');
    if (!d) return;
    d.status = 'online'; d.link = 'Relay'; d.up = 0.2;
    addEvent('device', 'DeviceConnected', `${d.name} is back online through the relay`);
  }, 25000);
})();
