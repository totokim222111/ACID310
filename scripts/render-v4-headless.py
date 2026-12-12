#!/usr/bin/env python3
"""Offline ACID310 renderer. The CLI and MCP use the same engine as the web studio."""

from __future__ import annotations

import argparse
import json
import mimetypes
import os
import re
import secrets
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
BANK = "v4/vendor/soundfonts/GeneralUser-GS.sf2"
EXTENSIONS = {
    "json": ".json", "mp3": ".mp3", "wav": ".wav", "wav24": ".24.wav", "wav32": ".f32.wav",
    "midi": ".mid", "od": ".od", "ustx": ".ustx",
}
FORMATS = {*EXTENSIONS, "stems", "tracks"}


def safe_slug(value: str) -> str:
    value = re.sub(r'[\x00-\x1f\\/:*?"<>|\s]+', "-", value)[:40].strip(". -")
    if re.match(r"^(con|prn|aux|nul|com\d|lpt\d)(\.|$)", value, re.I):
        value = "_" + value
    return value or "ACID310"


def find_chromium_executable() -> str | None:
    explicit = os.getenv("ACID310_CHROMIUM_EXE") or os.getenv("ACID309_CHROMIUM_EXE")
    if explicit:
        if not Path(explicit).is_file():
            raise ValueError("ACID310_CHROMIUM_EXE must point to a Chrome/Chromium executable.")
        return explicit
    for program in ("chromium", "google-chrome", "chromium-browser", "msedge"):
        if found := shutil.which(program):
            return found
    if sys.platform == "win32":
        for env in ("PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA"):
            for relative in ("Google/Chrome/Application/chrome.exe", "Microsoft/Edge/Application/msedge.exe"):
                if os.getenv(env) and (candidate := Path(os.environ[env]) / relative).is_file():
                    return str(candidate)
    if sys.platform == "darwin":
        mac_chrome = Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
        if mac_chrome.is_file():
            return str(mac_chrome)
    return None  # Use the current Playwright-managed executable, including headless-shell.


def start_local_static_server(static_dir: Path) -> tuple[ThreadingHTTPServer, str]:
    """Only serve engine modules and vendor assets. User media never goes on the HTTP server."""
    base = static_dir.resolve()
    core = ROOT / "src/v4" if base == PUBLIC else base / "v4-core"
    vendor = base / "v4/vendor"
    sdk = None
    if base == PUBLIC:
        # Load exactly the same hash-checked interface as npm start and the Pages build.
        sdk = subprocess.check_output([
            os.getenv("ACID310_NODE", "node"), "--input-type=module", "-e",
            "import {engineSdk} from './src/server/engine-sdk.js'; process.stdout.write(engineSdk());"
        ], cwd=ROOT)
    mimetypes.add_type("application/javascript", ".js")
    mimetypes.add_type("application/wasm", ".wasm")

    class Assets(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def get_files(self, route):
            if route.startswith("v4-core/") and route.endswith(".js"):
                root, rel = core, route[len("v4-core/"):]
            elif route.startswith("v4/vendor/"):
                root, rel = vendor, route[len("v4/vendor/"):]
            else:
                return []
            file = (root / rel).resolve()
            if not file.is_relative_to(root):
                return []
            if file.is_file():
                return [file]
            if route == BANK:
                # Pages build stores the bank as lossless chunks. Stream in numeric order.
                parts = []
                while (part := Path(str(file) + ".part" + str(len(parts)))).is_file():
                    parts.append(part)
                return parts
            return []

        def do_POST(self):
            # A single, random, one-use destination. No file paths are supplied by
            # the browser. This also avoids Chromium's rapid download throttle.
            sink = self.server.sink
            origin = f"http://127.0.0.1:{self.server.server_port}"
            if not sink or self.path != sink[0] or self.headers.get("Origin") != origin:
                self.send_error(403)
                return
            self.server.sink = None
            length = self.headers.get("Content-Length", "")
            if not length.isdecimal() or not 0 < int(length) <= 512 * 1048576:
                self.send_error(413)
                return
            remaining = int(length)
            with sink[1].open("xb") as output:
                while remaining:
                    part = self.rfile.read(min(remaining, 1024 * 1024))
                    if not part:
                        self.send_error(400)
                        return
                    output.write(part)
                    remaining -= len(part)
            self.send_response(204)
            self.end_headers()

        def do_GET(self):
            route = urlsplit(self.path).path.lstrip("/")
            html = route in ("", "v4/test-harness.html")
            content = b'<!doctype html><meta charset=utf-8><title>ACID310 offline</title><body>'
            inline = sdk if route == "v4/vendor/acid310-sdk.js" else content if html else None
            files = self.get_files(route) if not inline else []
            if not inline and not files:
                self.send_error(404)
                return
            mime = "text/html" if html else mimetypes.guess_type(route)[0] or "application/octet-stream"
            size = len(inline) if inline else sum(f.stat().st_size for f in files)
            self.send_response(200)
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(size))
            self.send_header("Cross-Origin-Opener-Policy", "same-origin")
            self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
            self.send_header("Cross-Origin-Resource-Policy", "same-origin")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Security-Policy", "connect-src 'self'; worker-src 'self' blob:")
            self.end_headers()
            if inline:
                self.wfile.write(inline)
            for file in files:
                with file.open("rb") as stream:
                    shutil.copyfileobj(stream, self.wfile)

    server = ThreadingHTTPServer(("127.0.0.1", 0), Assets)
    server.sink = None
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, f"http://127.0.0.1:{server.server_port}/"


# Use the engine API directly. UI loading, translated text and button order do
# not participate in the render protocol. The browser keeps all PCM buffers.
RENDER = r"""async opts => {
  if (!crossOriginIsolated) throw Error("Cross-origin isolation is required for the offline engine.");
  const engine = await import('/v4-core/studio-engine.js');
  const {validateAndNormalizeV4Song, extractJsonFromText} = await import('/v4-core/v4-schema.js');
  const read = async url => {
    const response = await fetch(url);
    if (!response.ok) throw Error('Cannot read local media.');
    return response.arrayBuffer();
  };
  let input, warnings = [];
  if (opts.midi) {
    const {importMidi} = await import('/v4-core/midi-import.js');
    const imported = importMidi(await read(opts.midi), {title: opts.midiTitle});
    input = imported.song;
    warnings.push(...imported.warnings);
  } else {
    input = extractJsonFromText(opts.json);
  }
  const check = validateAndNormalizeV4Song(input);
  if (!check.valid) throw Error(check.errors.join(' / '));
  warnings.push(...check.warnings);
  const song = check.song;
  for (const [engineId, percent] of Object.entries(opts.adjust)) {
    if (percent === null || percent === 100) continue;
    if (!percent) {
      for (const t of song.tracks) if (t.engine === engineId) t.mute = true;
    } else {
      song.master[engineId+'Gain'] += 20 * Math.log10(percent/100);
    }
  }
  const {isTrackAudible} = await import('/v4-core/v4-compiler.js');
  const active = song.tracks.filter(t => isTrackAudible(song,t));
  const trackIds = active.map(t => t.id);
  for (const id of opts.trackIds) if (!trackIds.includes(id)) throw Error('Unknown or inactive track: ' + id);
  if (opts.formats.includes('tracks') && !trackIds.length) throw Error('No active track.');
  const clips = new Map(opts.clips);
  const required = new Set(active.filter(t => t.engine === 'audio').map(t => t.clipId));
  const rate = 48000, audioClips = new Map();
  if (required.size) {
    const decoder = new OfflineAudioContext(2, 1, rate);
    for (const id of required) {
      if (!clips.has(id)) throw Error('Missing audio clip: ' + id + '. Use audio_clips or --clip.');
      const buffer = await decoder.decodeAudioData(await read(clips.get(id)));
      if (buffer.numberOfChannels > 2) throw Error('Expected mono or stereo: ' + id);
      audioClips.set(id, Array.from({length: buffer.numberOfChannels}, (_, i) => buffer.getChannelData(i)));
    }
  }
  engine.initV4Engine();
  if (opts.sf2) engine.loadCustomSoundfont(await read(opts.sf2), 'Local SoundFont');
  const options = {sampleRate: rate, audioClips, singer:opts.singer, installed:opts.installed};
  let full = await engine.renderV4Song(song, options);
  const {metrics, frames, durationSec} = full;
  if (metrics.nonFinite) throw Error('Non-finite audio detected.');
  const buses = ['opendaw','sf2','studio','vocal','audio'].filter(bus => full[bus+'Stem']
    && active.some(t => t.engine === bus));
  if (opts.formats.includes('stems') && !buses.length) throw Error('No active bus.');
  if (opts.formats.includes('od') && !full.projectBuffer) throw Error('No active openDAW track for .od export.');
  let analysis;
  if (opts.analyze) {
    const {measureStereoMetrics} = await import('/v4-core/v4-wav.js');
    function describe([left, right]) {
      const {lufs, peakDbfs, nonFinite} = measureStereoMetrics(left, right, rate);
      let l = 0, r = 0, cross = 0;
      for (let i = 0; i < left.length; i++) {
        l += left[i] * left[i];
        r += right[i] * right[i];
        cross += left[i] * right[i];
      }
      const rms = squared => 10 * Math.log10(squared / left.length);
      return { lufs, peakDbfs, nonFinite, leftRmsDbfs:rms(l), rightRmsDbfs:rms(r),
        correlation:l && r ? Math.max(-1, Math.min(1, cross / Math.sqrt(l * r))) : null };
    }
    analysis = {
      buses:Object.fromEntries(buses.map(id => [id, describe(full[id+'Stem'])])),
      sections:full.timeline.sections.map(({name,start,end}) => ({
        name, startSec:start.sec, endSec:end.sec,
        ...describe(full.master.map(ch => ch.subarray(Math.round(start.sec*rate), Math.round(end.sec*rate)))),
      })),
    };
  }
  const pcm = (pair, bits) => engine.encodeStereoWav(pair[0], pair[1], rate, bits);
  globalThis.exportAsset = async ([kind, id, url]) => {
    let data;
    switch (kind) {
      case 'json': data = JSON.stringify(song, null, 2) + '\n'; break;
      case 'midi': data = engine.exportV4Midi(song); break;
      case 'ustx': data = engine.exportUstx(song); break;
      case 'od': data = full.projectBuffer; break;
      case 'mp3': {
        const {encodeStereoMp3} = await import('/v4-core/v4-mp3.js');
        data = await encodeStereoMp3(...full.master,{sampleRate:rate,bitrate:opts.bitrate});
        break;
      }
      case 'stems': data = pcm(full[id+'Stem'], 32); break;
      case 'tracks': {
        // Track passes must be last, so the master and bus buffers can be freed.
        full = null;
        const isolated = await engine.renderV4Song(song, {...options, isolateTrack:id, stemsOnly:true});
        const bus = active.find(t => t.id === id).engine;
        if (!isolated[bus+'Stem']) throw Error('Missing isolated stem: ' + id);
        data = pcm(isolated[bus+'Stem'], 32);
        break;
      }
      default: data = pcm(full.master, {wav:16,wav24:24,wav32:32}[kind]);
    }
    if (!data || !(data.byteLength || data.length)) throw Error('Empty export: ' + kind);
    const body = new Blob([data], {type:'application/octet-stream'});
    const response = await fetch(url, {method:'POST', body});
    if (!response.ok) throw Error('Cannot save export: ' + kind + ' / ' + response.status);
    return body.size;
  };
  const missing=full.missingVocals;
  if (missing.length) {
    const reason='일치하는 가창 테이크가 없어 오디오에서 제외했습니다. 악보는 유지됩니다. '+missing.join(', ');
    warnings.push(reason);
    if (!buses.length || opts.trackIds.some(id=>missing.includes(id))) throw Error(reason);
  }
  if (full.singers.includes('guide')) warnings.push('Explicit synthetic guide vocal.');
  return {singers:full.singers, credit:full.singers.some(s=>s.startsWith('chiaki'))?'Vocal: CHiAKi (DiffSinger)':null,
    title:song.title, duration_sec:durationSec, frames, sample_rate:rate, tracks:trackIds.filter(id=>!missing.includes(id)), buses, missing_vocals:missing,
    recorded_tracks:full.recordedTracks, lufs:metrics.lufs, peak:metrics.peakDbfs, metrics, warnings, analysis};
}"""


def save_as_new(source: Path, folder: Path, stem: str, suffix: str) -> dict:
    # Publish a complete staged file in one operation, without doubling the
    # space used by a large stem set. Network drives may not support links.
    if "/" in suffix or "\\" in suffix:
        raise ValueError("Invalid export suffix")
    index = 1
    while True:
        dest = folder / (stem + (f"-{index}" if index > 1 else "") + suffix)
        try:
            try:
                os.link(source, dest)
            except FileExistsError:
                raise
            except OSError:
                output = dest.open("xb")
                try:
                    with output, source.open("rb") as data:
                        shutil.copyfileobj(data, output, length=1024 * 1024)
                except BaseException:
                    dest.unlink(missing_ok=True)
                    raise
            return {"path": str(dest), "bytes": dest.stat().st_size}
        except FileExistsError:
            index += 1


def render(args):
    from playwright.sync_api import sync_playwright
    formats = list(dict.fromkeys(k.strip().lower() for k in args.format.split(",")))
    if not set(formats) <= FORMATS:
        raise ValueError("Supported formats: " + ", ".join(sorted(FORMATS)))
    if args.track and "tracks" not in formats:
        raise ValueError("--track requires --format tracks")
    assets = {}

    def media(filename, extensions):
        if not filename:
            return None
        file = Path(filename).resolve(strict=True)
        if not file.is_file() or file.suffix.lower() not in extensions or file.stat().st_size > 512 * 1048576:
            raise ValueError(f"Invalid media file: {file.name}")
        # Intercept media requests in this Playwright context only. No file server access.
        url = f"/input/{len(assets)}"
        assets[url] = file
        return url

    clips = {}
    for pair in args.clip:
        key, _, filename = pair.partition("=")
        if not key or not filename or key in clips:
            raise ValueError("Expected one --clip=ID=PATH per clip.")
        clips[key] = media(filename, {".wav", ".mp3", ".flac", ".ogg", ".webm"})
    score = None
    if args.json is not None:
        score = sys.stdin.read() if args.json == "-" else Path(args.json).read_text(encoding="utf-8-sig")
    voices = ROOT / ".voices"
    bank = Path(os.getenv("ACID310_VOICEBANK", voices / "Chiaki"))
    runtime = voices / "runtime" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    python = os.getenv("ACID310_SINGER_PYTHON", str(runtime) if runtime.is_file() else sys.executable)
    installed = (bank / "files/acoustic.onnx").is_file()
    options = {
        "singer": args.singer, "installed": installed, "json": score, "analyze": args.analyze, "midi": media(args.midi, {".mid", ".midi"}),
        "midiTitle": Path(args.midi).stem if args.midi else None,
        "formats": formats, "bitrate": args.bitrate, "trackIds": args.track, "clips": list(clips.items()),
        "sf2": media(args.sf2, {".sf2"}), "adjust": {
            "opendaw": 0 if args.od_mute else args.od_vol,
            "sf2": 0 if args.sf2_mute else args.sf2_vol,
        },
    }
    core = args.static_dir / "v4-core" if args.static_dir else ROOT / "src/v4"
    if not (core / "studio-engine.js").is_file():
        raise ValueError("Missing ACID310 engine. Check the checkout or rebuild dist-pages.")
    server, origin = start_local_static_server(args.static_dir or PUBLIC)

    def serve(route):
        url = route.request.url
        if not url.startswith(origin):
            return route.abort()
        relative = urlsplit(url).path
        if relative in assets:
            return route.fulfill(path=assets[relative], content_type="application/octet-stream")
        return route.continue_()

    start = time.perf_counter()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True, executable_path=find_chromium_executable())
            try:
                context = browser.new_context(service_workers="block")
                context.route(origin + "input/*", serve)
                def synthesize(route):
                    payload = route.request.post_data_buffer or b""
                    if not installed or not 0 < len(payload) <= 2 * 1024 * 1024:
                        return route.fulfill(status=422, body="Check local singer installation and input size.")
                    proc = subprocess.run([python, str(ROOT / "scripts/acid310_singer.py")],
                                          input=payload, capture_output=True, timeout=args.timeout)
                    if proc.returncode != 0:
                        return route.fulfill(status=422, body=proc.stderr.decode("utf-8","replace")[-300:])
                    return route.fulfill(content_type="audio/wav", body=proc.stdout)

                context.route(origin + "api/310/sing", synthesize)
                page = context.new_page()
                page.set_default_timeout(args.timeout * 1000)
                page.goto(origin)
                # Keep browser non-finite values out of JSON (e.g. LUFS of silence).
                meta = page.evaluate("async options => JSON.parse(JSON.stringify(await (" + RENDER + ")(options)))", options)
                result = {"ok": True, "mode": "offline-local", **meta, "files": {}}
                if not args.validate_only:
                    result["files"] = collect_exports(page, server, meta, args, formats)
                result["elapsed_sec"] = round(time.perf_counter() - start, 2)
                return result
            finally:
                browser.close()
    finally:
        server.shutdown()
        server.server_close()


def collect_exports(page, server, meta, args, formats):
    jobs = [(fmt, None, EXTENSIONS[fmt]) for fmt in formats if fmt in EXTENSIONS]
    if "stems" in formats:
        jobs += [("stems", bus, f".bus-{bus}.wav") for bus in meta["buses"]]
    if "tracks" in formats:
        jobs += [("tracks", track, f".track-{track}.wav") for track in meta["tracks"]
                 if not args.track or track in args.track]
    out = Path(args.out_dir).resolve()
    out.mkdir(parents=True, exist_ok=True)
    stem = safe_slug(args.name or meta["title"])
    with tempfile.TemporaryDirectory(prefix=".acid310-", dir=out) as staging:
        staged = []
        for index, (fmt, track, suffix) in enumerate(jobs):
            tmp = Path(staging) / str(index)
            url = "/result/" + secrets.token_urlsafe(32)
            server.sink = (url, tmp)
            try:
                size = page.evaluate("p => globalThis.exportAsset(p)", [fmt, track, url])
            finally:
                server.sink = None
            if tmp.stat().st_size != size:
                raise IOError("Incomplete export: " + fmt)
            staged.append((fmt + "." + track if track else fmt, tmp, suffix))
        return {key: save_as_new(tmp, out, stem, suffix) for key, tmp, suffix in staged}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--json", help="JSON score or '-' for stdin")
    source.add_argument("--midi", help="Standard MIDI file")
    parser.add_argument("--out-dir", default=".", help="Destination for new files")
    parser.add_argument("--name", help="Output filename stem (default: song title)")
    parser.add_argument("--format", default="mp3", help="Comma-separated list: " + ", ".join(sorted(FORMATS)))
    parser.add_argument("--bitrate", type=int, choices=(192, 256, 320), default=192)
    parser.add_argument("--clip", action="append", default=[], help="ID=path to a local audio clip (repeatable)")
    parser.add_argument("--track", action="append", default=[], help="Track id to isolate with --format tracks (repeatable)")
    parser.add_argument("--sf2", help="Optional replacement bank")
    parser.add_argument("--static-dir", type=Path, help="Optional built dist-pages instead of working tree")
    parser.add_argument("--od-vol", type=int, choices=range(151), metavar="0..150")
    parser.add_argument("--sf2-vol", type=int, choices=range(151), metavar="0..150")
    parser.add_argument("--od-mute", action="store_true")
    parser.add_argument("--sf2-mute", action="store_true")
    parser.add_argument("--singer", choices=["auto","guide","chiaki"], default="auto")
    parser.add_argument("--analyze", action="store_true", help="Measure loudness and stereo balance by bus and section")
    parser.add_argument("--validate-only", action="store_true", help="Render and measure without writing files")
    parser.add_argument("--timeout", type=int, default=600, help="Navigation timeout in seconds")
    args = parser.parse_args()

    def stop(signum, frame):
        raise SystemExit(128 + signum)

    signal.signal(signal.SIGTERM, stop)
    try:
        result = render(args)
    except Exception as exc:
        result = {"ok": False, "error": str(exc)}
    print(json.dumps(result, ensure_ascii=False, allow_nan=False))
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
