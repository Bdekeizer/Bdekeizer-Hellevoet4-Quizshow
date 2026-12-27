"""Real, local browser-to-MP4 round trip. Only generated test cards are accepted."""
import json
import os
import subprocess as sp
from contextlib import contextmanager
from fractions import Fraction
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit

import numpy as np
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
FF = ["ffmpeg", "-nostdin", "-v", "error", "-xerror"]


@contextmanager
def local_studio():
    with sp.Popen(["node", "tools/video/studio.mjs"], cwd=ROOT, stdout=sp.PIPE, text=True) as server:
        try:
            server.stdout.readline()
            url = server.stdout.readline().strip()
            if urlsplit(url).hostname != "127.0.0.1" or not urlsplit(url).fragment:
                raise RuntimeError("Lokale Videostudio start niet")
            yield url
        finally:
            server.terminate()


def make_card(path, width, padded):
    """Two distinct scenes, a centered square and a different color in each corner."""
    filters = [
        "[0:v][1:v]concat=n=2:v=1:a=0",
        "drawbox=0:0:16:16:red:fill",
        "drawbox=iw-16:0:16:16:lime:fill",
        "drawbox=0:ih-16:16:16:blue:fill",
        "drawbox=iw-16:ih-16:16:16:yellow:fill",
        "drawbox=(iw-32)/2:(ih-32)/2:32:32:white:fill",
    ]
    if padded:
        filters.append("pad=320:192:16:24:black")
    sp.run(FF + [
        "-f", "lavfi", "-i", f"color=0x456060:s={width}x144:r=24:d=0.5",
        "-f", "lavfi", "-i", f"color=0xBFA26A:s={width}x144:r=24:d=0.5",
        "-f", "lavfi", "-i", "sine=d=1", "-filter_complex", ",".join(filters) + "[v]",
        "-map", "[v]", "-map", "2:a", "-c:v", "libx264", "-crf", "12", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-movflags", "+faststart", str(path),
    ], check=True)


def check_export(path, width, target):
    streams = json.loads(sp.check_output([
        "ffprobe", "-v", "error", "-show_streams", "-of", "json", str(path),
    ]))["streams"]
    assert len(streams) == 2
    by_type = {s["codec_type"]: s for s in streams}
    video, audio = by_type["video"], by_type["audio"]
    assert (video["codec_name"], audio["codec_name"]) == ("h264", "aac")
    assert (video["width"], video["height"]) == (target, 1080)
    assert video["sample_aspect_ratio"] == "1:1" and Fraction(video["avg_frame_rate"]) == 60
    assert all(abs(float(s["duration"]) - 1) <= 1/60 for s in streams)
    sound = sp.check_output(FF + ["-i", str(path), "-vn", "-ac", "1", "-ar", "8000", "-f", "f32le", "-"])
    samples = np.frombuffer(sound, "<f4")[:8000].reshape(10, 800)
    assert np.all(samples.std(axis=1) > .04), "Testtoon onderbroken"

    # Decode every frame at the active source size. Allow minor compression artifacts.
    raw = sp.check_output(FF + [
        "-i", str(path), "-an", "-vf", f"scale={width}:144:flags=area", "-fps_mode", "passthrough",
        "-pix_fmt", "rgb24", "-f", "rawvideo", "-",
    ])
    frames = np.frombuffer(raw, np.uint8).reshape((60, 144, width, 3))
    # Orient each corner toward the top left. Check both edges of the 16x16
    # patch so that a partial crop cannot pass just by preserving its color.
    for dy, dx, color in [(1, 1, (255, 0, 0)), (1, -1, (0, 255, 0)),
                          (-1, 1, (0, 0, 255)), (-1, -1, (255, 255, 0))]:
        corner = frames[:, ::dy, ::dx][:, :20, :20]
        marker = np.all(np.abs(corner - color) < 70, axis=3)
        assert marker[:, :15, :15].all(), "Hoekmarkering afgesneden"
        assert not marker[:, 17:, :].any() and not marker[:, :, 17:].any(), "Hoekmarkering uitgerekt"
    white = np.all(frames > 225, axis=3)
    for axis, length in [(1, width), (2, 144)]:
        profile = white.any(axis=axis)
        margin = length // 2 - 16
        for edge in [profile, profile[:, ::-1]]:
            assert np.all(abs(edge.argmax(axis=1) - margin) <= 1), "Vierkant vervormd of verschoven"
    red = frames[:, 36, width // 4, 0]
    assert (red[:30] < 125).all() and (red[30:] > 150).all(), "Onjuiste scèneovergang"


def run_case(page, directory, width, target, padded):
    source = directory / f"card-{width}.mp4"
    output = directory / f"result-{width}.mp4"
    make_card(source, width, padded)
    original = source.read_bytes()
    page.set_input_files("#ve-source", source)
    page.wait_for_selector("#ve-work:visible")
    if padded:
        page.click("#ve-find")
        page.wait_for_selector("#ve-find:enabled")
    crop = [int(page.input_value(f"#ve-crop{i}")) for i in range(4)]
    assert crop == ([16, 24] if padded else [0, 0]) + [width, 144], crop
    page.check("#ve-enhance")
    assert page.input_value("#ve-height") == "1080"
    assert all(page.is_checked("#ve-" + name) for name in ("ai", "color", "deblock", "stabilize", "fps60"))
    page.click("#ve-export")
    page.wait_for_selector("#ve-export:enabled", timeout=180000)
    assert page.is_visible("#ve-save"), page.inner_text("#ve-progress")
    report = page.inner_text("#ve-report-result")
    assert f"{target} × 1080 px · 60 fps · 60 beelden · 2 scènes" in report, report
    assert "FSRCNN" in report and "Zwarte beelden · 0" in report and "donkere randen · 0" in report, report
    with page.expect_download() as download:
        page.click("#ve-save")
    download.value.save_as(output)
    page.click("#ve-watch")
    page.wait_for_function("() => document.querySelector('#ve-result').ended")
    assert page.eval_on_selector("#ve-result", "v => [v.videoWidth, v.videoHeight]") == [target, 1080]
    check_export(output, width, target)
    assert source.read_bytes() == original
    print(f"OK: {target} × 1080, 60 beelden, twee scènes, vier hoeken, vierkant en AAC", flush=True)


def main():
    with TemporaryDirectory() as tmp, local_studio() as url, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        page = browser.new_page()
        errors = []
        page.on("pageerror", lambda _: errors.append("JavaScript-fout"))
        origin = url.split("/#")[0]

        def local_only(route):
            if route.request.url.startswith((origin + "/", "blob:", "data:")):
                return route.continue_()
            errors.append("Extern verzoek")
            route.abort()

        page.route("**/*", local_only)
        try:
            page.goto(url)
        except Exception:
            # Browser exceptions can contain the private launcher URL.
            raise RuntimeError("Kan de lokale Videostudio niet openen") from None
        run_case(page, Path(tmp), 256, 1920, padded=True)
        run_case(page, Path(tmp), 192, 1440, padded=False)
        assert not errors, errors
        browser.close()


if __name__ == "__main__":
    main()
