"""Run against scripts/local-server.mjs with HOST_KEY=local-test-only and a built UI.

Optional BASE_URL=http://127.0.0.1:8787 and CHROMIUM_PATH. Requires Playwright >=1.48.
"""
import os
import re
import uuid

from playwright.sync_api import sync_playwright
from studio_browser import phase, score_after, selected


BASE = os.getenv("BASE_URL", "http://127.0.0.1:8787").rstrip("/")
if not re.fullmatch(r"http://127\.0\.0\.1:\d+", BASE):
    raise SystemExit("Local preview only")


def request(page, path, body=None, *, status=200, anonymous=False):
    """Use Chromium's actual cookie jar, including Secure cookies on loopback."""
    result = page.evaluate("""async ([path, body, anonymous]) => {
        const opts = body === null ? {} : {
            method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)
        };
        if (anonymous) opts.credentials = 'omit';
        const response = await fetch(path, opts);
        return [response.status, await response.json()];
    }""", [path, body, anonymous])
    assert result[0] == status, f"{path}: expected {status}, received {result[0]}"
    return result[1]


def pair_display(browser, host):
    host.click("#pairTV")
    host.wait_for_function("() => document.querySelector('#pairLink')?.value.includes('#pair=')")
    link = host.input_value("#pairLink")
    match = re.fullmatch(re.escape(BASE) + r"/display/([A-F0-9]{10})#pair=.+", link)
    assert match, "Expected a local screen link with a fragment"
    host.click("#closePair")
    code = match[1]
    api = "/api/room/" + code

    tv = browser.new_page(viewport={"width": 1366, "height": 768})
    tv.set_default_timeout(8000)
    with tv.expect_response(BASE + api + "/claim") as claim:
        tv.goto(link)
    assert claim.value.status == 200
    tv.wait_for_selector(".qr img")
    assert "#" not in tv.url, "Pairing token left in the address bar"
    tv.reload()
    tv.wait_for_function("() => document.querySelector('.qr img')?.naturalWidth > 0")
    assert not request(tv, "/api/host/session")["authenticated"]
    request(tv, api + "/snapshot?role=host", status=403)
    request(tv, api + "/media-manifest")

    # browser.new_page creates an isolated context without the paired TV cookie.
    other = browser.new_page()
    with other.expect_response(BASE + api + "/claim", timeout=8000) as reuse:
        other.goto(link)
    assert reuse.value.status == 403
    request(other, api + "/snapshot?role=display", status=403)
    other.close()
    return code, tv


def join(phone, code, name):
    phone.set_default_timeout(8000)
    phone.goto(BASE + "/join/" + code)
    phone.fill("#name", name)
    phone.click("#nameForm button")
    phone.wait_for_url(BASE + "/play/" + code)
    phone.wait_for_selector(".waiting")


def check_board(tv, ranking):
    tv.wait_for_selector(".ranking .rank")
    seen = []
    while len(seen) < len(ranking):
        rows = tv.locator(".ranking .rank:visible").evaluate_all("""rows => rows.map(row => {
            const b = row.getBoundingClientRect();
            if (b.left < -1 || b.top < -1 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1)
                throw Error('A TV score row extends beyond the viewport');
            return {
                name: row.querySelector('.rank-name bdi').textContent,
                rank: parseInt(row.querySelector('.rank-number').textContent, 10),
                score: Number(row.querySelector('.points').textContent.replace(/[^0-9]/g, ''))
            };
        })""")
        assert rows, "Empty TV page"
        seen.extend(rows)
        assert seen == ranking[:len(seen)], "TV order, names, ranks or scores do not match"
        if len(seen) < len(ranking):
            tv.click("#rankNext")


def run():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"), args=[
            "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
        ])
        host = browser.new_page(viewport={"width": 1366, "height": 768})
        host.set_default_timeout(8000)
        host.on("dialog", lambda d: d.accept())
        host.goto(BASE + "/host")
        host.fill("#pw", os.getenv("HOST_KEY", "local-test-only"))
        host.click("#loginForm button")
        host.click("#create")
        code, tv = pair_display(browser, host)
        api = "/api/room/" + code

        kicked = browser.new_page()
        join(kicked, code, "Verwijderd")
        host.click("[data-kick]")
        kicked.wait_for_selector("#sessionEnd")
        kicked.close()

        # A mocked WebSocket without connect_to_server() never delivers live data.
        # A silent socket also tests that opening a connection alone isn't enough.
        blocked = []
        mobile = browser.new_context(is_mobile=True, has_touch=True, viewport={"width": 360, "height": 640})
        mobile.route_web_socket("**/*", lambda socket: blocked.append(socket.url))
        phone = mobile.new_page()
        join(phone, code, "Mobiel")
        phone.goto(BASE + "/join/" + code)
        phone.wait_for_url(BASE + "/play/" + code)
        phone.wait_for_selector(".waiting")
        assert blocked and request(phone, api + "/snapshot")["ownName"] == "Mobiel"
        assert "reserveverbinding" in phone.inner_text("#connection")

        # Keep one scoring player and add 23 distinct cookie-free participants.
        winner = browser.new_page()
        winner.goto(BASE)
        for i in range(1, 25):
            request(winner, api + "/join", {"name": f"Team {i:02}"}, anonymous=i > 1)
        assert request(host, api + "/snapshot?role=host")["count"] == 25
        host.uncheck("#autoOpen")
        host.click("[data-command=START]")
        host.select_option("#duration", "0")
        host.click("[data-command=OPEN]")
        phone.wait_for_selector("[data-option]:enabled")
        state = request(host, api + "/snapshot?role=host")
        correct = state["hostAnswer"]["id"]
        wrong = next(o["id"] for o in state["question"]["options"] if o["id"] != correct)
        phone.tap(f'[data-option="{correct}"]')
        selected(phone, correct)
        with phone.expect_response(BASE + api + "/vote") as vote:
            phone.tap(f'[data-option="{wrong}"]')
        assert vote.value.ok
        selected(phone, wrong)
        assert request(phone, api + "/snapshot")["ownVote"] == wrong
        assert request(host, api + "/snapshot?role=host")["voteCount"] == 1
        request(winner, api + "/vote", {
            "questionId": state["question"]["id"], "optionId": correct, "commandId": str(uuid.uuid4()),
        })
        host.click("[data-command=CLOSE]")
        host.click("[data-command=REVEAL]")
        feedback = phone.inner_text(".play .answer-info.miss")
        assert "+0 pt" in feedback and correct in feedback
        assert request(phone, api + "/snapshot")["ownDelta"] == 0
        assert request(winner, api + "/snapshot")["ownDelta"] == 1000
        host.click("[data-command=STANDINGS]")
        phone.wait_for_selector(".own-summary")
        phone.wait_for_selector('.rank[aria-current="true"]')
        standings = request(phone, api + "/snapshot")
        assert standings["ownRank"] == 2 and standings["ownScore"] == 0
        ranking = standings["ranking"]
        assert len(ranking) == 25 and ranking[0] == {"name": "Team 01", "rank": 1, "score": 1000}
        assert all(p["rank"] == 2 and p["score"] == 0 for p in ranking[1:])
        check_board(tv, ranking)

        # A timed question guarantees a correct, revised answer even when the
        # first options of the local bank are all wrong in the other tests.
        host.select_option("#duration", "15")
        host.click("[data-command=NEXT]")
        host.click("[data-command=OPEN]")
        phase(phone, "OPEN", 2)
        state = request(host, api + "/snapshot?role=host")
        assert state["deadline"] > state["serverNow"]
        correct = state["hostAnswer"]["id"]
        wrong = next(o["id"] for o in state["question"]["options"] if o["id"] != correct)
        phone.tap(f'[data-option="{wrong}"]')
        selected(phone, wrong)
        phone.tap(f'[data-option="{correct}"]')
        selected(phone, correct)
        host.click("[data-command=CLOSE]")
        host.click("[data-command=REVEAL]")
        phase(phone, "REVEALED", 2)
        assert phone.evaluate("state.ownVote === state.result.correct && state.voteCount === 1")
        score_after(phone)

        host.click("#logout")
        host.wait_for_selector("#pw")
        assert not request(host, "/api/host/session")["authenticated"]
        request(host, api + "/snapshot?role=host", status=403)
        request(tv, api + "/snapshot?role=display")
        browser.close()
        print("OK: TV pairing, removal, rejoin, HTTP voting, feedback, 25 scores, TV pages, logout")


if __name__ == "__main__":
    run()
