#!/usr/bin/env node
/**
 * yue2_resynth.mjs — Portable Local YuE2-3B (audio.cpp GGUF) Resynthesis Runner for ACID310
 *
 * Converts an ACID310 preset or JSON score into YuE2 ABC notation (L:1/16, V: Vocal + V: Ins),
 * invokes local `audiocpp_cli` (CUDA / Vulkan / CPU), checks free NVIDIA VRAM when using CUDA,
 * and optionally normalizes loudness (-15 LUFS) and encodes MP3 via FFmpeg.
 *
 * Environment variables:
 *   ACID310_YUE2_ROOT / YUE2_ROOT   Folder containing bin/audiocpp_cli(.exe) and models/yue2-*.gguf
 *   ACID310_YUE2_BACKEND            cuda | vulkan | cpu | metal (default: auto -> cuda if nvidia-smi else cpu)
 *   ACID310_YUE2_MODEL_GGUF         default: yue2-3b-q8_0.gguf
 *   ACID310_YUE2_VAE_GGUF           default: yue2-vae-f16.gguf
 *   ACID310_FFMPEG / FFMPEG_PATH    Optional path to ffmpeg executable
 */

import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STUDIO_PRESETS } from '../src/v4/v4-presets.js';
import { convertAcid310ToYue2 } from './acid310_to_yue2_abc.mjs';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLI_NAME = process.platform === 'win32' ? 'audiocpp_cli.exe' : 'audiocpp_cli';

function findFileRecursive(dir, targetName, maxDepth = 3) {
  if (!dir || maxDepth < 0 || !fs.existsSync(dir)) return null;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isFile() && entry.name.toLowerCase() === targetName.toLowerCase()) return full;
    if (entry.isDirectory() && maxDepth > 0) {
      const hit = findFileRecursive(full, targetName, maxDepth - 1);
      if (hit) return hit;
    }
  }
  return null;
}

export function resolveYue2Root(overrideRoot) {
  const raw = overrideRoot || process.env.ACID310_YUE2_ROOT || process.env.YUE2_ROOT || path.join(REPO_ROOT, 'yue2');
  return path.resolve(raw);
}

export function findYue2Installation(opts = {}) {
  const root = resolveYue2Root(opts.yue2Root);
  const cli = findFileRecursive(path.join(root, 'bin'), CLI_NAME) || findFileRecursive(root, CLI_NAME, 1);
  const modelsDir = fs.existsSync(path.join(root, 'models')) ? path.join(root, 'models') : root;
  const modelGguf = opts.modelGguf || process.env.ACID310_YUE2_MODEL_GGUF || 'yue2-3b-q8_0.gguf';
  const vaeGguf = opts.vae === 'f32'
    ? 'yue2-vae-f32.gguf'
    : (opts.vae === 'f16' ? 'yue2-vae-f16.gguf' : (process.env.ACID310_YUE2_VAE_GGUF || 'yue2-vae-f16.gguf'));
  const modelPath = path.join(modelsDir, modelGguf);
  const vaePath = path.join(modelsDir, vaeGguf);
  const sidecarConfig = path.join(modelsDir, 'sidecars', 'yue2-model-config.json');
  const available = Boolean(cli && fs.existsSync(modelPath) && fs.existsSync(vaePath) && fs.existsSync(sidecarConfig));
  return { available, root, cli, modelsDir, modelGguf, vaeGguf, modelPath, vaePath };
}

export function findFfmpeg() {
  const envPath = process.env.ACID310_FFMPEG || process.env.FFMPEG_PATH;
  if (envPath && fs.existsSync(envPath)) return envPath;
  const probe = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8', windowsHide: true });
  if (probe.status === 0) return 'ffmpeg';
  return null;
}

export function queryFreeVramMiB() {
  try {
    const out = execFileSync('nvidia-smi', ['--query-gpu=memory.free,memory.total,name', '--format=csv,noheader,nounits'], {
      encoding: 'utf8', timeout: 5000, windowsHide: true,
    }).trim();
    const [freeStr, totalStr, ...nameParts] = out.split(',').map(s => s.trim());
    return { freeMiB: Number(freeStr), totalMiB: Number(totalStr), gpu: nameParts.join(', ') };
  } catch (err) {
    return { freeMiB: null, totalMiB: null, gpu: 'unknown', error: err.message };
  }
}

function measureLoudnessAndEncode(rawWav, normWav, normMp3, { targetLufs = -15, bitrate = 192 } = {}) {
  const ffmpeg = findFfmpeg();
  if (!ffmpeg) {
    fs.copyFileSync(rawWav, normWav);
    return { rawStats: null, durationSec: null, mp3Created: false, normalized: false };
  }

  const p1 = spawnSync(ffmpeg, [
    '-hide_banner', '-y', '-i', rawWav,
    '-af', `loudnorm=I=${targetLufs}:TP=-1.2:LRA=11:print_format=json`,
    '-f', 'null', '-'
  ], { encoding: 'utf8', windowsHide: true });

  const stderr = p1.stderr || '';
  const jsonMatch = stderr.match(/\{[\s\S]*"input_i"[\s\S]*?\}/);
  let stats = null;
  if (jsonMatch) {
    try { stats = JSON.parse(jsonMatch[0]); } catch {}
  }

  let af = `loudnorm=I=${targetLufs}:TP=-1.2:LRA=11`;
  if (stats && Number.isFinite(Number(stats.input_i))) {
    af = `loudnorm=I=${targetLufs}:TP=-1.2:LRA=11:measured_I=${stats.input_i}:measured_TP=${stats.input_tp}:measured_LRA=${stats.input_lra}:measured_thresh=${stats.input_thresh}:offset=${stats.target_offset}:linear=true`;
  }

  const p2 = spawnSync(ffmpeg, [
    '-hide_banner', '-y', '-i', rawWav,
    '-af', af, '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s16le', normWav
  ], { encoding: 'utf8', windowsHide: true });
  if (p2.status !== 0) throw new Error('ffmpeg loudnorm WAV failed: ' + p2.stderr);

  let mp3Created = false;
  if (normMp3) {
    const p3 = spawnSync(ffmpeg, [
      '-hide_banner', '-y', '-i', normWav,
      '-c:a', 'libmp3lame', '-b:a', `${bitrate}k`, normMp3
    ], { encoding: 'utf8', windowsHide: true });
    if (p3.status !== 0) throw new Error('ffmpeg MP3 failed: ' + p3.stderr);
    mp3Created = true;
  }

  let durationSec = null;
  const durMatch = stderr.match(/Duration:\s*(\d+):(\d+):([\d.]+)/);
  if (durMatch) {
    durationSec = Number(durMatch[1]) * 3600 + Number(durMatch[2]) * 60 + Number(durMatch[3]);
  }
  return { rawStats: stats, durationSec, mp3Created, normalized: true };
}

function uniqueBasePath(outDir, stem, ext) {
  for (let i = 1; ; i++) {
    const candidate = path.join(outDir, stem + (i > 1 ? `-${i}` : '') + ext);
    if (!fs.existsSync(candidate)) return candidate;
  }
}

export async function runYue2ResynthAsync(rawSong, opts = {}) {
  const outDir = path.resolve(opts.outDir || path.join(REPO_ROOT, 'renders'));
  fs.mkdirSync(outDir, { recursive: true });

  const install = findYue2Installation(opts);
  if (!install.available) {
    throw new Error(
      `Local YuE2 installation not found at "${install.root}". ` +
      'Run `node scripts/setup-yue2.mjs --dir <path>` and set ACID310_YUE2_ROOT (see docs/yue2.md).'
    );
  }

  const vram = queryFreeVramMiB();
  const backend = opts.backend || process.env.ACID310_YUE2_BACKEND || (vram.freeMiB !== null ? 'cuda' : 'cpu');
  const minRequired = opts.minFreeVramMiB ?? 9000;
  if (backend === 'cuda' && vram.freeMiB !== null && vram.freeMiB < minRequired) {
    throw new Error(
      `Insufficient free GPU VRAM for YuE2 (${vram.freeMiB} MiB free, need >= ${minRequired} MiB). ` +
      'Wait for other GPU jobs to finish or pass yue2="off" to render DAW-only.'
    );
  }

  const converted = convertAcid310ToYue2(rawSong, { style: opts.style });
  const stem = opts.outStem || 'yue2_resynth';
  const abcPath = opts.preserveExisting ? uniqueBasePath(outDir, stem, '.abc') : path.join(outDir, `${stem}.abc`);
  const baseNoExt = abcPath.slice(0, -4);
  const lyricsPath = `${baseNoExt}.lyrics.txt`;
  const stylePath = `${baseNoExt}.style.txt`;
  const rawWav = `${baseNoExt}.raw.wav`;
  const normWav = `${baseNoExt}.wav`;
  const normMp3 = `${baseNoExt}.mp3`;
  const logPath = `${baseNoExt}.log`;

  fs.writeFileSync(abcPath, converted.abc, 'utf8');
  fs.writeFileSync(lyricsPath, converted.lyrics, 'utf8');
  fs.writeFileSync(stylePath, converted.style, 'utf8');

  const cot = opts.cot || 'full';
  const seed = String(opts.seed ?? 20261213);
  const steps = String(opts.steps ?? 8);
  const threads = String(opts.threads ?? 8);
  const timeoutSec = Math.min(3600, Math.max(30, Number(opts.timeoutSec ?? process.env.ACID310_RENDER_TIMEOUT ?? 600)));

  const cliArgs = [
    '--task', 'gen',
    '--family', 'yue2',
    '--model', install.modelsDir,
    '--backend', backend,
    '--threads', threads,
    '--text', converted.lyrics.trim(),
    '--request-option', `style=${converted.style}`,
    '--request-option', `cot=${cot}`,
    '--request-option', `abc_file=${abcPath}`,
    '--request-option', `seed=${seed}`,
    '--request-option', `num_inference_steps=${steps}`,
    '--session-option', `yue2.model_gguf=${install.modelGguf}`,
    '--session-option', `yue2.vae_gguf=${install.vaeGguf}`,
    '--out', rawWav,
    '--log',
  ];

  const t0 = Date.now();
  const { code, sig, stdout, stderr } = await new Promise((resolve, reject) => {
    const proc = spawn(install.cli, cliArgs, {
      cwd: path.dirname(install.cli),
      windowsHide: true,
      signal: opts.signal,
      timeout: timeoutSec * 1000,
    });
    let out = '', err = '';
    proc.stdout.setEncoding('utf8').on('data', d => { out = (out + d).slice(-20000); });
    proc.stderr.setEncoding('utf8').on('data', d => { err = (err + d).slice(-10000); });
    proc.on('error', reject);
    proc.on('close', (c, s) => resolve({ code: c, sig: s, stdout: out, stderr: err }));
  });
  const elapsedSec = (Date.now() - t0) / 1000;
  fs.writeFileSync(logPath, `CMD: ${install.cli} ${cliArgs.join(' ')}\n\nSTDOUT:\n${stdout}\n\nSTDERR:\n${stderr}\n`, 'utf8');

  if (sig) throw new Error(`YuE2 stopped (${sig}) after ${elapsedSec.toFixed(1)}s.`);
  if (code !== 0 || !fs.existsSync(rawWav)) {
    throw new Error(`audiocpp_cli failed (exit=${code}). Log: ${logPath}\n${(stderr || stdout).slice(-1000)}`);
  }

  const targetLufs = opts.targetLufs ?? -15;
  const bitrate = opts.bitrate ?? 192;
  const audioInfo = measureLoudnessAndEncode(rawWav, normWav, normMp3, { targetLufs, bitrate });

  if (!opts.keepRaw && audioInfo.normalized && fs.existsSync(normWav)) {
    fs.rmSync(rawWav, { force: true });
  }

  const files = {
    abc: { path: abcPath, bytes: fs.statSync(abcPath).size },
    wav: { path: normWav, bytes: fs.statSync(normWav).size },
    ...(audioInfo.mp3Created ? { mp3: { path: normMp3, bytes: fs.statSync(normMp3).size } } : {}),
    ...(opts.keepRaw && fs.existsSync(rawWav) ? { raw_wav: { path: rawWav, bytes: fs.statSync(rawWav).size } } : {}),
    log: { path: logPath, bytes: fs.statSync(logPath).size },
  };

  return {
    ok: true,
    engine: 'yue2-3b-gguf',
    license_notice: 'YuE2-3B weights are released under CC BY-NC 4.0 (non-commercial).',
    title: converted.title,
    bpm: converted.bpm,
    key: converted.key,
    hasVocal: converted.hasVocal,
    backend,
    cot,
    seed: Number(seed),
    steps: Number(steps),
    modelGguf: install.modelGguf,
    vaeGguf: install.vaeGguf,
    elapsed_sec: Number(elapsedSec.toFixed(2)),
    duration_sec: audioInfo.durationSec,
    raw_lufs: audioInfo.rawStats ? Number(audioInfo.rawStats.input_i) : null,
    target_lufs: audioInfo.normalized ? targetLufs : null,
    style: converted.style,
    files,
  };
}

// CLI execution
const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const opts = { keepRaw: true };
  let preset = null;
  let jsonPath = null;
  for (let i = 2; i < process.argv.length; i++) {
    const a = process.argv[i];
    if (a === '--preset') preset = process.argv[++i];
    else if (a === '--json') jsonPath = process.argv[++i];
    else if (a === '--out-dir') opts.outDir = process.argv[++i];
    else if (a === '--out-stem') opts.outStem = process.argv[++i];
    else if (a === '--cot') opts.cot = process.argv[++i];
    else if (a === '--seed') opts.seed = Number(process.argv[++i]);
    else if (a === '--steps') opts.steps = Number(process.argv[++i]);
    else if (a === '--vae') opts.vae = process.argv[++i];
    else if (a === '--style') opts.style = process.argv[++i];
    else if (a === '--yue2-root') opts.yue2Root = process.argv[++i];
    else if (a === '--backend') opts.backend = process.argv[++i];
    else if (a === '--bitrate') opts.bitrate = Number(process.argv[++i]);
  }
  let rawSong;
  if (preset) {
    const found = STUDIO_PRESETS.find(p => p.id === preset);
    if (!found) { console.error('Preset not found:', preset); process.exit(2); }
    rawSong = found.song;
  } else if (jsonPath) {
    rawSong = JSON.parse(fs.readFileSync(path.resolve(jsonPath), 'utf8'));
  } else {
    console.error('Usage: node yue2_resynth.mjs (--preset <id> | --json <path>) --out-dir <dir> [--yue2-root <path>]');
    process.exit(2);
  }
  const res = await runYue2ResynthAsync(rawSong, opts);
  console.log(JSON.stringify(res, null, 2));
}
