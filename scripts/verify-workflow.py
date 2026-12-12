"""End-to-end score exchanges in a temporary browser profile. Never touches the system clipboard."""
import json
import os
import shutil
import sys

from playwright.sync_api import expect, sync_playwright

CLIPBOARD = """
window.mock = {text:'', denied:false, reads:0};
Object.defineProperty(navigator, 'clipboard', {value:{
    readText:async () => { mock.reads++; if(mock.denied) throw Error('denied'); return mock.text; },
    writeText:async v => { if(mock.denied) throw Error('denied'); mock.text = v; }
}});
"""

PIECE = {
    "version":"acid310.v1", "title":"주말의 다리", "genre":"bigbeat", "bpm":132, "key":"C",
    "tracks":[{"id":"k","engine":"studio","preset":"tape_keys","volume":-10}],
    "patterns":{"a":{"bars":1,"tracks":{"k":[[0,[48,55,60],6,.82],[9,67,3,.65]]}}},
    "arrangement":[{"name":"시작","pattern":"a","bars":4},{"name":"응답","pattern":"a","bars":4}],
}


def check_widths(p):
    for width, height in [(320,716), (360,820), (390,844), (412,915), (650,750), (768,1024),
                          (860,880), (861,742), (920,830), (1024,768), (1280,720), (1440,900),
                          (1536,864), (1920,1080)]:
        p.set_viewport_size({"width":width,"height":height})
        for pane in ['write', 'listen']:
            if width <= 860:
                p.click('#write' if pane == 'write' else '#jumpListen')
            failures = p.evaluate("""() => {
                const results=[];
                for(const e of document.querySelectorAll('#home, .topbar, .writer, .settingsLine, .workspace, #listen, .import, .now, #examples, .work, .dock')){
                    if(!e.offsetWidth)continue;
                    if(e.scrollWidth>e.clientWidth+1)results.push([e.id||e.className, e.scrollWidth-e.clientWidth]);
                    if(e.getBoundingClientRect().right>innerWidth+1)results.push([e.id||e.className,'right']);
                }
                for(const id of ['btnCopyPrompt','btnPaste','findSong','homePlay','homeExport']){
                    const e=document.getElementById(id);
                    if(e.offsetWidth&&e.getBoundingClientRect().right>innerWidth+1)results.push(id);
                }
                for(const row of document.querySelectorAll('.topbar, .dock, .settingsLine, .import, .libraryTabs')){
                    const rect=Array.from(row.children).filter(e=>e.offsetWidth).map(e=>e.getBoundingClientRect());
                    rect.forEach((a,i)=>rect.slice(0,i).forEach(b=>{
                        if(Math.min(a.right,b.right)>Math.max(a.left,b.left)+1 &&
                           Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top)+1)results.push([row.className,'overlap',i]);
                    }));
                }
                return results;
            }""")
            assert not failures, (width,height,pane,failures)
    p.set_viewport_size({"width":1440,"height":900})


def check(p, url):
    errors=[]
    p.on("pageerror", lambda err:errors.append(str(err)))
    p.on("response", lambda r: errors.append(str((r.status,r.url))) if r.status >= 400 else None)
    p.add_init_script(CLIPBOARD)
    p.goto(url+"?song=paper-moon",wait_until="domcontentloaded")
    el=p.locator
    expect(el("#songWave")).to_have_attribute("data-source","audio",timeout=95000)
    assert p.evaluate("window.crossOriginIsolated && mock.reads===0")
    assert p.evaluate("Array.from(document.querySelectorAll('[id]'),e=>e.id).length===new Set(Array.from(document.querySelectorAll('[id]'),e=>e.id)).size")
    assert not el('[d="undefined"]').count()
    p.evaluate("document.fonts.ready")
    check_widths(p)
    print("Desktop and mobile widths checked", flush=True)
    p.click("#browseIdeas")
    expect(el("#ideas button")).to_have_count(30)
    p.click('[data-key="bigbeat"]')
    assert "빅비트" in p.input_value("#promptDesc")
    p.click("#customLength")
    p.fill("#lengthValue","75")
    p.press("#lengthValue","Enter")
    expect(el("#customLength")).to_have_text("75초")
    p.click("#previewPrompt")
    sent=p.input_value("#promptPreview")
    assert "75초" in sent and "fuzz" in sent and "harmony" in sent
    p.click("#copyPreview")
    assert p.evaluate("mock.text")==sent
    p.press("#promptDesc","Control+Enter")
    assert p.evaluate("mock.text")==sent
    p.evaluate("mock.denied=true")
    p.click("#btnCopyPrompt")
    expect(el("#heading")).to_have_text("직접 복사")
    assert p.evaluate("promptPreview.selectionEnd-promptPreview.selectionStart") == len(sent)
    p.click("#close")
    p.click("#btnPaste")
    expect(el("#jsonInput")).to_be_focused()
    p.evaluate("mock.denied=false")
    p.evaluate("mock.text='testing {'")
    p.click("#btnPaste")
    expect(el("#diagStrip")).to_have_class("error")
    expect(el("#nowTitle")).to_have_text("달을 접어")
    p.click("#btnCopyFeedback")
    assert "testing {" in p.evaluate("mock.text")
    print("Prompt preview, copy and denied/invalid clipboard paths checked", flush=True)

    def paste(obj):
        p.evaluate("data=>mock.text='Here is the result.\\n~~~\\n'+data+'\\n~~~'",json.dumps(obj,ensure_ascii=False))
        p.click("#btnPaste")

    def snapshot():
        p.click("#scoreCopy")
        return json.loads(p.evaluate("mock.text"))

    def request(scope,version):
        p.select_option("#scope",scope)
        p.fill("#revisionInput","응답 선율을 한 옥타브 높여 줘." if scope!="mix" else "건반을 2 dB 올려 줘.")
        p.click("#btnCopyRevision")
        prompt=p.evaluate("mock.text")
        return next(json.loads(s) for s in prompt.splitlines() if s.startswith('{"version":"acid310.'+version+'"'))

    paste(PIECE)
    expect(el("#nowTitle")).to_have_text(PIECE["title"])
    expect(el("#backdrop")).to_have_attribute("data-art","bigbeat")
    expect(el("[data-work]")).to_have_count(1)
    p.wait_for_function("Number(homeSeek.value)>1",timeout=40000)
    p.click("#homePlay")
    first=snapshot()
    p.click("#review")
    p.click("[data-hint='0']")
    expect(el("#revisionInput")).to_be_focused()
    assert "마디" in p.input_value("#revisionInput")
    change=request("2","edit")
    p.click("#playScope")
    p.wait_for_function("Number(homeSeek.value)>50",timeout=20000)
    p.click("#playScope")
    expect(el("#homePlay")).to_have_attribute("aria-pressed","false")
    change["tracks"]={"k":[[0,[60,67,72],6,.82],[9,79,3,.65]]}
    paste(change)
    expect(el("[data-work]")).to_have_count(2)
    p.wait_for_function("Number(homeSeek.value)>50",timeout=20000)
    p.click("#homePlay")
    edited=snapshot()
    assert first["patterns"]["a"]==edited["patterns"]["a"]
    assert edited["arrangement"][1]["pattern"]!="a"
    assert edited["patterns"][edited["arrangement"][1]["pattern"]]["tracks"]["k"][1][1]==79
    paste(change)
    expect(el("#diagList")).to_contain_text("다릅니다")
    assert snapshot()==edited
    p.click("#homeUndo")
    assert snapshot()==first
    p.click("#homeRedo")
    assert snapshot()==edited
    mix=request("mix","mix")
    assert "patterns" not in p.evaluate("mock.text")
    mix["tracks"]={"k":{"volume":-8}}
    paste(mix)
    expect(el("[data-work]")).to_have_count(3)
    changed=snapshot()
    assert changed["patterns"]==edited["patterns"] and changed["tracks"][0]["volume"]==-8
    print("Score paste, scoped edit, stale guard, undo/redo and mixer-only reply checked",flush=True)
    expect(el("#songWave")).to_have_attribute("data-source","audio",timeout=30000)
    p.click("#homePlay")
    p.click("#homeProject")
    p.click("#projectSettings")
    expect(el("#heading")).to_have_text("곡 설정")
    p.click("#close")
    p.click("#rename")
    p.fill("#newName","사라진 다리")
    p.press("#newName","Enter")
    p.click("#backdrop")
    expect(el(".coverGrid [data-cover]")).to_have_count(30)
    assert p.evaluate("new Set([...document.querySelectorAll('.coverGrid .art')].map(e=>e.style.backgroundImage+e.style.backgroundPosition)).size")==30
    p.click('[data-cover="folk"]')
    expect(el("#backdrop")).to_have_attribute("data-art","folk")
    p.click("#homeSave")
    expect(el("[data-work]")).to_have_count(4)
    assert "?song=" not in p.url
    p.reload(wait_until="domcontentloaded")
    expect(el("#nowTitle")).to_have_text("사라진 다리")
    expect(el("#recentTab")).to_have_attribute("aria-selected","true")
    p.set_viewport_size({"width":320,"height":736})
    p.click("#jumpListen")
    p.click("#demoTab")
    p.click("#write")
    p.click("#jumpListen")
    expect(el("#recentTab")).to_have_attribute("aria-selected","true")
    assert p.evaluate("document.querySelector('.topbar').scrollWidth<=320")
    p.set_viewport_size({"width":1440,"height":900})
    expect(el("#backdrop")).to_have_attribute("data-art","folk")
    expect(el("#customLength")).to_have_text("75초")
    p.fill("#findSong","주말")
    expect(el("[data-work]")).to_have_count(3)
    p.click(".work:last-child .editRow")
    expect(el("#nowTitle")).to_have_text(PIECE["title"])
    expect(el("#revisionInput")).to_be_focused()
    assert snapshot()==first
    expect(el("#songWave")).to_have_attribute("data-source","audio",timeout=30000)
    p.goto(url,wait_until="domcontentloaded")
    expect(el("#nowTitle")).to_have_text(PIECE["title"])
    assert snapshot()==first
    assert not errors,errors
    print("30 covers, four versions, archive search, reload and continued editing checked",flush=True)


if __name__=="__main__":
    with sync_playwright() as pw:
        exe=os.getenv("ACID310_CHROMIUM_EXE") or shutil.which("chromium") or shutil.which("google-chrome")
        browser=pw.chromium.launch(executable_path=exe,headless=True,args=["--mute-audio"])
        ctx=browser.new_context(viewport={"width":1440,"height":900})
        try:
            check(ctx.new_page(),(sys.argv[1] if len(sys.argv)>1 else "http://127.0.0.1:3100").rstrip("/")+"/")
        finally:
            ctx.close()
            browser.close()
