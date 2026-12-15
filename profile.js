(() => {
  // Run before the rest of the page loads. Only the public pairing reference
  // belongs in a fragment. Never put the returned game code in a URL.
  function readPairing() {
    const fragment = location.hash;
    if (!fragment || fragment === '#top' || fragment === '#main') return null;
    history.replaceState(null, '', location.pathname);
    const match = /^#(link|restore)-([A-Z0-9]{10})$/.exec(fragment);
    return match ? { operation: match[1], userCode: match[2] } : { invalid: true };
  }

  let pairing = readPairing();
  document.documentElement.classList.toggle('game-handoff', Boolean(pairing));

  // Older WebKit and Chromium releases support WebAuthn without its JSON helpers.
  function decode(value) {
    if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) throw new TypeError();
    const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
    return Uint8Array.from(atob(base64), ch => ch.charCodeAt(0));
  }

  function encode(buffer) {
    let bytes = '';
    for (const byte of new Uint8Array(buffer)) bytes += String.fromCharCode(byte);
    return btoa(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function browserOptions(options, create) {
    const parse = create ? 'parseCreationOptionsFromJSON' : 'parseRequestOptionsFromJSON';
    if (PublicKeyCredential[parse]) return PublicKeyCredential[parse](options);
    const parsed = { ...options, challenge: decode(options.challenge) };
    if (create) parsed.user = { ...options.user, id: decode(options.user.id) };
    const list = create ? 'excludeCredentials' : 'allowCredentials';
    if (options[list]) parsed[list] = options[list].map(key => ({ ...key, id: decode(key.id) }));
    return parsed;
  }

  function credentialJSON(key, create) {
    if (key.toJSON) return key.toJSON();
    const source = key.response;
    const response = { clientDataJSON: encode(source.clientDataJSON) };
    if (create) {
      response.attestationObject = encode(source.attestationObject);
      response.transports = source.getTransports?.() || [];
      const publicKey = source.getPublicKey?.();
      if (publicKey) response.publicKey = encode(publicKey);
      response.publicKeyAlgorithm = source.getPublicKeyAlgorithm?.();
      if (source.getAuthenticatorData) response.authenticatorData = encode(source.getAuthenticatorData());
    } else {
      response.authenticatorData = encode(source.authenticatorData);
      response.signature = encode(source.signature);
      if (source.userHandle) response.userHandle = encode(source.userHandle);
    }
    return { id: key.id, rawId: encode(key.rawId), type: key.type, response,
      authenticatorAttachment: key.authenticatorAttachment, clientExtensionResults: key.getClientExtensionResults() };
  }

  document.addEventListener('DOMContentLoaded', () => {
    const byId = id => document.getElementById(id);
    const origin = document.querySelector('meta[name="ksg-verification-origin"]').content;
    const metrics = document.querySelectorAll('#backup dd');
    const methods = byId('methods');
    const cancel = byId('cancel');
    const status = byId('status');
    const title = byId('panel-title');
    const email = byId('email');
    const code = byId('code');
    const link = byId('verification');
    let request, challenge, poll, expiry;

    function hasVerificationOrigin() {
      try {
        const url = new URL(origin);
        return url.protocol === 'https:' && url.origin === origin;
      } catch {
        return false;
      }
    }

    function message(text, error = false) {
      status.toggleAttribute('data-error', error);
      status.textContent = text;
    }

    function clear() {
      request?.abort();
      request = null;
      challenge = null;
      clearTimeout(poll);
      clearTimeout(expiry);
      for (const section of [methods, byId('code-form'), byId('approval'), byId('backup'),
        byId('game-actions'), byId('game-result'), byId('retry'), cancel]) {
        section.hidden = true;
      }
      email.value = code.value = '';
      byId('user-code').textContent = '';
      byId('game-code').textContent = '';
      link.removeAttribute('href');
      byId('saved').removeAttribute('datetime');
      byId('saved').textContent = '';
      for (const metric of metrics) metric.textContent = '';
      message('');
      title.textContent = 'Your backup';
      cancel.textContent = 'Cancel';
    }

    function startOver(reason = '') {
      clear();
      title.textContent = 'Sign in';
      message(reason, Boolean(reason));
      methods.hidden = false;
      title.focus();
    }

    function unavailable(disabled = false) {
      clear();
      if (pairing) return endGame('Passkey sign-in is unavailable. Keep your original save and try again later.');
      if (disabled) {
        title.textContent = 'Keep your save';
        message('Website sign-in is off. Keep the game installed on your original phone until you can confirm a backup.');
        return;
      }
      title.textContent = 'Sign-in unavailable';
      message('We can’t check backups here right now. Keep the game installed on your original phone.');
      byId('retry').hidden = false;
    }

    // Each flow gets a single cancellation signal, including the OS prompt.
    // Check it after every await, even on browsers that ignore WebAuthn aborts.
    async function run(action, onError = failure) {
      if (request) return;
      const controller = new AbortController();
      const { signal } = controller;
      request = controller;
      async function send(path, body) {
        if (signal.aborted) throw new Error();
        const timeout = setTimeout(() => controller.abort(), 20000);
        try {
          const response = await fetch('/v1/ksg/' + path, {
            method: body ? 'POST' : 'GET',
            headers: body ? { 'Content-Type': 'application/json' } : {},
            body: JSON.stringify(body),
            credentials: 'omit', cache: 'no-store', redirect: 'error', mode: 'same-origin', signal
          });
          if (path === 'options' && response.status === 404) throw new Error('cloud_disabled');
          if (!/^application\/json(?:;|$)/i.test(response.headers.get('Content-Type') || '')) throw new Error();
          const data = await response.json();
          if (signal.aborted) throw new Error();
          if (!response.ok || data.error) throw Object.assign(new Error(data.error), { status: response.status });
          return data;
        } finally {
          clearTimeout(timeout);
        }
      }
      try {
        await action(send, signal);
      } catch (error) {
        if (request === controller) onError(error.status, error.message, error.name);
      } finally {
        if (request === controller) request = null;
      }
    }

    function loadOptions() {
      clear();
      if (!window.isSecureContext || window.top !== window.self) return unavailable();
      if (pairing?.invalid) return endGame('Open a new request from the game on this phone.');
      message('Checking sign-in options…');
      run(async send => {
        const data = await send('options');
        const social = data.socialEnabled === true && hasVerificationOrigin();
        const mail = data.emailEnabled === true;
        const keys = data.passkeyEnabled === true && Boolean(window.PublicKeyCredential &&
          navigator.credentials?.get && navigator.credentials?.create);
        if (pairing) {
          if (keys) return gamePrompt();
          return endGame(data.passkeyEnabled === true
            ? 'Passkeys need a supported browser. Open a new request in Safari or Chrome on this phone.'
            : 'Passkey sign-in is unavailable. Keep your original save and try again later.');
        }
        if (!social && !mail && !keys) {
          return unavailable(data.emailEnabled === false && data.socialEnabled === false && !data.passkeyEnabled);
        }
        title.textContent = 'Sign in';
        message('');
        byId('web-passkey').hidden = !keys;
        byId('social').hidden = !social;
        byId('email-form').hidden = !mail;
        methods.hidden = false;
      }, (_, error) => unavailable(error === 'cloud_disabled'));
    }

    function gamePrompt(reason = '') {
      clear();
      const linking = pairing.operation === 'link';
      title.textContent = linking ? 'Link your save' : 'Restore your save';
      message(reason, Boolean(reason));
      byId('game-consent').textContent = linking
        ? 'Only continue if you chose Back up in the game on this phone. Save a passkey you can access on your next phone, or use one you already created for this save.'
        : 'Only continue if you chose Restore in the game on this phone. Use the same passkey you chose for your backup.';
      byId('create-passkey').hidden = !linking;
      byId('existing-passkey').classList.toggle('is-secondary', linking);
      byId('game-actions').hidden = cancel.hidden = false;
    }

    function endGame(reason) {
      clear();
      pairing = null;
      title.textContent = 'Return to the game';
      message(reason);
    }

    function showGameCode(value) {
      const linking = pairing.operation === 'link';
      endGame(linking
        ? 'Enter this code in Creamcheese x Phone on this phone to finish linking your save.'
        : 'Enter this code in Creamcheese x Phone on this phone to review your backup.');
      byId('game-code').textContent = value;
      byId('game-result').hidden = cancel.hidden = false;
      cancel.textContent = 'Hide code';
      title.focus();
      expiry = setTimeout(() => endGame('Code hidden. If you still need a code, start again in the game.'), 120000);
    }

    function passkeyError(status, error, name) {
      let reason;
      if (error === 'passkey_not_syncable') {
        reason = 'This key can’t sync. Choose a passkey provider that supports syncing and create another key.';
      } else if (error === 'invalid_credential' || error === 'not_linked') {
        reason = 'We couldn’t match this passkey. Choose the one you used for your save.';
      } else if (name === 'NotAllowedError' || name === 'AbortError' || name === 'InvalidStateError') {
        reason = 'Passkey sign-in didn’t finish. Try again or choose an existing passkey.';
      } else if (status === 429 || error === 'rate_limited') {
        reason = 'Too many attempts. Wait a few minutes before trying again.';
      } else if (error === 'invalid_challenge' || error === 'invalid_code') {
        if (pairing) return endGame('This request expired. Start again in the game.');
        reason = 'This request expired. Sign in again.';
      } else {
        return unavailable();
      }
      if (pairing) gamePrompt(reason);
      else startOver(reason);
    }

    function bindingNonce() {
      return Array.from(crypto.getRandomValues(new Uint8Array(32)),
        byte => byte.toString(16).padStart(2, '0')).join('');
    }

    function usePasskey(create) {
      if (request || (create && pairing?.operation !== 'link')) return;
      const mobile = pairing;
      clear();
      cancel.hidden = false;
      title.textContent = create ? 'Create a passkey' : 'Use your passkey';
      message('Follow the prompt on your device.');
      run(async (send, signal) => {
        let verification;
        let step = mobile;
        if (!mobile) {
          const binding = bindingNonce();
          const { challengeId, userCode } = await send('web/begin', { provider: 'passkey', binding });
          if (typeof challengeId !== 'string' || !challengeId ||
              typeof userCode !== 'string' || !/^[A-Z0-9]{10}$/.test(userCode)) throw new Error();
          verification = { challengeId, binding };
          step = { operation: 'web', userCode };
        }

        const input = { ...step, create };
        const options = await send('passkey/options', input);
        const publicKey = browserOptions(options.publicKey, create);
        const key = await navigator.credentials[create ? 'create' : 'get']({ publicKey, signal });
        if (signal.aborted) return;
        if (!key || key.type !== 'public-key') throw new DOMException('', 'NotAllowedError');
        message('Checking your passkey…');
        const result = await send('passkey/finish', { ...input, credential: credentialJSON(key, create) });
        if (typeof result.code !== 'string' || !/^[0-9]{6}$/.test(result.code)) throw new Error();
        if (mobile) return showGameCode(result.code);
        showBackup(await send('web/verify', { ...verification, code: result.code }));
      }, passkeyError);
    }

    function failure(httpStatus, error) {
      if (httpStatus === 409 && error === 'authorization_pending' && challenge?.social) {
        schedulePoll();
      } else if (error === 'invalid_code' && challenge && !challenge.social) {
        message('That code didn’t match. Try the 6 digits in your latest email.', true);
        code.value = '';
        code.focus();
      } else if (error === 'not_linked') {
        startOver('This sign-in isn’t linked to a profile. Try the method you used in the game or back up your original phone first.');
      } else if (error === 'invalid_email') {
        startOver('Check the email address and try again.');
        email.focus();
      } else if (error === 'invalid_challenge' || error === 'authorization_denied') {
        startOver('Sign-in expired or was declined. Start again to get a new code.');
      } else if (httpStatus === 429) {
        startOver('Too many attempts. Wait a few minutes before trying again.');
      } else {
        unavailable();
      }
    }

    function begin(provider) {
      const binding = bindingNonce();
      const social = provider !== 'email';
      const address = social ? '' : email.value.trim();
      clear();
      message(social ? 'Preparing sign-in…' : 'Sending a code…');
      cancel.hidden = false;
      run(async send => {
        const data = await send('web/begin', { provider, email: address, binding });
        if (typeof data.challengeId !== 'string' || !data.challengeId) return unavailable();
        challenge = { id: data.challengeId, binding, social };
        expiry = setTimeout(() => startOver('Sign-in expired. Start again to get a new code.'), 600000);
        if (!social) {
          title.textContent = 'Check your email';
          message('Enter your code here within 10 minutes. Keep this tab open and never share your code.');
          byId('code-form').hidden = false;
          code.focus();
          return;
        }

        // Use the plain verification page. The player enters the short code there.
        const url = new URL(data.verificationUrl);
        if (url.protocol !== 'https:' || url.origin !== origin || url.username || url.password ||
            url.search || url.hash || typeof data.userCode !== 'string' || !/^[A-Za-z0-9-]{4,32}$/.test(data.userCode) ||
            !Number.isInteger(data.intervalSeconds) || data.intervalSeconds < 1 || data.intervalSeconds > 60) return unavailable();
        title.textContent = provider === 'apple' ? 'Sign in with Apple' : 'Sign in with Google';
        message('Waiting for approval…');
        byId('user-code').textContent = data.userCode;
        link.href = url.href;
        byId('approval').hidden = false;
        title.focus();
        challenge.delay = Math.max(5, data.intervalSeconds) * 1000;
        schedulePoll();
      });
    }

    function schedulePoll() {
      poll = setTimeout(() => verify(''), challenge.delay);
    }

    function verify(value) {
      const { id, binding, social } = challenge;
      if (!social) {
        message('Checking your code…');
        code.value = '';
      }
      run(async send => showBackup(await send('web/verify', { challengeId: id, code: value, binding })));
    }

    function showBackup(data) {
      clear();
      if (data.hasBackup === true) {
        const saved = new Date(data.updatedAtMs);
        if (!Number.isSafeInteger(data.updatedAtMs) || data.updatedAtMs <= 0 || isNaN(saved.getTime())) return unavailable();
        for (const metric of metrics) {
          const value = data[metric.id];
          if (!Number.isSafeInteger(value) || value < 0) return unavailable();
          metric.textContent = value.toLocaleString();
        }
        title.textContent = 'Last backup';
        byId('saved').dateTime = saved.toISOString();
        byId('saved').textContent = saved.toLocaleString(undefined,
          { dateStyle: 'medium', timeStyle: 'short' });
        byId('backup').hidden = false;
      } else if (data.hasBackup === false) {
        title.textContent = 'No backup yet';
        message('Your profile is linked. Choose Back up in the game on the phone that has your progress.');
      } else {
        return unavailable();
      }
      cancel.textContent = 'Sign out';
      cancel.hidden = false;
      title.focus();
      expiry = setTimeout(() => startOver('Sign in again to check your backup.'), 300000);
    }

    byId('email-form').addEventListener('submit', event => {
      event.preventDefault();
      if (!request) begin('email');
    });
    for (const button of byId('social').querySelectorAll('button')) {
      button.addEventListener('click', () => begin(button.dataset.provider));
    }
    byId('code-form').addEventListener('submit', event => {
      event.preventDefault();
      if (!request && challenge) verify(code.value);
    });
    byId('web-passkey').addEventListener('click', () => usePasskey(false));
    byId('create-passkey').addEventListener('click', () => usePasskey(true));
    byId('existing-passkey').addEventListener('click', () => usePasskey(false));
    cancel.addEventListener('click', () => {
      if (pairing) endGame('Request cancelled. Start again in the game if you still need a code.');
      else if (!byId('game-result').hidden) endGame('Code hidden. Close this tab and return to the game.');
      else startOver();
    });
    byId('retry').addEventListener('click', loadOptions);
    window.addEventListener('hashchange', () => {
      const next = readPairing();
      if (!next) return;
      pairing = next;
      document.documentElement.classList.add('game-handoff');
      loadOptions();
    });
    window.addEventListener('pagehide', () => {
      pairing = null;
      clear();
    });
    window.addEventListener('pageshow', event => {
      if (!event.persisted) return;
      if (document.documentElement.classList.contains('game-handoff')) endGame('Open a new request from the game.');
      else loadOptions();
    });
    loadOptions();
  }, { once: true });
})();
