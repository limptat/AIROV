/* ──────────────────────────────────────────────────────────────────────────
   Login page (prototype)
   Angular: LoginPageComponent with a Reactive Form
     form = fb.group({
       operatorName: ['', [Validators.required, Validators.minLength(2)]],
       role: ['viewer' as Role],   // type Role = 'pilot' | 'surveyor' | 'model-owner' | 'viewer'
     });
   No password: the operator enters with a name and a role.
   On submit → SessionService.start(value) → router.navigate([ROUTES[role]])
   Sonar contacts → a small SonarMapComponent: setInterval in ngOnInit, cleared in ngOnDestroy
   ────────────────────────────────────────────────────────────────────────── */
(() => {
  // Where each role lands after entering. Surveyors review AI results and model owners manage models, both in Vision.
  const ROUTES = { pilot: 'pilot.html', surveyor: 'vision.html', 'model-owner': 'vision.html', viewer: 'viewer.html' };
  const LABELS = AIROV.ROLE_LABEL;

  const form = document.querySelector('[data-login-form]');
  const nameInput = form.elements.operatorName;
  const submitBtn = form.querySelector('[data-submit]');
  const submitLbl = form.querySelector('[data-submit-label]');
  const spinner = form.querySelector('[data-spinner]');

  let touched = false;
  const role = () => form.elements.role.value;

  // Returning operator: prefill from this browser session
  const previous = AIROV.session.get();
  if (previous && !previous.demo) {
    nameInput.value = previous.name;
    const radio = form.querySelector(`input[name="role"][value="${previous.role}"]`);
    if (radio) radio.checked = true;
  }
  submitLbl.textContent = `Enter as ${LABELS[role()]}`;

  function validate() {
    const value = nameInput.value.trim();
    if (!value) return 'Enter your name to continue.';
    if (value.length < 2) return 'Your name needs at least 2 characters.';
    return '';
  }

  function showError(message) {
    const invalid = Boolean(message);
    const errorEl = form.querySelector('[data-error="operatorName"]');
    nameInput.setAttribute('aria-invalid', String(invalid));
    errorEl.querySelector('[data-error-text]').textContent = message;
    errorEl.classList.toggle('hidden', !invalid);
    errorEl.classList.toggle('flex', invalid);
  }
  const check = () => showError(validate());

  function setSubmitting(isSubmitting) {
    submitBtn.disabled = isSubmitting;
    submitBtn.setAttribute('aria-busy', String(isSubmitting));   // busy, not unavailable: it keeps its colour
    spinner.classList.toggle('hidden', !isSubmitting);
    submitLbl.textContent = isSubmitting ? 'Entering…' : `Enter as ${LABELS[role()]}`;
  }

  form.addEventListener('change', (e) => {
    if (e.target.name === 'role') submitLbl.textContent = `Enter as ${LABELS[role()]}`;
  });
  // The error shows once the field has been left with something in it (or on submit), then updates as you type
  nameInput.addEventListener('input', () => { if (touched) check(); });
  nameInput.addEventListener('blur', () => { if (nameInput.value) { touched = true; check(); } });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    touched = true;
    check();
    if (validate()) { nameInput.focus(); return; }

    const operator = { name: nameInput.value.trim(), role: role() };
    AIROV.session.set(operator);
    setSubmitting(true);
    setTimeout(() => { window.location.href = AIROV.colorMode.carry(ROUTES[operator.role]); }, 700);
  });

  // Back from the page after it: the browser may show this page as it was left, still saying Entering…
  window.addEventListener('pageshow', (e) => { if (e.persisted) setSubmitting(false); });

  /* ── Sonar contacts on the map ──────────────────────────────────────────
     One contact at a time, a new one every 1.5 s, picked at random (never the
     same one twice in a row). The lead vehicle goes first, with the map sweep.
     Off when the system asks for reduced motion (contacts then show still). */
  const contacts = [...document.querySelectorAll('[data-sonar-contact]')];
  const PING_EVERY = 1500;
  const reduceMotion = AIROV.prefersReducedMotion();

  if (contacts.length && !reduceMotion) {
    let last = -1;
    const ping = (i) => {
      const el = contacts[i];
      el.classList.remove('is-pinging');
      void el.offsetWidth; // restart the animation if this contact pinged before
      el.classList.add('is-pinging');
      last = i;
    };
    const pingRandom = () => {
      let i = Math.floor(Math.random() * contacts.length);
      if (contacts.length > 1 && i === last) i = (i + 1 + Math.floor(Math.random() * (contacts.length - 1))) % contacts.length;
      ping(i);
    };
    setTimeout(() => { ping(0); setInterval(pingRandom, PING_EVERY); }, 250);
  }
})();
