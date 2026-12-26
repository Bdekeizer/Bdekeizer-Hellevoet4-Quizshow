"""Private loopback regression for presenter recovery and extended displays.

Use the same settings as studio_browser.py. Requires the private media pack.
The tests deliberately break one playback path at a time and never send a
synthetic ended event. Run with PYTHONDONTWRITEBYTECODE=1 to avoid caches.
"""
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

from studio_browser import BASE, phase


def finish(page):
    page.wait_for_function("""() => {
        const video = document.querySelector('#videoSlot video');
        return video?.videoWidth > 0 && !video.error && isFinite(video.duration) &&
               (video.currentTime > 0 || !video.paused);
    }""")
    page.evaluate("""() => {
        const video = document.querySelector('#videoSlot video');
        video.playbackRate = 4;
        if (video.duration - video.currentTime > 0.6)
            video.currentTime = video.duration - 0.6;
    }""")


def jump(host, n):
    host.keyboard.press("Escape")
    host.wait_for_selector("#studioDialog[open]")
    host.fill("#jumpOrdinal", str(n))
    host.click("#jumpPractice")
    phase(host, "MEDIA", n)


def blocked_intro(host):
    host.evaluate("""() => {
        const play = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function () {
            if (this.muted) return play.call(this);
            HTMLMediaElement.prototype.play = play;
            return Promise.reject(new DOMException('Gesture required', 'NotAllowedError'));
        };
    }""")
    host.click("#advance")
    host.wait_for_selector("#startSound")
    assert host.evaluate("state.phase === 'LOBBY' && !state.introDone")
    host.click("#startSound")
    host.wait_for_function("""() => {
        const v = document.querySelector('#introLayer video');
        return v && !v.muted && v.currentTime > 0;
    }""")
    finish(host)
    host.wait_for_function("() => state.introDone")
    host.wait_for_selector("#introLayer", state="hidden")
    print("PASS blocked audio, click-to-unlock, intro completion", flush=True)


def extended_screen(host):
    # Escape only toggles the controls when the browser is not fullscreen.
    host.keyboard.press("Escape")
    host.wait_for_selector("#studioDialog[open]")
    host.keyboard.press("Escape")
    host.wait_for_selector("#studioDialog", state="hidden")
    host.click("#more")
    with host.expect_popup() as popup:
        host.click("#extend")
    tv = popup.value
    tv.set_default_timeout(10000)
    phase(tv, "LOBBY")
    assert not tv.locator("#advance, #studioBar").count()
    assert host.evaluate("studio.extended()")
    jump(host, 6)
    phase(tv, "MEDIA", 6)
    tv.wait_for_function("() => document.querySelector('video')?.currentTime > 0")
    tv.evaluate("document.querySelector('video').pause()")
    assert host.evaluate("document.querySelector('video').paused")
    # Only the audience's active display is allowed to open voting. Even
    # actual playback to completion on the other window must not move on.
    host.evaluate("document.querySelector('video').play()")
    finish(host)
    host.wait_for_function("() => document.querySelector('video')?.ended")
    host.wait_for_timeout(500)
    phase(host, "MEDIA", 6)
    assert host.evaluate("state.question.options.length === 0")
    tv.evaluate("document.querySelector('video').play()")
    finish(tv)
    phase(host, "OPEN", 6)
    phase(tv, "OPEN", 6)
    jump(host, 7)
    phase(tv, "MEDIA", 7)
    tv.wait_for_function("() => document.querySelector('video')?.currentTime > 0")
    tv.close()
    host.wait_for_function("() => !document.body.classList.contains('on-tv')")
    finish(host)
    phase(host, "OPEN", 7)
    print("PASS Esc, separate display owns playback, auto-recovery after popup closes", flush=True)


def network_recovery(host, reserve):
    # A missing movie must never silently open the timer. Retry online.
    broken = "**/media/video3.mp4"
    host.route(broken, lambda route: route.abort())
    jump(host, 8)
    host.wait_for_selector("#replay:text('Opnieuw laden')")
    assert host.evaluate("state.phase === 'MEDIA' && !state.deadline")
    host.unroute(broken)
    host.keyboard.press("r")
    finish(host)
    phase(host, "OPEN", 8)
    print("PASS failed viewing clip waits and keyboard replay opens voting", flush=True)

    # Simulate both resolutions of a VAR stream being unavailable.
    host.route("**/media/*41a.mp4", lambda route: route.abort())
    jump(host, 41)
    host.wait_for_selector("#replay:text('Opnieuw laden')")
    assert host.evaluate("!state.deadline && state.phase === 'MEDIA' && !state.result")
    host.click("#more")
    host.click("#studioDialog .media-tools summary")
    host.set_input_files("#studioDialog #mediaFolder", str(reserve))
    host.wait_for_function("() => document.querySelector('#fileList')?.textContent.includes('25 / 25')")
    if host.is_visible("#dismiss"):
        host.click("#dismiss")
    host.wait_for_function("() => document.querySelector('video')?.currentSrc.startsWith('blob:')")
    finish(host)
    phase(host, "OPEN", 41)
    print("PASS both VAR streams down, 25 files verified, local fallback plays", flush=True)


def retry_command(host):
    ids = []

    def fail_once(route):
        data = route.request.post_data_json
        if data["type"] == "CLOSE":
            ids.append(data["commandId"])
            if len(ids) == 1:
                return route.abort()
        return route.continue_()

    host.route("**/command", fail_once)
    host.click("#advance")
    host.wait_for_selector("#advance:text('Opnieuw proberen')")
    phase(host, "OPEN", 41)
    host.wait_for_timeout(370)
    host.click("#advance")
    phase(host, "CLOSED", 41)
    assert len(ids) == 2 and ids[0] == ids[1]
    print("PASS retry after lost connection reuses the same command", flush=True)


def run():
    reserve = Path(os.getenv("MEDIA_DIR", "private-content/release")).resolve()
    assert reserve.is_dir(), "Private media pack required"
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.getenv("CHROMIUM_PATH"),
            args=["--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
        )
        host = browser.new_context(viewport={"width": 1366, "height": 768}).new_page()
        host.set_default_timeout(11000)
        errors = []
        host.on("pageerror", lambda exc: errors.append(exc.name))
        host.on("popup", lambda tv: tv.on("pageerror", lambda exc: errors.append(exc.name)))
        host.goto(BASE + "/host")
        host.fill("#pw", os.getenv("HOST_KEY", "local-test-only"))
        host.click("#loginForm button")
        host.click("#practice")
        phase(host, "LOBBY")
        blocked_intro(host)
        extended_screen(host)
        network_recovery(host, reserve)
        retry_command(host)
        assert not errors, errors
        browser.close()


if __name__ == "__main__":
    run()
