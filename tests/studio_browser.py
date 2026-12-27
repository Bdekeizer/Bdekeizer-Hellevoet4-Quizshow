"""One-window Studio regression. Run against a private build and local-server.mjs.

Set BASE_URL=http://127.0.0.1:8787, HOST_KEY and optionally CHROMIUM_PATH.
The presentation and one touch phone use separate browser sessions. No real
participant, question, answer key or host secret is written to the test output.
"""
import os
import re
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright


BASE = os.getenv("BASE_URL", "http://127.0.0.1:8787").rstrip("/")
if not re.fullmatch(r"http://127\.0\.0\.1:[0-9]+", BASE):
    raise SystemExit("Local preview only")


def phase(page, expected, ordinal=None):
    page.wait_for_function(
        """([phase, n]) => typeof state !== 'undefined' && state?.phase === phase
          && (n === null || state.question?.ordinal === n)""",
        arg=[expected, ordinal],
    )
    assert page.evaluate("""() => !('hostAnswer' in state)
        && !document.querySelector('.answer-info.private')
        && (!state.question || !('correct' in state.question))""")
    if expected in ("MEDIA", "OPEN", "PAUSED", "CLOSED", "OUTCOME"):
        assert page.evaluate("!state.result")


def selected(page, option):
    """Wait for the vote receipt and for every other choice to be usable again."""
    page.wait_for_function("""option => {
        const buttons = [...document.querySelectorAll('button[data-option]')];
        return state.phase === 'OPEN' && state.ownVote === option
            && buttons.length === state.question.options.length && buttons.length > 1
            && buttons.every(b => b.dataset.option === option
                ? b.getAttribute('aria-pressed') === 'true'
                : !b.disabled && b.getAttribute('aria-pressed') !== 'true');
    }""", arg=option)


def close_voting(screen, ordinal, players):
    """Timed rounds with human players stay open even when all votes are in."""
    screen.wait_for_function("n => state.voteCount === n", arg=players)
    assert screen.evaluate("state.phase === 'OPEN' && state.deadline > state.serverNow && state.count === state.voteCount")
    screen.click("#more")
    screen.click("#earlyClose")
    phase(screen, "CLOSED", ordinal)
    assert screen.evaluate("state.voteCount") == players


def score_after(page, previous=0, *, timed=True):
    """The server knows the receipt time. Check its award and cumulative total."""
    correct, delta, total = page.evaluate("""() => [
        state.ownVote === state.result.correct, state.ownDelta, state.ownScore
    ]""")
    assert type(delta) is int
    if not correct:
        assert delta == 0
    elif timed:
        assert 500 <= delta <= 1000
    else:
        assert delta == 1000
    assert total == previous + delta
    return total


def check_film(page, name):
    """Inspect the first playing frames without moving the pointer."""
    page.wait_for_function("""name => {
        const v = document.querySelector('#videoSlot video');
        return v?.currentSrc.endsWith('/' + name) && v.videoWidth > 0
            && isFinite(v.duration) && v.currentTime > 0 && !v.paused && !v.error;
    }""", arg=name)
    # Playwright considers opacity-zero controls visible, so check the actual CSS.
    assert page.evaluate("""() => {
        const slot = document.querySelector('#videoSlot');
        const bar = slot.querySelector('.film-controls');
        return !slot.querySelector('video').controls && !!bar?.querySelector('.video-clock')
            && getComputedStyle(bar).opacity === '0' && getComputedStyle(bar).pointerEvents === 'none';
    }"""), f"Unexpected controls at the start of {name}"
    if name == "kamp.mp4":
        return
    assert page.evaluate("""() => {
        const slot = document.querySelector('#introLayer #videoSlot, #videoSlot.clip-focus');
        if (!slot) return false;
        const r = slot.getBoundingClientRect();
        const video = slot.querySelector('video');
        return Math.abs(r.x) < 1 && Math.abs(r.y) < 1
            && Math.abs(r.width - innerWidth) <= 1 && Math.abs(r.height - innerHeight) <= 1
            && slot.contains(document.elementFromPoint(innerWidth / 2, innerHeight / 2))
            && (!!video.closest('.clip-frame') || getComputedStyle(video).objectFit === 'contain');
    }"""), f"Not filling the presentation screen for {name}"
    assert not page.locator(".question:visible, .answer:visible").count()


def play_to_end(page, name):
    """Observe actual playback, then shorten the wait without synthesising ended."""
    check_film(page, name)
    page.evaluate("""() => {
        const v = document.querySelector('video');
        v.muted = true;
        if (!v.ended && v.duration - v.currentTime > 0.6)
            v.currentTime = v.duration - 0.6;
        v.playbackRate = 4;
    }""")
    page.wait_for_function("name => window.finishedVideos.includes(name)", arg=name)


def inspect_projection(host):
    assert host.locator("body.studio-live").count() == 1
    assert len(host.context.pages) == 1
    assert host.evaluate("state.studio && !state.practice")
    assert host.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")


def short_tour(host):
    host.click('[data-home-view="program"]')
    host.click('#practiceShort')
    phase(host,'OPEN',1)
    assert host.evaluate('state.practice && !state.count')
    def go():
        host.wait_for_selector('#advance:enabled')
        host.wait_for_timeout(380)
        host.keyboard.press('Space')
    for n in (1,6,30,41,50):
        if n in (6,41,50):
            phase(host,'MEDIA',n)
            play_to_end(host,'video1.mp4' if n==6 else f'{n}a.mp4')
        phase(host,'OPEN',n)
        if n==30:
            host.reload()
            phase(host,'OPEN',30)
            assert 'Korte' in host.inner_text('#practiceFlag')
        go()
        phase(host,'CLOSED',n)
        if n>=41:
            go()
            phase(host,'OUTCOME',n)
            play_to_end(host,f'{n}b.mp4')
            host.wait_for_function('() => state.outcomePlayed')
        go()
        phase(host,'REVEALED',n)
        go()
        if n==30:
            phase(host,'STANDINGS',n)
            go()
            phase(host,'BREAK',n)
            host.wait_for_function("""() => document.querySelector('#breakRemaining')?.textContent.length > 1
              && document.querySelector('video')?.currentTime > 0""")
            go()
        print('Rehearsed',n,flush=True)
    phase(host,'FINISHED')
    print('PASS short practice + refresh + break + 2 VAR pairs',flush=True)


def run():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.getenv("CHROMIUM_PATH"),
            args=["--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
        )
        laptop = browser.new_context(viewport={"width": 1280, "height": 720})
        phone_ctx = browser.new_context(is_mobile=True, has_touch=True, viewport={"width": 390, "height": 844})
        host = laptop.new_page()
        phone = phone_ctx.new_page()
        events, errors, private_views, popups = [], [], [], []
        laptop.on("page", lambda _: popups.append(True))
        for page in [host, phone]:
            page.set_default_timeout(12000)
            page.on("pageerror", lambda exc: errors.append(exc.name))
        host.on("request", lambda r: events.append(r.post_data_json["type"])
                if urlsplit(r.url).path.endswith("/command") else None)
        host.on("request", lambda r: private_views.append(True)
                if "role=host" in r.url else None)
        host.on("websocket", lambda ws: private_views.append(True)
                if "role=host" in ws.url else None)
        host.add_init_script("""window.finishedVideos = [];
            document.addEventListener('ended', e => {
                if (e.target instanceof HTMLVideoElement)
                    window.finishedVideos.push(e.target.currentSrc.split('/').pop());
            }, true);""")
        host.goto(BASE + "/host")
        host.fill("#pw", os.getenv("HOST_KEY", "local-test-only"))
        host.click("#loginForm button")
        host.wait_for_selector('#homeCheck[data-state="ok"]')
        host.click('[data-home-view="media"]')
        assert "60 van 60" in host.inner_text("#mediaReport")
        host.click("#soundCheck")
        host.wait_for_selector("#soundCheck:enabled")
        assert "Geen toon gehoord?" in host.inner_text("#soundReport")
        host.click('[data-home-view="overview"]')
        host.click("#startNight")
        host.wait_for_function("() => document.querySelector('.qr img')?.naturalWidth > 0")
        phase(host, "LOBBY")
        inspect_projection(host)
        live_code = host.evaluate("state.code")
        assert host.evaluate("savedRoom('host')") == live_code
        phone.goto(BASE + "/join/" + live_code)
        phone.fill("#name", "Proefspeler")
        phone.tap("#nameForm button")
        phone.wait_for_selector(".waiting")
        host.wait_for_function("() => state.count === 1")
        # Exercise automatic closing without a timer throughout the full show.
        host.click("#more")
        host.select_option("#stageDuration", "0")
        host.click("#dismiss")

        actions = 0

        def advance(key="Space", duplicate=False):
            nonlocal actions
            # Longer than the keyboard guard; deliberate duplicate input below
            # is sent immediately. Never drive game state from a test-only API.
            host.wait_for_timeout(365)
            host.wait_for_selector("#advance:enabled")
            if key is None:
                host.click("#advance")
            else:
                host.keyboard.press(key)
                if duplicate:
                    host.keyboard.press(key)
            actions += 1

        advance(None)
        host.wait_for_selector("#introLayer video")
        host.wait_for_function("""() => {
            const v = document.querySelector('#introLayer video');
            return v?.currentTime > 0 || !document.querySelector('#startSound')?.hidden;
        }""")
        if host.is_visible("#startSound"):
            host.click("#startSound")
        play_to_end(host, "intro.mp4")
        host.wait_for_function("() => state.introDone === true")
        advance()
        score = 0
        fragments = 0
        for n in range(1, 51):
            if n in (6, 7, 8) or n >= 41:
                phase(host, "MEDIA", n)
                phase(phone, "MEDIA", n)
                for page in [host, phone]:
                    assert page.evaluate("""() => !('prompt' in state.question)
                        && !('fixture' in state.question) && state.question.options.length === 0
                        && !state.question.media?.after""")
                assert phone.locator(".pad-wait").is_visible()
                assert not phone.locator("video, .question, .answer").count()
                play_to_end(host, f"video{n - 5}.mp4" if n <= 8 else f"{n}a.mp4")
                fragments += 1

            phase(host, "OPEN", n)
            phase(phone, "OPEN", n)
            assert host.evaluate("state.deadline === null")
            inspect_projection(host)
            assert host.locator(".question").is_visible() and host.inner_text(".question").strip()
            assert not host.locator("#videoSlot.clip-focus").count()
            assert host.locator(".choice:visible").all_text_contents() == phone.locator(
                ".answer:enabled .choice").all_text_contents()
            if n == 1:
                host.keyboard.press("Space")
                host.wait_for_timeout(450)
                assert host.evaluate("state.phase === 'OPEN'")
                assert "CLOSE" not in events
            if n == 2:
                host.keyboard.press("p")
                phase(host, "PAUSED", n)
                phase(phone, "PAUSED", n)
                host.wait_for_timeout(380)
                host.keyboard.press("p")
                phase(host, "OPEN", n)
                phase(phone, "OPEN", n)
            choice = phone.locator("[data-option]:enabled").first
            voted = choice.get_attribute("data-option")
            choice.tap()
            phase(phone, "CLOSED", n)
            phase(host, "CLOSED", n)
            assert phone.evaluate("state.ownVote") == voted
            assert host.evaluate("state.voteCount === 1 && state.count === 1")
            if n == 3:
                # The same client cookie survives a refresh. The presenting
                # browser returns to the exact session without a private screen.
                phone.reload()
                phase(phone, "CLOSED", n)
                assert phone.evaluate("state.ownVote") == voted
                host.reload()
                host.wait_for_selector("body.studio-live")
                phase(host, "CLOSED", n)
                assert host.evaluate("state.voteCount === 1 && state.code") == live_code
            if n >= 41:
                advance()
                phase(host, "OUTCOME", n)
                phase(phone, "OUTCOME", n)
                assert phone.locator(".pad-wait").is_visible()
                assert not phone.locator("video, .question, .answer").count()
                assert not host.evaluate("state.outcomePlayed")
                assert not host.locator("#advance:enabled:visible").count()
                play_to_end(host, f"{n}b.mp4")
                host.wait_for_function("() => state.outcomePlayed === true")
                assert host.evaluate("state.phase === 'OUTCOME' && !state.result")
                fragments += 1

            advance("ArrowRight" if n == 2 else "Space", duplicate=(n == 1))
            phase(host, "REVEALED", n)
            phase(phone, "REVEALED", n)
            if n == 1:
                host.wait_for_timeout(380)
                assert events.count("REVEAL") == 1 and "NEXT" not in events
            score = score_after(phone, score, timed=False)
            if n == 30:
                advance()
                phase(host, "STANDINGS", n)
                phase(phone, "STANDINGS", n)
                assert phone.evaluate("state.ownRank === 1")
                advance()
                phase(host, "BREAK", n)
                check_film(host, "kamp.mp4")
            advance()
            if n % 10 == 0:
                print(f"Studio completed {n} questions and {fragments} clips", flush=True)

        phase(host, "FINISHED")
        phase(phone, "FINISHED")
        assert host.evaluate("state.ranking[0].score") == score
        assert phone.evaluate("state.ownScore") == score
        assert actions == 114 and fragments == 23
        assert events.count("OPEN") == 13 and "CLOSE" not in events
        assert events.count("OUTCOME_PLAYED") == 10 and events.count("REVEAL") == 50
        assert not private_views and not popups

        host.click("#more")
        host.click("#toStudio")
        host.click("#practice")
        phase(host, "LOBBY")
        assert host.evaluate("state.practice && state.count === 0")
        assert host.evaluate("savedRoom('practice') === state.code && state.code !== savedRoom('host')")
        host.click("#more")
        host.fill("#jumpOrdinal", "41")
        host.click("#jumpPractice")
        phase(host, "MEDIA", 41)
        play_to_end(host, "41a.mp4")
        phase(host, "OPEN", 41)
        assert host.evaluate("savedRoom('host')") == live_code
        assert phone.evaluate("state.phase === 'FINISHED'")
        assert phone.evaluate("state.ownScore") == score
        host.click("#more")
        host.click("#toStudio")
        host.click('[data-home-view="results"]')
        host.wait_for_selector("#downloadScores")
        assert host.locator("#downloadScores").get_attribute("href") == f"/api/room/{live_code}/results"
        host.click("#reviewGame")
        phase(host, "FINISHED")
        assert host.evaluate("state.ranking[0].score") == score
        host.click("#more")
        host.click("#toStudio")
        short_tour(host)
        assert host.evaluate("savedRoom('host')") == live_code
        assert not errors, errors
        assert not popups, "Unexpected new presentation window"
        browser.close()
        print("PASS Studio: 114 main actions, 50 votes, 23 clips, intro, break, refresh, practice isolation")


if __name__ == "__main__":
    run()
