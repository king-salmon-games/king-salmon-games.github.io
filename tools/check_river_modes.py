"""Exercise the shipped CPU, still, motion preference and slow-renderer paths."""

import argparse
from urllib.parse import urljoin

from playwright.sync_api import expect, sync_playwright

from river_test_driver import simulate_live_renderer


def test_page(browser, **options):
    page = browser.new_page(**options)
    page.set_default_timeout(12_000)
    requests, errors = [], []
    page.on("request", lambda request: requests.append(request.url))
    page.on("pageerror", lambda error: errors.append(str(error)))
    return page, requests, errors


def no_graphics_downloads(requests):
    assert not any(filename in url for url in requests for filename in
                   ("water.frag", "weather.frag", "measured-falls.webp", "water-dynamics.webp")), requests


def check_film(browser, url):
    page, requests, errors = test_page(browser)
    page.goto(url)
    control = page.locator('[data-river-motion]')
    expect(page.locator('.scene-poster.film-ready')).to_have_count(1)
    page.wait_for_function("document.querySelector('video').currentTime > .3")
    expect(control).to_have_accessible_name('Pause waterfall')
    page.evaluate("window.scrollTo({top: 140, behavior: 'instant'})")
    page.wait_for_selector('.film-pool[data-frame]', state='attached')
    page.evaluate("window.scrollTo({top: document.body.scrollHeight, behavior: 'instant'})")
    page.wait_for_function("document.querySelector('video').paused")
    expect(page.locator('.film-pool[data-frame]')).to_have_count(0)
    page.evaluate("window.scrollTo({top: 0, behavior: 'instant'})")
    page.wait_for_function("!document.querySelector('video').paused")
    control.click()
    expect(control).to_have_accessible_name('Play waterfall')
    page.evaluate("window.dispatchEvent(new PageTransitionEvent('pageshow', {persisted: true}))")
    assert page.eval_on_selector('video', 'v => v.paused')
    page.set_viewport_size({"width": 390, "height": 844})
    expect(page.locator('.film-ready, .film-pool[data-frame]')).to_have_count(0)
    assert page.eval_on_selector('video', 'v => v.paused')
    requests.clear()
    page.reload()
    expect(control).to_have_accessible_name('Play waterfall')
    assert not any('.mp4' in path for path in requests)
    control.press('Enter')
    page.wait_for_function("document.querySelector('video').currentTime > .2")
    for width, height in [(320, 568), (390, 844), (1024, 768), (1366, 768)]:
        page.set_viewport_size({"width": width, "height": height})
        expected = 'mobile' if width <= 680 else 'desktop'
        page.wait_for_function(f"document.querySelector('video').currentSrc.includes('pool-{expected}')")
        expect(page.locator('.film-ready')).to_have_count(1)
        assert page.evaluate("""() => {
          const b = document.querySelector('[data-river-motion]').getBoundingClientRect();
          const a = document.querySelector('.explore-link').getBoundingClientRect();
          return b.width >= 44 && b.height >= 44 && b.right <= innerWidth && b.bottom <= innerHeight
            && (a.right < b.left || a.bottom < b.top);
        }"""), (width, height)
    no_graphics_downloads(requests)
    page.locator('.explore-link').click()
    page.wait_for_function("document.querySelector('video').paused")
    expect(page.locator('.game-image').first).to_be_in_viewport()
    requests.clear()
    page.reload()
    page.wait_for_timeout(1400)
    assert not any('.mp4' in u or '/river-scene.js' in u for u in requests)
    page.evaluate("window.scrollTo({top: 0, behavior: 'instant'})")
    page.wait_for_function("document.querySelector('video').currentTime > .2")
    assert not errors, errors
    page.close()
    print("Film, pool, viewport pause, resume, keyboard, saved choice and four layouts passed.")


def check_still(browser, url, mode):
    page, requests, errors = test_page(browser, reduced_motion='reduce' if mode == 'reduce' else 'no-preference')
    stalled = []
    if mode == 'blocked':
        page.route('**/*.mp4*', lambda route: route.abort())
    if mode == 'stall':
        page.route('**/*.mp4*', lambda route: stalled.append(route))
    if mode == 'drops':
        page.add_init_script("""let frames=0;
          HTMLVideoElement.prototype.getVideoPlaybackQuality = function() {
            frames += 30;
            return {totalVideoFrames: frames, droppedVideoFrames: frames / 2};
          }""")
    page.goto(url + ('?motion=off' if mode == 'off' else ''), wait_until='domcontentloaded')
    control = page.locator('[data-river-motion]')
    expect(control).to_be_visible()
    if mode == 'drops':
        page.wait_for_selector('[data-simple-pool]', state='attached')
    if mode in ['blocked', 'stall', 'drops']:
        page.wait_for_selector('[data-needs-renderer]', state='attached')
    else:
        page.wait_for_timeout(350)
        assert not any('.mp4' in u or '/river-scene.js' in u for u in requests)
    expect(control).to_have_accessible_name('Play waterfall')
    assert page.eval_on_selector('video', 'v => v.paused')
    expect(page.locator('.scene-poster.film-ready, .film-pool[data-frame]')).to_have_count(0)
    page.wait_for_function("document.querySelector('.scene-poster img').naturalWidth > 0")
    page.locator('.explore-link').click()
    page.wait_for_url('**/#games' if mode != 'off' else '**/?motion=off#games', wait_until='commit')
    expect(page.locator('.game-image').first).to_be_in_viewport()
    no_graphics_downloads(requests)
    assert not errors, errors
    for route in stalled:
        route.abort()
    page.close()
    print(f"{mode} kept the still and working navigation.")


def check_slow(browser, url):
    page, requests, errors = test_page(browser, viewport={"width": 800, "height": 640})
    simulate_live_renderer(page, slow=True)
    page.goto(url)
    page.wait_for_selector('[data-water-surface][data-ready]', state='attached')
    page.wait_for_function("!document.querySelector('[data-water-surface]').hasAttribute('data-ready')")
    page.wait_for_function("!document.querySelector('video').paused")
    page.evaluate("""() => {
      window.dispatchEvent(new PageTransitionEvent('pageshow', {persisted: true}));
      document.querySelector('video').dispatchEvent(new Event('river-video-unavailable'));
    }""")
    page.wait_for_timeout(500)
    expect(page.locator('[data-water-surface][data-ready]')).to_have_count(0)
    assert any('water.frag' in path for path in requests)
    assert not errors, errors
    page.close()
    print('A slow accepted renderer retired and stayed retired.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url', default='http://127.0.0.1:4173/')
    parser.add_argument('--browser-channel')
    args = parser.parse_args()
    with sync_playwright() as p:
        cpu = p.chromium.launch(channel=args.browser_channel, args=['--disable-gpu', '--disable-webgl',
                                                                    '--disable-accelerated-video-decode'])
        try:
            check_film(cpu, args.url)
            for mode in ['off', 'reduce', 'blocked', 'stall', 'drops']:
                check_still(cpu, args.url, mode)
            page, requests, errors = test_page(cpu)
            page.goto(urljoin(args.url, 'wumbos.html'))
            page.locator('.skyline-cloud').scroll_into_view_if_needed()
            expect(page.locator('.cloud-motion')).to_be_hidden()
            assert not errors, errors
        finally:
            cpu.close()
        software = p.chromium.launch(channel=args.browser_channel, args=['--use-gl=angle', '--use-angle=swiftshader'])
        try:
            page, requests, errors = test_page(software)
            page.goto(args.url)
            page.wait_for_function("document.querySelector('video').currentTime > 1")
            no_graphics_downloads(requests)
            assert not errors, errors
            page.close()
            print('Software rendering left the shader assets unloaded.')
            check_slow(software, args.url)
        finally:
            software.close()


if __name__ == '__main__':
    main()
