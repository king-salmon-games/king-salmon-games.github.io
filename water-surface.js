import { setupPoolDetail } from './pool-detail.js?v=5';
import { frameBudget, suitableForLiveScene } from './scene-performance.js?v=1';

async function startLiveScene(canvas, poolDetail) {
  const hero = canvas.closest('.river-hero');
  const film = hero.querySelector('[data-river-water]');
  const portrait = window.matchMedia('(max-width: 680px)');
  let engine;
  let gl;
  try {
    engine = await import('./river-scene.js?v=9');
    if (hero.hasAttribute('data-suspended')) return false;
    gl = engine.openSceneContext(canvas, true);
    if (!suitableForLiveScene(gl)) return;
  } catch {
    // The film also covers module loading failures and blocked GPU contexts.
    return;
  }
  const { createRiverScene, landscape, sceneStartTime } = engine;

  const frameInterval = 1000 / 30;
  const crop = new Float32Array(4);
  let scene;
  let generation = 0;
  let frame = 0;
  let nextFrame = 0;
  let retired = false;
  let waterOnly = matchMedia('(pointer: coarse)').matches && !film.error && !film.hasAttribute('data-needs-renderer');
  let presentation = '';
  let quality = 1;
  const budget = frameBudget(waterOnly ? 25 : 21);
  let needsResize = true;
  let previousDraw = null;
  let sceneTime = sceneStartTime;
  // Start each visit in a different stretch of river. This clock advances only
  // on presented frames and never seeks with a 48-second lap of the weather.
  let waterTime = sceneStartTime + Math.random() * 720;
  canvas.riverSceneTime = () => sceneTime;

  function showSurface(ready) {
    const next = ready ? (waterOnly ? 'layer' : 'scene') : '';
    if (presentation === next) return;
    if (presentation === 'scene' && !film.error && Number.isFinite(film.duration) && film.duration > 0) {
      film.currentTime = (sceneTime - sceneStartTime) % film.duration;
    }
    presentation = next;
    canvas.toggleAttribute('data-ready', next === 'scene');
    canvas.toggleAttribute('data-water-layer', next === 'layer');
    canvas.dispatchEvent(new Event('water-renderer-change'));
  }

  function requestResize() {
    needsResize = true;
  }

  function resize() {
    const bounds = hero.getBoundingClientRect();
    const { width, height } = bounds;
    if (width < 1 || height < 1) return;
    needsResize = false;

    const pixelBudget = waterOnly ? 275000 : portrait.matches ? 480000 : 980000;
    const density = Math.min(window.devicePixelRatio || 1, 1.6, Math.sqrt(pixelBudget / (width * height)));
    const w = Math.max(1, Math.round(width * density * quality));
    const h = Math.max(1, Math.round(height * density * quality));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }

    // The visible film frame is also the camera for the GPU and moon.
    // Convert its CSS bounds into the shader's bottom-origin plate coordinates.
    const frame = film.parentElement.getBoundingClientRect();
    const sourceWidth = portrait.matches ? landscape.portraitWidth : landscape.width;
    const sourceLeft = portrait.matches ? landscape.portraitLeft : 0;
    crop[0] = (sourceLeft + (bounds.left - frame.left) * sourceWidth / frame.width) / landscape.width;
    crop[1] = (frame.bottom - bounds.bottom) / frame.height;
    crop[2] = (width / frame.width) * (sourceWidth / landscape.width);
    crop[3] = height / frame.height;
  }

  function useFilm() {
    retired = true;
    scene = null;
    engine.discardRiverAssets();
    cancelAnimationFrame(frame);
    frame = 0;
    showSurface(false);
    resizeObserver.disconnect();
    // Let the last good frame fade over the film before releasing its buffer.
    setTimeout(() => gl.getExtension('WEBGL_lose_context')?.loseContext(), 300);
  }

  function draw(now) {
    frame = requestAnimationFrame(draw);
    if (!nextFrame) nextFrame = now;
    if (now + 0.5 < nextFrame) return;
    nextFrame += (1 + Math.floor((now + 0.5 - nextFrame) / frameInterval)) * frameInterval;
    if (gl.isContextLost()) {
      contextLost();
      return;
    }
    const action = budget.sample(now);
    if (action === 'stop' || (action === 'reduce' && quality <= 0.56)) {
      // Once retired, a rejected video or a tab restore must not restart a
      // renderer known to stall this page. The painted still always works.
      useFilm();
      return;
    }
    if (action === 'reduce') {
      quality = Math.max(0.55, quality * 0.74);
      requestResize();
    }
    const step = previousDraw === null ? 0 : Math.min(now - previousDraw, 2 * frameInterval) / 1000;
    waterTime += step;
    if (waterOnly || !presentation) {
      // Start at the frame the visitor can see, even after a slow startup.
      if (film.readyState >= 2 && !film.seeking) sceneTime = sceneStartTime + film.currentTime;
    } else {
      // A stalled browser should resume the wind without skipping through it.
      sceneTime += step;
    }
    previousDraw = now;
    try {
      // Resizing clears the drawing buffer. Register and redraw the whole
      // layer before the compositor can present a partially resized view.
      if (needsResize) resize();
      if (needsResize) return;
      scene.render(sceneTime, crop, true, poolDetail(), waterTime, waterOnly);
      canvas.removeAttribute('data-stale');
    } catch {
      // A GPU reset can invalidate the framebuffer before the loss event is
      // delivered. Let the event handlers rebuild it when the context returns.
      if (!gl.isContextLost()) useFilm();
      return;
    }
    if (!presentation || (presentation === 'layer' && !waterOnly)) {
      const error = gl.getError();
      if (gl.isContextLost() || error === gl.CONTEXT_LOST_WEBGL) return;
      if (error !== gl.NO_ERROR) { useFilm(); return; }
      showSurface(true);
    }
  }

  function syncFrames(rearming = false) {
    cancelAnimationFrame(frame);
    frame = 0;
    nextFrame = 0;
    previousDraw = null;
    if (!rearming) budget.reset();
    if (!retired && scene && !document.hidden && !hero.hasAttribute('data-suspended')) {
      frame = requestAnimationFrame(draw);
    }
  }

  let initializing = false;
  async function initialize() {
    if (retired || initializing || scene || hero.hasAttribute('data-suspended')) return;
    initializing = true;
    const attempt = ++generation;
    const isCurrent = () => !retired && attempt === generation && !gl.isContextLost();
    try {
      const renderer = await createRiverScene(gl, () => isCurrent() && !hero.hasAttribute('data-suspended'));
      if (!renderer || !isCurrent()) return;
      scene = renderer;
      requestResize();
      syncFrames();
    } catch (error) {
      if (!isCurrent()) return;
      console.warn('River film selected:', error.message);
      useFilm();
    } finally {
      if (attempt === generation) initializing = false;
    }
  }

  const resizeObserver = new ResizeObserver(() => {
    if (presentation && hero.hasAttribute('data-suspended')) canvas.setAttribute('data-stale', '');
    requestResize();
  });
  resizeObserver.observe(hero);
  film.addEventListener('river-video-unavailable', () => {
    if (retired || !waterOnly) return;
    // A capable touch GPU can still supply the landscape without its film.
    waterOnly = false;
    requestResize();
    syncFrames();
  });
  function syncViewport() {
    if (retired) return;
    if (!hero.hasAttribute('data-suspended')) {
      requestResize();
      if (gl.isContextLost()) return contextLost();
      if (!scene) initialize();
    }
    syncFrames();
  }
  hero.addEventListener('river-lifecycle-change', syncViewport);
  hero.addEventListener('river-check-frames', () => {
    if (scene && (previousDraw === null || performance.now() - previousDraw > 500)) syncFrames(true);
  });
  portrait.addEventListener('change', requestResize);
  function contextLost() {
    generation++;
    initializing = false;
    scene = null;
    syncFrames();
    showSurface(false);
  }
  canvas.addEventListener('webglcontextlost', event => {
    if (retired) return;
    event.preventDefault();
    contextLost();
  });
  canvas.addEventListener('webglcontextrestored', initialize);
  initialize();
}

const canvas = document.querySelector('[data-water-surface]');
if (canvas) {
  const hero = canvas.closest('.river-hero');
  const film = hero.querySelector('[data-river-water]');
  const poolDetail = setupPoolDetail(hero, film, canvas);
  // Keep the first paint and navigation independent of shader startup. A
  // paused page or a link straight to Games needs no GPU assets at all.
  let started = false;
  function schedule() {
    if (started || document.hidden || hero.hasAttribute('data-suspended')) return;
    started = true;
    const begin = async () => {
      if (document.hidden || hero.hasAttribute('data-suspended') ||
          await startLiveScene(canvas, poolDetail) === false) started = false;
    };
    if (window.requestIdleCallback) requestIdleCallback(begin, { timeout: 600 });
    else setTimeout(begin, 100);
  }
  hero.addEventListener('river-lifecycle-change', schedule);
  schedule();
}
