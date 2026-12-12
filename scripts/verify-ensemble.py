"""UI checks in an isolated temporary profile. Uses no OS clipboard or speakers."""
import json,os,sys
from pathlib import Path
from playwright.sync_api import sync_playwright,expect

url=sys.argv[1] if len(sys.argv)>1 else "http://127.0.0.1:3100/"
out=Path("renders/qa")
out.mkdir(exist_ok=True,parents=True)
score={"version":"acid310.v1","title":"바람의 방향","bpm":135,
       "tracks":[{"id":"v","engine":"vocal","params":{"formant":-.24,"enunciation":1.08},"deEss":.48},
                 {"id":"b","engine":"sf2","preset":"brass_section","width":1.16}],
       "patterns":{"a":{"bars":2,"tracks":{"v":[{"step":4,"note":65,"len":6,"lyric":"sky","phonemes":"en:s k ay"}],
                                    "b":[{"step":8,"note":65,"len":4,"articulation":"fall"}]}}},
       "arrangement":[{"name":"첫 줄","pattern":"a","bars":2}]}
bad=json.dumps(score,ensure_ascii=False).replace(', "arrangement":','}, "arrangement":')
with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True,executable_path=os.getenv('ACID310_CHROMIUM_EXE'),args=['--mute-audio'])
    ctx=browser.new_context(viewport={'width':1440,'height':900})
    page=ctx.new_page()
    faults=[]
    page.on('pageerror',lambda e:faults.append(str(e)))
    page.on('response',lambda r:faults.append([r.status,r.url]) if r.status>=400 else None)
    page.add_init_script("window.fake='';Object.defineProperty(navigator,'clipboard',{value:{readText:async()=>fake,writeText:async t=>{fake=t}}})")
    page.set_default_timeout(12000)
    el=page.locator
    try:
        page.goto(url+'?song=carousel',wait_until='domcontentloaded')
        expect(el('#songWave')).to_have_attribute('data-source','audio',timeout=90000)
        page.click('#showLyrics')
        expect(el('.lyricLines')).to_contain_text('carousel',ignore_case=True)
        el('#panel').screenshot(path=out/'ride-lyrics.png')
        page.keyboard.press('Escape')
        page.fill('#jsonInput',bad)
        page.click('#applyJson')
        expect(el('#fixBracket')).to_be_visible()
        expect(el('#nowTitle')).to_have_text('금요일 회전목마')
        assert el('#diagStrip').evaluate('e=>e.clientWidth>=e.scrollWidth')
        page.screenshot(path=out/'brace-proposal.png')
        page.click('#fixBracket')
        expect(el('#nowTitle')).to_have_text(score['title'])
        assert page.input_value('#jsonInput')==bad
        page.click('#scoreCopy')
        reply=json.loads(page.evaluate('fake'))
        assert reply['patterns']['a']['tracks']['v'][0]['phonemes']=='en:s k ay'
        page.click('#detail')
        page.locator('.note[data-event="0"]').first.click()
        expect(el('[data-field="phonemes"]')).to_have_value('en:s k ay')
        page.fill('[data-field="lyric"]','밤')
        page.press('[data-field="lyric"]','Tab')
        expect(el('[data-field="phonemes"]')).to_have_count(0)
        page.click('#undo')
        page.locator('.note[data-event="0"]').first.click()
        expect(el('[data-field="phonemes"]')).to_have_value('en:s k ay')
        page.click('details[data-strip] summary')
        el('[data-field="deEss"]').focus()
        page.keyboard.press('ArrowRight')
        expect(el('[data-field="deEss"]')).to_have_value('0.49')
        assert el('details[data-strip]').evaluate('e=>e.open')
        el('#inspector').screenshot(path=out/'strip.png')
        page.select_option('[data-field="patch"]','sf2/trumpet')
        page.locator('.note[data-event="0"]').first.click()
        page.select_option('[data-field="articulation"]','staccato')
        expect(el('[data-field="articulation"]')).to_have_value('staccato')
        page.click('#editor [data-audition]')
        expect(el('#editor [data-audition]')).to_have_text('듣기 정지',timeout=25000)
        page.click('#editor [data-audition]')
        page.set_viewport_size({'width':360,'height':820})
        if not el('#inspector').is_visible():page.click('#showInspector')
        if not el('details[data-strip]').evaluate('e=>e.open'):page.click('details[data-strip] summary')
        el('[data-field="width"]').scroll_into_view_if_needed()
        page.screenshot(path=out/'strip-phone.png')
        assert el('#inspector').evaluate('e=>e.clientWidth>=e.scrollWidth')
        assert not faults,faults
        print("Repair leaves the pasted text intact. Diction, undo, EQ, patch changes, articulation and audition passed.")
    finally:
        print("Faults",faults,flush=True)
        page.screenshot(path=out/'strip-end.png')
        ctx.close()
        browser.close()
