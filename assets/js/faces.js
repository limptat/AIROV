/* ──────────────────────────────────────────────────────────────────────────
   Faces page (prototype)

   Angular: FacesPage
     <app-face-capture (captured)>     — Camera / Upload tabs; getUserMedia for the camera, a drop zone for files
     <app-face-registry [faces] (remove)>
     FacesService.check(image) → { face: boolean }   FacesService.register(name, note, image)   FacesService.remove(id)

   Prototype only
     - The face check is simulated: SVG files, and files named like a logo, icon or screenshot, "have no face";
       anything else, and every camera capture, passes after a short check.
     - People added here are kept on this device (localStorage: airov.faces, and airov.faces.removed for the
       built-in ones you remove), so the Fleet viewer's Face detection counts them too.
   ────────────────────────────────────────────────────────────────────────── */
(() => {
  AIROV.initShell({ page: 'faces', defaultRole: 'viewer' });

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const { esc, thumbnail } = AIROV;
  const STORE = 'airov.faces', REMOVED = 'airov.faces.removed';
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || '[]') || []; } catch { return []; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

  let faces = AIROV.FACES.filter((f) => !read(REMOVED).includes(f.id));

  /* ── Capture: one frame, several states ──────────────────────────────── */
  const frame = $('[data-frame]');
  const video = $('[data-video]');
  const fileInput = $('[data-file]');
  const check = $('[data-check]');
  const preview = $('[data-photo-preview]');
  let source = 'camera';
  let stream = null;
  let cameraAsk = 0; // counts requests for the camera, so an answer that comes too late is dropped
  let photo = null; // { url, face: true | false | null (checking) }
  let checkTimer = 0;

  function setState(state) {
    frame.dataset.state = state;
    $$('[data-when]', frame).forEach((el) => { el.hidden = el.dataset.when !== state; });
  }

  function stopCamera() { cameraAsk++; stream?.getTracks().forEach((t) => t.stop()); stream = null; video.srcObject = null; }

  async function startCamera() {
    stopCamera(); clearPhoto();
    const ask = cameraAsk;
    if (!navigator.mediaDevices?.getUserMedia) return cameraError('This browser can\'t use a camera here. Open the page over HTTPS, or upload a photo.');
    try {
      const opened = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 } }, audio: false });
      // Left for the Upload tab (or the page) while the browser was still asking: turn the camera off again
      if (ask !== cameraAsk) { opened.getTracks().forEach((t) => t.stop()); return; }
      stream = opened;
      video.srcObject = stream;
      setState('camera-on');
      $('[data-capture]').focus();
    } catch (err) {
      if (ask !== cameraAsk) return;
      const reason = {
        NotAllowedError: 'Camera access is blocked. Allow it in your browser\'s site settings, then try again.',
        NotFoundError: 'No camera was found on this device.',
        NotReadableError: 'The camera is being used by another app. Close it, then try again.',
      }[err?.name] || 'Something went wrong while opening the camera.';
      cameraError(reason);
    }
  }
  function cameraError(text) { stopCamera(); $('[data-camera-error]').textContent = text; setState('camera-error'); }

  function showPhoto(url, { hasFace, retakeLabel }) {
    photo = { url, face: null };
    preview.src = url;
    $('[data-retake-label]').textContent = retakeLabel;
    setState('photo');
    $('[data-photo-error]').hidden = true;
    // Prototype: the first check on this visit loads the face model, then every check looks for a face, then the result
    clearTimeout(checkTimer);
    const runCheck = () => {
      showCheck('checking');
      checkTimer = setTimeout(() => { photo.face = hasFace; showCheck(hasFace ? 'ok' : 'none'); }, 900);
    };
    if (modelReady) { runCheck(); return; }
    showCheck('loading');
    checkTimer = setTimeout(() => { modelReady = true; runCheck(); }, 1100);
  }
  // The face model loads once per visit (the real app downloads it to the browser on first use)
  let modelReady = false;

  function showCheck(kind) {
    check.hidden = false;
    // A callout in the check's tone: filled, the icon in a round badge (.callout in styles.css)
    check.className = 'callout mt-3 ' + {
      loading: 'bg-ice/[0.05] text-ice/75',
      checking: 'bg-ice/[0.05] text-ice/75',
      ok: 'callout-ok',
      none: 'callout-warn',
    }[kind];
    check.innerHTML = {
      loading: '<svg class="size-4 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-6.22-8.56"/></svg>Loading the face model (first photo only)…',
      checking: '<svg class="size-4 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-6.22-8.56"/></svg>Checking the photo for a face…',
      ok: '<svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>Face found. Add a name to register this person.',
      none: '<svg class="size-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/></svg>No face found in this photo. Try a clearer, front-facing one.',
    }[kind];
  }

  function clearPhoto() {
    clearTimeout(checkTimer);
    photo = null; preview.removeAttribute('src'); check.hidden = true;
    $('[data-photo-error]').hidden = true;
  }

  function useSource(next) {
    source = next;
    $$('[data-source]').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.source === next)));
    $('[data-source-panel]').setAttribute('aria-labelledby', `tab-${next}`);
    stopCamera(); clearPhoto();
    setState(next === 'camera' ? 'camera-off' : 'drop');
  }

  $$('[data-source]').forEach((t) => t.addEventListener('click', () => useSource(t.dataset.source)));
  $$('[data-start-camera]').forEach((b) => b.addEventListener('click', startCamera));
  $('[data-stop-camera]').addEventListener('click', () => { stopCamera(); setState('camera-off'); });
  $('[data-use-upload]').addEventListener('click', () => { useSource('upload'); $('#tab-upload').focus(); });
  $('[data-capture]').addEventListener('click', () => {
    const url = thumbnail(video, { mirror: true });
    if (!url) return; // the camera hasn't sent its first picture yet
    stopCamera();
    showPhoto(url, { hasFace: true, retakeLabel: 'Retake' });
  });
  $('[data-retake]').addEventListener('click', () => (source === 'camera' ? startCamera() : (clearPhoto(), setState('drop'), fileInput.click())));

  function takeFile(file) {
    if (!file) return;
    if (!/^image\//.test(file.type)) { AIROV.toast('That file isn\'t a photo. Choose a JPG or PNG.', { tone: 'alert' }); return; }
    const hasFace = !(file.type === 'image/svg+xml' || /logo|icon|symbol|screen ?shot|screen_?recording/i.test(file.name));
    const img = new Image();
    const failed = () => AIROV.toast('That photo couldn\'t be opened. Try another one.', { tone: 'alert' });
    img.onload = () => {
      const url = thumbnail(img);
      URL.revokeObjectURL(img.src);
      if (source !== 'upload') return; // back on the Camera tab by now
      if (url) showPhoto(url, { hasFace, retakeLabel: 'Replace' }); else failed();
    };
    img.onerror = () => { URL.revokeObjectURL(img.src); failed(); };
    img.src = URL.createObjectURL(file);
  }
  fileInput.addEventListener('change', () => { takeFile(fileInput.files[0]); fileInput.value = ''; });
  const drop = $('[data-dropzone]');
  ['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.setAttribute('data-dragover', ''); }));
  ['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, () => drop.removeAttribute('data-dragover')));
  drop.addEventListener('drop', (e) => { e.preventDefault(); takeFile(e.dataTransfer.files[0]); });
  // Dropping a photo anywhere on the capture panel works too, from either tab
  frame.addEventListener('dragover', (e) => e.preventDefault());
  frame.addEventListener('drop', (e) => { if (frame.dataset.state !== 'drop') { e.preventDefault(); useSource('upload'); takeFile(e.dataTransfer.files[0]); } });

  /* ── Register ────────────────────────────────────────────────────────── */
  const form = $('[data-register-form]');
  const nameError = $('[data-name-error]');
  const photoError = $('[data-photo-error]');
  const showNameError = (on) => {
    nameError.hidden = !on;
    on ? form.elements.name.setAttribute('aria-invalid', 'true') : form.elements.name.removeAttribute('aria-invalid');
  };
  // Once shown, the message goes as soon as there is a name
  form.elements.name.addEventListener('input', () => { if (form.elements.name.value.trim()) showNameError(false); });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = form.elements.name.value.trim();
    showNameError(!name);
    let problem = '';
    if (!photo) problem = source === 'camera' ? 'Take a photo first: start the camera, then capture.' : 'Add a photo first.';
    else if (photo.face === null) problem = 'Wait a moment while the photo is checked.';
    else if (!photo.face) problem = 'This photo has no face we can use. Retake it or choose another.';
    photoError.textContent = problem; photoError.hidden = !problem;
    if (!name) { form.elements.name.focus(); return; }
    if (problem) return;

    const person = AIROV.addFace({ name, note: form.elements.note.value.trim(), photo: photo.url });
    faces.unshift(person);
    AIROV.toast(`${name} registered. Face detection now looks for them on every live stream.`, { tone: 'success' });
    form.reset(); clearPhoto(); setState(source === 'camera' ? 'camera-off' : 'drop');
    search.value = ''; // so the new person shows, whatever was searched for before
    renderFaces({ flash: person.id });
  });

  /* ── Registry ────────────────────────────────────────────────────────── */
  const grid = $('[data-face-grid]');
  const search = $('[data-face-search]');
  function renderFaces({ flash } = {}) {
    const q = search.value.trim().toLowerCase();
    const shown = faces.filter((f) => !q || `${f.name} ${f.note}`.toLowerCase().includes(q));
    $('[data-face-count]').textContent = faces.length;
    $('[data-face-empty]').hidden = shown.length > 0;
    $('[data-face-empty-title]').textContent = faces.length ? `No one matches “${search.value.trim()}”` : 'No one registered yet';
    $('[data-face-empty-text]').textContent = faces.length ? 'Check the spelling, or search by role.' : 'Take or upload a photo to register the first person. Detection starts looking for them right away.';
    grid.innerHTML = shown.map((f) => `
      <li class="flex items-center gap-3 rounded-xl bg-ice/[0.04] p-3 transition-shadow light:bg-sea/[0.05] ${f.id === flash ? 'ring-2 ring-aqua/60' : ''}" data-face="${f.id}">
        ${f.photo
          ? `<img src="${f.photo}" alt="" class="size-12 shrink-0 rounded-full object-cover ring-1 ring-ice/15" />`
          : `<span class="grid size-12 shrink-0 place-items-center rounded-full bg-sea/25 text-sm font-semibold text-electric light:bg-sea/10 light:text-signature" aria-hidden="true">${esc(AIROV.initials(f.name))}</span>`}
        <div class="min-w-0 flex-1 leading-tight">
          <p class="truncate font-semibold">${esc(f.name)}</p>
          <p class="mt-0.5 truncate text-[13px] text-ice/60">${esc(f.note) || '<span class="text-ice/40">No role or note</span>'}</p>
          <p class="mt-1 text-xs text-ice/45">Added ${esc(f.added)}${f.seen ? ` · <span class="text-aqua">seen ${f.seen}× this week</span>` : ''}</p>
        </div>
        <button type="button" class="btn btn-ghost btn-sm btn-icon shrink-0" data-remove="${f.id}" aria-label="Remove ${esc(f.name)}" data-tip="Remove">
          <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
        </button>
      </li>`).join('');
    if (flash) setTimeout(() => $(`[data-face="${flash}"]`)?.classList.remove('ring-2', 'ring-aqua/60'), 1600);
  }
  search.addEventListener('input', () => renderFaces());

  const removeDialog = $('[data-remove-dialog]');
  let removing = null;
  grid.addEventListener('click', (e) => {
    const b = e.target.closest('[data-remove]');
    if (!b) return;
    removing = faces.find((f) => f.id === b.dataset.remove);
    $('[data-remove-name]').textContent = removing.name;
    AIROV.openDialog(removeDialog);
  });
  removeDialog.addEventListener('close', () => {
    if (removeDialog.returnValue !== 'remove' || !removing) return;
    const gone = removing, at = $$('[data-remove]', grid).findIndex((b) => b.dataset.remove === gone.id); removing = null;
    faces = faces.filter((f) => f.id !== gone.id);
    if (gone.mine) write(STORE, read(STORE).filter((f) => f.id !== gone.id));
    else write(REMOVED, [...new Set([...read(REMOVED), gone.id])]);
    AIROV.toast(`${gone.name} removed. Face detection no longer looks for them.`);
    renderFaces();
    // Focus stays in the list: on the next person, or the last one left, else on the search
    const left = $$('[data-remove]', grid);
    (left[at] || left.at(-1) || search).focus();
  });

  // Leaving the page turns the camera off; Back finds the panel ready to start it again
  window.addEventListener('pagehide', () => { stopCamera(); if (frame.dataset.state === 'camera-on') setState('camera-off'); });
  setState('camera-off');
  renderFaces();
})();
