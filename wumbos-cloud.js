import { frameBudget, suitableForLiveScene } from './scene-performance.js?v=1';

const canvas = document.querySelector('.skyline-cloud');
const control = document.querySelector('.cloud-motion');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

const vertex = `#version 300 es
out vec2 uv;
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = vec2(corner.x, 1.0 - corner.y);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

// The river atlas packs 64 slices into its left half. Strip the one-pixel
// gutters once so the GPU can interpolate the density field in all three axes.
function uploadNoise(gl, atlas) {
  const stack = document.createElement('canvas');
  stack.width = 62;
  stack.height = 62 * 64;
  const ctx = stack.getContext('2d');
  for (let z = 0; z < 64; z++) {
    const row = 7 - Math.floor(z / 8);
    ctx.drawImage(atlas, (z % 8) * 64 + 1, row * 64 + 1, 62, 62, 0, z * 62, 62, 62);
  }
  gl.bindTexture(gl.TEXTURE_3D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, 62, 62, 64, 0, gl.RGBA, gl.UNSIGNED_BYTE,
    ctx.getImageData(0, 0, stack.width, stack.height).data);
}

async function createRenderer(gl) {
  const atlas = new Image();
  atlas.src = 'assets/river-scene/cloud-noise.png?v=2';
  const rooftop = new Image();
  rooftop.src = 'assets/wumbos-rooftop.webp';
  const [fragment] = await Promise.all([
    fetch('assets/wumbos-cloud.frag?v=2').then(response => {
      if (!response.ok) throw new Error('Cloud shader unavailable');
      return response.text();
    }), atlas.decode(), rooftop.decode()
  ]);
  if (unavailable || !onScreen || paused || reduced.matches || document.hidden) return null;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getAttachedShaders(program).map(s => gl.getShaderInfoLog(s)).join(' '));
  }
  gl.useProgram(program);
  uploadNoise(gl, atlas);
  // The clear plate and live volume are revealed as one layer over the poster.
  canvas.style.backgroundImage = 'url("' + rooftop.src + '")';
  const time = gl.getUniformLocation(program, 'time');
  return seconds => {
    gl.uniform1f(time, seconds);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

let gl, draw, frame, previous, elapsed = 0;
let renderLimit = 896;
const budget = frameBudget(22);
let onScreen = false;
let paused = false;
let resize = true;
let starting = false;
let unavailable = false;

function render(now) {
  const check = resize || !canvas.hasAttribute('data-live');
  if (resize) {
    const width = Math.min(renderLimit, Math.round(canvas.clientWidth * devicePixelRatio));
    canvas.width = Math.max(1, width);
    canvas.height = Math.max(1, Math.round(width * 941 / 1672));
    gl.viewport(0, 0, canvas.width, canvas.height);
    resize = false;
  }
  if (previous) elapsed += Math.min(0.1, (now - previous) / 1000);
  previous = now;
  draw(elapsed);
  if (check) {
    if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) throw new Error('Cloud render failed');
    canvas.toggleAttribute('data-live', true);
    control.hidden = false;
  }
}

function animate(now) {
  if (!previous || now - previous >= 1000 / 30 - 1) {
    const action = budget.sample(now);
    if (action === 'stop' || (action === 'reduce' && renderLimit <= 360)) return fallback();
    if (action === 'reduce') {
      renderLimit = Math.max(360, Math.round(canvas.width * .75));
      resize = true;
    }
    try {
      render(now);
    } catch {
      fallback();
      return;
    }
  }
  frame = requestAnimationFrame(animate);
}

function fallback() {
  if (unavailable) return;
  unavailable = true;
  sync();
  if (gl && !gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext();
}

async function sync() {
  cancelAnimationFrame(frame);
  previous = 0;
  budget.reset();
  if (unavailable || reduced.matches) {
    canvas.removeAttribute('data-live');
    control.hidden = true;
    return;
  }
  if (paused) {
    control.hidden = false;
    return;
  }
  if (!onScreen || document.hidden || starting) return;
  if (!draw) {
    starting = true;
    try {
      gl = canvas.getContext('webgl2', { antialias: false, alpha: true, depth: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true });
      if (!suitableForLiveScene(gl)) throw new Error('WebGL 2 unavailable');
      draw = await createRenderer(gl);
    } catch {
      // The poster is a complete, accessible scene even with no GPU.
      unavailable = true;
    }
    starting = false;
    sync();
    return;
  }
  frame = requestAnimationFrame(animate);
}

control.addEventListener('click', () => {
  paused = !paused;
  control.toggleAttribute('data-paused', paused);
  control.setAttribute('aria-label', paused ? 'Play cloud animation' : 'Pause cloud animation');
  sync();
});
canvas.addEventListener('webglcontextlost', fallback);
document.addEventListener('visibilitychange', sync);
reduced.addEventListener('change', sync);
new ResizeObserver(() => { resize = true; }).observe(canvas);
window.addEventListener('pageshow', sync);
new IntersectionObserver(entries => {
  onScreen = entries[entries.length - 1].isIntersecting;
  sync();
}).observe(canvas.parentElement);
