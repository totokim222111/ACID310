"""Build the session sample extension from the four CC0 release folders.
See docs/recordings.md for release tags, folder names and upstream credits.
"""
from collections import defaultdict
from pathlib import Path
import argparse
import csv
import hashlib
import io
import json
import math
import subprocess

import numpy as np
from scipy import signal
import soundfile as sf

ROOT = Path(__file__).resolve().parents[1]
RATE = 48000
GAP = np.zeros((2400, 2), dtype=np.float32)
LENGTH = {'blue': 2.45, 'pluck': .76, 'ghost': .32, 'green': 2.4, 'snap': .65}
DRUM_LENGTH = {35: .75, 36: .85, 37: .65, 38: 1.15, 40: 1.32, 42: .4, 44: .45,
               46: 1.38, 49: 2.95, 51: 2.15, 52: 2.38, 53: 1.6, 55: 1.5}


def read(folder, path, digest):
    raw = (folder / path).read_bytes()
    if hashlib.sha256(raw).hexdigest() != digest:
        raise ValueError('Mismatched source ' + path)
    x, rate = sf.read(io.BytesIO(raw), always_2d=True)
    div = math.gcd(rate, RATE)
    if rate != RATE:
        x = signal.resample_poly(x, RATE // div, rate // div, axis=0)
    return np.broadcast_to(x, (len(x), 2)).copy()


def tone(x, root):
    # Estimate tuning in a narrow band around the intended fundamental.
    # Correct sustained notes gently. Leave short articulations untouched.
    a = np.mean(x[4800:31200], axis=1)
    if len(a) < 12000:
        return x
    period = RATE / (440 * 2 ** ((root - 69) / 12))
    corr = signal.correlate(a, a, mode='full', method='fft')[len(a)-1:]
    lo = math.floor(.977 * period)
    hi = math.ceil(1.023 * period)
    k = np.argmax(corr[lo:hi+1]) + lo
    if k in (lo, hi) or corr[k] < corr[0] * .50:
        return x
    delta = (corr[k+1] - corr[k-1]) / (2*(2*corr[k] - corr[k-1] - corr[k+1]) + 1e-15)
    ratio = (k + delta) / period
    return signal.resample(x, round(len(x) / ratio), axis=0)


def zone(files, kind, pitch):
    kit = kind in ('rust','brush')
    bass = kind in ('blue','ghost','pluck')
    # Pair close and overhead microphones in their original sample alignment.
    if len(files) == 2:
        direct, overhead = sorted(files, key=lambda p: '/oh/' in p[0])
        a, b = direct[1], overhead[1]
        length = min(len(a),len(b))
        weight = .26 if pitch == 36 else .65 if pitch in (49,51,52,53) else .48
        rms = lambda x: max(.00001,np.mean(x[:12000]**2)**.5)
        x = a[:length] + weight * min(2.4,rms(a)/rms(b)) * b[:length]
    else:
        x = files[0][1]
    cutoff = 30 if kit and pitch in (35,36) else 120 if kit and pitch in (42,44,46,49,51,52,53) else 54 if kit else 26 if bass else 70
    x = signal.sosfilt(signal.butter(2,cutoff,fs=RATE,btype='highpass',output='sos'),x,axis=0)
    peak = np.max(np.abs(x))
    onset = np.flatnonzero(np.max(abs(x),axis=1) > peak*.043)[0]
    head = 240 if kit else 384
    duration = round(RATE*(LENGTH[kind] if not kit else DRUM_LENGTH.get(pitch,1.26)))
    x = x[max(0,onset-head):max(0,onset-head)+duration]
    if onset < head:
        x = np.pad(x, ((head-onset,0),(0,0)))
    if kind in ('green','blue'):
        x = tone(x,pitch)
    attack = min(len(x), 54)
    fade = min(len(x)//3,round(RATE*(.15 if kit else .092)))
    x[:attack] *= np.linspace(0,1,attack)[:,None]
    x[-fade:] *= np.cos(np.linspace(0,np.pi/2,fade)[:,None])**2
    rms = np.sqrt(np.max(np.mean(x[:len(x)//2400*2400].reshape(-1,2400,2)**2,axis=(1,2))))
    x *= min(.185/rms,.85/np.max(abs(x)))
    return x.astype('<f4')


def build(folder, dest):
    dest.mkdir(exist_ok=True,parents=True)
    files = defaultdict(list)
    groups = defaultdict(list)
    with (ROOT/'docs/session-sources.tsv').open(encoding='utf8') as f:
        for bank,kind,root,layer,rr,path,digest in list(csv.reader(f,delimiter='\t'))[1:]:
            files[(bank,kind,int(root),int(layer),int(rr))].append((path,digest))
    index = defaultdict(list)
    for (bank,kind,midi,vl,rr),members in files.items():
        clips = [(path,read(folder/bank,path,digest)) for path,digest in members]
        data = zone(clips,kind,midi)
        # Split the larger patches to bound decode memory. Keyed by root so the
        # engine only decodes a bank that contains notes used by the project.
        blob = {'blue':'blue-low' if midi < 38 else 'blue-high',
                'green':'green-low' if midi < 60 else 'green-high',
                'ghost':'short','pluck':'short','snap':'snap'}.get(kind,kind)
        key = 'session-1-'+blob
        target = groups[key]
        target.append(GAP)
        index[kind].append([midi,vl,rr,key,sum(map(len,target)),len(data)])
        target.append(data)
    for key,pcm in groups.items():
        data = np.concatenate([*pcm,GAP])
        print(key,len(data)/RATE,flush=True)
        subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-f','f32le','-ar',str(RATE),
                        '-ac','2','-i','pipe:0','-map_metadata','-1','-c:a','libopus',
                        '-b:a','144k','-vbr','on',str(dest/(key+'.ogg'))],
                       input=data.tobytes(),check=True)
    (dest/'session-1.json').write_bytes((json.dumps(index,separators=(',',':'))+'\n').encode('utf8'))


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('sources',type=Path)
    parser.add_argument('destination',type=Path)
    args=parser.parse_args()
    build(args.sources,args.destination)
