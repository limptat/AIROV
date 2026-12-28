/* ──────────────────────────────────────────────────────────────────────────
   Pilot console (prototype)

   States:  idle → waiting (session open, no signal) → live ⇄ error (player can't connect)
   Angular: PilotConsolePage + PilotSessionService
     session = signal<PilotSession | null>(null)
     start()  → POST /sessions          → { id, rtmpUrl, streamKey }
     end()    → DELETE /sessions/:id
     status   ← OME / ingest webhooks or polling (waiting | live)
     player errors come from <app-stream-player> (OvenPlayer 'error' event)
   ────────────────────────────────────────────────────────────────────────── */
(() => {
  AIROV.initShell({ page: 'pilot', defaultRole: 'pilot' });

  const STORE = 'airov.pilotSession';
  const RTMP_URL = 'rtmp://localhost:1935/app';
  const ENCODER_CONNECT_MS = 5000; // prototype: pretend the encoder connects after 5 s

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  const idleView = $('[data-view="idle"]');
  const sessionView = $('[data-view="session"]');
  const proto = $('[data-proto]');
  const hud = $('[data-hud]');
  const overlays = { waiting: $('[data-overlay="waiting"]'), error: $('[data-overlay="error"]') };
  const playerStatus = $('[data-player-status]');
  const sessionStatus = $('[data-session-status]');
  const revealBtn = $('[data-reveal]');
  const endDialog = $('[data-end-dialog]');
  const retryBtn = $('[data-retry]');
  const feedCanvas = $('[data-feed]');
  const feed = AIROV.createFeed(feedCanvas, { seed: 'pilot-console', scene: 'pipeline' });

  let session = load();
  let revealed = false;
  let connectTimer = 0;
  const viewers = 2 + Math.floor(Math.random() * 4);

  function load() { try { return JSON.parse(sessionStorage.getItem(STORE)); } catch { return null; } }
  function save() {
    try { session ? sessionStorage.setItem(STORE, JSON.stringify(session)) : sessionStorage.removeItem(STORE); } catch {}
  }

  /* ── Actions ─────────────────────────────────────────────────────────── */
  function start() {
    const id = AIROV.uuid();
    session = { id, key: `rov-${id}`, started: Date.now(), state: 'waiting', liveSince: null };
    revealed = false;
    save(); render();
    AIROV.toast('Session started. Connect your encoder to go live.', { tone: 'success' });
    scheduleConnect();
  }

  function scheduleConnect() {
    clearTimeout(connectTimer);
    connectTimer = setTimeout(() => { if (session?.state === 'waiting') setState('live'); }, ENCODER_CONNECT_MS);
  }

  function setState(state) {
    if (!session) return;
    session.state = state;
    if (state === 'live' && !session.liveSince) session.liveSince = Date.now();
    if (state === 'waiting') { session.liveSince = null; scheduleConnect(); }
    save(); render();
  }

  function end() {
    clearTimeout(connectTimer);
    session = null;
    save(); render();
    AIROV.toast('Session ended. The stream key no longer works.');
  }

  /* ── Rendering ───────────────────────────────────────────────────────── */
  const dot = '<span class="live-dot"></span>';
  const mask = (value, first = 12) => (revealed ? value : `${value.slice(0, first)}${'•'.repeat(8)}${value.slice(-4)}`);

  function render() {
    idleView.hidden = Boolean(session);
    sessionView.hidden = !session;
    proto.hidden = !session;
    if (!session) { feed.stop(); return; }

    const { state } = session;
    $('[data-value="rtmp"]').textContent = RTMP_URL;
    // The session ID and the stream name hold the key, so they are hidden and shown with it
    $('[data-value="key"]').textContent = mask(session.key);
    $('[data-value="session"]').textContent = mask(session.id, 8);
    $('[data-value="stream"]').textContent = mask(session.key);
    $('[data-started]').textContent = `Started at ${AIROV.fmtClock(new Date(session.started)).slice(0, 5)}`;
    // eye = show, crossed-out eye = hide (SVGs have no .hidden property, so set the attribute)
    revealBtn.querySelector('[data-eye]').toggleAttribute('hidden', revealed);
    revealBtn.querySelector('[data-eye-off]').toggleAttribute('hidden', !revealed);
    revealBtn.dataset.tip = revealed ? 'Hide key' : 'Show key';
    revealBtn.setAttribute('aria-pressed', String(revealed));

    overlays.waiting.hidden = state !== 'waiting';
    overlays.error.hidden = state !== 'error';
    hud.hidden = state !== 'live';

    if (state === 'live') feed.start();
    else { feed.stop(); if (state === 'error') feed.frame(); else clearCanvas(); }

    const player = {
      waiting: ['pill pill-idle', 'No signal'],
      live: ['pill pill-live', `${dot}Low latency, 0.8 s delay`],
      error: ['pill pill-alert', 'Player disconnected'],
    }[state];
    playerStatus.className = player[0];
    playerStatus.innerHTML = player[1];

    const ingest = state === 'waiting' ? ['pill pill-warn', `${dot}Waiting for signal`] : ['pill pill-live', `${dot}Live`];
    sessionStatus.className = ingest[0];
    sessionStatus.innerHTML = ingest[1];

    $$('[data-proto-state]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.protoState === state)));
    tick();
  }

  function clearCanvas() {
    const ctx = feedCanvas.getContext('2d');
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, feedCanvas.width, feedCanvas.height);
  }

  // Once a second: uptime, bitrate and HUD readings
  function tick() {
    if (!session) return;
    const live = session.state !== 'waiting' && session.liveSince;
    const stat = (name, value) => { $(`[data-stat="${name}"]`).textContent = value; };
    stat('uptime', live ? AIROV.fmtDuration(Date.now() - session.liveSince) : '—');
    stat('bitrate', live ? `${(4.6 + Math.random() * 0.5).toFixed(1)} Mbps` : '—');
    stat('resolution', live ? '1920 × 1080' : '—');
    stat('viewers', live ? String(viewers) : '—');
    if (session.state === 'live') {
      const t = Date.now() / 1000;
      $('[data-hud-clock]').textContent = AIROV.fmtClock();
      $('[data-hud-depth]').textContent = `${AIROV.fmtNumber((1320 + Math.sin(t / 7) * 1.8).toFixed(1))} m`;
      $('[data-hud-heading]').textContent = `${Math.round(214 + Math.sin(t / 11) * 3)}°`;
      $('[data-hud-pitch]').textContent = `${(-2 + Math.sin(t / 5) * 0.6).toFixed(1)}°`;
    }
  }
  setInterval(tick, 1000);

  /* ── Events ──────────────────────────────────────────────────────────── */
  $('[data-start]').addEventListener('click', start);
  $('[data-end]').addEventListener('click', () => AIROV.openDialog(endDialog));
  endDialog.addEventListener('close', () => { if (endDialog.returnValue === 'end') end(); });

  revealBtn.addEventListener('click', () => { revealed = !revealed; render(); });

  $$('[data-copy]').forEach((button) => {
    button.addEventListener('click', () => {
      const values = { rtmp: RTMP_URL, key: session.key, session: session.id, stream: session.key }; // stream name = the key
      AIROV.copy(values[button.dataset.copy], button);
    });
  });

  retryBtn.addEventListener('click', () => {
    retryBtn.disabled = true;
    const label = retryBtn.lastChild; const original = label.textContent;
    label.textContent = ' Retrying…';
    setTimeout(() => { retryBtn.disabled = false; label.textContent = original; setState('live'); }, 1200);
  });

  $$('[data-proto-state]').forEach((b) => b.addEventListener('click', () => setState(b.dataset.protoState)));

  render();
  if (session?.state === 'waiting') scheduleConnect();
})();
