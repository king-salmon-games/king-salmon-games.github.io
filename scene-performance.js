// A context can be available even when every pixel will be shaded on the CPU.
// Renderer names are optional. Never store them or require a particular GPU.
export function suitableForLiveScene(gl) {
  if (!gl || gl.isContextLost()) return false;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  if (!/swiftshader|llvmpipe|softpipe|swrast|software rasterizer|microsoft basic render|\bwarp\b/i.test(renderer)) return true;
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return false;
}

// Measure delivered intervals, not the number of callbacks including the first.
// Ignore time spent paused. A very slow scene must give the page back promptly.
export function frameBudget(minimum) {
  let start, previous, longest, intervals, slow;
  function reset() {
    start = undefined;
    longest = intervals = slow = 0;
  }
  reset();
  function sample(now) {
    if (start === undefined) {
      start = previous = now;
      return;
    }
    const gap = now - previous;
    previous = now;
    if (gap >= 550) return 'stop';
    longest = Math.max(gap, longest);
    intervals++;
    const elapsed = now - start;
    if (elapsed < 800) return;
    // Discount one isolated hitch (for instance a font decode). A series of
    // expensive draws still counts, including on a low-refresh display.
    const fps = (intervals - 1) * 1000 / (elapsed - longest);
    start = now;
    intervals = longest = 0;
    if (fps < 16) return 'stop';
    slow = fps < minimum ? slow + 1 : 0;
    if (slow >= 2) {
      slow = 0;
      return 'reduce';
    }
  }
  return { reset, sample };
}
