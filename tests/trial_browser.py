"""Loopback-only test of the private, password-free trial link.

Start the private build with HOST_KEY=local-test-only npm run dev. The issuer,
tester and touch phone have independent cookie jars. See studio_browser.py
for BASE_URL and CHROMIUM_PATH. The shared BASE guard only allows 127.0.0.1.
"""
import os
from urllib.parse import urlsplit

from playwright.sync_api import Error as BrowserError, sync_playwright
from studio_browser import BASE, close_voting, inspect_projection, phase, play_to_end, score_after, selected


def invitation(browser):
    """Only this context signs in. Close it before opening the test link."""
    issuer = browser.new_context()
    try:
        page = issuer.new_page()
        page.goto(BASE + "/host")
        page.fill("#pw", os.getenv("HOST_KEY", "local-test-only"))
        page.click("#loginForm button")
        page.click('[data-home-view="program"]')
        issuer.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE)
        with page.expect_response(BASE + "/api/host/test-invite") as response:
            page.click("#copyTrial")
        assert response.value.ok
        page.wait_for_function("""async () =>
            (await navigator.clipboard.readText()).startsWith(location.origin + '/test#')""")
        link = page.evaluate("() => navigator.clipboard.readText()")
        assert link == BASE + "/test#" + response.value.json()["invite"]
        return urlsplit(link).fragment
    finally:
        issuer.close()


def advance(page):
    page.wait_for_selector("#advance:enabled")
    page.wait_for_timeout(370)
    page.keyboard.press("Space")


def intro(page):
    page.click("#advance")
    page.wait_for_selector("#introLayer video")
    page.wait_for_function("""() => document.querySelector('#introLayer video')?.currentTime > 0
        || document.querySelector('#startSound')?.hidden === false""")
    if page.is_visible("#startSound"):
        page.click("#startSound")
    play_to_end(page, "intro.mp4")
    page.wait_for_function("() => state.introDone === true")


def jump(page, n):
    page.click("#more")
    page.click(f'[data-trial-jump="{n}"]')


def start_trial(page, invite):
    page.goto(BASE + "/")
    # These synthetic navigation hints stand in for previous non-trial sessions.
    page.evaluate("""() => {
        rememberRoom('host', '1111111111');
        rememberRoom('practice', '2222222222');
    }""")
    try:
        page.goto(BASE + "/test#" + invite)
        page.wait_for_selector("#startTrial:enabled")
    except BrowserError:
        # A browser navigation exception may contain a private fragment.
        raise RuntimeError("The password-free invitation did not open") from None
    assert page.url == BASE + "/test"
    assert not page.locator('#pw').count()
    assert page.evaluate("""token => !JSON.stringify([localStorage,sessionStorage]).includes(token)
        && !document.body.innerText.includes(token)""", invite)
    page.click("#startTrial")
    phase(page, "LOBBY")
    inspect_projection(page)
    code = page.evaluate("state.code")
    assert page.url == BASE + "/test/" + code
    assert page.evaluate("""() => state.trial && state.botCount === 5 && state.count === 5
        && savedRoom('trial') === state.code""")
    assert not page.evaluate("async () => (await api('/api/host/session')).authenticated")
    return code


def join_phone(page, phone, code):
    page.wait_for_function("() => document.querySelector('.qr img')?.naturalWidth > 0")
    assert page.locator(".qr img").get_attribute("src") == f"/api/room/{code}/qr"
    phone.goto(BASE + "/join/" + code)
    phone.evaluate("rememberRoom('player','3333333333')")
    phone.fill("#name", "Test")
    phone.tap("#nameForm button")
    phone.wait_for_selector(".waiting")
    page.wait_for_function("() => state.count === 6")
    assert phone.evaluate("state.trial && state.ownName === 'Test'")


def play_question(page, phone, n, score, replay=False):
    if n in (6, 41, 50):
        phase(page, "MEDIA", n)
        phase(phone, "MEDIA", n)
        assert phone.evaluate("state.answerPad && state.question.options.length === 0")
        assert phone.locator(".pad-wait").is_visible()
        assert not phone.locator("video, .answer").count()
        # A jump may show the same clip twice. Wait for this playback's end.
        page.evaluate("window.finishedVideos = []")
        play_to_end(page, "video1.mp4" if n == 6 else f"{n}a.mp4")

    phase(page, "OPEN", n)
    phase(phone, "OPEN", n)
    inspect_projection(page)
    assert page.evaluate("state.trial && state.count === 6 && state.voteCount === 5")
    assert page.evaluate("state.durationMs === 15000")
    assert phone.evaluate("state.ownVote === null")
    assert phone.evaluate("state.ownScore") == score
    if n == 1:
        page.keyboard.press("p")
        phase(page, "PAUSED", n)
        phase(phone, "PAUSED", n)
        assert not phone.locator("[data-option]:enabled").count()
        page.keyboard.press("p")
        phase(page, "OPEN", n)
        phase(phone, "OPEN", n)

    answer = phone.locator("[data-option]:enabled").nth(1 if replay else 0)
    option = answer.get_attribute("data-option")
    answer.tap()
    selected(phone, option)
    page.wait_for_function("() => state.voteCount === 6 && state.phase === 'OPEN'")
    if n == 1:
        deadline = page.evaluate("state.deadline")
        page.click("#extendTime")
        for client in (page, phone):
            client.wait_for_function("() => state.durationMs === 30000")
            assert client.evaluate("state.deadline") == deadline + 15000
        assert not page.is_visible("#extendTime")
        selected(phone, option)
        page.reload()
        phone.reload()
        phase(page, "OPEN", n)
        phase(phone, "OPEN", n)
        selected(phone, option)
        assert page.evaluate("state.voteCount === 6 && state.trial")
        # Five bots plus one human still allow corrections until the timer ends.
        replacement = phone.locator("[data-option]").nth(1)
        option = replacement.get_attribute("data-option")
        replacement.tap()
        selected(phone, option)
    close_voting(page, n, 6)
    phase(phone, "CLOSED", n)
    assert phone.evaluate("state.ownVote") == option
    assert not phone.locator("[data-option]:enabled").count()
    if n >= 41:
        advance(page)
        phase(page, "OUTCOME", n)
        phase(phone, "OUTCOME", n)
        assert phone.locator(".pad-wait").is_visible()
        assert not phone.locator("video, .answer").count()
        assert not page.locator("#advance:enabled").count()
        play_to_end(page, f"{n}b.mp4")
        page.wait_for_function("() => state.outcomePlayed && !state.result")
    advance(page)
    phase(page, "REVEALED", n)
    phase(phone, "REVEALED", n)
    assert page.evaluate("state.result.distribution.reduce((total,row) => total + row.count, 0) === 6")
    return score_after(phone, score)


def run():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.getenv("CHROMIUM_PATH"),
            args=["--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
        )
        invite = invitation(browser)
        laptop = browser.new_context(viewport={"width": 1280, "height": 720})
        phone_ctx = browser.new_context(is_mobile=True, has_touch=True, viewport={"width": 360, "height": 640})
        page, phone = laptop.new_page(), phone_ctx.new_page()
        errors = []
        phone.on("request", lambda r: errors.append("Unexpected player video request")
                 if urlsplit(r.url).path.endswith(".mp4") else None)

        def observe(request):
            path = urlsplit(request.url).path
            if invite in request.url or "role=host" in request.url or path in ("/host", "/api/login"):
                errors.append("Unexpected host request or exposed invitation")

        for client in (page, phone):
            client.set_default_timeout(12000)
            client.on("pageerror", lambda error: errors.append(error.name))
            client.on("request", observe)
            client.on("websocket", observe)
        page.add_init_script("""window.finishedVideos = [];
            document.addEventListener('ended', event => {
                if (event.target instanceof HTMLVideoElement)
                    window.finishedVideos.push(event.target.currentSrc.split('/').pop());
            }, true);""")
        code = start_trial(page, invite)
        join_phone(page, phone, code)
        intro(page)
        print("PASS invitation, test lobby, QR display, phone participation and intro")
        advance(page)
        score = 0
        for n in (1, 6, 30, 41, 50):
            previous = score
            score = play_question(page, phone, n, score)
            if n == 6:
                jump(page, 6)
                score = play_question(page, phone, n, previous, replay=True)
                print("PASS timer pause, reload, replay and replacement vote")
            if n == 30:
                advance(page)
                phase(page, "STANDINGS", n)
                phase(phone, "STANDINGS", n)
                assert page.evaluate("state.ranking.length === 6")
                advance(page)
                phase(page, "BREAK", n)
                phase(phone, "BREAK", n)
                page.wait_for_function("""() => document.querySelector('video')?.currentTime > 0
                    && document.querySelector('#breakRemaining')?.textContent.length > 1""")
            advance(page)

        phase(page, "FINISHED")
        phase(phone, "FINISHED")
        assert page.evaluate("state.ranking.find(row => row.name === 'Test').score") == score
        assert phone.evaluate("state.ownScore") == score
        assert phone.evaluate("savedRoom('player')") == "3333333333"
        assert page.evaluate("savedRoom('host')") == "1111111111"
        assert page.evaluate("savedRoom('practice')") == "2222222222"
        print("PASS standings, break, two VAR pairs, final scores and separate storage")
        advance(page)
        page.wait_for_url(BASE + "/test")
        page.click("#startTrial")
        phase(page, "LOBBY")
        assert page.evaluate("state.count === 5 && state.trial")
        assert page.evaluate("state.code") != code
        # A second trial can also be presented without a phone.
        page.click("#more")
        page.click("#skipIntro")
        page.wait_for_function("() => state.introDone === true")
        advance(page)
        phase(page, "CLOSED", 1)
        assert page.evaluate("state.voteCount === 5")
        advance(page)
        phase(page, "REVEALED", 1)
        assert phone.evaluate("state.phase === 'FINISHED'")
        assert phone.evaluate("state.ownScore") == score
        assert len(laptop.pages) == 1 and not errors, errors
        browser.close()
        print("PASS password-free restart and isolation of the previous trial")


if __name__ == "__main__":
    run()
