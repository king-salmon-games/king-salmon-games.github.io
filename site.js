(() => {
  const header = document.querySelector('.site-header');
  const menu = header?.querySelector('.menu-toggle');
  const narrow = window.matchMedia('(max-width: 575px)');

  if (menu) {
    header.classList.add('has-menu');
    function setOpen(open) {
      header.classList.toggle('open', open);
      menu.setAttribute('aria-expanded', String(open));
      menu.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    }
    function resizeMenu() {
      menu.hidden = !narrow.matches;
      setOpen(false);
    }
    menu.addEventListener('click', () => setOpen(menu.getAttribute('aria-expanded') !== 'true'));
    header.querySelector('nav')?.addEventListener('click', () => setOpen(false));
    document.addEventListener('click', event => {
      if (!header.contains(event.target)) setOpen(false);
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && header.classList.contains('open')) {
        setOpen(false);
        menu.focus();
      }
    });
    narrow.addEventListener('change', resizeMenu);
    resizeMenu();
  }

  const studioLinks = document.querySelectorAll('.studio-link');
  if (studioLinks.length) {
    function showNote(hash) {
      for (const link of studioLinks) {
        const open = link.hash === hash;
        link.setAttribute('aria-expanded', String(open));
        const note = document.getElementById(link.getAttribute('aria-controls'));
        note?.setAttribute('aria-hidden', String(!open));
      }
    }
    function syncNote() {
      showNote(location.hash);
    }
    for (const link of studioLinks) {
      link.setAttribute('role', 'button');
      link.addEventListener('click', event => {
        event.preventDefault();
        showNote(link.getAttribute('aria-expanded') === 'true' ? '' : link.hash);
      });
      link.addEventListener('keydown', event => {
        if (event.key === ' ') {
          event.preventDefault();
          if (!event.repeat) link.click();
        }
      });
    }
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && (event.target === document.body || event.target.closest('.studio-info'))) {
        showNote('');
      }
    });
    window.addEventListener('hashchange', syncNote);
    syncNote();
  }

  const collection = document.querySelector('.collection');
  if (collection) {
    const track = collection.querySelector('.game-track');
    const cards = [...track.children];
    const previous = collection.querySelector('[data-previous]');
    const next = collection.querySelector('[data-next]');
    const buttons = collection.querySelector('.gallery-buttons');
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    collection.classList.add('is-scrollable');

    function updateButtons() {
      buttons.hidden = track.scrollWidth - track.clientWidth <= 2;
      previous.disabled = track.scrollLeft <= 2;
      next.disabled = track.scrollLeft >= track.scrollWidth - track.clientWidth - 2;
    }
    function scrollCard(direction) {
      const step = cards[1].offsetLeft - cards[0].offsetLeft;
      track.scrollBy({ left: direction * step, behavior: reduce.matches ? 'instant' : 'smooth' });
    }
    function revealFragment() {
      const target = document.getElementById(location.hash.slice(1));
      const card = target?.closest('.game-card');
      if (card) track.scrollLeft = card.offsetLeft - cards[0].offsetLeft;
    }
    previous.addEventListener('click', () => scrollCard(-1));
    next.addEventListener('click', () => scrollCard(1));
    track.addEventListener('scroll', updateButtons, { passive: true });
    new ResizeObserver(updateButtons).observe(track);
    window.addEventListener('hashchange', revealFragment);
    revealFragment();
    updateButtons();
  }

  const water = document.querySelector('[data-river-water]');
  if (!water) return;
  if (!water.dataset.desktop) {
    // Older cached HTML already has native autoplay sources.
    return;
  }

  const hero = water.closest('.river-hero');
  const surface = hero.querySelector('[data-water-surface]');
  const poster = hero.querySelector('.scene-poster');
  const control = hero.querySelector('[data-river-motion]');
  const portrait = matchMedia('(max-width: 680px)');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const preference = 'ksg.waterfall.paused';
  let paused = reduced.matches || navigator.connection?.saveData === true ||
    new URLSearchParams(location.search).get('motion') === 'off';
  try { paused ||= localStorage.getItem(preference) === '1'; } catch { /* Private storage. */ }

  let visible = false, frozen = false, unavailable = false;
  // The Games link leaves 24px of the hero above the section. That sliver
  // shouldn't keep a full renderer and decoder running.
  const topInset = 32;
  const destination = document.getElementById(location.hash.slice(1));
  let landing = !!destination?.closest('.collection, .studio-block, .contact-block');
  let resumeAt = 0, revealFrame, checkTimer;
  let failures = 0, lastTime = 0, lastQuality, choppy = 0;
  const active = () => !document.hidden && !hero.hasAttribute('data-suspended');
  const live = () => surface.hasAttribute('data-ready');
  const needsFilm = () => active() && !live() && !unavailable;

  function updateControl() {
    if (!control) return;
    const stopped = paused || (unavailable && !live());
    control.hidden = false;
    control.toggleAttribute('data-paused', stopped);
    control.setAttribute('aria-label', stopped ? 'Play waterfall' : 'Pause waterfall');
  }

  function cancelReveal() {
    if (revealFrame !== undefined) water.cancelVideoFrameCallback(revealFrame);
    revealFrame = undefined;
  }

  function revealFilm() {
    if (!needsFilm() || revealFrame !== undefined || water.readyState < 2 ||
        poster.classList.contains('film-ready')) return;
    const source = water.currentSrc;
    function reveal() {
      revealFrame = undefined;
      if (needsFilm() && water.currentSrc === source && water.readyState >= 2 && !water.seeking) {
        poster.classList.add('film-ready');
        hero.dispatchEvent(new Event('river-film-change'));
      }
    }
    if (water.requestVideoFrameCallback) revealFrame = water.requestVideoFrameCallback(reveal);
    else reveal();
  }

  function showPoster() {
    cancelReveal();
    poster.classList.remove('film-ready');
    hero.dispatchEvent(new Event('river-film-change'));
  }

  function videoUnavailable() {
    if (unavailable) return;
    unavailable = true;
    clearInterval(checkTimer);
    water.setAttribute('data-needs-renderer', '');
    water.pause();
    showPoster();
    water.dispatchEvent(new Event('river-video-unavailable'));
    updateControl();
  }

  function startWaterfall() {
    if (!needsFilm()) {
      water.pause();
      return;
    }
    const path = portrait.matches ? water.dataset.mobile : water.dataset.desktop;
    const source = new URL(path, document.baseURI).href;
    if (water.src !== source) {
      resumeAt = water.currentTime;
      showPoster();
      water.src = source;
      lastQuality = undefined;
      failures = choppy = 0;
    }
    if (water.paused) {
      water.play()?.catch(error => {
        if (error.name !== 'AbortError' && water.src === source && needsFilm() && water.paused) {
          videoUnavailable();
        }
      });
    }
  }

  // Recover discarded callbacks and a decoder reporting "playing" with a
  // stopped clock. A single buffering hitch or seek is not a permanent failure.
  function checkProgress() {
    if (!active()) return;
    hero.dispatchEvent(new Event('river-check-frames'));
    if (!needsFilm()) return;
    if (water.currentTime > 0 && !poster.classList.contains('film-ready')) {
      cancelReveal();
      revealFilm();
    }
    if (water.currentTime === lastTime) {
      // Give cold downloads and range seeks more time than a stuck decoder.
      // The poster and all links remain usable throughout.
      const buffering = water.readyState < 3 || water.seeking;
      if (++failures >= (buffering ? 8 : 3)) return videoUnavailable();
      if (failures === 1 && !buffering) {
        water.pause();
        startWaterfall();
      }
    } else {
      failures = 0;
    }
    lastTime = water.currentTime;

    // If decoding is overloaded, drop only the extra pool strip first. Keep
    // the full-size film and lighting unless playback is still badly impaired.
    const q = water.getVideoPlaybackQuality?.();
    if (q && lastQuality && !water.seeking) {
      const count = q.totalVideoFrames - lastQuality.totalVideoFrames;
      const lost = q.droppedVideoFrames - lastQuality.droppedVideoFrames;
      choppy = count >= 12 && lost > count * .2 ? choppy + 1 : 0;
      if (choppy >= 2) {
        if (hero.hasAttribute('data-simple-pool')) return videoUnavailable();
        hero.setAttribute('data-simple-pool', '');
        hero.dispatchEvent(new Event('river-film-change'));
        choppy = 0;
      }
    }
    lastQuality = q;
  }

  function syncPlayback() {
    clearInterval(checkTimer);
    cancelReveal();
    failures = choppy = 0;
    lastTime = water.currentTime;
    lastQuality = undefined;
    updateControl();
    startWaterfall();
    if (!active()) return;
    revealFilm();
    // One wake check also repairs a discarded WebGL animation callback.
    if (needsFilm()) checkTimer = setInterval(checkProgress, 1200);
    else if (live()) checkTimer = setTimeout(checkProgress, 1200);
  }

  function reconcile(force = false) {
    const offscreen = document.hidden || frozen || landing || !visible;
    const suspended = offscreen || paused;
    const viewChanged = hero.hasAttribute('data-offscreen') !== offscreen;
    hero.toggleAttribute('data-offscreen', offscreen);
    const changed = hero.hasAttribute('data-suspended') !== suspended;
    if (!force && !changed && !viewChanged) return;
    hero.toggleAttribute('data-suspended', suspended);
    hero.dispatchEvent(new Event('river-lifecycle-change'));
    syncPlayback();
  }

  control?.addEventListener('click', () => {
    paused = !(paused || (unavailable && !live()));
    try {
      if (paused) localStorage.setItem(preference, '1');
      else localStorage.removeItem(preference);
    } catch { /* Apply the choice for this page only. */ }
    if (!paused && unavailable && !live()) {
      unavailable = false;
      water.removeAttribute('data-needs-renderer');
      if (water.error || water.readyState < 2) water.load();
    }
    reconcile(true);
  });
  reduced.addEventListener('change', event => {
    if (event.matches) {
      paused = true;
      reconcile(true);
    }
  });
  water.addEventListener('loadedmetadata', () => {
    if (resumeAt > 0 && Number.isFinite(water.duration) && water.duration > 0) {
      water.currentTime = resumeAt % water.duration;
    }
    resumeAt = 0;
  });
  water.addEventListener('error', () => { if (water.error) videoUnavailable(); });
  water.addEventListener('playing', () => {
    if (!needsFilm()) water.pause();
    else revealFilm();
  });
  water.addEventListener('seeked', revealFilm);
  water.addEventListener('pause', () => {
    if (needsFilm() && water.paused && !water.error) startWaterfall();
  });
  surface.addEventListener('water-renderer-change', syncPlayback);
  portrait.addEventListener('change', () => {
    // The packed detail strip belongs to the previous aspect ratio. Never
    // stretch it into view if the media is paused during rotation.
    showPoster();
    if (live() || surface.hasAttribute('data-water-layer')) surface.setAttribute('data-stale', '');
    syncPlayback();
  });

  function suspend() {
    frozen = true;
    reconcile();
  }
  function restore(event) {
    frozen = false;
    const bounds = hero.getBoundingClientRect();
    visible = bounds.bottom > topInset && bounds.top < document.documentElement.clientHeight;
    // Initial pageshow can arrive well after the observer started the film.
    // Don't restart its buffering grace period or reset the frame budget.
    reconcile(event?.type !== 'pageshow' || event.persisted);
  }
  document.addEventListener('visibilitychange', () => document.hidden ? suspend() : restore());
  document.addEventListener('freeze', suspend);
  document.addEventListener('resume', restore);
  window.addEventListener('pagehide', suspend);
  window.addEventListener('pageshow', restore);
  window.addEventListener('focus', restore);
  if (window.IntersectionObserver) new IntersectionObserver(entries => {
    visible = entries[entries.length - 1].isIntersecting;
    reconcile();
  }, { rootMargin: `-${topInset}px 0px 0px` }).observe(hero);
  if (landing) {
    // Fragment navigation may animate from the top after the initial paint.
    // Wait for it to settle before starting either the film or the simulation.
    function landed() {
      if (!landing) return;
      landing = false;
      document.removeEventListener('scrollend', landed);
      if (!frozen) restore();
    }
    document.addEventListener('scrollend', landed);
    setTimeout(landed, 1200);
  }
  updateControl();
})();
