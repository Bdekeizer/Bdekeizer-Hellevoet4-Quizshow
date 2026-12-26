"""Loopback-only Videostudio checks with Playwright, Chromium, FFmpeg and ffprobe.

Run as for studio_browser.py. All media is generated in a temporary directory.
The editor must not make any network requests after opening a local clip.
"""
import json
import os
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright

from studio_browser import BASE


def synthetic_clip(path, changing=False):
    """The right half is black, optionally revealing the whole frame after 1s."""
    effect = ("drawbox=x=320:y=0:w=320:h=180:color=black:t=fill:enable='lt(t,1)'"
              if changing else "pad=640:180:0:0")
    size = "640x180" if changing else "320x180"
    subprocess.run([
        "ffmpeg", "-nostdin", "-v", "error", "-f", "lavfi", "-i",
        f"testsrc2=s={size}:r=30:duration=2", "-f", "lavfi", "-i",
        "sine=frequency=510:duration=2", "-vf", effect, "-c:v", "libx264",
        "-pix_fmt", "yuv420p", "-c:a", "aac", str(path),
    ], check=True)


def save(page, selector, path):
    with page.expect_download() as downloaded:
        page.click(selector)
    downloaded.value.save_as(path)
    assert path.stat().st_size


def check_render(path, width, seconds, audible):
    metadata = json.loads(subprocess.check_output([
        "ffprobe", "-v", "error", "-show_entries", "stream=codec_type,width,height",
        "-of", "json", str(path),
    ]))
    video = [s for s in metadata["streams"] if s["codec_type"] == "video"]
    assert video == [{"codec_type": "video", "width": width, "height": 180}], video
    audio = [s for s in metadata["streams"] if s["codec_type"] == "audio"]
    assert bool(audio) == audible
    # WebM from MediaRecorder can omit duration. Count decoded frames at 10 fps.
    decode = ["ffmpeg", "-nostdin", "-v", "error", "-i", str(path)]
    frames = subprocess.check_output(decode + [
        "-an", "-vf", "fps=10,scale=1:1", "-pix_fmt", "gray", "-f", "rawvideo", "-",
    ])
    assert abs(len(frames) / 10 - seconds) < .35, len(frames)
    if audible:
        # A silent Web Audio destination can still produce a valid audio track.
        pcm = subprocess.check_output(decode + ["-vn", "-ac", "1", "-ar", "8000", "-f", "u8", "-"])
        assert sum(abs(sample - 128) > 3 for sample in pcm) > 2000


def check_editor(page, folder):
    fixture = folder / "test.mp4"
    synthetic_clip(fixture)
    page.set_input_files("#ve-source", fixture)
    page.wait_for_selector("#ve-work")
    page.click("#ve-find")
    page.wait_for_selector("#ve-find:enabled")
    assert page.input_value("#ve-crop2") == "320"
    expect(page.locator("#ve-preview")).to_have_attribute("width", "320")
    page.click("#ve-compare")
    assert page.locator("#ve-preview").evaluate("canvas => canvas.width") == 640
    page.click("#ve-compare")
    page.fill("#ve-start", "0.2")
    page.fill("#ve-end", "1.8")
    page.fill("#ve-contrast", "1.04")
    for w, h in [(320, 640), (360, 640), (380, 760), (1366, 768)]:
        page.set_viewport_size({"width": w, "height": h})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), w
        assert page.locator("#ve-preview").bounding_box()["width"] > 260

    page.click("#ve-export")
    save(page, "#ve-save", folder / "render")
    check_render(folder / "render", 320, 1.6, True)
    page.click("#ve-more summary")
    recipe = folder / "instellingen.json"
    save(page, "#ve-json", recipe)
    assert json.loads(recipe.read_text()) == {
        "version": 1, "start": .2, "end": 1.8,
        "crop": {"x": 0, "y": 0, "width": 320, "height": 180},
        "brightness": 1, "contrast": 1.04, "saturation": 1,
        "speed": 1, "muted": False, "height": 0,
    }
    page.click("#ve-more summary")
    page.fill("#ve-start", "2")
    assert page.is_disabled("#ve-export") and not page.is_visible("#ve-save")
    page.click("#ve-reset")
    assert page.input_value("#ve-start") == "0" and page.input_value("#ve-crop2") == "640"
    page.fill("#ve-crop0", "1")
    assert page.is_disabled("#ve-export")
    page.click("#ve-uncrop")
    page.select_option("#ve-height", "2160")
    page.click("#ve-export")
    assert page.is_visible("#ve-json") and "FFmpeg" in page.inner_text("#ve-progress")
    page.click("#ve-reset")
    page.click("#ve-export")
    page.click("#ve-cancel")
    page.wait_for_selector("#ve-export:enabled")
    assert not page.is_visible("#ve-save")
    page.check("#ve-muted")
    page.select_option("#ve-speed", "2")
    page.click("#ve-export")
    save(page, "#ve-save", folder / "muted")
    check_render(folder / "muted", 640, 1, False)

    changing = folder / "changing.mp4"
    synthetic_clip(changing, changing=True)
    page.set_input_files("#ve-source", changing)
    page.wait_for_selector("#ve-work")
    page.click("#ve-find")
    page.wait_for_selector("#ve-find:enabled")
    assert page.input_value("#ve-crop2") == "640"
    assert "verspringen" in page.inner_text("#ve-detection")
    page.set_input_files("#ve-source", {
        "name": "ongeldig.mp4", "mimeType": "video/mp4", "buffer": b"invalid",
    })
    expect(page.locator("#ve-status")).to_contain_text("niet worden gelezen")
    assert page.is_visible("#ve-pick") and not page.is_visible("#ve-work")


def run():
    with TemporaryDirectory() as folder, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        page = browser.new_page(service_workers="block")
        page.set_default_timeout(12000)
        errors = []
        page.on("pageerror", lambda exc: errors.append(exc.name))
        page.goto(BASE + "/video")
        page.wait_for_selector("#pw")
        assert not page.locator("#ve-source").count()
        page.fill("#pw", os.getenv("HOST_KEY", "local-test-only"))
        page.click("#loginForm button")
        page.wait_for_selector("#ve-pick")
        page.reload()
        page.wait_for_selector("#ve-pick")
        assert page.locator('.ve a[href="/host"]').count() == 1

        def no_upload(route):
            errors.append("Unexpected request while editing")
            route.abort()

        page.route("**/*", no_upload)
        check_editor(page, Path(folder))
        assert not errors, errors
        browser.close()


if __name__ == "__main__":
    run()
