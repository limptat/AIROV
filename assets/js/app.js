/* ──────────────────────────────────────────────────────────────────────────
   AIROV shared runtime (prototype)

   Angular mapping
     session      → SessionService (auth guard + current operator)
     initShell    → <app-header> component inputs (page, operator)
     initUserMenu → <app-user-menu>: CDK Menu (cdkMenuTriggerFor + cdkMenu / cdkMenuItem)
     ROLES        → the Role type, its labels and the page each role opens on
     addRoleSwitch → part of <app-user-menu>, in the demo only: cdkMenuItemRadio, SessionService.switchRole(role)
     initMenu     → the same menu behaviour for any other menu button (e.g. the Vision workflow type)
     initTabs     → CDK / ARIA tabs: arrow keys between tabs, set up for every role="tablist"
     openDialog   → CDK Dialog (or a <dialog> with showModal)
     initNotes    → an [appNote] directive on CDK Overlay
     toast       → ToastService + <app-toast-outlet>
     morph        → nothing: Angular's @for … track does it
     copy         → ClipboardService / cdk Clipboard
     rng / hash   → only needed for mock data; drop with a real API
   ────────────────────────────────────────────────────────────────────────── */
(() => {
  const KEY = 'airov.operator';
  const DEMO_NAME = 'Demo operator';

  /* ── Roles ───────────────────────────────────────────────────────────────
     home: the page a role opens on. Surveyors review AI results and model owners manage models, both in Vision.
     A signed-in account has one role. The demo has all four: the account menu switches between them. */
  const ROLES = {
    pilot: { label: 'Pilot', home: 'pilot.html' },
    surveyor: { label: 'Surveyor', home: 'vision.html' },
    'model-owner': { label: 'Model owner', home: 'vision.html' },
    viewer: { label: 'Viewer', home: 'viewer.html' },
  };
  const ROLE_LABEL = Object.fromEntries(Object.entries(ROLES).map(([key, r]) => [key, r.label]));
  const ROLE_HOME = Object.fromEntries(Object.entries(ROLES).map(([key, r]) => [key, r.home]));

  const prefersReducedMotion = () =>
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  /* ── Session ─────────────────────────────────────────────────────────────
     Kept for this browser session (sessionStorage): who is signed in, or the demo and its role. Sign out forgets it.
     { user: 'aisha.rahman', name: 'Aisha Rahman', role: 'pilot', demo: false }  or  { name: 'Demo operator', role: 'viewer', demo: true } */
  const session = {
    get() { try { return JSON.parse(sessionStorage.getItem(KEY)); } catch { return null; } },
    set(value) { try { sessionStorage.setItem(KEY, JSON.stringify(value)); } catch {} },
    clear() { try { sessionStorage.removeItem(KEY); } catch {} },
  };
  // Older builds could remember the operator on this device for 14 days; drop it.
  try { localStorage.removeItem(KEY); } catch {}

  // Text typed by people, made safe to put in HTML
  const esc = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function initials(name = '') {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    const first = parts[0][0];
    const second = parts.length > 1 ? parts[parts.length - 1][0] : (parts[0][1] || '');
    return (first + second).toUpperCase();
  }

  /* ── App header ──────────────────────────────────────────────────────── */
  function initShell({ page, defaultRole = 'viewer' } = {}) {
    // Pages opened directly (without the login page) are the demo too, so they can be reviewed.
    const operator = session.get() || { name: DEMO_NAME, role: defaultRole, demo: true };

    document.querySelectorAll('[data-operator-name]').forEach((el) => { el.textContent = operator.name; });
    document.querySelectorAll('[data-operator-role]').forEach((el) => { el.textContent = ROLE_LABEL[operator.role] || operator.role; });
    // The header avatar shows the operator's role icon (controller = Pilot, clipboard = Surveyor, chip = Model owner,
    // eye = Viewer); initials only if the role is unknown.
    document.querySelectorAll('[data-operator-avatar]').forEach((el) => {
      const icon = ROLE_ICON[operator.role];
      if (icon) el.innerHTML = icon.replace('size-3.5', 'size-4'); else el.textContent = initials(operator.name);
    });
    document.querySelectorAll('[data-operator-role-icon]').forEach((el) => { el.innerHTML = ROLE_ICON[operator.role] || ''; });

    document.querySelectorAll('[data-nav]').forEach((link) => {
      if (link.dataset.nav === page) link.setAttribute('aria-current', 'page');
      const roles = link.dataset.roles?.split(' ');
      if (roles && !roles.includes(operator.role)) link.hidden = true;
    });

    // Fleet status in the header: how many vehicles are streaming now (from the mock streams on this prototype)
    const live = window.AIROV.STREAMS?.length ?? 0;
    document.querySelectorAll('[data-fleet-status]').forEach((el) => {
      el.classList.toggle('pill-live', live > 0);
      el.classList.toggle('pill-idle', !live);
      el.querySelector('[data-fleet-count]').textContent = live ? `${live} live` : 'No active streams';
      el.querySelector('.live-dot').hidden = !live;
      // The name starts with the words on the pill, so voice control finds it by what it says
      const text = live ? `${live} live: vehicles streaming now` : 'No active streams';
      if (page === 'viewer') { // already here: just a label, not a link
        el.removeAttribute('href'); el.removeAttribute('data-tip'); el.classList.remove('hover:border-aqua/60');
      } else el.setAttribute('aria-label', `${text}. Open the Fleet viewer`);
    });

    document.querySelectorAll('[data-user-menu]').forEach((el) => { if (operator.demo) addRoleSwitch(el, operator); initUserMenu(el); });
    initStrips();
    initNotes();
    document.querySelectorAll('[role="tablist"]').forEach(initTabs);

    document.querySelectorAll('[data-sign-out]').forEach((button) => {
      button.addEventListener('click', () => { session.clear(); window.location.href = AIROV.colorMode.carry('login.html'); });
    });

    return operator;
  }

  /* ── Strips: rows of links or tabs that scroll sideways on narrow screens (.strip) ──
     Brings the current item into view and marks the edges that hide more (data-fade), which the stylesheet fades out. */
  function initStrips() {
    document.querySelectorAll('.strip').forEach((strip) => {
      const fade = () => {
        const max = strip.scrollWidth - strip.clientWidth;
        const start = strip.scrollLeft > 2, end = strip.scrollLeft < max - 2;
        strip.dataset.fade = max < 3 ? 'none' : start && end ? 'both' : start ? 'start' : 'end';
      };
      const show = (item) => {
        if (!item || strip.scrollWidth <= strip.clientWidth) return;
        const a = item.getBoundingClientRect(), b = strip.getBoundingClientRect();
        strip.scrollLeft += a.left + a.width / 2 - (b.left + b.width / 2);
      };
      const refresh = () => { show(strip.querySelector('[aria-current="page"], [aria-selected="true"]')); fade(); };
      refresh();
      strip.addEventListener('scroll', fade, { passive: true });
      strip.addEventListener('click', (e) => show(e.target.closest('[role="tab"]')));
      if (window.ResizeObserver) new ResizeObserver(refresh).observe(strip);
      document.fonts?.ready.then(refresh);
    });
  }

  /* ── Tabs (role="tablist") ────────────────────────────────────────────────
     ← → Home End move to another tab and open it; Tab goes on to what the tab shows. */
  function initTabs(list) {
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    const roving = () => tabs.forEach((t) => { t.tabIndex = t.getAttribute('aria-selected') === 'true' ? 0 : -1; });
    roving();
    new MutationObserver(roving).observe(list, { subtree: true, attributeFilter: ['aria-selected'] });
    list.addEventListener('keydown', (e) => {
      const i = tabs.indexOf(document.activeElement);
      const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
      if (i < 0 || to === undefined) return;
      e.preventDefault();
      const tab = tabs[(to + tabs.length) % tabs.length];
      tab.click(); tab.focus();
    });
  }

  /* ── Dialogs ─────────────────────────────────────────────────────────────
     Opens a <dialog> with no answer in it, so closing it with Esc never repeats the last one.
     A button with data-dialog-close closes the dialog it is in and does nothing else (Cancel in a form:
     it isn't a submit button, so Enter in a field presses the form's main button). */
  function openDialog(dialog) {
    if (dialog.open) return;
    dialog.returnValue = '';
    dialog.showModal();
  }
  document.addEventListener('click', (e) => { e.target.closest?.('[data-dialog-close]')?.closest('dialog')?.close(''); });

  /* ── Notes ───────────────────────────────────────────────────────────────
     A tooltip for text rather than a button: what a value means (data-note), or a name that is cut short with … (data-note
     with data-note-cut: it shows only while the name is cut). It looks like data-tip, but it wraps, stays inside the window,
     and a panel that scrolls can't cut it off. */
  function initNotes() {
    const tip = document.createElement('div');
    tip.className = 'tip-note';
    tip.hidden = true;
    tip.setAttribute('aria-hidden', 'true'); // screen readers get the text from the element itself
    let about = null;
    const hide = () => { about = null; tip.hidden = true; };
    const show = (el) => {
      hide();
      if ('noteCut' in el.dataset && el.scrollWidth <= el.clientWidth) return;
      about = el;
      tip.textContent = el.dataset.note;
      (el.closest('dialog') || document.body).append(tip);
      tip.hidden = false;
      const r = el.getBoundingClientRect(), gap = 6, edge = 8;
      const x = Math.min(Math.max(r.left, edge), document.documentElement.clientWidth - tip.offsetWidth - edge);
      const below = r.bottom + gap + tip.offsetHeight + edge <= window.innerHeight;
      tip.style.left = `${x}px`;
      tip.style.top = `${below ? r.bottom + gap : r.top - gap - tip.offsetHeight}px`;
    };
    document.addEventListener('pointerover', (e) => {
      const el = e.pointerType === 'touch' ? null : e.target.closest?.('[data-note]');
      if (!el) hide(); else if (el !== about) show(el);
    });
    document.documentElement.addEventListener('pointerleave', hide);
    for (const type of ['pointerdown', 'keydown', 'scroll', 'wheel']) document.addEventListener(type, hide, { capture: true, passive: true });
  }

  /* ── Demo: switch role, in the account menu ──────────────────────────────
     The four demo roles above Sign out, the current one ticked. Another role opens on its own page, whatever page the
     switch was made from. As on Smart GeoRisk. A signed-in account doesn't get this: its role comes with the account. */
  function addRoleSwitch(root, operator) {
    const menu = root.querySelector('[data-user-menu-panel] [role="menu"]');
    if (!menu) return;
    const group = document.createElement('div');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Switch role (demo)');
    group.innerHTML = `
      <p class="px-2.5 pt-1.5 pb-1 text-xs font-medium text-ice/55" aria-hidden="true">Switch role (demo)</p>
      ${Object.entries(ROLES).map(([key, r]) => `
      <button type="button" role="menuitemradio" aria-checked="${key === operator.role}" class="menu-item aria-checked:bg-sea/15 aria-checked:text-ice light:aria-checked:bg-sea/[0.08]" data-switch-role="${key}">
        <span class="grid size-6 shrink-0 place-items-center rounded-md bg-sea text-white" aria-hidden="true">${ROLE_ICON[key]}</span>
        <span class="flex-1">${r.label}</span>
        ${key === operator.role ? '<svg class="size-4 shrink-0 text-electric light:text-sea" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>' : ''}
      </button>`).join('')}`;
    const line = document.createElement('div');
    line.className = '-mx-1.5 my-1.5 h-px bg-ice/[0.08]';
    line.setAttribute('role', 'separator');
    menu.prepend(group, line);
    group.addEventListener('click', (e) => {
      const role = e.target.closest('[data-switch-role]')?.dataset.switchRole;
      if (!role) return;
      session.set({ name: operator.name, role, demo: true });
      window.location.href = AIROV.colorMode.carry(ROLES[role].home);
    });
  }

  // One icon per role: the account button, its menu and the demo's role list
  const ROLE_ICON = {
    pilot: '<svg class="size-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 11h4M8 9v4M15 12h.01M18 10h.01"/><path d="M17.32 5H6.68a4 4 0 0 0-3.98 3.59C2.6 9.42 2 14.46 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.41-1.41A2 2 0 0 1 9.83 16h4.34a2 2 0 0 1 1.41.59L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.55-.6-6.58-.69-7.26A4 4 0 0 0 17.32 5z"/></svg>',
    surveyor: '<svg class="size-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/></svg>',
    'model-owner': '<svg class="size-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="16" height="16" x="4" y="4" rx="2"/><rect width="8" height="8" x="8" y="8" rx="1"/><path d="M7 2v2M12 2v2M17 2v2M7 20v2M12 20v2M17 20v2M2 7h2M2 12h2M2 17h2M20 7h2M20 12h2M20 17h2"/></svg>',
    viewer: '<svg class="size-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/></svg>',
  };

  /* ── Menus (menu button pattern) ─────────────────────────────────────────
     The user menu ([data-user-menu-trigger] + [data-user-menu-panel]), and any other menu
     ([data-menu-trigger] + [data-menu-panel]) set up with AIROV.initMenu(root, { onOpen, onClose }), which returns { open, close }.
     Click or Enter / Space / ↓ opens it (keyboard focuses the first item).
     ↑ ↓ Home End move between items (a text field in the menu, [data-menu-input], is one of the stops; Home and End
     stay in the field while typing). Esc, Tab, or a click outside closes it. */
  function initUserMenu(root, { onOpen, onClose } = {}) {
    const trigger = root.querySelector('[data-user-menu-trigger], [data-menu-trigger]');
    const panel = root.querySelector('[data-user-menu-panel], [data-menu-panel]');
    if (!trigger || !panel) return null;
    const items = () => [...panel.querySelectorAll('[role^="menuitem"]:not([disabled]), [data-menu-input]')];

    const open = (focusItem) => {
      panel.hidden = false;
      trigger.setAttribute('aria-expanded', 'true');
      onOpen?.();
      if (focusItem === 'first') items()[0]?.focus();
      if (focusItem === 'last') items().at(-1)?.focus();
    };
    const close = ({ restoreFocus = false } = {}) => {
      if (panel.hidden) return;
      panel.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
      onClose?.();
      if (restoreFocus) trigger.focus();
    };

    // event.detail is 0 when the click came from the keyboard (Enter / Space)
    trigger.addEventListener('click', (e) => (panel.hidden ? open(e.detail === 0 ? 'first' : null) : close()));
    trigger.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); open('first'); }
      if (e.key === 'ArrowUp') { e.preventDefault(); open('last'); }
      if (e.key === 'Escape' && !panel.hidden) { e.preventDefault(); close(); } // opened by mouse, focus still on the trigger
    });

    panel.addEventListener('keydown', (e) => {
      const list = items();
      const i = list.indexOf(document.activeElement);
      const typing = e.target.matches('input, textarea');
      if (e.key === 'Escape') { e.preventDefault(); close({ restoreFocus: true }); }
      else if (e.key === 'Tab') close();
      else if (e.key === 'ArrowDown') { e.preventDefault(); list[(i + 1) % list.length]?.focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); list[i <= 0 ? list.length - 1 : i - 1]?.focus(); }
      else if (e.key === 'Home' && !typing) { e.preventDefault(); list[0]?.focus(); }
      else if (e.key === 'End' && !typing) { e.preventDefault(); list.at(-1)?.focus(); }
    });

    document.addEventListener('pointerdown', (e) => { if (!root.contains(e.target)) close(); });
    root.addEventListener('focusout', (e) => { if (e.relatedTarget && !root.contains(e.relatedTarget)) close(); });
    return { open, close };
  }

  /* ── Lists that keep changing ────────────────────────────────────────────
     morph(el, html) brings what is inside el in line with new HTML, touching only what differs. What stays keeps its
     keyboard focus, hover, text selection and transitions, and a press that spans an update still counts as a click.
     Give the items of a list a data-key, so one added on top doesn't rewrite the rest.
     Angular: @for (item of items; track item.id) does this. */
  function morph(el, html) {
    const next = document.createElement('template');
    next.innerHTML = html;
    morphChildren(el, next.content);
  }
  function morphChildren(from, to) {
    const keyOf = (node) => node.dataset?.key;
    const keys = new Set([...to.children].map(keyOf).filter(Boolean));
    const keyed = new Map();
    [...from.children].forEach((node) => { const key = keyOf(node); if (key) keys.has(key) ? keyed.set(key, node) : node.remove(); });
    let at = from.firstChild;
    [...to.childNodes].forEach((want) => {
      const key = keyOf(want);
      const have = key ? keyed.get(key) : at;
      if (!have || have.nodeName !== want.nodeName || (!key && keyOf(have))) { from.insertBefore(want, at); return; }
      if (have === at) at = at.nextSibling; else from.insertBefore(have, at);
      if (want.nodeType !== Node.ELEMENT_NODE) { if (have.nodeValue !== want.nodeValue) have.nodeValue = want.nodeValue; return; }
      [...have.attributes].forEach(({ name }) => { if (!want.hasAttribute(name)) have.removeAttribute(name); });
      [...want.attributes].forEach(({ name, value }) => { if (have.getAttribute(name) !== value) have.setAttribute(name, value); });
      morphChildren(have, want);
    });
    while (at) { const next = at.nextSibling; at.remove(); at = next; }
  }

  /* ── Photos ──────────────────────────────────────────────────────────────
     Square, centred crop at 192 px: enough for the face registry, small enough to keep on the device.
     Null when there is no picture yet, or the image has no size. */
  function thumbnail(img, { mirror = false } = {}) {
    const w = img.videoWidth || img.naturalWidth, h = img.videoHeight || img.naturalHeight, side = Math.min(w, h);
    if (!side) return null;
    const c = Object.assign(document.createElement('canvas'), { width: 192, height: 192 });
    const g = c.getContext('2d');
    if (mirror) { g.translate(192, 0); g.scale(-1, 1); }
    g.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 0, 0, 192, 192);
    return c.toDataURL('image/jpeg', 0.82);
  }

  /* ── Shortcuts ── written the way this computer shows them: Ctrl+S, or ⌘S on a Mac */
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  const shortcut = (keys) => (isMac ? keys.replace('Shift+', '⇧').replace('Ctrl+', '⌘').replace(/^⌘⇧/, '⇧⌘') : keys);

  /* ── Toasts ──────────────────────────────────────────────────────────── */
  const TOAST_ICON = {
    info: '<path d="M12 16v-4M12 8h.01"/><circle cx="12" cy="12" r="10"/>',
    success: '<path d="M20 6 9 17l-5-5"/>',
    alert: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>',
  };
  const TOAST_TONE = { info: 'text-electric', success: 'text-aqua', alert: 'text-alert' };

  function toast(message, { tone = 'info', duration = 3200 } = {}) {
    let outlet = document.querySelector('[data-toast-outlet]');
    if (!outlet) {
      outlet = document.createElement('div');
      outlet.dataset.toastOutlet = '';
      outlet.setAttribute('role', 'status');
      outlet.setAttribute('aria-live', 'polite');
      outlet.className = 'pointer-events-none fixed inset-x-4 bottom-6 z-[100] flex flex-col items-center gap-2';
      document.body.append(outlet);
    }
    const item = document.createElement('div');
    item.className = 'flex max-w-md translate-y-2 items-start gap-3 rounded-xl border border-ice/10 bg-hull/95 px-4 py-3 text-sm text-ice opacity-0 shadow-2xl shadow-shade/40 backdrop-blur transition duration-300';
    item.innerHTML = `<svg class="mt-px size-4 shrink-0 ${TOAST_TONE[tone]}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${TOAST_ICON[tone]}</svg><span></span>`;
    item.querySelector('span').textContent = message;
    outlet.append(item);
    requestAnimationFrame(() => item.classList.remove('opacity-0', 'translate-y-2'));
    setTimeout(() => {
      item.classList.add('opacity-0', 'translate-y-2');
      setTimeout(() => item.remove(), 320);
    }, duration);
  }

  /* ── Clipboard ───────────────────────────────────────────────────────── */
  async function copy(text, button) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = Object.assign(document.createElement('textarea'), { value: text });
      area.style.position = 'fixed'; area.style.opacity = '0';
      document.body.append(area); area.select();
      try { document.execCommand('copy'); } catch {}
      area.remove();
    }
    if (button) {
      const done = button.querySelector('[data-copied-icon]');
      if (done) { // icon-only copy button: show a teal tick for a moment; screen readers hear "Copied"
        const icon = button.querySelector('[data-copy-icon]');
        const name = button.dataset.label || button.getAttribute('aria-label');
        button.dataset.label = name;
        const tip = button.dataset.tipDefault || button.dataset.tip; // the hover tooltip says "Copied" too
        if (tip) { button.dataset.tipDefault = tip; button.dataset.tip = 'Copied'; }
        icon.toggleAttribute('hidden', true); done.toggleAttribute('hidden', false); button.classList.add('text-aqua'); button.setAttribute('aria-label', 'Copied');
        clearTimeout(button._copyTimer);
        button._copyTimer = setTimeout(() => { icon.toggleAttribute('hidden', false); done.toggleAttribute('hidden', true); button.classList.remove('text-aqua'); button.setAttribute('aria-label', name); if (tip) button.dataset.tip = tip; }, 1600);
        return;
      }
      const label = button.querySelector('[data-copy-label]') || button;
      const original = label.dataset.original || label.textContent;
      label.dataset.original = original;
      label.textContent = 'Copied';
      clearTimeout(button._copyTimer);
      button._copyTimer = setTimeout(() => { label.textContent = original; }, 1600);
    }
  }

  /* ── Formatting ──────────────────────────────────────────────────────── */
  const pad = (n) => String(n).padStart(2, '0');
  const fmtDuration = (ms) => {
    const s = Math.max(0, Math.floor(ms / 1000));
    return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
  };
  const fmtClock = (date = new Date()) => `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  const fmtCoord = (lat, lon) =>
    `${Math.abs(lat).toFixed(4)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(4)}° ${lon >= 0 ? 'E' : 'W'}`;
  const fmtNumber = (n) => new Intl.NumberFormat('en').format(n);

  const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    }));

  /* ── Deterministic randomness for mock visuals ───────────────────────── */
  function hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rng(seed) {
    let a = typeof seed === 'string' ? hash(seed) : seed >>> 0;
    return () => {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  window.AIROV = {
    ...(window.AIROV || {}),
    ROLES, ROLE_LABEL, ROLE_HOME, DEMO_NAME, session, initials, esc, initShell, initMenu: initUserMenu, initStrips, initTabs, openDialog, morph, thumbnail, isMac, shortcut, toast, copy,
    fmtDuration, fmtClock, fmtCoord, fmtNumber, uuid, hash, rng, prefersReducedMotion,
  };
})();
