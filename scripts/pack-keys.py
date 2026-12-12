"""Build the ACID310 keyboard, acoustic guitar and percussion banks from pinned sources."""
import argparse
from collections import defaultdict
import csv
import hashlib
import io
import json
import math
from pathlib import Path
import subprocess
from urllib.parse import quote
from urllib.request import urlopen

import numpy as np
from scipy import signal
import soundfile as sf

RATE = 48000
TABLE = Path(__file__).resolve().parents[1] / 'docs/keys-sources.tsv'
GUITARS = {'nylon', 'steel'}
PIANOS = {'soft', 'concert'}


def read(folder, row, fetch):
    digest, repo, path = row[-3:]
    cached = folder / digest
    if fetch and not cached.exists():
        with urlopen('https://raw.githubusercontent.com/' + repo + '/' + quote(path), timeout=75) as response:
            data = response.read()
    else:
        data = cached.read_bytes()
    if hashlib.sha1(b'blob %d\0' % len(data) + data).hexdigest() != digest:
        raise ValueError('Mismatched source ' + path)
    if not cached.exists():
        cached.write_bytes(data)
    x, sr = sf.read(io.BytesIO(data), frames=12*RATE, always_2d=True)
    if sr != RATE:
        divisor = math.gcd(sr, RATE)
        x = signal.resample_poly(x, RATE//divisor, sr//divisor, axis=0)
    return x


def align_mics(x):
    # Several C5 recordings lose most of the fundamental in a mono fold.
    # Align a single mic by at most 2 ms, only on anti-correlated attacks.
    a, b = x[:RATE].T
    norm = np.sqrt(np.sum(a*a)*np.sum(b*b))
    if np.sum(a*b) >= .08*norm:
        return 0
    cross = signal.correlate(a, b, method='fft')[len(a)-97:len(a)+96] / norm
    lag = int(np.argmax(cross - .0018*np.abs(np.arange(-96, 97))))-96
    if lag:
        ch = int(lag > 0)
        x[abs(lag):, ch] = x[:-abs(lag), ch].copy()
        x[:abs(lag), ch] = 0
    return lag


def tune(x, patch, root):
    # Measure the steady portion. Keep the intonation of the attack and a
    # little stretch at both ends of the keyboard, never quantize the waveform.
    if patch == 'timp':
        # First two strong timpani modes, approximately in a 2:3 ratio.
        pitch = {42: 91.1, 47: 120.9, 49: 141.4, 52: 168.0, 55: 190.3}[root]
        return round(100*(root-69)-1200*math.log2(pitch/440), 2)
    if patch not in GUITARS | PIANOS | {'tines'}:
        return 0
    if root < 34:
        return {21: 11, 24: 12}.get(root, 9)
    a = x[2800:42000]
    n = 131072
    p = np.sum(abs(np.fft.rfft(a*np.hanning(len(a))[:, None], n=n, axis=0))**2, axis=1)
    f = 440*2**((root-69)/12)*n/RATE
    lo, hi = round(.963*f), round(1.069*f)
    i = lo+np.argmax(p[lo:hi])
    if i in [lo, hi-1] or p[i] < p.max()*.001:
        return 0
    y, z, w = np.log(p[i-1:i+2]+1e-20)
    cents = 1200*math.log2((i+.5*(y-w)/(y-2*z+w))/f)
    stretch = max(0, root-78)*.47 - max(0, 46-root)*.42 if patch in PIANOS else 0
    if abs(cents)>52 and root<103:
        return 0
    return round(.91*(stretch-cents), 2)


def prepare(x, patch, root):
    cutoff = 47 if patch in GUITARS else 18 if root<37 else 32
    x = signal.sosfilt(signal.butter(2, cutoff, 'highpass', fs=RATE, output='sos'), x, axis=0)
    if patch in ('timp', 'hands') and x.shape[1] == 1:
        x = np.repeat(x, 2, axis=1)
    shift = align_mics(x) if patch == 'concert' else 0
    cents = tune(x, patch, root)
    # Resolve the felt, pick or hammer onset at 1 ms granularity.
    energy = np.sqrt(np.mean(x[:len(x)//48*48].reshape(-1, 48, x.shape[1])**2, axis=(1, 2)))
    peak = max(energy[:450])
    attack = np.flatnonzero(energy > .05*peak)[0]
    body = np.flatnonzero(energy > .31*peak)[0]
    start = int(max(0, attack-11)*48)
    lead = int(min(attack+12, body)*48-start)
    seconds = {'concert': max(5.8, min(10.6, 9.4-(root-45)*.069)), 'soft': 6.6,
               'tines': 8.7, 'stringsym': 2.55, 'keyup': .49, 'hands': 1.26, 'timp': 3.6}.get(patch, 4.45)
    x = x[start:start+round(seconds*RATE)]
    x[:45] *= np.linspace(0, 1, 45)[:, None]
    fade = min(len(x)//5, round(.49*RATE))
    x[-fade:] *= np.cos(np.linspace(0, np.pi/2, fade)[:, None])**2
    # Use the body as reference, while allowing the initial transient to rise
    # above it. Velocity is reconstructed once by the player, never twice.
    rms = np.sqrt(np.mean(x[lead:lead+14400]**2))
    early = np.sqrt(np.mean(x[lead:lead+2304]**2))
    reference = .65*rms+.35*early
    gain = min(.87/np.max(abs(x)), .143/reference)
    if not np.isfinite(gain) or gain <= 0:
        raise ValueError((patch, root))
    return (x*gain).astype('<f4'), lead, cents, shift


def encode(dest, key, parts):
    data = np.concatenate(parts)
    channels = data.shape[1]
    args = ['ffmpeg', '-v', 'error', '-nostdin', '-y', '-f', 'f32le', '-ar', str(RATE),
            '-ac', str(channels), '-i', 'pipe:0', '-map_metadata', '-1', '-c:a', 'libopus',
            '-b:a', '144k' if channels == 2 else '88k', '-vbr', 'on', '-compression_level',
            '10', str(dest/(key+'.ogg'))]
    subprocess.run(args, input=data.tobytes(), check=True)


def build(folder, out, fetch, percussion):
    folder.mkdir(parents=True, exist_ok=True)
    out.mkdir(parents=True, exist_ok=True)
    groups, index = defaultdict(list), defaultdict(list)
    table = TABLE.with_name('hits-sources.tsv') if percussion else TABLE
    with table.open(encoding='utf8') as f:
        for row in list(csv.reader(f, delimiter='\t'))[1:]:
            patch, root, layer, variation = row[:4]
            root, layer = int(root), int(layer)
            # Separate velocity groups so pp chords never fetch fortissimo.
            band = (layer-1)//6 if patch == 'concert' else (layer-1)//2 if patch == 'soft' else 0
            block = (root-21)//12 if patch not in ('keyup', 'stringsym') else 0
            if patch in GUITARS:
                block = (root-40)//8
            key = f'hits-1-{patch}' if percussion else f'keys-1-{patch}-{block}-{band}'
            groups[key].append(row)
    for key, rows in sorted(groups.items()):
        blocks, offset = [], 0
        for row in rows:
            patch, root, layer, variation = row[:4]
            x, lead, cents, shift = prepare(read(folder, row, fetch), patch, int(root))
            gap = np.zeros((1680, x.shape[1]), dtype='<f4')
            blocks.extend([gap, x])
            index[patch].append([int(root), int(layer), int(variation), key, offset+len(gap),
                                 len(x), lead, cents, shift])
            offset += len(x)+len(gap)
        encode(out, key, [*blocks, gap])
        print(key, len(rows), round(offset/RATE, 2), flush=True)
    (out/('hits-1.json' if percussion else 'keys-1.json')).write_bytes((json.dumps(index, separators=(',', ':'))+'\n').encode())


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('destination', type=Path)
    parser.add_argument('--fetch', action='store_true')
    parser.add_argument('--percussion', action='store_true')
    args = parser.parse_args()
    build(args.source, args.destination, args.fetch, args.percussion)
