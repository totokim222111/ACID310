"""Temporary isolated Chromium profile, mocked clipboard, no system audio interaction."""
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import json,sys,os
out=Path('renders/qa')
out.mkdir(exist_ok=True,parents=True)
url=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:3100/'
with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True,executable_path=os.getenv('ACID310_CHROMIUM_EXE'),args=['--mute-audio'])
    ctx=browser.new_context(viewport={'width':1440,'height':900})
    p=ctx.new_page()
    p.set_default_timeout(15000)
    faults=[]
    p.on('pageerror',lambda e:faults.append(str(e)))
    p.on('response',lambda r:faults.append((r.url,r.status)) if r.status>=400 else None)
    p.add_init_script("window.fake='';Object.defineProperty(navigator,'clipboard',{value:{readText:async()=>fake,writeText:async text=>{fake=text}}})")
    try:
        p.goto(url+'?song=paper-moon',wait_until='domcontentloaded')
        el=p.locator
        expect(el('#songWave')).to_have_attribute('data-source','audio',timeout=90000)
        p.click('#showLyrics')
        expect(el('.lyricLines .inhale')).to_have_count(12)
        p.locator('#panel').screenshot(path=out/'breath-cues.png')
        p.keyboard.press('Escape')
        p.click('#changeVoice')
        expect(el('.breathRow')).to_have_count(2)
        p.set_viewport_size({'width':360,'height':800})
        assert el('#panel').evaluate('e=>e.clientWidth>=e.scrollWidth')
        el('#panel').screenshot(path=out/'breath-dialog.png')
        p.set_viewport_size({'width':1440,'height':900})
        p.select_option('[data-breath="0"]','off')
        assert el('[data-inhale="0"]').is_disabled()
        p.click('#setSinger')
        expect(el('#songWave')).to_have_attribute('data-source','audio',timeout=140000)
        expect(el('#voiceName')).to_contain_text('CHiAKi')
        assert '가이드' not in el('#voiceName').inner_text()
        p.click('#homePlay')
        p.click('#showLyrics')
        expect(el('.lyricLines .inhale')).to_have_count(0)
        p.keyboard.press('Escape')
        p.click('#homeSave')
        p.click('#scoreCopy')
        assert json.loads(p.evaluate("fake"))['tracks'][0]['params']['breathMode']=='off'
        print('Changed a demo breath without losing the recorded vocal',flush=True)
        p.click('[data-kind="song"]')
        if not el('#lyrics').is_visible():p.click('#lyricBox summary')
        p.fill('#lyrics','바람이\n불어와')
        p.click('#btnCopyPrompt')
        assert '3 + 3 = 6' in p.evaluate("fake")
        song=dict(version="acid310.v1",title="연습",bpm=100,tracks=[dict(id="v",engine="vocal")],
            patterns={"a":dict(bars=2,tracks={"v":[[4,60,3,.8,"바"],[7,62,4,.74,"람"],[11,64,5,.81,"이"]]})},
            arrangement=[dict(pattern="a",bars=2)])
        p.fill("#jsonInput",json.dumps(song,ensure_ascii=False))
        p.click("#applyJson")
        expect(el('#diagStrip')).to_contain_text('불어와')
        p.click('#btnCopyFeedback')
        assert '바람이\n불어와' in p.evaluate('fake')
        p.click('#detail')
        p.locator('.note[data-event="0"]').first.click()
        p.select_option('[data-field="inhale"]','deep')
        expect(el('[data-field="inhale"]')).to_have_value('deep')
        p.locator('#noteFields').screenshot(path=out/'breath-notes.png')
        p.click('#save')
        p.click('#history')
        p.locator('[data-restore]').first.click()
        p.locator('.note[data-event="0"]').first.click()
        expect(el('[data-field="inhale"]')).to_have_value('deep')
        print('Lyrics mismatch, repair copy and note-specific breath survived save/restore',flush=True)
        assert not faults,faults
    finally:
        print('Faults',faults,flush=True)
        p.screenshot(path=out/'breath-end.png')
        ctx.close()
        browser.close()
