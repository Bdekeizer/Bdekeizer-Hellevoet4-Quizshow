"""Loopback-only quiz night with separate issuer, presenter and two touch phones.

Run with the same BASE_URL, HOST_KEY and CHROMIUM_PATH as studio_browser.py.
Skip the intro via the menu so this also works on the media-free demo.
"""
import os
import re
from urllib.parse import urlsplit

from playwright.sync_api import Error as BrowserError, sync_playwright

from one_screen_browser import check_choices, join
from studio_browser import BASE, close_voting, inspect_projection, phase, score_after, selected
from trial_browser import advance


def invitation(browser):
    issuer = browser.new_context()
    try:
        page = issuer.new_page()
        page.goto(BASE + "/host")
        page.fill("#pw", os.getenv("HOST_KEY", "local-test-only"))
        page.click("#loginForm button")
        page.click('[data-home-view="program"]')
        issuer.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE)
        with page.expect_response(BASE + "/api/host/night-invite") as response:
            page.click("#copyNight")
        assert response.value.ok
        page.wait_for_function("""async () =>
            (await navigator.clipboard.readText()).startsWith(location.origin + '/avond#')""")
        link = page.evaluate("() => navigator.clipboard.readText()")
        token = urlsplit(link).fragment
        if not token or link != BASE + "/avond#" + token or token != response.value.json()["invite"]:
            raise RuntimeError("Invalid presentation link")
        return token
    finally:
        issuer.close()


def start(screen, token):
    try:
        screen.goto(BASE + "/avond#" + token)
        screen.wait_for_selector("#startNight:enabled")
    except BrowserError:
        # A navigation exception can include the original private link.
        raise RuntimeError("Could not open the presentation link") from None
    assert screen.url == BASE + "/avond" and not screen.locator("#pw").count()
    assert screen.evaluate("""token => !JSON.stringify([localStorage, sessionStorage]).includes(token)
        && !document.body.innerText.includes(token)""", token)
    screen.click("#startNight")
    phase(screen, "LOBBY")
    inspect_projection(screen)
    code = screen.text_content(".game-code strong")
    assert re.fullmatch(r"[0-9]{10}", code) and screen.url == BASE + "/avond/" + code
    assert screen.evaluate("""() => !state.trial && !state.practice && !state.count
        && !state.botCount && state.total === 50""")
    assert screen.evaluate("""async () => {
        const session = await api('/api/host/session');
        return session.canPresent && !session.authenticated;
    }""")
    screen.wait_for_function("() => document.querySelector('.qr img')?.naturalWidth > 0")
    assert screen.get_attribute(".qr img", "src") == f"/api/room/{code}/qr"
    return code


def play(screen, first, second, code):
    first.goto(BASE + "/join/" + code)
    join(first, "Speler A")
    second.goto(BASE)
    second.fill("#code", code)
    second.tap("#joinForm button")
    join(second, "Speler B")
    screen.wait_for_function("() => state.count === 2")
    screen.click("#more")
    assert not screen.locator("[data-trial-jump], #jumpPractice").count()
    screen.click("#skipIntro")
    screen.wait_for_function("() => state.introDone === true")
    advance(screen)
    phase(screen, "OPEN", 1)
    assert screen.inner_text(".question") and not screen.locator(".answer:enabled").count()
    for phone in (first, second):
        check_choices(phone, screen, 1)
    screen.keyboard.press("p")
    for page in (screen, first, second):
        phase(page, "PAUSED", 1)
    assert not first.locator(".answer:enabled").count()
    screen.keyboard.press("p")
    phase(screen, "OPEN", 1)
    phase(first, "OPEN", 1)
    first.tap('[data-option="A"]')
    selected(first, "A")
    screen.wait_for_function("() => state.voteCount === 1 && state.phase === 'OPEN'")
    screen.reload()
    first.reload()
    phase(screen, "OPEN", 1)
    phase(first, "OPEN", 1)
    assert screen.evaluate("state.count === 2 && state.voteCount === 1")
    selected(first, "A")

    screen.goto(BASE + "/avond")
    screen.click("#resumeNight")
    phase(screen, "OPEN", 1)
    inspect_projection(screen)
    assert screen.url == BASE + "/avond/" + code
    assert screen.evaluate("state.voteCount === 1 && state.count === 2 && !state.trial")
    check_choices(second, screen, 1)
    second.tap('[data-option="B"]')
    selected(second, "B")
    screen.wait_for_function("() => state.voteCount === 2 && state.phase === 'OPEN'")
    first.tap('[data-option="B"]')
    selected(first, "B")
    second.tap('[data-option="A"]')
    selected(second, "A")
    close_voting(screen, 1, 2)
    advance(screen)
    phase(screen, "REVEALED", 1)
    for phone, choice in ((first, "B"), (second, "A")):
        phase(phone, "REVEALED", 1)
        assert phone.evaluate("state.ownVote") == choice
        score_after(phone)


def run():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        token = invitation(browser)
        # browser.new_page creates an isolated browser context for each device.
        screen = browser.new_page(viewport={"width": 1366, "height": 768})
        phones = [browser.new_page(is_mobile=True, has_touch=True, viewport={"width": w, "height": h})
                  for w, h in ((360, 640), (390, 844))]
        errors = []

        def observe(request):
            if token in request.url or urlsplit(request.url).path in ("/host", "/api/login"):
                errors.append("Unexpected login or exposed presentation link")

        for page in [screen, *phones]:
            page.set_default_timeout(12000)
            page.on("pageerror", lambda exc: errors.append(exc.name))
            page.on("request", observe)
            page.on("websocket", observe)
        code = start(screen, token)
        play(screen, *phones, code)
        assert not errors, errors
        browser.close()
        print("PASS password-free quiz night, no bots, QR and code, pause, reload, resume and real votes")


if __name__ == "__main__":
    run()
