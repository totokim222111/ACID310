"""Compare the captured and GeneralUser articulations of a reference and a second phrase."""
import json
from pathlib import Path
import runpy
import subprocess

from playwright.sync_api import sync_playwright

base = runpy.run_path(str(Path(__file__).with_name('calibrate-bank.py')))
renderer = base['RENDERER']
spec = "import {recordedPresets} from './src/v4/recordings.js'; console.log(JSON.stringify(recordedPresets))"
names = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', spec], cwd=base['ROOT']))
catalog = base['load_catalog']()
server, origin = renderer['start_local_static_server'](base['PUBLIC'])
try:
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=renderer['find_chromium_executable']())
        page = browser.new_page()
        page.goto(origin + 'v4/test-harness.html')
        for name, track, root in base['fixtures'](catalog):
            if name not in names:
                continue
            readings = {}
            for score, check in [('reference', False), ('alternate', True)]:
                for sampled in [False, True]:
                    job = base['song'](catalog, track, root, 'balanced', check)
                    job[0]['master']['recordings'] = sampled
                    readings[score + ('_recorded' if sampled else '_gs')] = page.evaluate(base['PROBE'], job)
            print(json.dumps({'preset': name, **readings}), flush=True)
        browser.close()
finally:
    server.shutdown()
    server.server_close()
