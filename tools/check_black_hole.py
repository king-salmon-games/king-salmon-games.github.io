#!/usr/bin/env python3
"""Check the black hole demo on a running local preview with Python Playwright.

For installed Chrome, run python tools/check_black_hole.py --browser-channel chrome.
"""

import argparse
import math

from playwright.sync_api import expect, sync_playwright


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
    const gl = document.querySelector('canvas')?.testGL;
    const program = gl?.getParameter(gl.CURRENT_PROGRAM);
    if (!program) return null;
    const read = name => gl.getUniform(program, gl.getUniformLocation(program, name));
    return {
      time: read('iTime'), shot: [...read('iShot')], resolution: [...read('iResolution')],
      offset: read('frameOffset'), buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight]
    };
  };
})();"""


def check_layout(page, width, height):
    page.evaluate("document.fonts.ready")
    top = page.locator("header").bounding_box()["height"]
    canvas = page.locator("canvas").bounding_box()
    assert canvas == {"x": 0, "y": top, "width": width, "height": height - top}, canvas
    assert page.evaluate("""() => {
        const root = document.documentElement;
        return root.scrollWidth <= innerWidth && root.scrollHeight <= innerHeight;
    }"""), (width, height)
    copy = page.locator("header #copy")
    credit = page.locator("footer .credit")
    course = page.locator("footer").get_by_text("Computer Graphics in AI Era")
    link = page.locator('footer a[href="third-party-notices.txt"]')
    expect(copy).to_have_text("Copy link")
    expect(credit).to_have_text("Created by Josh Hall")
    expect(link).to_have_text("Three.js + GLSL")
    for item in (copy, course, link, credit):
        expect(item).to_be_visible()
        expect(item).to_be_in_viewport(ratio=0.99)
    box = credit.bounding_box()
    assert box["x"] + box["width"] / 2 > width / 2 and box["y"] > height * .75, box
    # The prompt spans the whole canvas. Measure the text, even after it fades.
    assert page.evaluate("""() => {
        const range = document.createRange();
        range.selectNodeContents(document.querySelector("#hint"));
        const hint = range.getBoundingClientRect();
        return [...document.querySelectorAll("footer p, footer a")].every(item => {
            const r = item.getBoundingClientRect();
            return hint.bottom < r.top || hint.right < r.left || hint.left > r.right;
        });
    }"""), f"Launch prompt overlaps credits at {width}×{height}"
    return canvas


def scene_shot(frame):
    # The shader applies the scene aspect ratio around the horizontal midpoint.
    x, y, fired = frame["shot"]
    w, h = frame["resolution"]
    return (x - .5) * w / h, y, fired


def check(browser, url, mobile):
    sizes = ([(390, 844, "tap"), (844, 335, "tap"), (844, 390, "tap"),
              (320, 568, "tap"), (480, 320, "tap"), (375, 430, "tap")] if mobile
             else [(1024, 800, "left"), (768, 800, "right")])
    page = browser.new_page(viewport={"width": sizes[0][0], "height": sizes[0][1]},
                            is_mobile=mobile, has_touch=mobile)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
    try:
        page.add_init_script(PROBE)
        page.goto(url)
        expect(page.locator("canvas")).to_have_count(1)
        expect(page.locator("#playback, #expand")).to_have_count(0)
        hint = page.locator("#hint")
        previous = None
        for width, height, button in sizes:
            page.set_viewport_size({"width": width, "height": height})
            before = page.wait_for_function("""([width, height, time]) => {
                const frame = readFrame();
                return frame?.time > time && frame.buffer[0] === width &&
                       frame.buffer[1] === height - document.querySelector("header").offsetHeight &&
                       frame.resolution[0] === width && frame;
            }""", arg=[width, height, previous["time"] if previous else 0]).json_value()
            canvas = check_layout(page, width, height)
            assert before["buffer"] == [width, canvas["height"]], before
            if previous:
                assert math.dist(scene_shot(before), scene_shot(previous)) < 1e-5, (previous, before)
                expect(hint).to_have_css("opacity", "0")
            else:
                assert before["shot"][2] < 0, "The demo started with an active photon."
                action = "Tap" if mobile else "Click"
                expect(hint).to_have_text(f"{action} to launch a photon")
                expect(hint).to_have_css("opacity", "1")
                expect(hint).to_be_in_viewport(ratio=0.99)

            # Exercise opposite sides of the canvas and the shader's bottom-up Y axis.
            u, v = (.23, .31) if not previous else (.77, .69)
            x, y = u * width, canvas["y"] + v * canvas["height"]
            if mobile:
                page.touchscreen.tap(x, y)
            else:
                page.mouse.click(x, y, button=button)
            after = page.wait_for_function("""before => {
                const frame = readFrame();
                return frame?.time > before.time && frame.shot[2] > before.shot[2] && frame;
            }""", arg=before).json_value()
            sx, sy, fired = after["shot"]
            rw, rh = after["resolution"]
            offset = after["offset"]
            assert rw == width and abs(rh + 2 * offset - canvas["height"]) < .001, after
            if canvas["height"] > width:
                assert offset > 0, "Portrait framing should extend the sky above and below the disk."
            assert before["time"] <= fired <= after["time"], after
            # Project the actual shader launch back into top-down viewport pixels.
            assert abs(sx * rw - x) < 2 and abs(height - (offset + sy * rh) - y) < 2, after
            expect(hint).to_have_css("opacity", "0")
            assert not errors, errors
            print(f"{width}×{height} {button} input passed at {sx:.3f}, {sy:.3f}.")
            previous = after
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
