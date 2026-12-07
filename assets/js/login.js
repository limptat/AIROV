/* ──────────────────────────────────────────────────────────────────────────
   Login page (prototype)
   Angular: LoginPageComponent with a Reactive Form
     form = fb.group({
       operatorName: ['', [Validators.required, Validators.minLength(2)]],
       password: ['', Validators.required],
       remember: [false],                                   // keep signed in on this device for 14 days
       role: ['viewer' as 'pilot' | 'viewer'],
     });
   The password goes to the sign-in call only; the prototype accepts any password and never stores it.
   Remember me → SessionService.signIn(value, { remember }) keeps the session (a token in production; name and role here)
   for 14 days, so the operator isn't asked to log in again on this device until it expires or they log out.
   On submit → SessionService.signIn(value) → router.navigate([ROUTES[role]])
   Sonar contacts → a small SonarMapComponent: setInterval in ngOnInit, cleared in ngOnDestroy
   ────────────────────────────────────────────────────────────────────────── */
(() => {
  const ROUTES = { pilot: 'pilot.html', viewer: 'viewer.html' };
  const LABELS = AIROV.ROLE_LABEL;

  const form = document.querySelector('[data-login-form]');
  const nameInput = form.elements.operatorName;
  const passwordInput = form.elements.password;
  const submitBtn = form.querySelector('[data-submit]');
  const submitLbl = form.querySelector('[data-submit-label]');
  const spinner = form.querySelector('[data-spinner]');

  const touched = { operatorName: false, password: false };
  const role = () => form.elements.role.value;

  // Returning operator: prefill from this browser session
  const previous = AIROV.session.get();
  if (previous && !previous.demo) {
    nameInput.value = previous.name;
    const radio = form.querySelector(`input[name="role"][value="${previous.role}"]`);
    if (radio) radio.checked = true;
    form.elements.remember.checked = Boolean(previous.remember);
  }
  submitLbl.textContent = `Log in as ${LABELS[role()]}`;

  const RULES = {
    operatorName: () => {
      const value = nameInput.value.trim();
      if (!value) return 'Enter your name to continue.';
      if (value.length < 2) return 'Your name needs at least 2 characters.';
      return '';
    },
    password: () => (passwordInput.value ? '' : 'Enter your password to continue.'),
  };

  function showError(input, message) {
    const invalid = Boolean(message);
    const errorEl = form.querySelector(`[data-error="${input.name}"]`);
    input.setAttribute('aria-invalid', String(invalid));
    errorEl.querySelector('[data-error-text]').textContent = message;
    errorEl.classList.toggle('hidden', !invalid);
    errorEl.classList.toggle('flex', invalid);
  }
  const check = (input) => showError(input, RULES[input.name]());

  function setSubmitting(isSubmitting) {
    submitBtn.disabled = isSubmitting;
    spinner.classList.toggle('hidden', !isSubmitting);
    submitLbl.textContent = isSubmitting ? 'Logging in…' : `Log in as ${LABELS[role()]}`;
  }

  form.addEventListener('change', (e) => {
    if (e.target.name === 'role') submitLbl.textContent = `Log in as ${LABELS[role()]}`;
  });
  // Errors show once a field has been left with something in it (or on submit), then update as you type
  [nameInput, passwordInput].forEach((input) => {
    input.addEventListener('input', () => { if (touched[input.name]) check(input); });
    input.addEventListener('blur', () => { if (input.value) { touched[input.name] = true; check(input); } });
  });

  // Show / Hide password
  const toggle = form.querySelector('[data-password-toggle]');
  toggle.addEventListener('click', () => {
    const show = passwordInput.type === 'password';
    passwordInput.type = show ? 'text' : 'password';
    toggle.setAttribute('aria-pressed', String(show));
    toggle.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    toggle.dataset.tip = show ? 'Hide password' : 'Show password';
    toggle.querySelector('[data-eye]').hidden = show;
    toggle.querySelector('[data-eye-off]').hidden = !show;
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const invalid = [nameInput, passwordInput].filter((input) => {
      touched[input.name] = true;
      check(input);
      return RULES[input.name]();
    });
    if (invalid.length) { invalid[0].focus(); return; }

    const operator = { name: nameInput.value.trim(), role: role() };
    AIROV.session.set(operator, { remember: form.elements.remember.checked });
    setSubmitting(true);
    setTimeout(() => { window.location.href = ROUTES[operator.role]; }, 700);
  });

  /* ── Sonar contacts on the map ──────────────────────────────────────────
     One contact at a time, a new one every 1.5 s, picked at random (never the
     same one twice in a row). The lead vehicle goes first, with the map sweep.
     Off when the system asks for reduced motion (contacts then show still). */
  const contacts = [...document.querySelectorAll('[data-sonar-contact]')];
  const PING_EVERY = 1500;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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
