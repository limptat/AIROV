/* ──────────────────────────────────────────────────────────────────────────
   Login page (prototype)
   Angular: LoginPageComponent with a Reactive Form
     signin = fb.group({ username: ['', Validators.required], password: ['', Validators.required] });
   Sign in → AuthService.signIn(username, password) → router.navigate([ROLE_HOME[role]]): the account brings its role
   Demo    → AuthService.signInDemo()               → router.navigate([ROLE_HOME.viewer])
   Sonar contacts → a small SonarMapComponent: setInterval in ngOnInit, cleared in ngOnDestroy

   Prototype only: any username and password sign in, except the password "wrong", which shows the error.
   A signed-in account gets the Pilot role, which sees every page, until roles come from the directory.
   ────────────────────────────────────────────────────────────────────────── */
(() => {
  const { session, ROLE_HOME } = window.AIROV;
  const ACCOUNT_ROLE = 'pilot';
  const DEMO_ROLE = 'viewer';   // the demo opens on the Fleet viewer; the account menu switches to the other roles

  const form = document.querySelector('[data-signin-form]');
  const fields = { username: form.elements.username, password: form.elements.password };
  const formError = form.querySelector('[data-form-error]');
  const submitBtn = form.querySelector('[data-submit]');
  const caps = form.querySelector('[data-caps]');
  const demoBtn = document.querySelector('[data-open-demo]');
  let touched = false;

  // Into the app, in the colour mode of this page
  function enter(operator) {
    session.set(operator);
    window.location.href = AIROV.colorMode.carry(ROLE_HOME[operator.role]);
  }

  /* ── Sign in ─────────────────────────────────────────────────────────── */
  const MESSAGES = { username: 'Enter your username.', password: 'Enter your password.' };
  const invalid = (name) => !fields[name].value.trim();

  function showFieldError(name, on) {
    const el = form.querySelector(`[data-error="${name}"]`);
    fields[name].setAttribute('aria-invalid', String(on));
    el.querySelector('[data-error-text]').textContent = MESSAGES[name];
    el.classList.toggle('hidden', !on);
    el.classList.toggle('flex', on);
  }
  function showFormError(on) {
    formError.classList.toggle('hidden', !on);
    formError.classList.toggle('flex', on);
  }
  function setBusy(busy) {
    submitBtn.disabled = demoBtn.disabled = busy;                // one way in at a time
    submitBtn.setAttribute('aria-busy', String(busy));           // busy, not unavailable: it keeps its colour
    submitBtn.querySelector('[data-spinner]').classList.toggle('hidden', !busy);
    submitBtn.querySelector('[data-submit-label]').textContent = busy ? 'Signing in…' : 'Sign in';
  }

  // Returning operator (this browser session): prefill the username
  const previous = session.get();
  if (previous?.user) fields.username.value = previous.user;

  // Errors show on submit, then update as you type
  Object.keys(fields).forEach((name) => {
    fields[name].addEventListener('input', () => {
      if (touched) showFieldError(name, invalid(name));
      showFormError(false);
    });
  });

  // Caps Lock warning on the password field
  const showCaps = (on) => { caps.classList.toggle('hidden', !on); caps.classList.toggle('flex', on); };
  for (const type of ['keydown', 'keyup']) fields.password.addEventListener(type, (e) => showCaps(e.getModifierState?.('CapsLock') ?? false));
  fields.password.addEventListener('blur', () => showCaps(false));

  // Show / hide the password
  const reveal = form.querySelector('[data-reveal]');
  function showPassword(on) {
    const label = on ? 'Hide password' : 'Show password';
    fields.password.type = on ? 'text' : 'password';
    reveal.setAttribute('aria-pressed', String(on));
    reveal.setAttribute('aria-label', label);
    reveal.dataset.tip = label;
    reveal.querySelector('[data-icon-show]').classList.toggle('hidden', on);
    reveal.querySelector('[data-icon-hide]').classList.toggle('hidden', !on);
  }
  reveal.addEventListener('click', () => { showPassword(fields.password.type === 'password'); fields.password.focus(); });

  // Forgot password: accounts are managed by the organisation's administrator
  const forgot = form.querySelector('[data-forgot]');
  const forgotNote = form.querySelector('[data-forgot-note]');
  forgot.addEventListener('click', () => {
    const open = forgot.getAttribute('aria-expanded') !== 'true';
    forgot.setAttribute('aria-expanded', String(open));
    forgotNote.classList.toggle('hidden', !open);
  });

  // "aisha.rahman" or "aisha.rahman@company.com" → "Aisha Rahman", until the directory gives the full name
  const nameOf = (user) => user.split('@')[0].split(/[ ._-]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ') || user;

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    touched = true;
    showFormError(false);
    const bad = Object.keys(fields).filter(invalid);
    Object.keys(fields).forEach((name) => showFieldError(name, bad.includes(name)));
    if (bad.length) { fields[bad[0]].focus(); return; }

    const user = fields.username.value.trim();
    showPassword(false);
    setBusy(true);
    setTimeout(() => {
      if (fields.password.value.trim().toLowerCase() === 'wrong') {
        setBusy(false);
        showFormError(true);
        fields.password.value = '';
        fields.password.focus();
        return;
      }
      enter({ user, name: nameOf(user), role: ACCOUNT_ROLE, demo: false });
    }, 900);
  });

  /* ── Demo ────────────────────────────────────────────────────────────── */
  demoBtn.addEventListener('click', () => enter({ name: AIROV.DEMO_NAME, role: DEMO_ROLE, demo: true }));

  // Back from the page after it: the browser may show this page as it was left, still saying Signing in…
  window.addEventListener('pageshow', (e) => { if (e.persisted) { setBusy(false); fields.password.value = ''; } });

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
