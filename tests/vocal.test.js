import test from 'node:test';
import assert from 'node:assert/strict';
import { compileToTimeline } from '../src/v4/v4-compiler.js';
import { validateAndNormalizeV4Song } from '../src/v4/v4-schema.js';
import { measureStereoMetrics } from '../src/v4/v4-wav.js';
import { exportUstx, renderVocals } from '../src/v4/vocal.js';
import { mixStereoTrack } from '../src/v4/vocal-mixer.js';
import { renderAudioClips } from '../src/v4/studio-mix.js';

const voice = { id: 'vox', engine: 'vocal', instrument: 'voice', volume: -8 };
const note = { step: 0, note: 'A4', len: 8, lyric: '아' };
function project(events = [note], track = {}) {
  return {
    title: '창문 너머', key: 'A', scale: 'minor', bpm: 120, swing: .5,
    tracks: [{ ...voice, ...track }],
    patterns: { verse: { bars: 2, tracks: { vox: events } } },
    arrangement: [{ pattern: 'verse', bars: 2 }],
  };
}
function normalize(score) {
  const { song, errors } = validateAndNormalizeV4Song(score);
  assert.deepEqual(errors, []);
  return song;
}
const render = (song, rate) => renderVocals(song, compileToTimeline(song), rate, undefined, 'guide');
const rms = a => Math.sqrt(a.reduce((sum, x) => sum + x * x, 0) / a.length);

test('vocal score keeps lyrics, defaults and enforces one note per singer', () => {
  const song = normalize(project([{ ...note, lyric: ' 바 ' }, { ...note, step: 8, lyric: undefined }]));
  assert.deepEqual(compileToTimeline(song).tracks[0].notes.map(n => n.lyric), ['바', '아']);
  assert.deepEqual(song.tracks[0].params, { tone: .48, breath: .15, vibrato: .32 });
  for (const events of [
    [{ ...note, lyric: ' ' }], [{ ...note, lyric: {} }], [{ ...note, lyric: 'a'.repeat(65) }],
    [{ step: 0, notes: [60, 64], lyric: '화' }], [note, { ...note, step: 4 }],
  ]) assert.equal(validateAndNormalizeV4Song(project(events)).valid, false);
  assert.equal(validateAndNormalizeV4Song(project([note], { params: { tone: 1.1 } })).valid, false);
});

test('dry singer is deterministic, pitched, time bounded, and retains dynamics', () => {
  const rate = 48000;
  const song = normalize(project([note, { ...note, step: 16, vel: .41 }], { params: { vibrato: 0 } }));
  const [left, right] = render(song, rate);
  assert.equal(left.length, 4 * rate);
  assert.deepEqual(left, right);
  assert.deepEqual(left, render(song, rate)[0]);
  assert.equal(left[0], 0);
  assert.ok(left.subarray(rate - 1, rate * 2).every(x => x === 0));
  const strong = left.subarray(12000, 36000);
  const soft = left.subarray(108000, 132000);
  assert.ok(Math.abs(rms(soft) / rms(strong) - .5) < .02);
  const metrics = measureStereoMetrics(strong, strong, rate);
  assert.ok(metrics.lufs > -24 && metrics.lufs < -17);
  assert.equal(metrics.clipped, false);
  const period = Math.round(rate / 440);
  const shifted = strong.subarray(period).map((x, i) => x - strong[i]);
  assert.ok(rms(shifted) < rms(strong) * .12, 'pitch drifted from A4');
});

test('Hangul, transliteration and melisma shape audio, not just the exported text', () => {
  const line = (first, second = '+') => render(normalize(project([
    { ...note, lyric: first }, { ...note, step: 8, lyric: second, note: 'C5' },
  ])), 12000)[0];
  const a = line('아');
  const i = line('이');
  const b = line('비');
  assert.ok(rms(a.slice(2000, 5000).map((x, n) => x - i[n + 2000])) > .02);
  assert.ok(rms(b.slice(0, 900).map((x, n) => x - i[n])) > .015);
  assert.deepEqual(line('나'), line('na'));
  assert.deepEqual(line('이', '이'), i);
  assert.ok(rms(i.subarray(11950, 12050)) > .02);
  assert.ok(i.every(Number.isFinite));
});

test('silent tracks, solo and pan are respected', () => {
  const song = normalize(project([note], { pan: -1 }));
  const [left, right] = render(song, 8000);
  assert.ok(rms(left) > .02);
  assert.equal(rms(right), 0);
  song.tracks[0].mute = true;
  assert.equal(render(song, 8000), null);
  song.tracks[0].mute = false;
  song.tracks.push({ id: 'piano', engine: 'sf2', preset: 'grand_piano', solo: true });
  assert.equal(render(song, 8000), null);
  const silent = normalize(project([]));
  assert.equal(render(silent, 8000), null);
  assert.throws(() => exportUstx(silent), /보컬/);
});

test('returning a stereo vocal stem in place of a muted guide preserves every frame', () => {
  const score = project([{ ...note, step: 4, lyric: '별' }], { reverbSend: .3, pan: -.1 });
  score.arrangement[0].automation = [{ track: 'vox', param: 'volume', from: -8, to: -5 }];
  const rate = 48000;
  const vocal = render(normalize(score), rate);
  score.tracks[0].mute = true;
  score.tracks.push({ id: 'audio', engine: 'audio', clipId: 'return', volume: 0, fadeInSec: 0, fadeOutSec: 0 });
  const song = normalize(score);
  song.tracks = song.tracks.filter(t => !t.mute);
  const timeline = compileToTimeline(song);
  const returned = renderAudioClips(song, timeline, new Map([['return', vocal]]), rate);
  assert.deepEqual(returned, vocal);
});

test('USTX uses absolute swing endpoints at 480 PPQN, separate parts and safe UTF-8 lyrics', () => {
  const score = project([{ ...note, len: 1, lyric: '빛' }, { ...note, step: 1, len: 3, lyric: '+' }]);
  score.swing = .6;
  score.title = '곡 "\ntracks: []';
  score.tracks.unshift({ id: 'p', engine: 'sf2', preset: 'grand_piano' });
  score.tracks.push({ ...voice, id: 'duet', mute: true, pan: .23 });
  score.patterns.verse.tracks.duet = [{ ...note, lyric: 'yes' }];
  const song = normalize(score);
  const text = exportUstx(song);
  assert.equal(text, exportUstx(song, compileToTimeline(song)));
  assert.ok(text.startsWith('ustx_version: "0.6"'));
  assert.ok(text.includes('name: ' + JSON.stringify(score.title)));
  assert.match(text, /resolution: 480\nkey: 0/);
  assert.match(text, /bpm: 120/);
  assert.match(text, /mute: true\s+solo: false\s+volume: -8\s+pan: 23/);
  assert.match(text, /position: 0\s+duration: 144\s+tone: 69\s+lyric: "빛"/);
  assert.match(text, /position: 144\s+duration: 336\s+tone: 69\s+lyric: "\+"/);
  assert.match(text, /track_no: 1[\s\S]+lyric: "yes"/);
  assert.equal(text.match(/track_no:/g).length, 2);
  assert.throws(() => exportUstx(normalize(project([
    { ...note, len: .01 }, { ...note, step: .01 },
  ]))), /10틱/);
});

test('shared audio strip retains centered stereo and applies volume in dB, sidechain, and ping-pong delay', () => {
  const run = (track = {}, automation = [], source = [a, b]) => mixStereoTrack(source,
    [new Float32Array(8000), new Float32Array(8000)], { volume: 0, ...track }, { automation },
    { bpm: 120, delay: { beats: .5, gain: 0, feedback: .5 } }, { kicks: [{ sec: 0 }] }, 8000);
  const a = new Float32Array(8000).fill(.25);
  const b = new Float32Array(8000).fill(-.3);
  assert.deepEqual(run(), [a, b]);
  const [ramp] = run({}, [{ param: 'volume', from: -24, to: 0, start: { sec: 0 }, end: { sec: .5 } }]);
  assert.ok(ramp[0] < .02 && ramp[2000] < .065 && ramp[6000] > .249);
  const [duck] = run({ sidechain: 1 });
  assert.ok(duck[0] < .05 && duck[5000] > .249);
  const pulse = new Float32Array(8000);
  pulse[0] = .75;
  const [dl, dr] = run({ delaySend: 1 }, [], [pulse, new Float32Array(8000)]);
  assert.equal(dl[2000], .75);
  assert.equal(dr[4000], .375);
  assert.throws(() => run({}, [], [pulse.slice(1)]), /프레임/);
});

test('automated filter, drive, reverb and chorus stay finite at low and high sample rates', () => {
  const score = project([note], { reverbSend: .8, chorusSend: .7, filterResonance: 1 });
  score.arrangement[0].automation = ['cutoff', 'drive', 'delaySend'].map(param => ({
    track: 'vox', param, from: 1, to: 0,
  }));
  for (const rate of [8000, 96000]) {
    const [l, r] = render(normalize(score), rate);
    assert.ok(l.every(Number.isFinite) && r.every(Number.isFinite));
    assert.ok(rms(l.subarray(rate, rate * 1.2)) > 1e-5);
    assert.ok(rms(l.subarray(rate / 2, rate).map((x, i) => x - r[i + rate / 2])) > .001);
  }
});
