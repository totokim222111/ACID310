#!/usr/bin/env node
/** ACID310 offline stdio MCP. Loading a catalog or exporting a score never starts Chromium. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

import { OPENDAW_INSTRUMENTS, SF2_PRESETS, DRUMS, TRACK_PARAMS, VOICE_PARAMS, HUMANIZE_PARAMS, MASTER_PARAMS } from '../src/v4/v4-catalog.js';
import { STUDIO_INSTRUMENTS } from '../src/v4/studio-instruments.js';
import { recordedPresets, recordingTrim } from '../src/v4/recordings.js';
import { hasSinger } from '../src/server/singer.js';
import { mixProfile } from '../src/v4/calibration.js';
import { STUDIO_PRESETS } from '../src/v4/v4-presets.js';
import { reviewScore } from '../src/v4/score-review.js';
import {repairPlan,applyRepair} from '../src/v4/score-repair.js';
import { applyScoreEdit,compactScore } from '../src/v4/score-edit.js';
import { buildLlmPrompt, buildRevisionPrompt } from '../src/v4/v4-prompt.js';
import { buildFeedbackPrompt, extractJsonFromText, syntaxRepairHint, validateAndNormalizeV4Song } from '../src/v4/v4-schema.js';
import { compileToTimeline, isTrackAudible } from '../src/v4/v4-compiler.js';
import { exportV4Midi } from '../src/v4/v4-midi.js';
import { convertAcid310ToYue2 } from '../scripts/acid310_to_yue2_abc.mjs';
import { findYue2Installation, runYue2ResynthAsync } from '../scripts/yue2_resynth.mjs';

const renderer = fileURLToPath(new URL('../scripts/render-v4-headless.py', import.meta.url));
const version = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const outputTypes = ['json', 'mp3', 'wav', 'wav24', 'wav32', 'midi', 'od', 'ustx', 'stems', 'tracks'];
const engines = ['opendaw', 'sf2', 'studio', 'vocal', 'audio'];
const string = (description) => ({ type: 'string', minLength: 1, description });
const choices = (values) => ({ type: 'string', enum: values });
const int = (minimum, maximum) => ({ type: 'integer', minimum, maximum });
const flag = { type: 'boolean' };
const input = {
  json_text: string('Raw or fenced acid310.v1 / acid309.v4 JSON. Supply exactly one input.'),
  json_path: string('Local .json file. Relative paths use the input root or working directory.'),
  project_path: string('ACID310 project ZIP with song.json and built-in 48 kHz WAV clips.'),
  midi_path: string('Import a local .mid or .midi file. Check warnings for conversion details.'),
  preset_id: choices(STUDIO_PRESETS.map(p => p.id)),
};
const editable = { ...input, edit_text: string('Optional acid310.edit or acid310.mix result, or acid310.repair for the original invalid score. Applied against this input, without overwriting the original.') };
const output = {
  ...editable,
  out_dir: string('Destination directory. Defaults to renders. Existing files are preserved.'),
  name: string('Filename stem, without extension. Defaults to the title.'),
  audio_clips: { type: 'object', description: 'Map song clipId to explicit local WAV, MP3, FLAC, Ogg or WebM files.',
    additionalProperties: { type: 'string', minLength: 1 } },
  singer: { ...choices(['auto','chiaki','guide']), description:'auto only plays vocals with a matching take. Unmatched parts stay in the score and are listed in missing_vocals. Use chiaki or guide only when explicitly requested.' },
  analyze: { type: 'boolean', description: 'Measure LUFS, sample peak, channel RMS and stereo correlation per bus and section.' },
  sf2_path: string('Optional local .sf2 file replacing GeneralUser for this render.'),
  track_ids: { type: 'array', items: string('Active track id'), minItems: 1, uniqueItems: true,
    description: 'Restrict individual track exports to these ids. Requires tracks or mode=track.' },
};
const yue2Params = {
  yue2: { ...choices(['auto', 'required', 'off']), description: 'Post-render neural resynthesis via local YuE2-3B GGUF (auto runs whenever ACID310_YUE2_ROOT is installed; required enforces YuE2; off renders DAW-only). Default follows ACID310_YUE2_DEFAULT or auto.' },
  yue2_cot: { ...choices(['full', 'melody', 'off']), description: 'YuE2 symbolic conditioning mode (default full: melody + chords ABC).' },
  yue2_style: string('Optional custom YuE2 style prompt overriding automatic style inference.'),
  yue2_seed: int(0, 2147483647),
  yue2_steps: int(1, 32),
  yue2_vae: { ...choices(['f16', 'f32']), description: 'YuE2 VAE precision (default f16).' },
};
const render = {
  ...output, formats: { type: 'array', items: choices(outputTypes), minItems: 1, uniqueItems: true,
    description: 'Default mp3. wav is PCM16, wav24 is PCM24, wav32, stems and tracks are 32-bit float.' },
  bitrate: { type: 'integer', enum: [192, 256, 320] },
  ...yue2Params,
};
const yue2ToolParams = {
  ...editable,
  out_dir: string('Destination directory. Defaults to renders. Existing files are preserved.'),
  name: string('Filename stem, without extension. Defaults to the title.'),
  cot: { ...choices(['full', 'melody', 'off']), description: 'YuE2 symbolic conditioning mode (default full).' },
  style: string('Optional custom YuE2 style prompt overriding automatic inference.'),
  seed: int(0, 2147483647),
  steps: int(1, 32),
  vae: { ...choices(['f16', 'f32']), description: 'YuE2 VAE precision (default f16).' },
  bitrate: { type: 'integer', enum: [192, 256, 320] },
  target_lufs: { type: 'number', minimum: -24, maximum: -10 },
  abc_only: { ...flag, description: 'Export converted YuE2 ABC score, lyrics and style text without invoking GPU inference.' },
};
const tool = (name, description, properties, readOnlyHint = true) => ({
  name, description, inputSchema: { type: 'object', properties, additionalProperties: false },
  annotations: { readOnlyHint, destructiveHint: false, openWorldHint: false },
});
function definitions(legacy) {
  const prefix = legacy ? 'acid309_' : 'acid310_';
  const defs = [
    tool('spec', 'Get the composition or revision prompt, or a complete example score (mode=preset).', {
      mode: choices(['compose', 'revise', 'preset']), bars: int(1, 256),
      target_seconds: { type: 'number', minimum: 240 / 220, maximum: 720 },
      description: string('Describe instrumentation, structure, lyrics and style.'), include_example: flag,
      ...(!legacy&&{lyrics:string('Optional exact sung lyrics, one phrase per line. Include repeated lines in performance order.')}),
      ...input, current_json: string('Alias of json_text for revise.'), revision_request: string('Changes for revise.'),
      compact: { ...flag, description:'Shorter prompt with tuples (default for ACID310).' },
      mix_only: { ...flag, description:'Revise mix without sending the notes. Accept an acid310.mix reply. Mutually exclusive with section.' },
      section: { ...int(1,128), description:'One-based section to revise. Returns a prompt for an acid310.edit answer.' },
    }),
    tool('validate', 'Check one project ZIP, score, preset or MIDI. Includes score review hints for phrasing, repetition and endings. Use return_normalized for editable JSON and required clip ids.', {
      ...editable, return_normalized: flag,
      ...(!legacy&&{return_compact:{...flag,description:'Include compact_song, a re-importable JSON score with identical events and repeated phrases folded.'}}),
      ...(!legacy&&{lyrics:string('Compare the lead part in arrangement order to these lyrics. Reports the first difference in review.lyrics.')}),
    }),
    tool('render', 'Save editable scores (formats includes json), master audio at 48 kHz, MIDI, openDAW project (openDAW tracks only), OpenUtau USTX or float stems. No external service.', legacy
      ? { ...render, offline: flag, od_vol: int(0, 150), sf2_vol: int(0, 150), od_mute: flag, sf2_mute: flag } : render, false),
  ];
  if (!legacy) defs.push(
    tool('catalog', 'Discover instruments, playable ranges, example songs and mixer parameters. Search in Korean or English.', {
      engine: choices(engines), query: string('Instrument id, name, category or role.'), offset: int(0, 100000), limit: int(1, 100),
    }),
    tool('stems', 'Export synchronized 48 kHz stereo float WAVs before mastering. mode=bus groups by engine. mode=track renders individual tracks serially.', {
      ...output, mode: choices(['bus', 'track']),
    }, false),
    tool('yue2', 'Convert an ACID310 score directly into YuE2 ABC notation (chords, melody, lyrics) and resynthesize a 48 kHz studio stereo master locally via audio.cpp + YuE2-3B GGUF. Recommended final stage after DAW composition.', yue2ToolParams, false),
  );
  return defs.map(def => ({ ...def, name: prefix + def.name }));
}

function checkType(value, rule, key) {
  const type = Array.isArray(value) ? 'array' : typeof value;
  const good = rule.type === 'integer' ? Number.isInteger(value) : value !== null && type === rule.type;
  if (!good || (rule.enum && !rule.enum.includes(value))
      || (type === 'number' && (value < rule.minimum || value > rule.maximum))
      || (type === 'string' && value.length < rule.minLength)
      || (type === 'array' && value.length < rule.minItems)
      || (rule.uniqueItems && new Set(value).size !== value.length)) {
    throw new Error(`Invalid ${key}. Check tools/list for accepted values.`);
  }
  if (type === 'array') value.forEach(item => checkType(item, rule.items, key));
  if (type === 'object') for (const [name, item] of Object.entries(value)) {
    const property = Object.hasOwn(rule.properties ?? {}, name) ? rule.properties[name] : rule.additionalProperties;
    if (!property) throw new Error(`Unknown argument: ${name}`);
    checkType(item, property, name);
  }
}

const reply = (data, isError = false) => ({
  isError, content: [{ type: 'text', text: typeof data === 'string' ? data : JSON.stringify(data) }],
});

function catalog({ engine, query = '', offset = 0, limit = 40 }) {
  const all = [
    ...Object.entries(OPENDAW_INSTRUMENTS).map(([instrument, data]) => ({ engine: 'opendaw', instrument, ...data })),
    ...Object.entries(STUDIO_INSTRUMENTS).map(([preset, data]) => ({ engine: 'studio', preset, ...data, recordingTrimDb:recordingTrim[preset] })),
    ...Object.entries(SF2_PRESETS).map(([preset, data]) => ({
      engine:'sf2', preset, ...data, recorded:recordedPresets.includes(preset),
      recordingTrimDb:recordingTrim[preset],
    })),
    { engine: 'vocal', instrument: 'voice', role: '보컬 · lyric per note, + for melisma',
      modes:['auto','chiaki','guide'], auto:'matching take only', installed:hasSinger(), credit:'Vocal: CHiAKi (DiffSinger)',
      params: VOICE_PARAMS, event: { step: 0, note: 'D4', len: 4, lyric: '노' } },
    { engine: 'audio', role: '오디오 · local recording or rendered vocal', clipId: 'take1', startBeat: 0,
      optional: ['offsetSec', 'lengthSec', 'fadeInSec', 'fadeOutSec'] },
  ];
  const matches = all.filter(item => (!engine || item.engine === engine)
    && [item.preset, item.instrument, item.role, item.koName, item.device, item.category, item.recorded ? '녹음 recorded' : ''].join(' ').toLowerCase()
      .includes(query.trim().toLowerCase()));
  return {
    total: matches.length, offset, next: offset + limit < matches.length ? offset + limit : null,
    instruments: matches.slice(offset, offset + limit).map(item =>
      ['opendaw','sf2'].includes(item.engine) ? { ...item, defaultMix: mixProfile({ ...item, params: undefined }) } : item),
    drums: Object.fromEntries(Object.entries(DRUMS).map(([id, { note }]) => [id, note])),
    mixer: TRACK_PARAMS, humanize: HUMANIZE_PARAMS,
    master: { ...MASTER_PARAMS, targetLufs: { min: -24, max: -10, optional: true } },
    presets: STUDIO_PRESETS.map(({ id, label, badge, song }) => ({ id, label: label ?? badge, bpm: song.bpm, title: song.title })),
  };
}

// Restrict paths to a configured root when present. Resolve *existing ancestors*
// before mkdir so a symlink inside an allowed folder cannot redirect the write.
function localPath(name, kind) {
  const configured = process.env[`ACID310_${kind}_ROOT`];
  const root = configured && fs.realpathSync(configured);
  const target = path.resolve(root || process.cwd(), name);
  let existing = target;
  while (!fs.existsSync(existing)) {
    if (existing === path.dirname(existing)) throw new Error('No parent directory found.');
    existing = path.dirname(existing);
  }
  const result = path.resolve(fs.realpathSync(existing), path.relative(existing, target));
  if (root) {
    const rel = path.relative(root, result);
    if (path.isAbsolute(rel) || rel === '..' || rel.startsWith('..' + path.sep)) {
      throw new Error(`Path outside ACID310_${kind}_ROOT.`);
    }
  }
  return result;
}

function inputFile(name, ext, maxMiB) {
  const file = localPath(name, 'INPUT');
  if (!ext.test(file)) throw new Error(`Unexpected file extension: ${path.basename(file)}`);
  const stat = fs.statSync(file);
  if (!stat.isFile() || stat.size > maxMiB * 1048576) throw new Error(`Expected file up to ${maxMiB} MiB.`);
  return file;
}

async function readScore(args) {
  if (Object.keys(input).filter(key => key in args).length !== 1) {
    throw new Error('Provide exactly one of json_text, json_path, project_path, midi_path or preset_id.');
  }
  let raw = args.json_text;
  let imported;
  if (args.json_path) raw = fs.readFileSync(inputFile(args.json_path, /\.json$/i, 16), 'utf8');
  if (args.preset_id) raw = JSON.stringify(STUDIO_PRESETS.find(p => p.id === args.preset_id).song);
  if (args.project_path) {
    const { unpackProject, MAX_PROJECT_BYTES } = await import('../src/v4/project-archive.js');
    const file = inputFile(args.project_path, /\.zip$/i, MAX_PROJECT_BYTES / 1048576);
    imported = unpackProject(fs.readFileSync(file), { decode: false });
    raw = JSON.stringify(imported.song);
  }
  if (args.midi_path) {
    const { importMidi } = await import('../src/v4/midi-import.js');
    const file = inputFile(args.midi_path, /\.midi?$/i, 16);
    imported = importMidi(fs.readFileSync(file), { title: path.parse(file).name });
    raw = JSON.stringify(imported.song);
  }
  if (Buffer.byteLength(raw) > 16 * 1048576) throw new Error('Score too large (max 16 MiB).');
  let result;
  try {
    const original=extractJsonFromText(raw);
    result=validateAndNormalizeV4Song(original);
    if (args.edit_text) {
      if (Buffer.byteLength(args.edit_text) > 16 * 1048576) throw Error('Edit too large.');
      const edit=extractJsonFromText(args.edit_text);
      if(edit?.version==='acid310.repair')result=validateAndNormalizeV4Song(applyRepair(original,edit));
      else if(result.valid)result=validateAndNormalizeV4Song(applyScoreEdit(result.song,edit));
    }
  } catch (error) {
    result = { valid: false, errors: [error.message], warnings: [], song: null };
  }
  const { song, valid, errors, warnings, stats } = result;
  const repair=!valid&&!args.edit_text&&syntaxRepairHint(raw);
  const plan=!args.edit_text&&!repair&&repairPlan(raw,result);
  const summary = song ? {
    title: song.title, bpm: song.bpm, key: song.key, scale: song.scale, bars: stats.totalBars,
    duration_sec: +stats.durationSec.toFixed(3), notes: stats.totalNotes, tracks: song.tracks.length,
    ...Object.fromEntries(engines.map(engine => [engine + '_tracks', song.tracks.filter(t => t.engine === engine).length])),
    sections: song.arrangement.map(section => `${section.name}(${section.bars}B)`),
    clip_ids: [...new Set(song.tracks.filter(t => t.engine === 'audio' && isTrackAudible(song, t)).map(t => t.clipId))],
  } : null;
  if (summary && imported?.files) summary.embedded_clip_ids = [...imported.files.keys()];
  return { song, projectFiles: imported?.files, diagnostics: { valid, errors, warnings: [...(imported?.warnings ?? []), ...warnings],
    summary, ...(repair&&{syntax_fix:repair}), feedback_prompt: valid ? '' : plan?.prompt??buildFeedbackPrompt(args.edit_text ?? raw, result) } };
}

// For score-only jobs no Python installation, audio files or browser are needed.
async function exportScore(song, outDir, name, formats) {
  const files = {};
  const data = {};
  if (formats.includes('json')) data.json = JSON.stringify(song, null, 2) + '\n';
  if (formats.includes('midi')) data.midi = exportV4Midi(song);
  if (formats.includes('ustx')) {
    const { exportUstx } = await import('../src/v4/vocal.js');
    data.ustx = exportUstx(song, compileToTimeline(song));
  }
  const stem = safeStem(name);
  for (const [type, bytes] of Object.entries(data)) {
    const ext = type === 'midi' ? 'mid' : type;
    for (let i = 1; ; i++) {
      const file = path.join(outDir, stem + (i > 1 ? '-' + i : '') + '.' + ext);
      try {
        fs.writeFileSync(file, bytes, { flag: 'wx', mode: 0o600 });
        files[type] = { path: file, bytes: Buffer.byteLength(bytes) };
        break;
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
      }
    }
  }
  return { ok: true, mode: 'offline-score', title: song.title, files };
}
function safeStem(name) {
  let stem = [...name.replace(/[\x00-\x1f\\/:*?"<>|\s]+/g, '-')].slice(0, 40).join('').replace(/^[. -]+|[. -]+$/g, '');
  if (/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(stem)) stem = '_' + stem;
  return stem || 'ACID310';
}

// Only stage validated WAV views. Neither archive paths nor clip ids become file names.
// Explicit audio_clips override individual embedded takes using the normal input root.
async function renderAudio(score, args, outDir, formats, signal, projectFiles) {
  const staged = new Map();
  let directory;
  try {
    for (const track of score.tracks) {
      if (track.engine !== 'audio' || !isTrackAudible(score, track)) continue;
      const id = track.clipId;
      if (staged.has(id) || Object.hasOwn(args.audio_clips ?? {}, id)) continue;
      const bytes = projectFiles?.get(id);
      if (!bytes) throw new Error('Missing audio clip: ' + id + '. Supply audio_clips.');
      directory ??= fs.mkdtempSync(path.join(tmpdir(), 'acid310-project-'));
      const file = path.join(directory, staged.size + '.wav');
      fs.writeFileSync(file, bytes, { flag: 'wx', mode: 0o600 });
      staged.set(id, file);
    }
    projectFiles?.clear();
    return await runRenderer(score, args, outDir, formats, signal, staged);
  } finally {
    if (directory) fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
  }
}

function runRenderer(score, args, outDir, formats, signal, staged) {
  const seconds = Math.min(3600, Math.max(10, Number(process.env.ACID310_RENDER_TIMEOUT) || 600));
  const pyArgs = [renderer, '--json=-', '--out-dir=' + outDir, '--format=' + formats.join(','),
    '--name=' + safeStem(args.name ?? score.title), '--bitrate=' + (args.bitrate ?? 192), '--timeout=' + Math.round(seconds)];
  if (args.singer) pyArgs.push('--singer='+args.singer);
  if (args.analyze) pyArgs.push('--analyze');
  for (const id of args.track_ids ?? []) {
    if (!score.tracks.some(t => t.id === id && isTrackAudible(score, t))) throw new Error('Unknown or inactive track: ' + id);
    pyArgs.push('--track=' + id);
  }
  if (args.sf2_path) pyArgs.push('--sf2=' + inputFile(args.sf2_path, /\.sf2$/i, 512));
  for (const [id, file] of staged) pyArgs.push('--clip=' + id + '=' + file);
  for (const [id, value] of Object.entries(args.audio_clips ?? {})) {
    if (!score.tracks.some(t => t.engine === 'audio' && t.clipId === id)) throw new Error(`Unused clip: ${id}`);
    pyArgs.push('--clip=' + id + '=' + inputFile(value, /\.(wav|mp3|flac|ogg|webm)$/i, 512));
  }
  for (const bus of ['od', 'sf2']) {
    if (args[bus + '_mute']) pyArgs.push('--' + bus + '-mute');
    if (args[bus + '_vol'] !== undefined) pyArgs.push('--' + bus + '-vol=' + args[bus + '_vol']);
  }
  return new Promise((resolve, reject) => {
    const command = process.env.ACID310_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
    const proc = spawn(command, pyArgs, { windowsHide: true, signal,
      env: { ...process.env, ACID310_NODE: process.execPath, PYTHONIOENCODING: 'utf-8' }, timeout: seconds * 1000 });
    let stdout = '', stderr = '';
    proc.stdout.setEncoding('utf8').on('data', chunk => { stdout += chunk; });
    proc.stderr.setEncoding('utf8').on('data', chunk => { stderr = (stderr + chunk).slice(-3000); });
    proc.on('error', reject);
    proc.stdin.on('error', error => { if (error.code !== 'EPIPE') reject(error); });
    proc.stdin.end(JSON.stringify(score));
    proc.on('close', (code, sig) => {
      if (sig) return reject(new Error(`Renderer stopped (${sig}). Timeout ${seconds}s.`));
      try {
        const result = JSON.parse(stdout);
        if (code !== 0 || !result.ok) reject(new Error(result.error || 'Render failed.'));
        else resolve(result);
      } catch {
        reject(new Error(stderr || `Renderer exited with status ${code}.`));
      }
    });
  });
}

let rendering = false;
async function callTool(which, args, signal, defaultCompact) {
  if (which === 'catalog') return reply(catalog(args));
  if (which === 'spec') {
    if (args.mode === 'preset') {
      const { id, label, badge, song } = STUDIO_PRESETS.find(p => p.id === (args.preset_id ?? 'sample-a'));
      return reply({ id, label: label ?? badge, song });
    }
    if (args.mode === 'revise') {
      if (args.current_json && args.json_text) throw Error('Supply current_json or json_text, not both.');
      const { song, diagnostics } = await readScore({ ...args, ...(args.current_json && {json_text:args.current_json}) });
      if (!song) return reply(diagnostics, true);
      return reply(buildRevisionPrompt(song, args.revision_request ?? '전체적으로 더 생동감 있게 다듬어줘.', {compact:args.compact ?? defaultCompact, section:args.section, mixOnly:args.mix_only}));
    }
    return reply(buildLlmPrompt({ bars: args.bars, targetSeconds: args.target_seconds,
      lengthMode: args.target_seconds ? 'seconds' : 'bars', description: args.description, lyrics:args.lyrics, includeExample: args.include_example, compact:args.compact ?? defaultCompact }));
  }
  const { song, diagnostics, projectFiles } = await readScore(args);
  signal.throwIfAborted();
  if (!song) return reply({ stage: 'validation', ...diagnostics }, true);
  if (which === 'validate') return reply({ ...diagnostics, ...(defaultCompact && {review:reviewScore(song,undefined,args.lyrics)}), ...(args.return_normalized && { song }), ...(args.return_compact && {compact_song:compactScore(song)}) });
  if (args.offline === false) throw new Error('ACID310 renders offline only.');
  const outDir = localPath(args.out_dir ?? 'renders', 'OUTPUT');
  fs.mkdirSync(outDir, { recursive: true });

  if (which === 'yue2') {
    const stem = safeStem(args.name ?? song.title) + '-yue2';
    if (args.abc_only) {
      const converted = convertAcid310ToYue2(song, { style: args.style });
      const abcFile = path.join(outDir, stem + '.abc');
      fs.writeFileSync(abcFile, converted.abc, 'utf8');
      return reply({
        ok: true, mode: 'yue2-abc-only', title: converted.title, bpm: converted.bpm, key: converted.key,
        hasVocal: converted.hasVocal, style: converted.style, lyrics: converted.lyrics, abc: converted.abc,
        files: { abc: { path: abcFile, bytes: Buffer.byteLength(converted.abc) } },
        warnings: diagnostics.warnings,
      });
    }
    if (rendering) throw new Error('Another render is running. Retry after it finishes.');
    rendering = true;
    try {
      const yueRes = await runYue2ResynthAsync(song, {
        outDir, outStem: stem, preserveExisting: true,
        cot: args.cot, style: args.style, seed: args.seed, steps: args.steps, vae: args.vae,
        bitrate: args.bitrate ?? 192, targetLufs: args.target_lufs ?? -15, signal,
      });
      return reply({ ...yueRes, warnings: diagnostics.warnings });
    } finally { rendering = false; }
  }

  const formats = which === 'stems' ? [args.mode === 'track' ? 'tracks' : 'stems'] : args.formats ?? ['mp3'];
  if (args.track_ids && !formats.includes('tracks')) throw new Error('track_ids requires mode=track or formats containing tracks.');
  const wantsMasterAudio = which === 'render' && formats.some(f => ['mp3', 'wav', 'wav24', 'wav32'].includes(f));
  const yue2Mode = args.yue2 ?? (process.env.ACID310_YUE2_DEFAULT || 'auto');
  if (wantsMasterAudio && yue2Mode === 'required') {
    const install = findYue2Installation({ vae: args.yue2_vae });
    if (!install.available) {
      throw new Error(
        `Local YuE2 is required (yue2="required") but not found at "${install.root}". ` +
        'Run `node scripts/setup-yue2.mjs --dir <path>` and set ACID310_YUE2_ROOT (see docs/yue2.md), or pass yue2="off".'
      );
    }
  }
  let result;
  if (formats.every(f => f === 'json' || f === 'midi' || f === 'ustx')) {
    result = await exportScore(song, outDir, args.name ?? song.title, formats);
  } else {
    if (rendering) throw new Error('Another render is running. Retry after it finishes.');
    rendering = true;
    try {
      result = await renderAudio(song, args, outDir, formats, signal, projectFiles);
      if (wantsMasterAudio && yue2Mode !== 'off') {
        const install = findYue2Installation({ vae: args.yue2_vae });
        if (install.available) {
          const yueRes = await runYue2ResynthAsync(song, {
            outDir, outStem: safeStem(args.name ?? song.title) + '-yue2', preserveExisting: true,
            cot: args.yue2_cot, style: args.yue2_style, seed: args.yue2_seed,
            steps: args.yue2_steps, vae: args.yue2_vae, bitrate: args.bitrate ?? 192, signal,
          });
          result.yue2 = yueRes;
          if (result.files) {
            if (yueRes.files.wav) result.files.yue2_wav = yueRes.files.wav;
            if (yueRes.files.mp3) result.files.yue2_mp3 = yueRes.files.mp3;
            if (yueRes.files.abc) result.files.yue2_abc = yueRes.files.abc;
          }
        } else {
          result.yue2_status = 'not_installed';
          result.yue2_hint = 'For higher-fidelity 48 kHz studio resynthesis, install local YuE2 (`node scripts/setup-yue2.mjs --dir ./yue2`) and set ACID310_YUE2_ROOT (see docs/yue2.md).';
        }
      } else if (wantsMasterAudio && yue2Mode === 'off') {
        result.yue2_status = 'skipped';
      }
    } finally { rendering = false; }
  }
  return reply({ ...result, warnings: [...new Set([...diagnostics.warnings, ...(result.warnings ?? [])])] });
}

// A single call for command line clients. Use exactly the MCP input checks and paths.
export function runOnce(name, args, signal = new AbortController().signal) {
  const def = definitions(false).find(tool => tool.name === 'acid310_' + name);
  if (!def) throw Error('Expected spec, catalog, validate, render, stems or yue2.');
  checkType(args, def.inputSchema, 'arguments');
  return callTool(name, args, signal, true);
}

export function startMcp({ legacy = false } = {}) {
  const tools = definitions(legacy);
  const serverInfo = { name: legacy ? 'acid309' : 'acid310', version };
  const requests = new Map();
  for (const event of ['SIGTERM', 'SIGINT']) process.once(event, () => {
    for (const request of requests.values()) request.abort();
    process.stdin.destroy();
  });
  const send = (id, body) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, ...body }) + '\n');
  const fail = (id, code, message) => send(id, { error: { code, message } });
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', async line => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); }
    catch { return fail(null, -32700, 'Parse error'); }
    if (msg?.jsonrpc !== '2.0' || typeof msg.method !== 'string') return fail(null, -32600, 'Invalid Request');
    const { id, method, params } = msg;
    if (method === 'notifications/cancelled') {
      requests.get(params?.requestId)?.abort();
      return;
    }
    if (id == null) return;
    if (method === 'initialize') return send(id, { result: { protocolVersion: params?.protocolVersion || '2025-06-18',
      capabilities: { tools: {} }, serverInfo } });
    if (method === 'ping') return send(id, { result: {} });
    if (method === 'tools/list') return send(id, { result: { tools } });
    if (method !== 'tools/call') return fail(id, -32601, 'Method not found');
    const def = tools.find(t => t.name === params?.name);
    if (!def || requests.has(id)) return fail(id, -32602, 'Unknown tool or duplicate id');
    const controller = new AbortController();
    requests.set(id, controller);
    try {
      const args = params.arguments ?? {};
      checkType(args, def.inputSchema, 'arguments');
      const result = await callTool(def.name.slice(serverInfo.name.length + 1), args, controller.signal, !legacy);
      if (!controller.signal.aborted) send(id, { result });
    } catch (error) {
      if (!controller.signal.aborted) send(id, { result: reply({ error: error.message }, true) });
    } finally { requests.delete(id); }
  });
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) startMcp();
