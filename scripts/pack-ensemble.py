"""Build the CC0 string, woodwind and brass extension. See docs/recordings.md."""
from collections import defaultdict
import argparse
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

ROOT = Path(__file__).resolve().parents[1]
TABLE = ROOT / 'docs/ensemble-sources.tsv'
RATE = 48000
GAP = np.zeros((2400, 2), dtype='<f4')
LENGTH = dict(barir=.58, tptr=.78, tbnr=.79, fluter=.56, saxr=.58, spic=.68, pizz=1.04)
LIMIT = 104 * RATE


def load(folder, row, fetch):
    digest, repo, path = row[-3:]
    f = folder / (digest + '.wav')
    if fetch and not f.exists():
        url = 'https://raw.githubusercontent.com/' + repo + '/' + quote(path)
        with urlopen(url, timeout=60) as response:
            data = response.read()
    else:
        data = f.read_bytes()
    if hashlib.sha1(b'blob %d\0' % len(data) + data).hexdigest() != digest:
        raise ValueError('Mismatched source ' + path)
    if not f.exists():
        f.write_bytes(data)
    x, rate = sf.read(io.BytesIO(data), always_2d=True, frames=6*RATE)
    if rate != RATE:
        scale = math.gcd(rate, RATE)
        x = signal.resample_poly(x, RATE // scale, rate // scale, axis=0)
    return np.broadcast_to(x, (len(x), 2)).copy()


def prepare(x, patch, root):
    # Align the perceptual attack, keeping the breath / bow / finger noise
    # before the beat. A fixed trim lets accents wander on softer recordings.
    cut = min(84, max(30, .43 * 440 * 2 ** ((root-69)/12)))
    x = signal.sosfilt(signal.butter(2, cut, btype='highpass', fs=RATE, output='sos'), x, axis=0)
    rms = np.sqrt(np.mean(x[:len(x)//240*240].reshape(-1,240,2)**2,axis=(1,2)))
    active = rms.max()
    if active < 1e-6:
        raise ValueError('Empty sample')
    onset = np.flatnonzero(rms > active * .045)[0] * 240
    edge = np.flatnonzero(rms > active * .32)[0] * 240
    peak = min(edge, onset + round(.058 * RATE))
    start = max(0, onset - round(.020 * RATE))
    lead = int(max(0, peak - start - .004 * RATE))
    x = x[start:start+round(RATE*LENGTH.get(patch,2.86))]
    ramp = min(round((.096 if patch in LENGTH else .165)*RATE), len(x)//5)
    x[:96] *= np.linspace(0,1,96)[:,None]
    x[-ramp:] *= np.cos(np.linspace(0,np.pi/2,ramp)[:,None])**2
    rms = np.sqrt(np.max(np.mean(x[:len(x)//2400*2400].reshape(-1,2400,2)**2,axis=(1,2))))
    x *= min(.187/rms, .85/abs(x).max())
    return x.astype('<f4'), lead


def build(folder, output, fetch):
    folder.mkdir(exist_ok=True, parents=True)
    output.mkdir(exist_ok=True, parents=True)
    groups = defaultdict(list)
    with TABLE.open(encoding='utf-8') as f:
        for row in list(csv.reader(f,delimiter='\t'))[1:]:
            groups[row[0]].append(row)
    index = defaultdict(list)
    for group, records in groups.items():
        rows = sorted(records, key=lambda r: (r[1], *map(int,r[2:5])))
        pcm = []
        offset, part = 0, 1

        def encode():
            samples = np.concatenate([*pcm,GAP])
            filename = output / (key+'.ogg')
            subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-f','f32le','-ar',str(RATE),
                            '-ac','2','-i','-','-c:a','libopus','-b:a','160k','-vbr','on',
                            '-application','audio','-compression_level','10',str(filename)],
                           input=samples.tobytes(),check=True)
            print(key, round(len(samples)/RATE,2), 's', filename.stat().st_size, 'bytes',flush=True)

        key = f'ensemble-1-{group}-{part}'
        for row in rows:
            _, kind, root, layer, rr, cents = row[:6]
            x, lead = prepare(load(folder,row,fetch),kind,int(root))
            if offset + len(x) + 2*len(GAP) > LIMIT:
                encode()
                pcm.clear()
                offset, part = 0, part+1
                key = f'ensemble-1-{group}-{part}'
            pcm.append(GAP)
            offset += len(GAP)
            index[kind].append([int(root),int(layer),int(rr),key,offset,len(x),lead,float(cents)])
            pcm.append(x)
            offset += len(x)
        encode()
    (output/'ensemble-1.json').write_text(json.dumps(index,separators=(',',':'))+'\n',encoding='utf8',newline='\n')


if __name__ == '__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source',type=Path)
    parser.add_argument('dest',type=Path)
    parser.add_argument('--fetch',action='store_true',help='Download missing, pinned CC0 files from the manifest')
    args=parser.parse_args()
    build(args.source,args.dest,args.fetch)
