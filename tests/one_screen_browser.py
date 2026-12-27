"""One mirrored laptop and two independent phones. Uses the local demo or private build."""
import os
import re
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright
from studio_browser import BASE, phase, inspect_projection


def join(phone, name):
    phone.fill("#name", name)
    phone.tap("#nameForm button")
    phone.wait_for_selector(".waiting")
    assert phone.evaluate("state.answerPad && state.ownName") == name


def check_choices(phone, screen, n):
    phase(phone, "OPEN", n)
    assert phone.locator(".answer:enabled .choice").all_text_contents() == screen.locator(".choice").all_text_contents()
    assert not phone.locator(".question,video").count()
    assert phone.evaluate("""() => !('prompt' in state.question) && !('media' in state.question)
        && document.documentElement.scrollWidth <= innerWidth
        && [...document.querySelectorAll('.answer')].every(b => b.getBoundingClientRect().bottom <= innerHeight)""")


def run():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        screen = browser.new_page(viewport={"width": 1366, "height": 768})
        first, second = [browser.new_page(is_mobile=True, has_touch=True, viewport={"width": w, "height": h})
                         for w, h in [(360, 640), (390, 844)]]
        errors = []
        for page in [screen, first, second]:
            page.set_default_timeout(12000)
            page.on("pageerror", lambda exc: errors.append(exc.name))
        for phone in [first, second]:
            phone.on("request", lambda r: errors.append("Phone loaded video")
                     if urlsplit(r.url).path.endswith(".mp4") else None)
        screen.goto(BASE + "/host")
        screen.fill("#pw", os.getenv("HOST_KEY", "local-test-only"))
        screen.click("#loginForm button")
        screen.click("#startNight")
        phase(screen, "LOBBY")
        inspect_projection(screen)
        code = screen.text_content(".game-code strong")
        assert re.fullmatch(r"[0-9]{10}", code) and code == screen.evaluate("state.code")
        assert screen.text_content(".join-address b") == urlsplit(BASE).netloc
        screen.wait_for_function("() => document.querySelector('.qr img')?.naturalWidth > 0")
        assert screen.get_attribute(".qr img", "src") == f"/api/room/{code}/qr"
        link = BASE + "/join/" + code
        first.goto(link)
        join(first, "Speler A")
        second.goto(BASE)
        assert second.get_attribute("#code", "inputmode") == "numeric"
        second.fill("#code", "123")
        second.tap("#joinForm button")
        second.wait_for_selector("#toast.active")
        second.fill("#code", code[:5] + " " + code[5:])
        second.tap("#joinForm button")
        second.wait_for_url(link)
        join(second, "Speler B")
        screen.wait_for_function("() => state.count === 2")
        screen.click("#advance")
        # A demo without local media shows the recovery controls immediately.
        screen.wait_for_function("""() => {
            const v = document.querySelector('#introLayer video');
            return v && (v.currentTime > 0 || v.error || document.querySelector('#startSound')?.hidden === false);
        }""")
        screen.mouse.move(640, 350, steps=3)
        screen.wait_for_function("""() => {
            const bar = document.querySelector('#introLayer .film-controls');
            return bar?.querySelector('#endIntro') && getComputedStyle(bar).opacity === '1'
                && getComputedStyle(bar).pointerEvents === 'auto';
        }""")
        screen.click("#endIntro")
        screen.wait_for_function("() => state.introDone")
        screen.wait_for_timeout(350)
        screen.click("#advance")
        phase(screen, "OPEN", 1)
        assert screen.inner_text(".question") and not screen.locator(".answer:enabled").count()
        for phone in [first, second]:
            check_choices(phone, screen, 1)
        first.tap('[data-option="A"]')
        screen.wait_for_function("() => state.voteCount === 1 && state.phase === 'OPEN'")
        first.goto(link)
        phase(first, "OPEN", 1)
        assert "Antwoord A ontvangen" in first.inner_text("#voteState")
        assert not first.locator(".answer:enabled").count()
        second.tap('[data-option="B"]')
        phase(screen, "CLOSED", 1)
        assert screen.evaluate("state.voteCount === 2 && !state.result")
        screen.click("#advance")
        phase(screen, "REVEALED", 1)
        for phone, choice in [(first, "A"), (second, "B")]:
            phase(phone, "REVEALED", 1)
            assert phone.evaluate("state.ownVote") == choice
            assert phone.evaluate("state.ownScore === (state.ownVote === state.result.correct ? 100 : 0)")
        assert not errors, errors
        browser.close()
        print("PASS one shared screen, two phones, both join routes, reconnect, two votes and individual results")


if __name__ == "__main__":
    run()
