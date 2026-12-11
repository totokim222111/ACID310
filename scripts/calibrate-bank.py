#!/usr/bin/env python3
"""Offline reference sweep using the same openDAW/WASM and SF2 engines as ACID310."""

import argparse
import hashlib
import json
from pathlib import Path
import runpy
import statistics
import subprocess
import sys

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'public'
BANK = PUBLIC / 'v4/vendor/soundfonts/GeneralUser-GS.sf2'
OUTPUT = ROOT / 'src/v4/calibration-data.js'
RENDERER = runpy.run_path(str(ROOT / 'scripts/render-v4-headless.py'))


def load_catalog():
    js = """import * as c from './src/v4/v4-catalog.js'; console.log(JSON.stringify(c))"""
    return json.loads(subprocess.check_output(['node', '--input-type=module', '-e', js], cwd=ROOT))


def default_values(params):
    return {name: field['default'] for name, field in params.items()}


def fixtures(catalog):
    for name, patch in catalog['SF2_PRESETS'].items():
        lo, hi = patch['range']
        root = min(max(lo, 36 if hi <= 60 else 60), hi - 12)
        yield name, dict(engine='sf2', preset=name), root
    for instrument, spec in catalog['OPENDAW_INSTRUMENTS'].items():
        params = default_values(spec['params'])
        selector = next((k for k in ('kitStyle', 'role', 'preset', 'waveform') if k in params), None)
        for variant in spec['params'][selector]['values'] if selector else [None]:
            key = instrument
            if selector:
                key += '.' + variant
                params[selector] = variant
            root = 36 if instrument == 'acid303' or variant in ('bass', 'synthBass') else 60
            yield key, dict(engine='opendaw', instrument=instrument, params=params.copy()), root


def song(c, track, root, mode, validation=False):
    patch = c['SF2_PRESETS'].get(track.get('preset'), {})
    if mode == 'legacy' and patch:
        # The older bundle predates many aliases. Use its explicit bank address.
        track = dict(engine='sf2', preset='custom', bank=patch['bank'],
                     program=patch['program'], isDrum=bool(patch.get('drum')))
    drum = patch.get('drum') or track.get('instrument') == 'drumkit'
    pads = [p['note'] for p in c['DRUMS'].values()] if drum else None
    if drum:
        # One two-second window per pad. The second hit has 1.5 s to decay.
        hits = [(0, .65), (2, 1.), (5, .78)] if validation else [(0, .82), (4, .94)]
        notes = [dict(step=16 * i + offset, notes=[pitch], vel=vel, len=.8)
                 for i, pitch in enumerate(pads) for offset, vel in hits]
        bars = len(pads)
    elif validation:
        # Distinct pitches, register, phrasing, note lengths and velocities.
        phrase = [(0, 2, 2, .62), (3, 5, 5, .92), (8, 9, 2, .72), (12, 14, 3, 1.),
                  (16, 10, 4, .79), (21, 5, 2, .70), (24, 2, 6, .86)]
        notes = [dict(step=step, notes=[root + n], len=length, vel=vel) for step, n, length, vel in phrase]
        bars = 2
    else:
        notes = [dict(step=i * 4, notes=[root + semitones], len=3.6, vel=vel)
                 for i, (semitones, vel) in enumerate([(0, .76), (4, .84), (7, .90), (12, .80)])]
        notes.append(dict(step=16, notes=[root + 7], len=12, vel=.82))
        bars = 2
    channel = dict(default_values(c['TRACK_PARAMS']), id='probe', label='Probe', volume=-8, pan=0)
    channel.update(track)
    master = dict(default_values(c['MASTER_PARAMS']), balance=mode == 'balanced', recordings=False)
    return [dict(title='Reference', bpm=120, swing=.5, tracks=[channel], master=master,
                 reverb=default_values(c['REVERB_PARAMS']), delay=default_values(c['DELAY_PARAMS']),
                 arrangement=[dict(pattern='a', name='A', bars=bars, automation=[])],
                 patterns=dict(a=dict(bars=bars, tracks=dict(probe=notes)))), pads, mode]


PROBE = """async ([song, pads, mode]) => {
  const legacy = mode === 'legacy';
  const engine = legacy ? await import('/v4/vendor/v4-engine.bundle.js')
                        : await import('/v4-core/studio-engine.js');
  if (!legacy) {
    const schema = await import('/v4-core/v4-schema.js');
    const result = schema.validateAndNormalizeV4Song(song);
    if (!result.valid) throw Error(result.errors.join(' / '));
    song = result.song;
  }
  const rate = 48000;
  const { opendawStem, sf2Stem } = await engine.renderV4Song(song, { sampleRate: rate, stemsOnly: true });
  const stereo = opendawStem ?? sf2Stem;
  const {measureStereoMetrics} = await import('/v4-core/v4-wav.js');
  const measures = (audio) => {
    const m = measureStereoMetrics(...audio, rate);
    if (m.nonFinite || !Number.isFinite(m.peakDbfs)) throw Error('Silent or invalid signal');
    if (!legacy && !Number.isFinite(m.lufs)) throw Error('Signal below loudness gate');
    return [m.lufs, m.peakDbfs].map(v => Number.isFinite(v) ? Math.round(v * 100) / 100 : null);
  };
  if (!pads) return measures(stereo);
  return Object.fromEntries(pads.map((pitch, i) => [pitch,
    measures(stereo.map(data => data.subarray(i * rate * 2, (i + 1) * rate * 2)))
  ]));
}"""


def measure(catalog, mode, validation=False, faders=False):
    data = {}
    server, origin = RENDERER['start_local_static_server'](PUBLIC)
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=RENDERER['find_chromium_executable']())
            page = browser.new_page()
            page.goto(origin + 'v4/test-harness.html')
            for i, (name, track, root) in enumerate(fixtures(catalog)):
                try:
                    probe = song(catalog, track, root, mode, validation)
                    if faders:
                        if name not in ('grand_piano', 'supersaw.pad', 'fm.epiano', 'phase.pluck'):
                            continue
                        data[name] = {}
                        for level in (-14, -8, -2):
                            probe[0]['tracks'][0]['volume'] = level
                            data[name][level] = page.evaluate(PROBE, probe)
                    else:
                        data[name] = page.evaluate(PROBE, probe)
                except Exception:
                    print(f'Failed at {mode} {name}', file=sys.stderr)
                    raise
                if i % 20 == 0:
                    print(f'{mode} {i + 1} {name}', file=sys.stderr)
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
    return data


def write_data(path, data):
    rows = [f'  {json.dumps(k)}: {json.dumps(v, separators=(",", ":"))},' for k, v in data.items()]
    sha = hashlib.sha256(BANK.read_bytes()).hexdigest()
    path.write_text('// Generated by scripts/calibrate-bank.py. [integrated LUFS, sample peak dBFS] at -8 dB.\n'
                    f'export const bankSha256 = "{sha}";\n'
                    'export const reference = {\n' + '\n'.join(rows) + '\n};\n', encoding='utf-8')


def summary(data, catalog):
    def stats(rows):
        values = sorted(lufs for lufs, peak in rows if lufs is not None)
        deciles = statistics.quantiles(values, n=10, method='inclusive')
        return dict(n=len(rows), belowGate=len(rows) - len(values),
                    medianLUFS=round(statistics.median(values), 2),
                    p90minusP10=round(deciles[-1] - deciles[0], 2),
                    maxPeakDbfs=max(peak for lufs, peak in rows))
    voices = {k: v for k, v in data.items() if isinstance(v, list)}
    kits = [v for v in data.values() if isinstance(v, dict)]
    sf = catalog['SF2_PRESETS']
    result = dict(melodicAndEffects=stats(list(voices.values())),
                  soundfont=stats([v for k, v in voices.items() if k in sf]),
                  openDAW=stats([v for k, v in voices.items() if k not in sf]))
    for label, low, high in [('programs0to111', 0, 111), ('percussionFx', 112, 119), ('ambienceFx', 120, 127)]:
        result[label] = stats([v for k, v in voices.items() if k in sf and low <= sf[k]['program'] <= high])
    result['padsByPitch'] = {pitch: stats([kit[pitch] for kit in kits]) for pitch in kits[0]}
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--faders', action='store_true', help='Check four dry tracks at -14, -8 and -2 dB')
    mode.add_argument('--validation', action='store_true', help='Test a different phrase and different drum dynamics')
    mode.add_argument('--capture', action='store_true', help='Rebuild the untrimmed ACID310 reference table')
    parser.add_argument('--report', type=Path, help='Write full before/after measurements to JSON')
    args = parser.parse_args()
    catalog = load_catalog()
    if args.capture and args.report:
        parser.error('--capture writes only the raw reference table. Run --report separately.')
    if args.faders:
        records = {m: measure(catalog, m, faders=True) for m in ('legacy', 'balanced')}
        report = json.dumps(records, indent=2)
        print(report)
        if args.report:
            args.report.write_text(report + '\n', encoding='utf-8')
        for key, levels in records['balanced'].items():
            for level in (-14, -8):
                if abs(levels[level + 6][0] - levels[level][0] - 6) > .1:
                    raise SystemExit(f'Fader response exceeded tolerance for {key}')
    elif args.capture:
        write_data(OUTPUT, measure(catalog, 'raw'))
    else:
        records = {mode: measure(catalog, mode, args.validation) for mode in ('legacy', 'balanced')}
        stats = {mode: summary(rows, catalog) for mode, rows in records.items()}
        print(json.dumps(stats, indent=2))
        if args.report:
            args.report.write_text(json.dumps(dict(validation=args.validation, summary=stats, measurements=records),
                                              ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
        for group in ('soundfont', 'openDAW'):
            if stats['balanced'][group]['p90minusP10'] >= stats['legacy'][group]['p90minusP10']:
                raise SystemExit(f'Level spread has not improved: {group}')
