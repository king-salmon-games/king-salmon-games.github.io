#!/usr/bin/env python3
"""Exercise the profile page with Python Playwright and local fixtures only."""

import argparse
import re
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
SITE = "https://studio.test"
BROKER = "https://signin.test"
EMAIL = "player@example.test"
BACKUP = dict(hasBackup=True, updatedAtMs=1797278706000, completed=121, genius=60,
              skins=14, cash=2540, crates=6, hints=4, foil=25)


class Preview:
    """Intercept the entire context, including popups. No requests leave the browser."""

    def __init__(self, context):
        self.options = dict(emailEnabled=True, socialEnabled=True)
        self.options_status = 200
        self.origin = BROKER
        self.url = BROKER + "/activate"
        self.answers = []
        self.calls = []
        self.errors = []
        context.route("**/*", self.serve)
        self.page = context.new_page()
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        self.page.set_default_timeout(4000)
        self.page.clock.install()

    def serve(self, route):
        req = route.request
        url = urlsplit(req.url)
        path = url.path
        file = (ROOT / path.lstrip("/")).resolve()
        if not req.url.startswith(SITE + "/"):
            self.errors.append("Unexpected host")
        elif path.startswith("/v1/ksg/"):
            assert not url.query and not req.headers.get("cookie") and not req.headers.get("referer")
            if path == "/v1/ksg/options" and req.method == "GET":
                if self.options_status == 404:
                    return route.fulfill(status=404, content_type="text/html", body="<h1>Page missing</h1>")
                return route.fulfill(status=self.options_status, json=self.options)
            if req.method == "POST" and req.headers["content-type"] == "application/json":
                body = req.post_data_json
                self.calls.append(body)
                if path == "/v1/ksg/web/begin":
                    assert set(body) == {"provider", "email", "binding"}
                    assert re.fullmatch("[0-9a-f]{64}", body["binding"])
                    assert body["email"] == (EMAIL if body["provider"] == "email" else "")
                    return route.fulfill(json=dict(challengeId="fixture", verificationUrl=self.url,
                                                   userCode="KSG-123", intervalSeconds=7))
                if path == "/v1/ksg/web/verify" and self.answers:
                    assert set(body) == {"challengeId", "binding", "code"}
                    assert body["challengeId"] == "fixture"
                    start = next(call for call in reversed(self.calls) if "provider" in call)
                    assert body["binding"] == start["binding"]
                    assert body["code"] == ("012345" if start["provider"] == "email" else "")
                    status, data = self.answers.pop(0)
                    return route.fulfill(status=status, json=data)
            self.errors.append("Unexpected API call")
        elif req.method == "GET" and ROOT in file.parents and file.is_file():
            if path == "/profile.html":
                html = file.read_text().replace('name="ksg-verification-origin" content=""',
                                                f'name="ksg-verification-origin" content="{self.origin}"')
                return route.fulfill(content_type="text/html", body=html)
            return route.fulfill(path=file)
        else:
            self.errors.append(path)
        route.abort()

    def open(self):
        self.page.goto(SITE + "/profile.html")
        self.page.evaluate("document.fonts.ready")

    def begin_email(self):
        self.page.get_by_label("Email address").fill(EMAIL)
        self.page.get_by_role("button", name="Send a code").click()
        expect(self.page.locator("#code")).to_be_focused()
        expect(self.page.locator("#email")).to_have_value("")

    def verify(self):
        field = self.page.get_by_label("6-digit email code")
        field.fill("012345")
        field.press("Enter")


def check(browser):
    context = browser.new_context(service_workers="block", locale="en-US", reduced_motion="reduce")
    preview = Preview(context)
    page = preview.page
    title = page.locator("#panel-title")
    status = page.locator("#status")
    for source in ("creamcheese.html", "support.html"):
        page.goto(SITE + "/" + source)
        if source == "creamcheese.html":
            waitlist = page.get_by_role("link", name="Join waitlist")
            expect(waitlist).to_have_attribute("href", "wishlist.html?game=creamcheese")
            waitlist.click()
            selected = page.locator('#wishlist-form input[name="game"]:checked')
            expect(selected).to_have_count(1)
            expect(selected).to_have_value("creamcheese")
            page.go_back()
        page.locator('a[href="profile.html"]').click()
        expect(page.locator("#email")).to_be_visible()
        expect(page.locator(".profile-guide")).to_contain_text("Build 100 or earlier?")
    for width in (320, 390, 768, 820, 1280):
        page.set_viewport_size(dict(width=width, height=844))
        expect(page.locator(".menu-toggle")).to_be_visible(visible=width <= 575)
        expect(page.locator(".header-actions")).to_be_in_viewport(ratio=.99)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width

    preview.answers = [(400, {"error": "invalid_code"}), (200, BACKUP)]
    preview.begin_email()
    preview.verify()
    expect(status).to_contain_text("didn’t match")
    expect(page.locator("#code")).to_have_value("")
    preview.verify()
    expect(title).to_have_text("Last backup")
    expect(page.locator("#backup dd")).to_have_text(["121", "60", "14", "2,540", "6", "4", "25"])
    assert page.locator("#saved").get_attribute("datetime").endswith("Z")
    assert page.url == SITE + "/profile.html"
    assert page.evaluate("localStorage.length + sessionStorage.length") == 0
    assert not context.cookies()
    page.get_by_role("button", name="Sign out").click()
    assert not any(page.locator("#backup dd, #saved").all_text_contents())

    page.set_viewport_size(dict(width=390, height=844))
    preview.answers = [(409, {"error": "authorization_pending"}), (200, BACKUP)]
    page.get_by_role("button", name="Continue with Google").click()
    expect(page.locator("#user-code")).to_have_text("KSG-123")
    expect(page.locator("#verification")).to_have_attribute("href", BROKER + "/activate")
    page.clock.fast_forward(4500)
    assert len(preview.answers) == 2
    with page.expect_response("**/web/verify"):
        page.clock.fast_forward(3000)
    page.clock.fast_forward(7500)
    expect(title).to_have_text("Last backup")
    page.clock.fast_forward(300001)
    expect(page.locator("#backup")).to_be_hidden()
    assert not any(page.locator("#backup dd, #saved").all_text_contents())

    page.get_by_role("button", name="Continue with Apple").click()
    expect(page.locator("#user-code")).to_have_text("KSG-123")
    page.get_by_role("button", name="Cancel").click()
    page.clock.fast_forward(20000)
    expect(page.locator("#user-code")).to_be_empty()
    assert page.locator("#verification").get_attribute("href") is None
    for url in ("http://signin.test/", "https://elsewhere.test/", "https://user@signin.test/",
                BROKER + "/activate?code=x", BROKER + "/activate#x"):
        preview.url = url
        page.get_by_role("button", name="Continue with Apple").click()
        expect(title).to_have_text("Sign-in unavailable")
        assert page.locator("#verification").get_attribute("href") is None
        page.locator("#retry").click()

    for response, message in [(404, "not_linked"), (400, "invalid_challenge"), (429, "rate_limited")]:
        preview.answers = [(response, {"error": message})]
        preview.begin_email()
        preview.verify()
        expect(page.locator("#email")).to_be_visible()
        expect(status).to_have_attribute("data-error", "")
    preview.answers = [(200, {"hasBackup": False})]
    preview.begin_email()
    preview.verify()
    expect(title).to_have_text("No backup yet")
    page.get_by_role("button", name="Sign out").click()
    preview.begin_email()
    page.clock.fast_forward(600001)
    expect(status).to_contain_text("expired")
    preview.answers = [(200, dict(BACKUP, hints=-1))]
    preview.begin_email()
    preview.verify()
    expect(title).to_have_text("Sign-in unavailable")
    assert not any(page.locator("#backup dd").all_text_contents())

    preview.open()
    preview.answers = [(200, BACKUP)]
    preview.begin_email()
    preview.verify()
    expect(title).to_have_text("Last backup")
    page.evaluate("dispatchEvent(new PageTransitionEvent('pagehide', {persisted: true}))")
    assert not any(page.locator("#backup dd, #saved").all_text_contents())
    page.evaluate("dispatchEvent(new PageTransitionEvent('pageshow', {persisted: true}))")
    expect(page.locator("#email")).to_be_visible()
    for preview.origin in ("", "https://", BROKER + "/activate", "http://signin.test", "https://user@signin.test"):
        preview.open()
        expect(page.locator("#email")).to_be_visible()
        expect(page.locator("#social")).to_be_hidden()

    preview.origin = BROKER
    for preview.options_status, preview.options in [
        (404, None), (503, {"error": "cloud_disabled"}), (200, dict(emailEnabled=False, socialEnabled=False))
    ]:
        preview.open()
        expect(title).to_have_text("Keep your save")
        expect(status).to_contain_text("sign-in is off")
        expect(page.locator("#methods")).to_be_hidden()
        expect(page.locator("#retry")).to_be_hidden()
    preview.options = dict(emailEnabled="true", socialEnabled=1)
    preview.open()
    expect(title).to_have_text("Sign-in unavailable")
    expect(page.locator("#methods")).to_be_hidden()
    preview.options = dict(emailEnabled=True, socialEnabled=False)
    page.locator("#retry").click()
    expect(page.locator("#email")).to_be_visible()
    expect(page.locator("#social")).to_be_hidden()
    expect(page.locator("#web-passkey")).to_be_hidden()
    previous = len(preview.calls)
    for fragment in ("link-ABC", "web-ABCD234567", "restore-ABCD234567", "link-ABCD234567"):
        page.goto(SITE + "/profile.html#" + fragment)
        expect(title).to_have_text("Return to the game")
        expect(page.locator("#game-actions")).to_be_hidden()
        expect(page.locator("#methods")).to_be_hidden()
        assert page.url == SITE + "/profile.html"
    preview.options = dict(emailEnabled=True, socialEnabled=True, passkeyEnabled=True)
    page.goto("about:blank")
    preview.open()
    expect(page.locator("#web-passkey")).to_be_visible()
    expect(page.locator("#social")).to_be_visible()
    expect(page.locator("#email")).to_be_visible()
    for width in (320, 390, 768, 820, 1280):
        page.set_viewport_size(dict(width=width, height=844))
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
    page.goto(SITE + "/profile.html#link-ABCD234567")
    expect(page.locator("#game-actions")).to_be_visible()
    expect(page.locator("#methods")).to_be_hidden()
    page.locator("#cancel").click()
    expect(page.locator("#game-actions")).to_be_hidden()
    assert len(preview.calls) == previous
    bindings = [call["binding"] for call in preview.calls if "provider" in call]
    assert len(bindings) == len(set(bindings))
    assert not preview.errors, preview.errors
    context.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser-channel", help="Use chrome for installed Google Chrome")
    args = parser.parse_args()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel=args.browser_channel)
        check(browser)
        browser.close()
    print("Profile checks passed using local fixtures.")
