"""Loopback Studio framing checks. Run like studio_browser.py with Pillow + FFmpeg.

All clip requests are intercepted before opening Studio. Only the synthetic video
rectangle is sampled in memory. No room data, private files or images are saved.
"""
import hashlib
import os
import subprocess
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit

from PIL import Image
from playwright.sync_api import sync_playwright

from studio_browser import BASE, phase, play_to_end


FRAME = "#videoSlot .clip-frame"
# Active width, followed by (time, width) for a brief wider shot, if any.
SHOTS = {6: (458, (0.7, 726)), 7: (449, (13.8, 830)), 8: (950, None)}


def clip_bytes(width, wider):
    """The red and green stripes mark the left and right edges of the action."""
    def stripe(w, condition=""):
        return (f"drawbox=x={int(w * .80)}:y=0:w={w-int(w * .80)}:h=ih:"
                f"color=lime:t=fill{condition}")

    filters = ["drawbox=x=0:y=0:w=90:h=ih:color=red:t=fill"]
    if wider:
        t, w = wider
        active = f"between(t,{t-.25},{t+.25})"
        normal = f":enable='not({active})'"
        filters += [stripe(width, normal), stripe(w, f":enable='{active}'"),
                    f"drawbox=x={width}:y=0:w=iw:h=ih:color=black:t=fill{normal}",
                    f"drawbox=x={w}:y=0:w=iw:h=ih:color=black:t=fill"]
    else:
        filters.append(stripe(width))
    with TemporaryDirectory() as folder:
        output = Path(folder) / "fixture.mp4"
        subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-f", "lavfi",
                        "-i", "testsrc2=s=950x250:r=10:d=17", "-vf", ",".join(filters),
                        "-c:v", "libx264", "-g", "10", "-preset", "ultrafast",
                        "-movflags", "+faststart", str(output)], check=True)
        return output.read_bytes()


def check_layout(page, stage):
    """Allow scrolling for details on phones only, with room above the fixed bar."""
    problems = page.evaluate("""() => {
        const failures = [];
        const rect = sel => document.querySelector(sel).getBoundingClientRect();
        const bar = rect('#studioBar');
        const doc = document.documentElement;
        if (doc.scrollWidth > innerWidth + 1) failures.push('horizontal overflow');
        const scroll = innerWidth <= 600 && state.phase !== 'MEDIA'
            ? doc.scrollHeight - innerHeight : 0;
        for (const selector of ['#more', '#advance', '#questionText', '#response',
            '.clip-frame', '.video-actions', '#clipPlay', '#clipZoom', '#replay']) {
            const box = rect(selector);
            const fixed = selector === '#more' || selector === '#advance';
            const limit = fixed ? innerHeight : bar.top + scroll;
            if (!box.width || !box.height || box.left < -1 || box.right > innerWidth + 1 ||
                box.top < -1 || box.bottom > limit + 1)
                failures.push([selector, box.toJSON(), limit]);
        }
        if (rect('.clip-frame').bottom > rect('.video-actions').top + 1)
            failures.push('controls overlay the picture');
        return failures;
    }""")
    assert not problems, (page.viewport_size, stage, problems)


def reveal_controls(page):
    rect = page.locator("#videoSlot video").bounding_box()
    x, y = rect["x"]+rect["width"]/2, rect["y"]+rect["height"]/2
    if page.viewport_size["width"] < 600:
        page.touchscreen.tap(x, y)
    else:
        page.mouse.move(x-12, y)
        page.mouse.move(x, y)
    page.wait_for_function("""() => {
        const bar = document.querySelector('.film-controls');
        return getComputedStyle(bar).opacity === '1' && getComputedStyle(bar).pointerEvents === 'auto'
            && bar.querySelector('.video-clock').textContent.includes(' / ');
    }""")


def check_focus(page):
    """Fill the mirror from frame one. Only deliberate input should show controls."""
    page.wait_for_selector("#videoSlot.clip-focus")
    page.wait_for_function("""() => {
        const video = document.querySelector('#videoSlot video').getBoundingClientRect();
        const viewer = document.querySelector('#videoSlot').getBoundingClientRect();
        if (viewer.width !== innerWidth || viewer.height !== innerHeight) return false;
        return video.width >= innerWidth - 2 || video.height >= innerHeight - 2;
    }""")
    assert not page.is_visible("#studioBar") and not page.is_visible("#questionText")
    assert page.evaluate("""() => {
        const bar = document.querySelector('.film-controls');
        return getComputedStyle(bar).opacity==='0' && getComputedStyle(bar).pointerEvents==='none';
    }""")
    reveal_controls(page)
    for selector in ("#clipPlay", "#replay", "#clipBack"):
        assert page.is_visible(selector)
    page.wait_for_function("() => getComputedStyle(document.querySelector('.film-controls')).opacity === '0'")
    page.keyboard.press("Escape")
    page.wait_for_selector(".clip-focus", state="detached")
    assert page.is_visible("#studioBar") and not page.locator("dialog[open]").count()
    assert page.evaluate("!document.querySelector('#videoSlot video').paused")


def check_edges(page, time, ratio):
    """Seek the paused test pattern. The visible right edge must not be black."""
    page.evaluate("t => {document.querySelector('#videoSlot video').currentTime = t}", time)
    page.wait_for_function("""t => {
        const v = document.querySelector('#videoSlot video');
        return v.paused && !v.seeking && v.readyState >= 2 && Math.abs(v.currentTime-t)<.02;
    }""", arg=time)
    frame = page.locator(FRAME)
    box = frame.bounding_box()
    assert abs(box["width"] / box["height"] - ratio) < .02, box
    if page.viewport_size["width"] == 375:
        assert box["width"] >= 320, box
    image = Image.open(BytesIO(frame.screenshot())).convert("RGB")
    left = image.getpixel((int(image.width * .07), image.height // 2))
    right = image.getpixel((int(image.width * .93), image.height // 2))
    assert left[0] > left[1] + 80 and right[1] > right[0] + 80, (time, box, left, right)


def check_zoom(page):
    """Video and all three controls must be above the fixed Studio toolbar."""
    reveal_controls(page)
    page.click("#clipZoom")
    page.wait_for_selector(".clip-large #clipZoom[aria-expanded=true]")
    page.wait_for_function("""() => {
        const rect = sel => document.querySelector(sel).getBoundingClientRect();
        const f = rect('.clip-frame');
        const v = rect('.clip-frame video');
        return f.width > innerWidth * .90 && f.height > innerHeight * .80
            && v.width > 0 && v.height > 0
            && (Math.abs(f.width-v.width)<2 || Math.abs(f.height-v.height)<2);
    }""")
    reveal_controls(page)
    for selector in (".clip-frame video", "#clipPlay", "#replay", "#clipZoom"):
        assert page.locator(selector).evaluate("""el => {
            const r = el.getBoundingClientRect();
            return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight
                && el.contains(document.elementFromPoint(r.left+r.width/2, r.top+r.height/2));
        }"""), (page.viewport_size, selector)
    page.keyboard.press("Escape")
    page.wait_for_selector(".clip-large", state="detached")
    assert not page.locator("dialog[open]").count()


def rehearse(page, n):
    page.click("#more")
    page.fill("#jumpOrdinal", str(n))
    page.click("#jumpPractice")
    phase(page, "MEDIA", n)
    page.wait_for_function("""() => !!state.currentMediaId &&
        document.querySelector('#videoSlot .clip-frame video.video')?.currentTime > .1""")
    assert page.evaluate("state.practice && !state.count && !state.question.options.length")
    assert page.is_disabled("#advance") and not page.locator("[data-option]").count()
    assert page.evaluate("!document.querySelector('#videoSlot video').controls")
    check_focus(page)
    check_layout(page, "MEDIA")
    reveal_controls(page)
    page.click("#clipPlay")
    page.wait_for_function("() => document.querySelector('#videoSlot video').paused")
    width, wider = SHOTS[n]
    check_edges(page, .1, width / 250)
    if wider:
        check_edges(page, wider[0], width / 250)
        check_edges(page, 16.4, width / 250)
    check_zoom(page)
    previous = page.evaluate("state.currentMediaId")
    page.keyboard.press("r")
    page.wait_for_function("id => state.phase === 'MEDIA' && state.currentMediaId !== id", arg=previous)
    page.wait_for_selector("#videoSlot.clip-focus")
    play_to_end(page, f"video{n-5}.mp4")
    phase(page, "OPEN", n)
    assert page.locator("[data-option]").count() == 4
    check_layout(page, "OPEN")
    for stage in ("CLOSED", "REVEALED"):
        page.wait_for_selector("#advance:enabled")
        page.wait_for_timeout(350)  # Studio guards consecutive primary actions for 320 ms.
        page.click("#advance")
        phase(page, stage, n)
        check_layout(page, stage)
    page.locator("#response").evaluate("el => el.scrollIntoView({block:'center', behavior:'instant'})")
    assert page.evaluate("""() => {
        const result = document.querySelector('#response').getBoundingClientRect();
        return result.top >= 0 && result.bottom <= document.querySelector('#studioBar').getBoundingClientRect().top+1;
    }""")
    reveal_controls(page)
    page.click("#replay")
    page.wait_for_function("""() => {
        const v = document.querySelector('#videoSlot video');
        return !v.paused && v.currentTime > .05 && v.currentTime < 2;
    }""")
    phase(page, "REVEALED", n)
    print("PASS", page.viewport_size, "question", n, flush=True)


def check_hd(page, clips, hd):
    """A replacement 16:9 video must ignore the old strip measurements."""
    clips["video1.mp4"] = hd
    page.click("#more")
    page.fill("#jumpOrdinal", "6")
    page.click("#jumpPractice")
    phase(page, "MEDIA", 6)
    page.wait_for_selector("#videoSlot.clip-focus")
    page.wait_for_function("""() => {
        const video = document.querySelector('#videoSlot video');
        const rect = video.getBoundingClientRect();
        return video.videoWidth === 1920 && Math.abs(rect.width/rect.height - 16/9)<.01 &&
          (innerWidth <= 600 ? rect.width >= innerWidth - 18 :
            Math.abs(rect.height / innerHeight - 1)<.01);
    }""")
    reveal_controls(page)
    page.click("#clipPlay")
    page.wait_for_selector("#studioBar")
    assert page.evaluate("document.querySelector('#videoSlot video').paused")
    reveal_controls(page)
    page.click("#clipPlay")
    page.wait_for_selector("#videoSlot.clip-focus")
    reveal_controls(page)
    page.click("#clipBack")
    page.wait_for_selector("#studioBar")
    assert page.evaluate("!document.querySelector('#videoSlot video').paused")
    print("PASS 1080p", page.viewport_size, flush=True)


def check_local_preload(page, hd):
    """Only decode the verified local reserve. Reuse its detached player on NEXT."""
    page.click("#more")
    page.fill("#jumpOrdinal", "5")
    page.click("#jumpPractice")
    phase(page, "OPEN", 5)
    page.route("**/media-manifest", lambda route: route.fulfill(json={
        "video1.mp4": {"size": len(hd), "sha": hashlib.sha256(hd).hexdigest()}
    }))
    page.evaluate("""() => {
        const create = document.createElement.bind(document);
        window.prepared = [];
        document.createElement = (...args) => {
            const node = create(...args);
            if (node instanceof HTMLVideoElement) window.prepared.push(node);
            return node;
        };
    }""")
    page.click("#more")
    page.click("#studioDialog .media-tools summary")
    with TemporaryDirectory() as folder:
        (Path(folder) / "video1.mp4").write_bytes(hd)
        page.set_input_files("#mediaFolder", folder)
        page.wait_for_function("() => document.querySelector('#fileList').textContent.includes('1 / 1')")
        page.click("#dismiss")
        page.click("#advance")
        phase(page, "CLOSED", 5)
        assert page.evaluate("window.prepared.length === 0")
        page.wait_for_timeout(350)
        page.click("#advance")
        phase(page, "REVEALED", 5)
        page.wait_for_function("""() => window.prepared.length===1 &&
            !window.prepared[0].isConnected && window.prepared[0].currentSrc.startsWith('blob:') &&
            window.prepared[0].readyState>=1""")
        page.wait_for_timeout(350)
        page.click("#advance")
        phase(page, "MEDIA", 6)
        page.wait_for_selector("#videoSlot.clip-focus")
        assert page.evaluate("document.querySelector('#videoSlot video')===window.prepared[0]")
        print("PASS verified local read-ahead", flush=True)


def synthetic_media(route, clips):
    name = urlsplit(route.request.url).path.split("/")[-1]
    if name not in clips:
        return route.abort()
    data = clips[name]
    # Chromium uses byte ranges to seek within MP4s.
    headers = {"Accept-Ranges": "bytes"}
    request = route.request.headers.get("range")
    if request:
        start, end = request.removeprefix("bytes=").split("-")
        first, last = int(start), int(end) if end else len(data) - 1
        headers["Content-Range"] = f"bytes {first}-{last}/{len(data)}"
        data = data[first:last + 1]
    route.fulfill(content_type="video/mp4", body=data, status=206 if request else 200,
                  headers=headers)


def run():
    original = {f"video{n-5}.mp4": clip_bytes(*data) for n, data in SHOTS.items()}
    with TemporaryDirectory() as folder:
        output = Path(folder) / "hd.mp4"
        subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-f", "lavfi",
                        "-i", "smptebars=s=1920x1080:r=12:d=8", "-c:v", "libx264",
                        "-preset", "ultrafast", "-movflags", "+faststart", str(output)], check=True)
        hd = output.read_bytes()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        for w, h in [(375, 735), (1280, 720), (1920, 1080)]:
            clips = original.copy()
            context = browser.new_context(viewport={"width": w, "height": h},
                                          is_mobile=w == 375, has_touch=w == 375,
                                          service_workers="block")
            context.route("**/media/**", lambda route: synthetic_media(route, clips))
            context.route("**/intro-photos", lambda route: route.fulfill(json={"photos": []}))
            page = context.new_page()
            page.set_default_timeout(12000)
            errors = []
            page.on("pageerror", lambda exc: errors.append(exc.name))
            page.add_init_script("""window.finishedVideos = [];
                document.addEventListener('ended', event => {
                    if (event.isTrusted && event.target instanceof HTMLVideoElement)
                        finishedVideos.push(event.target.currentSrc.split('/').pop());
                }, true);""")
            page.goto(BASE + "/host")
            page.fill("#pw", os.getenv("HOST_KEY", "local-test-only"))
            page.click("#loginForm button")
            page.click("#practice")
            phase(page, "LOBBY")
            for n in SHOTS:
                rehearse(page, n)
            check_hd(page, clips, hd)
            if w == 1280:
                check_local_preload(page, hd)
            assert not errors, errors
            context.close()
        browser.close()


if __name__ == "__main__":
    run()
