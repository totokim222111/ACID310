"""Offline UI regression check: python scripts/verify-studio-ui.py (requires Python Playwright)."""
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import os
import shutil
import subprocess

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
START = """
import { startHttpServer } from './src/server/http-server.js';
const server = await startHttpServer({host:'127.0.0.1',port:0});
console.log('http://127.0.0.1:'+server.address().port+'/');
"""


def check(page, url, folder):
    problems = []
    page.on("pageerror", lambda err: problems.append(str(err)))
    page.on("response", lambda res: problems.append(res.url) if res.status >= 400 else None)
    # Keep test text inside this isolated page. No OS clipboard permissions.
    page.add_init_script("""Object.defineProperty(navigator,'clipboard',{value:{
        writeText:async text=>{window.testCopy=text},readText:async()=>window.testCopy
    }})""")
    page.goto(url+'?song=sample-d')
    expect(page.locator("#promptDesc")).to_be_visible()
    expect(page.locator("#arranger")).to_be_hidden()
    expect(page.locator("[data-demo]")).to_have_count(12)
    page.evaluate("document.fonts.ready")
    for width, height in [(320, 800), (390, 844), (564, 900), (600, 800), (768, 960),
                          (861, 840), (900, 900), (1024, 768), (1280, 720),
                          (1366, 768), (1536, 864), (1920, 1080), (1440, 900)]:
        page.set_viewport_size({"width": width, "height": height})
        assert page.evaluate("document.documentElement.scrollWidth") == width, width
        if width >= 861:
            assert page.evaluate("""() => ['#btnPaste','#examples'].every(id =>
                document.querySelector(id).getBoundingClientRect().bottom <=
                document.querySelector('.dock').getBoundingClientRect().top)"""), (width, height)
    page.click("#howTo")
    expect(page.locator("#heading")).to_have_text("AI로 곡 만들기")
    page.click("#close")
    original = page.input_value("#promptDesc")
    page.click("#inspire")
    assert original != page.input_value("#promptDesc")
    page.click("#revertDesc")
    assert page.input_value("#promptDesc") == original
    page.click('[data-kind="music"]')
    expect(page.locator("#lyricBox")).to_be_hidden()
    page.click('[data-kind="song"]')
    page.click("#lyricBox summary")
    page.fill("#lyrics", "여름의 긴 그림자")
    page.select_option("#lengthMode", "bars")
    page.click('[data-length="32"]')
    page.click("#btnCopyPrompt")
    expect(page.locator("#copyToast")).to_be_visible()
    text = page.evaluate("navigator.clipboard.readText()")
    assert "여름의 긴 그림자" in text and "정확히 32마디" in text and "grand_piano" in text
    page.click("#reviseSong")
    expect(page.locator("#revisionInput")).to_be_focused()
    expect(page.locator("#revTab")).to_have_attribute("aria-selected", "true")
    expect(page.locator("#compose")).to_be_hidden()
    page.click("#revisions button:first-child")
    assert not page.input_value("#revisionInput").startswith("\n")
    page.fill("#revisionInput", "후렴을 한 번 더")
    page.click("#btnCopyRevision")
    page.wait_for_function("async()=> (await navigator.clipboard.readText()).includes('후렴을 한 번 더')")
    assert "파란 신호" in page.evaluate("navigator.clipboard.readText()")
    expect(page.locator("#renderStatus")).to_contain_text("준비 완료", timeout=120000)
    expect(page.locator("#voiceName")).to_contain_text("CHiAKi")
    page.press("#revTab", "ArrowLeft")
    expect(page.locator("#newTab")).to_have_attribute("aria-selected", "true")
    expect(page.locator("#lyrics")).to_have_value("여름의 긴 그림자")
    expect(page.locator("#parts button")).to_have_count(5)
    page.click("#parts button:nth-child(4)")
    expect(page.locator("#homePlay")).to_have_attribute("aria-label","일시 정지")
    expect(page.locator("#parts [aria-current]")).to_have_text("파란 신호")
    assert 49 < float(page.input_value("#progressSeek")) < 70
    page.click("#homePlay")
    page.press("#progressSeek", "Home")
    expect(page.locator("#elapsed")).to_have_text("0:00")
    page.press("#listenVolume", "ArrowLeft")
    page.click("#muteOutput")
    expect(page.locator("#listenVolume")).to_have_value("0")
    page.click("#muteOutput")
    expect(page.locator("#listenVolume")).to_have_value("99")
    page.click("#showLyrics")
    cue = page.locator("[data-cue]").filter(has_text="파란").first
    expect(cue).to_be_visible()
    cue.click()
    expect(page.locator("#homeStatus")).to_contain_text("파란")
    expect(page.locator("#timeCur")).not_to_have_text("00:00.0")
    page.click("#soloVocal")
    expect(page.locator("#soloVocal")).to_have_attribute("aria-pressed", "true")
    page.click("#homePlay")
    page.click("#homeLoop")
    expect(page.locator("#homeLoop")).to_have_attribute("aria-pressed", "true")
    page.click("#homeLoop")
    page.fill("#jsonInput", "not a score")
    page.click("#applyJson")
    expect(page.locator("#diagStrip")).to_have_class("error")
    expect(page.locator("#nowTitle")).to_have_text("파란 신호")
    page.click("#currentJson")
    saved = page.input_value("#jsonInput")
    assert json.loads(saved)["title"] == "파란 신호"
    saved = json.dumps({"version":"acid310.v1","title":"다시 만나","bpm":100,
        "tracks":[{"id":"a","engine":"sf2","preset":"grand_piano"},{"id":"b","engine":"sf2","preset":"harp"}],
        "patterns":{"v":{"bars":2,"tracks":{"a":[{"step":0,"note":60,"len":8}],"b":[{"step":4,"note":67,"len":8}]}}},
        "arrangement":[{"pattern":"v","bars":2}]})
    page.fill("#jsonInput", "AI reply\n```json\n" + saved + "\n```")
    page.click("#applyJson")
    expect(page.locator("#diagStrip")).not_to_have_class("error")
    expect(page.locator("#nowTitle")).to_have_text("다시 만나")
    expect(page.locator("#trackName")).to_have_text("다시 만나")
    expect(page.locator("#soloVocal")).to_be_hidden()
    page.click("#detail")
    expect(page.locator("#restoreSound")).to_be_visible()
    page.click("#restoreSound")
    expect(page.locator("#listenVolume")).to_have_value("100")
    expect(page.locator("#arranger")).to_be_visible()
    page.click("#btnPlay")
    expect(page.locator("#renderStatus")).to_contain_text("준비 완료", timeout=30000)
    expect(page.locator("#timeCur")).not_to_have_text("00:00.0")
    page.click("#btnStop")

    page.click('[data-mute="1"]')
    page.click("#undo")
    expect(page.locator('[data-mute="1"]')).to_have_attribute("aria-pressed", "false")
    page.click("#redo")
    expect(page.locator('[data-mute="1"]')).to_have_attribute("aria-pressed", "true")

    page.click("#projects")
    page.click("#blank")
    page.select_option('[data-field="patch"]', "studio/felt_piano")
    page.click("#editor [data-audition]")
    expect(page.locator("#editor [data-audition]")).to_have_text("듣기 정지", timeout=10000)
    page.click("#editor [data-audition]")
    page.click("#addTrack")
    page.click("#voice")
    # Select C4 with the grid scrolled to its pitch, independent of display size.
    page.locator("#piano").evaluate("(el)=>el.scrollTop=(127-64)*17")
    page.locator("#grid").click(position={"x": 20, "y": (127-60)*17+4})
    page.fill('[data-field="lyric"]', "빛")
    page.press('[data-field="lyric"]', "Tab")
    page.click("#save")
    expect(page.locator("#renderStatus")).to_contain_text("저장")
    page.click("#history")
    expect(page.locator("[data-restore]")).to_have_count(2)
    page.click("#close")
    page.click("#export")

    def save(fmt):
        with page.expect_download(timeout=60000) as pending:
            page.click(f'[data-export="{fmt}"]')
        download = pending.value
        output = folder / download.suggested_filename
        download.save_as(output)
        assert output.stat().st_size > 44, fmt
        return output

    song = json.loads(save("json").read_text(encoding="utf-8"))
    assert song["tracks"][0]["preset"] == "felt_piano"
    assert "빛" in save("ustx").read_text(encoding="utf-8")
    assert save("midi").read_bytes()[:4] == b"MThd"
    wav = save("wav")
    assert wav.read_bytes()[:4] == b"RIFF"
    assert save("mp3-320").stat().st_size > 300000
    assert save("wav-vocal").read_bytes()[34] == 32
    page.click("#close")
    page.click("#addTrack")
    page.set_input_files("#audioFile", wav)
    expect(page.locator(".audio-clip")).to_be_visible()
    page.click("#render")
    expect(page.locator("#renderStatus")).to_contain_text("준비 완료", timeout=60000)

    page.click("#export")
    archive = save("zip")
    import zipfile
    with zipfile.ZipFile(archive) as bundle:
        assert bundle.testzip() is None
        assert "song.json" in bundle.namelist()
        assert len([s for s in bundle.namelist() if s.endswith(".wav")]) == 1
    page.click("#close")
    page.click("#projects")
    page.click("#blank")
    page.set_input_files("#jsonFile", archive)
    expect(page.locator("#renderStatus")).to_contain_text("프로젝트 복원")
    expect(page.locator(".audio-clip")).to_be_visible()
    page.click("#render")
    expect(page.locator("#renderStatus")).to_contain_text("준비 완료", timeout=60000)

    for width in [320, 390, 680, 770, 1024, 1300]:
        page.set_viewport_size({"width": width, "height": 820})
        assert page.evaluate("document.documentElement.scrollWidth") == width
    page.set_viewport_size({"width": 390, "height": 820})
    page.click("#showInspector")
    expect(page.locator("#inspector")).to_be_visible()
    page.click("#hideInspector")
    page.click("#projects")
    page.click("#snow")
    expect(page.locator("#songTitle")).to_have_text("첫눈의 역")
    expect(page.locator("#timeCur")).not_to_have_text("00:00.0", timeout=30000)
    page.click("#btnStop")
    page.click("#ai")
    page.click("#jumpListen")
    expect(page.locator("#nowTitle")).to_have_text("첫눈의 역")
    expect(page.locator("#jumpListen")).to_have_attribute("aria-current", "page")
    page.click("#demoTab")
    page.fill("#findSong", "파란")
    expect(page.locator("#examples .work")).to_have_count(1)
    page.click('[data-demo="d"]')
    expect(page.locator("#nowTitle")).to_have_text("파란 신호")
    expect(page.locator("#voiceName")).to_contain_text("CHiAKi", timeout=30000)
    assert not problems, problems


if __name__ == "__main__":
    with subprocess.Popen(["node", "--input-type=module", "-e", START], cwd=ROOT,
                          stdout=subprocess.PIPE, text=True) as server:
        try:
            origin = server.stdout.readline().strip()
            assert origin.startswith("http://127.0.0.1:"), origin
            with sync_playwright() as playwright, TemporaryDirectory() as folder:
                exe = os.getenv("ACID310_CHROMIUM_EXE") or shutil.which("chromium") or shutil.which("google-chrome")
                browser = playwright.chromium.launch(executable_path=exe, headless=True, args=["--mute-audio"])
                try:
                    check(browser.new_page(), origin, Path(folder))
                finally:
                    browser.close()
        finally:
            server.terminate()
    print("ACID310 studio controls, files and responsive layout passed.")
