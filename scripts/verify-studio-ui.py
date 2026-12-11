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
    page.goto(url)
    expect(page.locator("#renderStatus")).to_contain_text("준비 완료", timeout=120000)
    page.click("#btnPlay")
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
    expect(page.locator("[data-restore]")).to_have_count(1)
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
    assert not problems, problems


if __name__ == "__main__":
    with subprocess.Popen(["node", "--input-type=module", "-e", START], cwd=ROOT,
                          stdout=subprocess.PIPE, text=True) as server:
        try:
            origin = server.stdout.readline().strip()
            assert origin.startswith("http://127.0.0.1:"), origin
            with sync_playwright() as playwright, TemporaryDirectory() as folder:
                exe = os.getenv("ACID310_CHROMIUM_EXE") or shutil.which("chromium") or shutil.which("google-chrome")
                browser = playwright.chromium.launch(executable_path=exe)
                try:
                    check(browser.new_page(), origin, Path(folder))
                finally:
                    browser.close()
        finally:
            server.terminate()
    print("ACID310 studio controls, files and responsive layout passed.")
