import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, symlinkSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { validateAndNormalizeV4Song } from '../src/v4/v4-schema.js';
import { encodeStereoWav } from '../src/v4/v4-wav.js';

const bin = fileURLToPath(new URL('../bin/acid310-mcp.mjs', import.meta.url));

function client(t) {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'acid310-test-')));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  function request(method, params = {}) {
    const run = spawnSync(process.execPath, [bin], {
      input: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) + '\n',
      env: { ...process.env, ACID310_INPUT_ROOT: root, ACID310_OUTPUT_ROOT: root, TMPDIR: root, TEMP: root, TMP: root },
      timeout: 120000, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024,
    });
    assert.equal(run.status, 0, run.error?.message ?? run.stderr);
    const response = JSON.parse(run.stdout);
    assert.equal(response.id, 1);
    assert.ok(!response.error, JSON.stringify(response.error));
    return response.result;
  }
  function call(tool, args, expectError = false) {
    const result = request('tools/call', { name: 'acid310_' + tool, arguments: args });
    const text = result.content[0].text;
    assert.equal(result.isError, expectError, text);
    return JSON.parse(text);
  }
  return { root, request, call };
}

const score = {
  version: 'acid310.v1', title: '달빛', key: 'C', scale: 'major', bpm: 120,
  tracks: [
    { id: 'keys', engine: 'sf2', preset: 'grand_piano' },
    { id: 'felt', engine: 'studio', preset: 'felt_piano' },
    { id: 'vox', engine: 'vocal', instrument: 'voice' },
    { id: 'kit', engine: 'opendaw', instrument: 'drumkit' },
    { id: 'room', engine: 'audio', clipId: 'ambience', startBeat: 1 },
  ],
  patterns: { a: { bars: 1, tracks: {
    keys: [{ step: 0, notes: [60, 64, 67], len: 10, vel: .65 }],
    felt: [{ step: 3, note: 'C4', len: 4 }],
    vox: [{ step: 0, note: 64, len: 4, lyric: '달' }, { step: 4, note: 67, len: 7, lyric: '빛' }],
    kit: { bd: 'x...x...x...x...' },
  } } },
  arrangement: [{ name: 'A', bars: 2, pattern: 'a' }],
};
const json_text = JSON.stringify(score);

test('ACID310 MCP discovers presets and paginated instruments, including vocal and clip examples', t => {
  const { request, call } = client(t);
  assert.equal(request('initialize').serverInfo.name, 'acid310');
  const names = request('tools/list').tools.map(t => t.name);
  assert.deepEqual(names.sort(), ['catalog', 'render', 'spec', 'stems', 'validate', 'yue2'].map(s => 'acid310_' + s));
  const catalog = call('catalog', { limit: 5 });
  assert.equal(catalog.instruments.length, 5);
  assert.equal(catalog.next, 5);
  assert.ok(catalog.presets.some(p => p.id === 'sample-d'));
  const captured = call('catalog', {engine:'sf2',query:'녹음'});
  assert.equal(captured.total,38);
  assert.ok(captured.instruments.every(p=>p.recorded && Number.isFinite(p.recordingTrimDb)));
  assert.deepEqual(call('catalog',{engine:'vocal'}).instruments[0].modes,['auto','chiaki','guide']);
  assert.ok(call('catalog', { engine: 'sf2', query: '피아노' }).instruments.some(p => p.preset === 'grand_piano'));
  assert.ok(call('catalog', { engine: 'studio' }).instruments.some(p => p.preset === 'felt_piano'));
  assert.equal(call('catalog', { engine: 'vocal' }).instruments[0].instrument, 'voice');
  assert.equal(call('catalog', { engine: 'audio' }).instruments[0].startBeat, 0);
  assert.equal(call('spec', { mode: 'preset', preset_id: 'sample-d' }).song.version, 'acid310.v1');
});

test('MCP validation preserves normalized lyrics, reports clips, imports MIDI and gives actionable errors', t => {
  const { root, call } = client(t);
  const parsed = call('validate', { json_text: 'score\n' + json_text, return_normalized: true });
  assert.equal(parsed.song.patterns.a.tracks.vox[0].lyric, '달');
  assert.equal(parsed.summary.vocal_tracks, 1);
  assert.deepEqual(parsed.summary.clip_ids, ['ambience']);
  assert.match(call('validate', { json_text: '{}' }, true).feedback_prompt, /title/);
  assert.match(call('render', { json_text }, true).error, /ambience/);
  assert.match(call('validate', { json_text, preset_id: 'sample-a' }, true).error, /exactly one/);
  const result = call('render', { json_text, formats: ['midi', 'ustx'], out_dir: '.', name: '../악보' });
  assert.equal(result.mode, 'offline-score');
  assert.equal(path.dirname(result.files.midi.path), root);
  const midi = readFileSync(result.files.midi.path);
  assert.equal(midi.subarray(0, 4).toString(), 'MThd');
  assert.match(readFileSync(result.files.ustx.path, 'utf8'), /lyric: "달"/);
  assert.equal(call('validate', { midi_path: result.files.midi.path, return_normalized: true }).song.bpm, 120);
  const repeat = call('render', { json_text, formats: ['midi'], out_dir: '.', name: '../악보' });
  assert.notEqual(repeat.files.midi.path, result.files.midi.path);
  assert.deepEqual(readFileSync(result.files.midi.path), midi);
});

test('MCP refuses paths outside configured roots, unsafe render options and unknown preset IDs', t => {
  const { root, call } = client(t);
  const args = { json_text, formats: ['midi'] };
  assert.match(call('render', { ...args, out_dir: '../outside' }, true).error, /ACID310_OUTPUT_ROOT/);
  assert.match(call('validate', { json_path: '../outside.json' }, true).error, /ACID310_INPUT_ROOT/);
  assert.match(call('render', { ...args, offline: false }, true).error, /argument/);
  assert.match(call('render', { ...args, formats: ['bogus'] }, true).error, /formats/);
  assert.match(call('spec', { mode: 'preset', preset_id: 'missing' }, true).error, /preset_id/);
  assert.match(call('stems', { ...args, mode: 'bus' }, true).error, /formats/);
  const abcRes = call('yue2', { preset_id: 'sample-d', out_dir: '.', name: 'blue-check', abc_only: true });
  assert.equal(abcRes.mode, 'yue2-abc-only');
  assert.equal(abcRes.hasVocal, true);
  assert.match(abcRes.abc, /V: Vocal/);
  assert.match(abcRes.abc, /"Cmaj7"/);
  assert.match(abcRes.lyrics, /파란불/);
  assert.ok(readFileSync(abcRes.files.abc.path, 'utf8').includes('Q:1/4=102'));
  if (process.platform !== 'win32') {
    symlinkSync(path.dirname(root), path.join(root, 'link'), 'dir');
    assert.match(call('render', { ...args, out_dir: 'link/subfolder' }, true).error, /ACID310_OUTPUT_ROOT/);
  }
});

test('MCP revision uses the given base, exports lossless JSON and rejects stale replies', t => {
  const { call, request } = client(t);
  const spec = args => request('tools/call',{name:'acid310_spec',arguments:args}).content[0].text;
  assert.match(spec({description:'빅비트',bars:16}),/driveMode/);
  const prompt = spec({mode:'revise',json_text,section:1,revision_request:'건반을 바꿔줘'});
  const ref = JSON.parse(prompt.split('\n').find(s=>s.startsWith('{"version":"acid310.edit"')));
  const edit_text = JSON.stringify({...ref,tracks:{keys:[[1,62,8,0.8]]}});
  const args = {json_text,edit_text};
  const check = call('validate',{...args,return_normalized:true});
  assert.deepEqual(check.song.patterns.a.tracks.keys[0].notes,[62]);
  assert.equal(check.song.patterns.a.tracks.vox[0].lyric,'달');
  const file = call('render',{...args,formats:['json'],out_dir:'.'}).files.json.path;
  assert.deepEqual(JSON.parse(readFileSync(file,'utf8')),check.song);
  assert.match(call('validate',{json_path:file,edit_text},true).errors[0],/악보가 다릅니다/);
  assert.equal(call('validate',{json_path:file}).valid,true);
});

async function saveProject(root) {
  const { packProject } = await import('../src/v4/project-archive.js');
  const mono = Float32Array.from({ length: 24000 }, (_, i) => .16 * Math.sin(2 * Math.PI * i / 110));
  const bytes = packProject(validateAndNormalizeV4Song(score).song, new Map([['ambience', [mono]]]));
  const name = '달빛.acid310.zip';
  writeFileSync(path.join(root, name), bytes);
  return { project_path: name };
}

test('MCP opens self-contained project archives and cleans staged WAVs even on failure', async t => {
  const { root, call } = client(t);
  const project = await saveProject(root);
  const parsed = call('validate', { ...project, return_normalized: true });
  assert.deepEqual(parsed.summary.embedded_clip_ids, ['ambience']);
  assert.equal(parsed.song.title, score.title);
  const exported = call('render', { ...project, formats: ['midi'] });
  assert.equal(exported.mode, 'offline-score');
  assert.match(call('validate', { project_path: '../outside.zip' }, true).error, /ACID310_INPUT_ROOT/);
  assert.match(call('validate', { ...project, json_text }, true).error, /exactly one/);
  assert.match(call('stems', { ...project, mode: 'track', track_ids: ['missing'] }, true).error, /inactive track/);
  assert.ok(!readdirSync(root).some(name => name.startsWith('acid310-project-')));
  const archive = readFileSync(path.join(root, project.project_path));
  writeFileSync(path.join(root, 'broken.zip'), archive.subarray(0, 1024));
  assert.ok(call('validate', { project_path: 'broken.zip' }, true).error);
});

// The standard suite remains Node-only. Enable this integration test where
// Python Playwright and Chromium are installed, including entirely offline hosts.
if (process.env.ACID310_RENDER_TEST === '1') test('MCP renders five aligned buses, selected tracks, master and score offline', async t => {
  const { root, call } = client(t);
  const tone = Float32Array.from({ length: 24000 }, (_, i) => .12 * Math.sin(2 * Math.PI * i / 100));
  writeFileSync(path.join(root, 'ambient.wav'), encodeStereoWav(tone, tone, 24000, 16));
  const args = { json_text, singer:'guide', audio_clips: { ambience: 'ambient.wav' } };
  const auto = call('render',{...args,singer:'auto',formats:['wav','json','midi','ustx','stems']});
  assert.deepEqual(auto.singers,[]);
  assert.deepEqual(auto.missing_vocals,['vox']);
  assert.deepEqual(auto.recorded_tracks,['keys','felt']);
  assert.ok(!auto.buses.includes('vocal'));
  assert.ok(auto.warnings.some(w=>w.includes('vox')));
  assert.ok(readFileSync(auto.files.ustx.path,'utf8').includes('달'));
  assert.equal(JSON.parse(readFileSync(auto.files.json.path,'utf8')).tracks[2].id,'vox');
  const out = call('render', { ...args, analyze: true, formats: ['wav', 'wav24', 'wav32', 'mp3', 'od', 'midi', 'ustx', 'stems', 'json'] });
  assert.equal(out.mode, 'offline-local');
  assert.equal(out.frames, 192000);
  assert.equal(out.sample_rate, 48000);
  assert.deepEqual(out.buses, ['opendaw', 'sf2', 'studio', 'vocal', 'audio']);
  assert.ok(Number.isFinite(out.lufs) && out.peak < 0);
  assert.equal(out.metrics.nonFinite, 0);
  assert.equal(out.analysis.sections.length, 1);
  assert.ok(Number.isFinite(out.analysis.buses.vocal.lufs));
  assert.ok(Math.abs(out.analysis.buses.audio.correlation - 1) < 1e-6);
  for (const file of Object.values(out.files)) assert.ok(file.bytes > 64, file.path);
  for (const [key, bits] of Object.entries({ wav: 16, wav24: 24, wav32: 32 })) {
    const data = readFileSync(out.files[key].path);
    assert.equal(data.readUInt16LE(34), bits);
    assert.equal(data.readUInt16LE(20), bits === 32 ? 3 : 1);
  }
  assert.equal(JSON.parse(readFileSync(out.files.json.path,'utf8')).title,score.title);
  const project = await saveProject(root);
  const subset = call('stems', { ...project, singer:'guide', mode: 'track', track_ids: ['vox', 'room', 'felt'] });
  assert.ok(!readdirSync(root).some(name => name.startsWith('acid310-project-')));
  assert.deepEqual(Object.keys(subset.files).sort(), ['tracks.felt', 'tracks.room', 'tracks.vox']);
  for (const file of [...out.buses.map(key => out.files['stems.' + key]), ...Object.values(subset.files)]) {
    const bytes = readFileSync(file.path);
    const offset = bytes.indexOf('data') + 8;
    assert.equal(bytes.length - offset, out.frames * 8);
    assert.ok(bytes.subarray(offset).some(Boolean));
    if (file.path.includes('room') || file.path.includes('bus-audio')) {
      assert.ok(bytes.subarray(offset, offset + 24000 * 8).every(x => x === 0), 'clip began before beat 1');
    }
  }
});

test('web-sized MCP requests review the score, replay mix edits and keep long repair prompts whole',t=>{
  const {call,request}=client(t);
  const v=call('validate',{json_text});
  assert.equal(v.review.sections.length,1);
  const msg=request('tools/call',{name:'acid310_spec',arguments:{json_text,mode:'revise',mix_only:true,revision_request:'킥을 정리해 줘.'}});
  const prompt=msg.content[0].text;
  const edit=JSON.parse(prompt.split('\n').find(line=>line.startsWith('{"version"')));
  assert.equal(edit.version,'acid310.mix');
  edit.tracks.kit={volume:-11,params:{tightness:.8}};
  const next=call('validate',{json_text,edit_text:JSON.stringify(edit),return_normalized:true});
  assert.equal(next.song.tracks.find(t=>t.id==='kit').params.tightness,.8);
  const wrong='{"title":"'+('a'.repeat(17000))+'","end":"original-end"}';
  const failed=call('validate',{json_text:wrong},true);
  assert.ok(failed.feedback_prompt.endsWith(wrong));
});
