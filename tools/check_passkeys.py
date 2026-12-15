#!/usr/bin/env python3
"""Exercise profile.html with Chrome's virtual authenticator and a disposable loopback game API."""

import argparse
import json
import re
import secrets
from http.client import HTTPConnection
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
ORIGIN = "https://kingsalmongames.com"
PAGE = ORIGIN + "/profile.html"
ROUTES = {"options", "web/begin", "web/verify", "passkey/options", "passkey/finish"}


def call(port, path, body=None, token=None):
    # Literal loopback and no redirects. No HTTP traffic goes to the site or a public API.
    connection = HTTPConnection("127.0.0.1", port, timeout=8)
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    try:
        payload = json.dumps(body).encode() if body is not None else None
        connection.request("GET" if payload is None else "POST", path, payload, headers)
        response = connection.getresponse()
        if path.startswith("/v1/ksg/"):
            assert "no-store" in response.getheader("cache-control", "")
        return response.status, json.loads(response.read())
    finally:
        connection.close()


def exercise(browser, port, sample, legacy):
    context = browser.new_context(service_workers="block", viewport={"width": 320, "height": 568})
    calls, errors = [], []
    if legacy:
        context.add_init_script("""if (window.PublicKeyCredential) {
            delete PublicKeyCredential.parseCreationOptionsFromJSON;
            delete PublicKeyCredential.parseRequestOptionsFromJSON;
            delete PublicKeyCredential.prototype.toJSON; }""")

    def serve(route):
        req = route.request
        url = urlsplit(req.url)
        file = (ROOT / url.path.lstrip("/")).resolve()
        if req.url.startswith(ORIGIN + "/"):
            if url.path.startswith("/v1/ksg/"):
                path = url.path[len("/v1/ksg/"):]
                assert path in ROUTES and not url.query and not url.fragment
                assert not any(req.headers.get(h) for h in ("cookie", "referer", "authorization"))
                assert req.method == ("GET" if path == "options" else "POST")
                body = None if path == "options" else req.post_data_json
                if body:
                    assert req.headers["content-type"] == "application/json"
                    assert len(req.post_data_buffer) <= 8192
                status, data = call(port, url.path, body)
                calls.append((path, status, data.get("error")))
                if path == "web/verify" and status == 200:
                    assert set(data) == {"completed", "cash", "genius", "skins", "crates", "hints",
                                         "foil", "hasBackup", "updatedAtMs"}
                return route.fulfill(json=data, status=status)
            if req.method == "GET" and ROOT in file.parents and file.is_file():
                return route.fulfill(path=file)
        errors.append("Unexpected browser request")
        route.abort()

    context.route("**/*", serve)
    page = context.new_page()
    page.set_default_timeout(7000)
    page.on("pageerror", lambda error: errors.append(error.name))
    page.clock.install()
    cdp = context.new_cdp_session(page)
    cdp.send("WebAuthn.enable")

    def authenticator(syncable):
        options = dict(protocol="ctap2", ctap2Version="ctap2_1", transport="internal",
                       hasResidentKey=True, hasUserVerification=True, isUserVerified=True,
                       automaticPresenceSimulation=True, defaultBackupEligibility=syncable,
                       defaultBackupState=syncable)
        return cdp.send("WebAuthn.addVirtualAuthenticator", {"options": options})["authenticatorId"]

    def local(path, body, token=None, expected=200):
        status, data = call(port, path, body, token)
        assert status == expected, (path, status, data.get("error"))
        return data

    owner = local("/v1/session", {"displayName": "Tester"})["accessToken"]
    payload = sample.replace("qa-ksg-credit", "qa-ksg-credit-" + secrets.token_hex(8))
    assert payload != sample, "Use the synthetic one-level Unity save fixture."

    def initiate(operation):
        token = owner if operation == "link" else None
        binding = secrets.token_hex(32)
        begin = local("/v1/ksg/" + operation + "/begin", dict(provider="passkey", binding=binding), token)
        assert begin["verificationUrl"] == PAGE and begin["intervalSeconds"] == 0
        ref = begin["userCode"]
        assert re.fullmatch("[A-Z0-9]{10}", ref)
        calls.clear()
        page.goto(PAGE + "#" + operation + "-" + ref)
        expect(page.locator("#game-actions")).to_be_visible()
        assert page.url == PAGE and calls == [("options", 200, None)]
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        expect(page.locator("#methods")).to_be_hidden()
        expect(page.locator("#create-passkey")).to_be_visible(visible=operation == "link")
        return dict(challengeId=begin["challengeId"], binding=binding)

    def read_code():
        expect(page.locator("#game-result")).to_be_visible()
        assert calls[-2:] == [("passkey/options", 200, None), ("passkey/finish", 200, None)], calls
        value = page.locator("#game-code").text_content()
        assert re.fullmatch("[0-9]{6}", value)
        assert page.url == PAGE and not context.cookies()
        assert not page.evaluate("localStorage.length + sessionStorage.length")
        return value

    try:
        proof = initiate("link")
        assert page.evaluate("!!PublicKeyCredential.prototype.toJSON") != legacy
        rejected = authenticator(False)
        page.locator("#create-passkey").click()
        expect(page.locator("#status")).to_contain_text("supports syncing")
        assert calls[-1] == ("passkey/finish", 400, "passkey_not_syncable")
        cdp.send("WebAuthn.removeVirtualAuthenticator", {"authenticatorId": rejected})
        active = authenticator(True)
        page.locator("#create-passkey").click()
        proof.update(code=read_code(), payload=payload)
        linked = local("/v1/ksg/link/verify", proof, owner)
        local("/v1/ksg/link/verify", proof, owner, expected=400)
        page.clock.fast_forward(120001)
        assert not page.locator("#game-code").text_content()

        initiate("restore")
        cdp.send("WebAuthn.setAutomaticPresenceSimulation", {"authenticatorId": active, "enabled": False})
        with page.expect_response("**/passkey/options"):
            page.locator("#existing-passkey").click()
        page.get_by_role("button", name="Cancel").click()
        cdp.send("WebAuthn.setAutomaticPresenceSimulation", {"authenticatorId": active, "enabled": True})
        expect(page.locator("#status")).to_contain_text("cancelled")
        assert calls == [("options", 200, None), ("passkey/options", 200, None)]

        initiate("link")
        page.locator("#existing-passkey").click()
        read_code()
        page.get_by_role("button", name="Hide code").click()
        assert not page.locator("#game-code").text_content()

        proof = initiate("restore")
        page.locator("#existing-passkey").click()
        proof.update(code=read_code())
        restored = local("/v1/ksg/restore/verify", proof)
        assert restored["playerId"] == linked["playerId"] and restored["payload"] == payload
        local("/v1/ksg/restore/verify", proof, expected=400)
        page.evaluate("dispatchEvent(new PageTransitionEvent('pagehide', {persisted: true}))")
        assert not page.locator("#game-code").text_content()

        page.goto("about:blank")
        calls.clear()
        page.goto(PAGE)
        page.get_by_role("button", name="Use passkey").click()
        expect(page.locator("#backup")).to_be_visible()
        assert calls == [(path, 200, None) for path in
                         ("options", "web/begin", "passkey/options", "passkey/finish", "web/verify")]
        assert not page.locator("#game-code").text_content() and page.url == PAGE
        assert [page.locator("#" + key).text_content() for key in ("completed", "cash", "hints")] == ["1", "100", "5"]
        page.clock.fast_forward(300001)
        assert not any(page.locator("#backup dd, #saved").all_text_contents())
        assert not errors, errors
    finally:
        context.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, required=True, help="Local disposable in-memory game API")
    parser.add_argument("--sample", type=Path, required=True, help="Synthetic Unity save fixture")
    parser.add_argument("--browser-channel", default="chrome")
    args = parser.parse_args()
    status, config = call(args.port, "/v1/ksg/options")
    assert status == 200 and config["passkeyEnabled"]
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel=args.browser_channel, args=["--host-resolver-rules=MAP * ~NOTFOUND"])
        for fallback in (False, True):
            exercise(browser, args.port, args.sample.read_text(), fallback)
            print(("Compatibility" if fallback else "Native") + " WebAuthn checks passed against loopback.")
        browser.close()
