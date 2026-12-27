"""Regression: host and player share a browser, with actual mouse and keyboard voting."""
import os
from playwright.sync_api import sync_playwright
from studio_browser import phase, score_after, selected
base=os.getenv('BASE_URL','http://127.0.0.1:8787')
if not base.startswith('http://127.0.0.1:'):
    raise SystemExit('Local preview only')
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),args=['--disable-background-timer-throttling'])
    ctx=browser.new_context(viewport={'width':1366,'height':768})
    host=ctx.new_page()
    host.goto(base+'/host')
    host.fill('#pw',os.getenv('HOST_KEY','local-test-only'))
    host.click('#loginForm button');host.wait_for_selector('#create')
    assert host.locator('#mode').count()==0
    assert host.evaluate("getComputedStyle(document.documentElement).colorScheme")=='dark'
    host.click('#create')
    assert host.is_checked('#autoOpen')
    assert host.input_value('#duration') == '15'
    host.select_option('#duration','0')
    with ctx.expect_page() as popup:
        host.click('.player-test')
    player=popup.value
    assert player.locator('label[for=name]').inner_text()=='Jouw naam'
    assert player.evaluate("getComputedStyle(document.documentElement).colorScheme")=='dark'
    assert player.locator('#name').get_attribute('placeholder')=='Bijv. Bram'
    player.fill('#name','Test laptop');player.click('#nameForm button');player.wait_for_selector('.waiting')
    host.click('[data-command=START]')
    player.wait_for_selector('#voteState.ready');player.wait_for_selector('.answer:enabled')
    with player.expect_response(lambda r:r.url.endswith('/vote')) as result:
        player.click('[data-option=A]')
    assert result.value.status==200
    selected(player, 'A')
    player.locator('[data-option=B]').focus();player.keyboard.press('Enter')
    selected(player, 'B')
    host.click('[data-command=CLOSE]')
    phase(player, 'CLOSED', 1)
    assert player.evaluate("state.voteCount===1 && state.ownVote==='B'")
    assert not player.locator('.answer:enabled').count()
    host.click('[data-command=REVEAL]')
    player.wait_for_selector('.answer-info')
    score=score_after(player, timed=False)
    host.click('[data-command=NEXT]')
    player.wait_for_function("()=>state.question.ordinal===2 && state.phase==='OPEN'")
    player.locator('[data-option=B]').focus();player.keyboard.press('Enter')
    selected(player, 'B')
    host.click('[data-command=CLOSE]');host.click('[data-command=REVEAL]')
    phase(player, 'REVEALED', 2)
    score=score_after(player, score, timed=False)
    host.uncheck('#autoOpen');host.click('[data-command=NEXT]')
    player.wait_for_selector('#voteState.waiting-state')
    assert player.locator('.answer:enabled').count()==0
    host.select_option('#duration','25')
    host.click('[data-command=OPEN]');player.wait_for_selector('.answer:enabled')
    assert player.evaluate("state.durationMs === 25000")
    deadline=player.evaluate("state.deadline")
    host.click('[data-command=EXTEND]')
    player.wait_for_function("() => state.durationMs === 30000")
    assert player.evaluate("state.deadline") == deadline+5000
    host.wait_for_selector('[data-command=EXTEND]',state='detached')
    host.click('[data-command=CLOSE]');host.click('[data-command=REVEAL]')
    phase(player, 'REVEALED', 3)
    assert player.evaluate("state.ownVote===null && state.ownDelta===0")
    assert score_after(player, score, timed=False)==score
    browser.close()
    print('PASS desktop mouse, keyboard, same browser host/player, automatic and manual opening')
