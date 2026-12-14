#!/usr/bin/env python3
"""Check the black hole demo on a running local preview with Python Playwright.

For installed Chrome, run python tools/check_black_hole.py --browser-channel chrome.
"""

import argparse

from playwright.sync_api import sync_playwright


# Let the page choose the WebGL version and context options, then read back
# uniforms from the linked program without relying on application internals.
PROBE = """(() => {
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function(type, ...args) {
    const context = get.call(this, type, ...args);
    if (type.startsWith('webgl') && context) this.testGL = context;
    return context;
  };
  window.readFrame = () => {
    const gl = document.querySelector('canvas').testGL;
    const program = gl?.getParameter(gl.CURRENT_PROGRAM);
    if (!program) return null;
    const read = name => gl.getUniform(program, gl.getUniformLocation(program, name));
    return {
      time: read('iTime'), shot: [...read('iShot')], resolution: [...read('iResolution')],
      buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight]
    };
  };
})();"""


def check(browser, url, mobile):
    sizes = [(390, "tap"), (320, "tap")] if mobile else [(1024, "left"), (768, "right")]
    page = browser.new_page(viewport={"width": sizes[0][0], "height": 800},
                            is_mobile=mobile, has_touch=mobile)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
    try:
        page.add_init_script(PROBE)
        page.goto(url)
        canvas = page.locator("canvas")
        assert canvas.count() == 1, "Expected a single simulation canvas."
        previous_width = 0
        for width, button in sizes:
            page.set_viewport_size({"width": width, "height": 800})
            canvas.scroll_into_view_if_needed()
            before = page.wait_for_function("""previous => {
                const frame = readFrame();
                return frame?.time > 0 && frame.buffer[0] !== previous && frame;
            }""", arg=previous_width).json_value()
            if not previous_width:
                assert before["shot"][2] < 0, "The demo started with an active photon."
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
            box = canvas.bounding_box()
            assert box["x"] >= 0 and box["x"] + box["width"] <= width, box

            # Exercise opposite sides of the canvas and the shader's bottom-up Y axis.
            u, v = (.23, .31) if not previous_width else (.77, .69)
            x = box["x"] + u * box["width"]
            y = box["y"] + v * box["height"]
            if mobile:
                page.touchscreen.tap(x, y)
            else:
                page.mouse.click(x, y, button=button)
            after = page.wait_for_function("""before => {
                const frame = readFrame();
                return frame?.time > before.time && frame.shot[2] > before.shot[2] && frame;
            }""", arg=before).json_value()
            sx, sy, fired = after["shot"]
            assert after["resolution"] == after["buffer"], after
            assert before["time"] <= fired <= after["time"], after
            assert abs(sx - u) * box["width"] < 2 and abs(sy - (1 - v)) * box["height"] < 2, after
            assert not errors, errors
            print(f"{width}px {button} input passed at {sx:.3f}, {sy:.3f}.")
            previous_width = after["buffer"][0]
    finally:
        page.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:4173/labs/black-hole/")
    parser.add_argument("--browser-channel", help="Use an installed Chromium channel, e.g. chrome.")
    args = parser.parse_args()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel=args.browser_channel, args=["--enable-unsafe-swiftshader"])
        try:
            for mobile in (False, True):
                check(browser, args.url, mobile)
        finally:
            browser.close()


if __name__ == "__main__":
    main()
