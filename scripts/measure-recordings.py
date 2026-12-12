"""Compare the captured and GeneralUser articulations of a reference and a second phrase."""
import json
import sys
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
            if name not in names or (len(sys.argv)>1 and name not in sys.argv[1:]):
                continue
            readings = {}
            versions = [('reference', False), ('alternate', True)]
            if not catalog['SF2_PRESETS'].get(name, {}).get('drum'):
                versions.append(('short', True))
            for score, check in versions:
                for sampled in [False, True]:
                    job = base['song'](catalog, track, root, 'balanced', check)
                    if score == 'short':
                        # Staccato 16ths / octaves exercise duration switching.
                        job[0]['patterns']['a']['tracks']['probe'] = [
                            dict(step=i * 2, notes=[root + [0, 12, 7, 5][i % 4]],
                                 vel=[.87, .62, .78, .5][i % 4], len=.9 if i % 3 else 1.25)
                            for i in range(16)]
                    job[0]['master']['recordings'] = sampled
                    readings[score + ('_recorded' if sampled else '_gs')] = page.evaluate(base['PROBE'], job)
            print(json.dumps({'preset': name, **readings}), flush=True)
        browser.close()
finally:
    server.shutdown()
    server.server_close()
