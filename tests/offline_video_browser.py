"""Generate and play a temporary offline quiz. No private bank, network or real footage."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def fixture(folder):
    project, output = folder / 'project', folder / 'presentation'
    for name in ('scripts/offline.mjs', 'scripts/demo-bank.mjs', 'packages/game/engine.js',
                 'apps/web/src/framing.js', 'apps/web/src/framing.css',
                 'apps/web/src/video-controls.js', 'apps/web/src/video-controls.css'):
        (project / name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / name, project / name)
    (project / 'package.json').write_text('{"type":"module"}')
    server = project / 'apps/worker/src'
    server.mkdir(parents=True)
    (server / 'private-bank.js').write_text("""
        import {demoBank as BANK} from '../../../scripts/demo-bank.mjs';
        for(const q of BANK.questions) {
            const n=q.ordinal;
            if(n>=6 && n<=8) q.media={before:'video'+(n-5)+'.mp4'};
            if(n>=41) q.media={before:n+'a.mp4', after:n+'b.mp4'};
        }
        export {BANK};
    """)
    movies = project / 'private-content/release'
    album = project / 'private-content/online'
    movies.mkdir(parents=True)
    album.mkdir()
    ff = ['ffmpeg', '-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=15:d=8']
    subprocess.run(ff + ['-c:v', 'libx264', 'card.mp4'], cwd=folder, check=True)
    subprocess.run(ff + ['-frames:v', '1', 'card.webp'], cwd=folder, check=True)
    card = (folder / 'card.mp4').read_bytes()
    names = ['intro', 'kamp', 'video1', 'video2', 'video3'] + [
        f'{n}{side}' for n in range(41, 51) for side in 'ab']
    manifest = {}
    for stem in names:
        name = stem + '.mp4'
        (movies / name).write_bytes(card)
        manifest[name] = dict(size=len(card), sha=hashlib.sha256(card).hexdigest())
    (server / 'private-manifest.js').write_text('export const LOCAL=' + json.dumps(manifest))
    for n in range(15):
        shutil.copyfile(folder / 'card.webp', album / f'team{n}.webp')
    subprocess.run(['node', 'scripts/offline.mjs', str(output)], cwd=project, check=True)
    return (output / 'index.html').as_uri()


def check_film(page):
    page.wait_for_function("""() => {
        const video = document.querySelector('video');
        return video?.currentTime > .1 && !video.paused;
    }""")
    assert page.evaluate("""() => {
        const video = document.querySelector('video'), box = video.getBoundingClientRect();
        const stage = document.querySelector('.film-screen').getBoundingClientRect();
        const bar = getComputedStyle(document.querySelector('.film-controls'));
        return !video.controls && stage.width >= innerWidth*.99 && stage.height >= innerHeight*.99
            && (box.width >= innerWidth*.99 || box.height >= innerHeight*.99)
            && (bar.opacity === '0' || bar.visibility === 'hidden' || bar.display === 'none')
            && !document.querySelector('#options');
    }""")


def end(page):
    page.eval_on_selector('video', 'v => v.currentTime = v.duration - .2')
    page.wait_for_selector('#stage:not(.film-focus)')


def wait_bar(page, visible):
    page.wait_for_function(
        "opacity => getComputedStyle(document.querySelector('.film-controls')).opacity === opacity",
        arg='1' if visible else '0')


def test(page):
    page.click('#action')
    check_film(page)
    page.mouse.move(170, 320)
    wait_bar(page, True)
    assert ' / 0:08' in page.inner_text('.video-clock')
    wait_bar(page, False)
    page.touchscreen.tap(160, 300)
    wait_bar(page, True)
    page.click('#pauseFilm')
    assert page.eval_on_selector('video', 'v => v.paused && !v.controls')
    page.keyboard.press('p')
    wait_bar(page, False)
    check_film(page)
    page.keyboard.press('Escape')
    assert page.eval_on_selector('video', 'v => !v.paused && !v.controls')
    end(page)
    page.wait_for_selector('#action:enabled')
    page.click('#action')
    page.wait_for_selector('#options')
    for n in (6, 30, 41):
        page.fill('#number', str(n))
        page.press('#number', 'Enter')
        if n == 30:
            page.click('#action')
            page.click('#action')
            check_film(page)
            page.keyboard.press('Space')
            page.wait_for_selector('#options')
            continue
        check_film(page)
        end(page)
        page.wait_for_selector('#options')
        if n == 6:
            page.keyboard.press('r')
            check_film(page)
            page.keyboard.press('Tab')
            wait_bar(page, True)
            assert page.evaluate("document.activeElement.id === 'pauseFilm'")
            page.keyboard.press('Enter')
            assert page.eval_on_selector('video', 'v => v.paused && !v.controls')
            page.keyboard.press('Enter')
            end(page)
            page.wait_for_selector('#options')
        if n == 41:
            page.click('#action')
            check_film(page)
            end(page)
            page.wait_for_selector('#action:enabled')
            assert not page.locator('.correct').count()
            page.click('#action')
            page.wait_for_selector('.correct')


def recovery(page):
    page.evaluate("""() => {
        const play = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function() {
            HTMLMediaElement.prototype.play = play;
            return Promise.reject(new DOMException('Simulated block', 'NotAllowedError'));
        };
    }""")
    page.fill('#number', '7')
    page.press('#number', 'Enter')
    wait_bar(page, True)
    assert page.inner_text('#action') == 'Speel fragment'
    assert not page.locator('#options').count()
    page.click('#action')
    wait_bar(page, False)
    check_film(page)
    page.eval_on_selector('video', "v => v.src = 'missing-file.mp4'")
    page.wait_for_selector('text=Video niet beschikbaar')
    assert not page.locator('#options').count()
    page.click('#action')
    check_film(page)
    end(page)
    page.wait_for_selector('#options')


if __name__ == '__main__':
    with TemporaryDirectory() as tmp, sync_playwright() as pw:
        url = fixture(Path(tmp))
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
        page = browser.new_page(viewport={'width': 1280, 'height': 720}, offline=True, has_touch=True)
        page.set_default_timeout(6000)
        errors = []
        page.on('pageerror', lambda exc: errors.append(exc.name))
        page.goto(url)
        test(page)
        recovery(page)
        assert not errors, errors
        browser.close()
        print('PASS offline intro, mouse, touch, keyboard, replay, question, break, VAR and recovery')
