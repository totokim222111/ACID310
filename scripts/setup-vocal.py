"""One-time, explicit install of an optional local singer, no external services."""
import argparse
import hashlib
from pathlib import Path, PurePosixPath
import os
import shutil
import subprocess
import tempfile
import urllib.request
import venv
import zipfile

BASE = Path(__file__).resolve().parents[1] / '.voices'
URL = 'https://huggingface.co/chiakic/chiaki-diffsinger/resolve/43420b4815c1853691eab7e53837a66c093479f5/Chiaki.zip'
CHECKSUM = '3fed3be7766f8f5c87be031fa808f74b7fdfa87a5db5fc3577839dcb84668ef8'


def install(path, dest):
    h = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1048576), b''):
            h.update(chunk)
    if h.hexdigest() != CHECKSUM:
        raise ValueError('Expected the original CHiAKi 1.8.1 ZIP. SHA-256 does not match.')
    with zipfile.ZipFile(path) as archive:
        for entry in archive.infolist():
            parts = PurePosixPath(entry.filename).parts
            if not parts or parts[0] != 'Chiaki' or '..' in parts or '\\' in entry.filename:
                raise ValueError('Invalid ZIP layout')
            archive.extract(entry,dest)


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--zip',type=Path,help='Use the original Chiaki.zip instead of downloading it')
    args=parser.parse_args()
    print('Vocal: CHiAKi (DiffSinger) 1.8.1 • https://chiaki.ch/en/character/chiaki',flush=True)
    BASE.mkdir(exist_ok=True)
    if not (BASE/'Chiaki').exists():
        with tempfile.TemporaryDirectory(dir=BASE) as tmp:
            tmp=Path(tmp)
            path=args.zip or tmp/'Chiaki.zip'
            if not args.zip:
                print('Downloading 451 MB from the official model repository...',flush=True)
                with urllib.request.urlopen(URL,timeout=180) as source,path.open('wb') as sink:
                    shutil.copyfileobj(source,sink,1048576)
            install(path,tmp)
            (tmp/'Chiaki').rename(BASE/'Chiaki')
    if not (BASE/'Chiaki/files/acoustic.onnx').is_file():
        raise FileNotFoundError('Incomplete installation in .voices/Chiaki')
    env=BASE/'runtime'
    venv.create(env,with_pip=True)
    python=env/('Scripts/python.exe' if os.name=='nt' else 'bin/python')
    subprocess.run([python,'-m','pip','install','numpy>=1.26,<3','onnxruntime>=1.19,<2'],check=True)
    subprocess.run([python,'-c','from acid310_singer import offline; offline(); import numpy, onnxruntime as ort; ort.disable_telemetry_events()'],cwd=Path(__file__).parent,check=True)
    print('Ready. Reload ACID310. Use the credit “Vocal: CHiAKi (DiffSinger)” when publishing.')


if __name__=='__main__':
    main()
