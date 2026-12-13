#!/usr/bin/env node
/**
 * setup-yue2.mjs — Download & stage local audio.cpp + YuE2-3B GGUF weights for ACID310 MCP.
 *
 * Downloads:
 *   - 0xShug0/audio.cpp prebuilt binary (Windows CUDA 12.4 / Vulkan / CPU, or Ubuntu CUDA)
 *   - audio-cpp/Yue2-3B-GGUF: yue2-3b-q8_0.gguf (~4.0 GB), yue2-vae-f16.gguf (~253 MB), and 4 sidecars
 *
 * Note: YuE2-3B weights are released under CC BY-NC 4.0 (non-commercial).
 *
 * Usage:
 *   node scripts/setup-yue2.mjs --dir ./yue2 [--backend cuda12.4|vulkan|cpu] [--quant q8_0|q4_0]
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const AUDIOCPP_TAG = 'v0.9.8';
const GH_BASE = `https://github.com/0xShug0/audio.cpp/releases/download/${AUDIOCPP_TAG}`;
const HF_BASE = 'https://huggingface.co/audio-cpp/Yue2-3B-GGUF/resolve/main';

function parseArgs(argv) {
  const opts = { dir: './yue2', backend: 'cuda12.4', quant: 'q8_0', vae: 'f16' };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dir' && argv[i + 1]) opts.dir = argv[++i];
    else if (a === '--backend' && argv[i + 1]) opts.backend = argv[++i];
    else if (a === '--quant' && argv[i + 1]) opts.quant = argv[++i];
    else if (a === '--vae' && argv[i + 1]) opts.vae = argv[++i];
  }
  return opts;
}

function download(url, dest) {
  console.log(`Downloading ${path.basename(dest)} ...`);
  const curl = process.platform === 'win32' ? 'curl.exe' : 'curl';
  const r = spawnSync(curl, ['-fL', '--retry', '3', '--retry-delay', '2', '-C', '-', '-o', dest, url], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`Download failed: ${url}`);
}

function extractZip(zipPath, destDir) {
  console.log(`Extracting ${path.basename(zipPath)} -> ${destDir}`);
  if (process.platform === 'win32') {
    const r = spawnSync('powershell.exe', [
      '-NoProfile', '-Command',
      `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${destDir.replace(/'/g, "''")}' -Force`
    ], { stdio: 'inherit' });
    if (r.status !== 0) throw new Error(`Extract failed: ${zipPath}`);
  } else {
    const r = spawnSync('unzip', ['-o', zipPath, '-d', destDir], { stdio: 'inherit' });
    if (r.status !== 0) throw new Error(`Extract failed: ${zipPath}`);
  }
}

function main() {
  const opts = parseArgs(process.argv);
  const root = path.resolve(opts.dir);
  const binDir = path.join(root, 'bin');
  const dlDir = path.join(root, 'downloads');
  const modelsDir = path.join(root, 'models');
  const sideDir = path.join(modelsDir, 'sidecars');
  fs.mkdirSync(binDir, { recursive: true });
  fs.mkdirSync(dlDir, { recursive: true });
  fs.mkdirSync(sideDir, { recursive: true });

  console.log('Notice: m-a-p/YuE2-3B weights are licensed under CC BY-NC 4.0 (non-commercial).');

  // 1. audio.cpp binary
  if (process.platform === 'win32') {
    const binAsset = opts.backend === 'vulkan'
      ? `audio-${AUDIOCPP_TAG}-bin-windows-x64-vulkan.zip`
      : (opts.backend === 'cpu'
        ? `audio-${AUDIOCPP_TAG}-bin-windows-x64-cpu.zip`
        : `audio-${AUDIOCPP_TAG}-bin-windows-x64-cuda12.4.zip`);
    const binZip = path.join(dlDir, binAsset);
    download(`${GH_BASE}/${binAsset}`, binZip);
    extractZip(binZip, binDir);
    fs.rmSync(binZip, { force: true });

    if (opts.backend.startsWith('cuda')) {
      const cudartAsset = `audio-${AUDIOCPP_TAG}-cudart-windows-x64-cuda12.4.zip`;
      const cudartZip = path.join(dlDir, cudartAsset);
      download(`${GH_BASE}/${cudartAsset}`, cudartZip);
      extractZip(cudartZip, binDir);
      fs.rmSync(cudartZip, { force: true });
    }
  } else {
    console.log(`Linux/macOS detected: download the matching binary from https://github.com/0xShug0/audio.cpp/releases/tag/${AUDIOCPP_TAG} into ${binDir}`);
  }

  // 2. YuE2-3B GGUF weights + sidecars
  for (const sc of ['yue2-model-config.json', 'yue2-generation-config.json', 'yue2-qwen.tiktoken', 'yue2-vae-config.json']) {
    download(`${HF_BASE}/sidecars/${sc}`, path.join(sideDir, sc));
  }
  const vaeFile = opts.vae === 'f32' ? 'yue2-vae-f32.gguf' : 'yue2-vae-f16.gguf';
  const modelFile = opts.quant === 'q4_0' ? 'yue2-3b-q4_0.gguf' : 'yue2-3b-q8_0.gguf';
  download(`${HF_BASE}/${vaeFile}`, path.join(modelsDir, vaeFile));
  download(`${HF_BASE}/${modelFile}`, path.join(modelsDir, modelFile));

  console.log('\nYuE2 setup complete!');
  console.log(`Set environment variable: ACID310_YUE2_ROOT="${root}"`);
  console.log('Optional: ACID310_YUE2_DEFAULT="required" (forces YuE2 after every ACID310 MCP audio render)');
}

main();
