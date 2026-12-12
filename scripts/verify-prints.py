"""Check the actual media selected by deep links, including duplicate scores across releases."""
import json,sys,os
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright,expect

url=(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:3100').rstrip('/')+'/'
archive=json.loads(Path('public/blind/releases/index.json').read_bytes())
sources=[('v4/listen/',None),('v4/trials/',None)]+[('blind/releases/'+v+'/',rows) for v,rows in archive.items()]
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('ACID310_CHROMIUM_EXE'),headless=True,args=['--mute-audio'])
    ctx=browser.new_context(viewport={'width':1440,'height':900})
    try:
        page=ctx.new_page()
        files=[]
        faults=[]
        page.on('pageerror',lambda e:faults.append(str(e)))
        def response(r):
            path=urlparse(r.url).path
            if path.endswith('.mp3'):files.append(path)
            if r.status>=400:faults.append((path,r.status))
        page.on('response',response)
        count=0
        for prefix,items in sources:
            rows=items or json.loads(Path('public',prefix,'index.json').read_bytes())
            for entry in rows.values():
                code=entry['id']
                query=('trial=' if prefix=='v4/trials/' else 'song=')+code
                if items:query+='&release='+prefix.split('/')[-2]
                files.clear()
                page.goto(url+'?'+query,wait_until='domcontentloaded',timeout=90000)
                page.wait_for_function('!!window.__acid309Meta',timeout=85000)
                assert page.evaluate('crossOriginIsolated')
                assert files==['/'+prefix+code+'.mp3'],(query,files)
                expect(page.locator('#songWave')).to_have_attribute('data-source','audio')
                if entry['singers']:expect(page.locator('#voiceName')).to_contain_text('CHiAKi')
                page.locator('#homePlay').click()
                page.wait_for_function('parseFloat(document.getElementById("homeSeek").value)>0.1',timeout=12000)
                page.locator('#homePlay').click()
                count+=1
            print(prefix,len(rows),'OK',flush=True)
        print(count,'playable deep links',flush=True)
        assert not faults,faults
    finally:
        print('Faults',faults,flush=True)
        ctx.close()
        browser.close()
