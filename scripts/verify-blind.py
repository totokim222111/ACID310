"""Exercise anonymous playback, transport, scoring, persistence and opt-in reveal in an isolated profile."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json,os,sys
url=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:3100/blind/'
out=Path('renders/qa')
out.mkdir(exist_ok=True,parents=True)
with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True,executable_path=os.environ.get("ACID310_CHROMIUM_EXE"),args=['--mute-audio'])
    ctx=browser.new_context(viewport={'width':1440,'height':900})
    try:
        p=ctx.new_page()
        p.set_default_timeout(30000)
        faults=[]
        requests=[]
        p.on('pageerror',lambda e:faults.append(str(e)))
        p.on('request',lambda r:requests.append(r.url))
        p.on('response',lambda r:faults.append((r.status,r.url)) if r.status>=400 else None)
        p.add_init_script("window.testCopy=''; Object.defineProperty(navigator,'clipboard',{value:{writeText: async s=>{window.testCopy=s}}})")
        p.goto(url,wait_until='domcontentloaded')
        p.wait_for_selector('#A:enabled')
        assert p.evaluate('crossOriginIsolated')
        assert len(p.locator('#steps button').all())==5
        initial=p.locator('#title').inner_text()
        for w,h in [(320,620),(360,714),(380,715),(390,844),(412,870),(640,620),(760,900),(900,720),(1110,740),(1440,900)]:
            p.set_viewport_size({'width':w,'height':h})
            assert p.evaluate('document.body.scrollWidth<=innerWidth'),w
        p.locator('#A').click()
        p.wait_for_selector('#A[data-heard=true]')
        p.locator('#seek').evaluate("s=>{s.value=6;s.dispatchEvent(new Event('input'))}")
        p.locator('#B').click()
        p.wait_for_selector('#B[data-heard=true]')
        assert 6<=float(p.locator('#seek').input_value())<10
        p.locator('#play').click()
        assert not p.locator('#play.playing').count()
        p.locator('#stamp').click()
        assert p.locator('#note').input_value().startswith('[B 0:0')
        p.locator('#note').fill('<span>저음 비교</span>')
        p.locator('[data-vote=B]').click()
        p.locator('#next').click()
        p.wait_for_selector('#B:enabled')
        assert p.locator('#title').inner_text()!=initial
        p.locator('#prev').click()
        p.wait_for_selector('#B:enabled')
        p.reload(wait_until='domcontentloaded')
        p.wait_for_selector('#A:enabled')
        assert p.locator('#title').inner_text()==initial
        assert p.locator('[data-vote=B]').get_attribute('aria-pressed')=='true'
        p.locator('#review').click()
        p.locator('#copy').click()
        assert '저음 비교' in p.evaluate('window.testCopy')
        assert '<span>' in p.locator('#report').inner_text()
        assert not p.locator('#report .item').count()
        assert not any('key.json' in u or '/listen/' in u or '/trials/' in u for u in requests)
        p.locator('#reveal').click()
        p.wait_for_selector('#report .item.chosen')
        assert p.locator('#report .item').count()==2
        assert p.locator('#report article:first-of-type .item.chosen b').inner_text()=='B'
        assert p.locator('#report a').count()==4
        with p.expect_download() as response:p.locator('#download').click()
        info=json.loads(response.value.path().read_text(encoding='utf8'))
        assert 'B' in info['pairs'][0] and 'B' not in info['pairs'][1]
        p.screenshot(path=out/'blind-report.png')
        p.keyboard.press('Escape')
        assert p.locator('[data-vote=A]').is_disabled()
        p.locator('#new').click()
        p.locator('#reshuffle').click()
        p.wait_for_selector('#B:enabled')
        assert p.locator('#note').input_value()==''
        assert p.locator('#count').inner_text().startswith('0')
        p.set_viewport_size({'width':390,'height':844})
        choices=p.locator('#sets option').evaluate_all('list=>list.map(x=>x.value)')
        print('Decks',choices,flush=True)
        for s in choices[1:]:
            p.select_option('#sets',s)
            p.wait_for_selector('#B:enabled')
            p.locator('#loop').click()
            p.locator('#B').click()
            p.wait_for_selector('#B[data-heard=true]')
            p.locator('#A').click()
            p.wait_for_selector('#A[data-heard=true]')
            p.locator('[data-vote=tie]').click()
            p.locator('#play').click()
            assert p.evaluate('document.body.scrollWidth<=innerWidth')
        p.locator('#review').click()
        p.locator('#reveal').click()
        p.wait_for_selector('#report .item')
        assert p.locator('#summary').evaluate('e=>e.scrollWidth<=e.clientWidth')
        p.screenshot(path=out/'blind-report-mobile.png')
        print('Requests',len(requests),'Faults',faults,flush=True)
        assert not faults
    finally:
        ctx.close()
        browser.close()
