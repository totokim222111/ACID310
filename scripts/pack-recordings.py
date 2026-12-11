"""Rebuild the instrument Opus banks from verified local recordings.

python scripts/pack-recordings.py SOURCE_DIRECTORY OUTPUT_DIRECTORY
See docs/recordings.md for the TSV, upstream credits and dependencies.
"""
import argparse
import csv
import hashlib
import json
import math
from pathlib import Path
import subprocess

import numpy as np
from scipy import signal
import soundfile as sf

RATE = 48000
SOURCES = Path(__file__).resolve().parents[1] / 'docs' / 'recordings.tsv'
GROUPS = {
    'grand-soft': ['piano4'], 'grand-med': ['piano10'], 'grand-hard': ['piano15'],
    'strings': ['violin', 'viola', 'cello'], 'air': ['flute', 'oboe', 'horn'],
    'rhythm': ['kit', 'upright'], 'bells': ['vibes', 'bell', 'harp'],
    'brass': ['tpt', 'tptr', 'tbn', 'tbnr'], 'tenor': ['sax', 'saxr'],
}


def excerpt(file, kind, key):
    length = 1.75
    if kind == 'piano':
        length = 5.2
    elif kind in ('cello', 'violin', 'viola', 'horn'):
        length = 4.25
    elif kind == 'upright':
        length = 2.7
    elif kind in ('oboe', 'sax', 'harp', 'flute', 'bell', 'vibes', 'tbn', 'tpt'):
        length = 3.15
    x, rate = sf.read(file, always_2d=True, dtype='float32', frames=int((length + 1) * RATE))
    if x.shape[1] == 1:
        x = np.repeat(x, 2, axis=1)
    if rate != RATE:
        divisor = math.gcd(RATE, rate)
        x = signal.resample_poly(x, RATE // divisor, rate // divisor, axis=0)

    cutoff = 28 if kind in ('upright', 'piano', 'cello') else 68
    if kind == 'kit' and key == 36:
        cutoff = 32
    if kind == 'kit' and key >= 42:
        cutoff = 320 if key != 48 else 75
    x = signal.sosfilt(signal.butter(2, cutoff, fs=RATE, btype='highpass', output='sos'), x, axis=0)

    # Keep more of the breath and bow noise before the attack of a sustained note.
    peaks = np.max(abs(x), axis=1)
    lead = 400 if kind in ('kit', 'piano', 'harp', 'upright', 'bell', 'vibes') else 1320
    start = max(0, np.argmax(peaks > .025 * peaks.max()) - lead)
    x = x[start:start + int(length * RATE)]
    fade = min(len(x) // 8, round(RATE * (.035 if kind == 'kit' else .16)))
    x[-fade:] *= np.linspace(1, 0, fade)[:, None]
    x[:64] *= np.linspace(0, 1, 64)[:, None]
    blocks = np.pad(x, ((0, (-len(x)) % 2400), (0, 0))).reshape(-1, 4800)
    rms = np.sqrt(np.mean(blocks**2, axis=1))
    x *= min(.84 / np.max(abs(x)), .187 / max(.0001, np.max(rms)))
    return x


def encode(bank, blocks):
    data = np.concatenate(blocks).astype('<f4')
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'f32le', '-ac', '2', '-ar', str(RATE),
                    '-i', '-', '-c:a', 'libopus', '-b:a', '128k', '-vbr', 'on', '-application',
                    'audio', '-frame_duration', '20', '-compression_level', '10', str(bank)],
                   input=data.tobytes(), check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('out', type=Path)
    args = parser.parse_args()
    with SOURCES.open(encoding='utf-8') as rows:
        files = {args.source / r['clip']: r['git_blob_sha1'] for r in csv.DictReader(rows, delimiter='\t')}
    for file, expected in files.items():
        data = file.read_bytes()
        if hashlib.sha1(b'blob %d\0' % len(data) + data).hexdigest() != expected:
            raise ValueError(f'Original recording does not match: {file}')
    args.out.mkdir(exist_ok=True, parents=True)
    index = {}
    silence = np.zeros((2400, 2))
    for group, kinds in GROUPS.items():
        blocks, offset, part = [], 0, 1
        for file in sorted(files):
            kind, key, velocity, alternate = file.stem.split('-')
            if (kind + velocity if kind == 'piano' else kind) not in kinds:
                continue
            root = int(key) - (12 if kind == 'harp' else 0)
            x = excerpt(file, kind, root)
            if offset + len(x) > RATE * 90 and blocks:
                encode(args.out / f'{group}{part}.ogg', blocks)
                blocks, offset, part = [], 0, part + 1
            blocks.extend([silence, x, silence])
            index.setdefault(kind, []).append([root, int(velocity), int(alternate),
                                              f'{group}{part}', offset + 2400, len(x)])
            offset += len(x) + 4800
        if blocks:
            encode(args.out / f'{group}{part}.ogg', blocks)
    if sum(map(len, index.values())) != len(files):
        raise ValueError('Unmapped instrument in the source table')
    (args.out / 'index.json').write_text(json.dumps(index, separators=(',', ':')) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
