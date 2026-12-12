import test from 'node:test';
import pkg from '../package.json' with {type:'json'};
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import { compileToTimeline, isTrackAudible } from '../src/v4/v4-compiler.js';
import { validateAndNormalizeV4Song } from '../src/v4/v4-schema.js';
import { getV4Preset } from '../src/v4/v4-presets.js';
import { encodeStereoWav, measureTruePeakDb } from '../src/v4/v4-wav.js';
import { masterBuses, renderAudioClips } from '../src/v4/studio-mix.js';
import { startHttpServer } from '../src/server/http-server.js';

const valid = score => {
  const result = validateAndNormalizeV4Song(score);
  assert.ok(result.valid, result.errors.join(' '));
  return result.song;
};
const sample = () => structuredClone(getV4Preset('sample-b').song);
const rate = 48000;

test('seeded expression stays stable across edits, sections, solo and mute', () => {
  const input = sample();
  const lead = input.tracks.find(t => t.id === 'lead');
  lead.humanize = { timingMs: 18, velocity: .1, seed: 910 };
  lead.solo = true;
  const song = valid(input);
  const onlyLead = { ...song, tracks: song.tracks.filter(t => isTrackAudible(song, t)) };
  const timeline = compileToTimeline(onlyLead);
  assert.equal(timeline.tracks.length, 1);
  assert.equal(timeline.kicks.length, 0);
  assert.deepEqual(timeline.tracks[0], compileToTimeline(song).tracks.find(t => t.id === 'lead'));
  assert.ok(timeline.tracks[0].notes.every(n => n.sec >= 0 && n.sec < n.end.sec &&
    n.end.sec <= timeline.durationSec && n.velocity > 0 && n.velocity <= 1));
  lead.humanize.seed++;
  assert.notDeepEqual(timeline.tracks[0], compileToTimeline(valid(input)).tracks.find(t => t.id === 'lead'));
  lead.mute = true;
  const muted = valid(input);
  assert.equal(muted.tracks.filter(t => isTrackAudible(muted, t)).length, muted.tracks.length - 1);
  assert.doesNotThrow(() => compileToTimeline({ ...muted, tracks: [] }));
});

test('audio offset, start beat and source length are sample-accurate; missing clips fail explicitly', () => {
  const input = { title:'Clip', bpm:120, tracks:[{ id:'vox', engine:'audio', clipId:'take1', startBeat:1,
    volume:0, offsetSec:.125, lengthSec:.1, fadeInSec:0, fadeOutSec:0 }],
    patterns:{ a:{bars:1, tracks:{}} }, arrangement:[{pattern:'a',bars:1}] };
  const song = valid(input);
  const time = compileToTimeline(song);
  const src = Float32Array.from({length:rate}, (_,i) => i / rate);
  assert.throws(() => renderAudioClips(song,time,new Map(),rate), /take1/);
  const out = renderAudioClips(song,time,new Map([['take1',[src,src]]]),rate);
  assert.equal(out[0].length, 96000);
  assert.equal(out[0][23999], 0);
  assert.equal(out[1][24000], src[6000]);
  assert.equal(out[0][28799], src[10799]);
  assert.equal(out[0][28800], 0);
  input.tracks[0].clipId = '../take.wav';
  assert.equal(validateAndNormalizeV4Song(input).valid, false);
});

test('linked limiter controls true peaks; one song gain preserves quieter sections, silence and floating headroom', () => {
  const tone = Float32Array.from({length:rate}, (_, i) => Math.sin(2*Math.PI*997*i/rate) * (i < rate/2 ? .08 : .16));
  const settings = {gain:0, targetLufs:-18, ceilingDb:-1.2};
  const {master,metrics} = masterBuses([[tone,tone]],settings,rate,rate);
  assert.ok(Math.abs(metrics.lufs + 18) < .05);
  assert.ok(Math.abs(master[0][12500] / tone[12500] - master[0][36500] / tone[36500]) < .00001);
  const hot = Float32Array.from(tone, (v,i) => i % 4001 === 0 ? -3 : v * 2);
  const limited = masterBuses([[hot,hot]],{ gain:1, ceilingDb:-1.2 },rate,rate);
  assert.ok(measureTruePeakDb(...limited.master) <= -1.19999);
  assert.ok(limited.metrics.gainReductionDb > 9);
  assert.equal(limited.metrics.clipped, false);
  const silence = masterBuses([],settings,rate,rate);
  assert.equal(silence.metrics.matchDb,0);
  assert.equal(silence.metrics.lufs,-Infinity);
  const wav = Buffer.from(encodeStereoWav(hot,hot,rate,32));
  assert.equal(wav.readFloatLE(wav.indexOf('data') + 8), -3);
  hot[34] = NaN;
  assert.throws(() => masterBuses([[hot,tone]],settings,rate,rate), /샘플/);
});

test('ACID310 HTTP discovery, presets and normalized validation share the same catalog', async t => {
  const server = await startHttpServer({port:0,host:'127.0.0.1'});
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const base = 'http://127.0.0.1:' + server.address().port;
  const get = async path => (await fetch(base + path)).json();
  assert.deepEqual(await get('/api/health'),{ok:true,service:'acid310',version:pkg.version});
  assert.equal(Object.keys((await get('/api/310/catalog')).studio).length,11);
  const {presets} = await get('/api/310/presets');
  assert.deepEqual(presets[3],await get('/api/310/presets/sample-d'));
  const response = await fetch(base+'/api/310/validate',{ method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({song:presets[3].song}) });
  assert.equal((await response.json()).stats.vocalTrackCount,2);
  const text=readFileSync(new URL('../docs/returns/7/luna-moon-final.reply.txt',import.meta.url),'utf8');
  const diagnostic=await fetch(base+'/api/310/validate',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({text})});
  assert.equal(diagnostic.status,422);
  const {song,syntax_fix}=await diagnostic.json();
  assert.equal(song,null);
  assert.equal(syntax_fix.fields.length,1);
  assert.equal(text[syntax_fix.fields[0].index],'}');
  assert.equal((await fetch(base+'/v4/vendor/acid310-sdk.js',{ method:'HEAD' })).status,200);
});
