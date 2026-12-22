"""Playwright setup for tests that need the live river even on SwiftShader."""


def simulate_live_renderer(page, *, slow=False):
    driver = """(() => {
      // Keep the actual shader pipeline and crop uniforms. Only the river
      // canvas should appear hardware accelerated to the homepage.
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type, options) {
        if (type !== 'webgl' || !this.hasAttribute('data-water-surface')) {
          return getContext.apply(this, arguments);
        }
        const gl = getContext.call(this, type, {...options, failIfMajorPerformanceCaveat: false});
        const info = gl?.getExtension('WEBGL_debug_renderer_info');
        if (info) {
          const get = WebGLRenderingContext.prototype.getParameter;
          gl.getParameter = key => key === info.UNMASKED_RENDERER_WEBGL ? 'Test GPU' : get.call(gl, key);
        }
        return gl;
      };

      // Keep native scheduling and cancellation, but cap the simulated frame
      // interval at 30 fps. Apply the same offset to the watchdog clock, which
      // must still advance in real time if callbacks are discarded.
      const request = window.requestAnimationFrame.bind(window);
      const now = performance.now.bind(performance);
      const slow = SIMULATE_SLOW;
      let previous, offset = 0;
      window.requestAnimationFrame = callback => request(time => {
        if (previous !== undefined && time !== previous) {
          const elapsed = time - previous;
          offset += elapsed - (slow ? 100 : Math.min(elapsed, 1000 / 30));
        }
        previous = time;
        callback(time - offset);
      });
      performance.now = () => now() - offset;
    })();"""
    page.add_init_script(driver.replace('SIMULATE_SLOW', 'true' if slow else 'false'))
