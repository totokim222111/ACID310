import assert from 'node:assert/strict';
import test from 'node:test';
import { renderInstruments, STUDIO_INSTRUMENTS } from '../src/v4/studio-instruments.js';
import { validateAndNormalizeV4Song } from '../src/v4/v4-schema.js';
import { compileToTimeline } from '../src/v4/v4-compiler.js';
import { measureStereoMetrics, measureTruePeakDb } from '../src/v4/v4-wav.js';

const sounds = Object.keys(STUDIO_INSTRUMENTS);
const phrase = [[0, .76], [4, .84], [7, .90], [12, .80], [7, .82]];
function score(preset, mode, extra = {}) {
  const root = preset === 'velvet_sub' ? 36 : 60;
  const events = mode === 'phrase'
    ? phrase.map(([interval, vel], j) => ({ step: j * 4, note: root + interval, vel, len: j === 4 ? 12 : 3.6 }))
    : [{ step: 0, note: root, vel: mode === 'soft' ? .4 : .82, len: 12 }];
  const result = validateAndNormalizeV4Song({
    title: 'Probe', bpm: 120, version: 'acid310.v1',
    tracks: [{ id: 'probe', engine: 'studio', preset, volume: -8, pan: 0, ...extra }],
    patterns: { p: { bars: mode === 'phrase' ? 2 : 1, tracks: { probe: events } } },
    arrangement: [{ pattern: 'p', bars: mode === 'phrase' ? 2 : 1 }],
  });
  assert.ok(result.valid, result.errors.join('\n'));
  return result.song;
}
const render = (song, rate = 48000) => renderInstruments(song, compileToTimeline(song), rate);

test('eleven native instruments meet the same solo and phrase calibration targets without mastering', (t) => {
  assert.equal(sounds.length, 11);
  for (const preset of sounds) {
    const values = [];
    for (const mode of ['solo', 'phrase']) {
      const audio = render(score(preset, mode));
      const { lufs, peakDbfs, nonFinite } = measureStereoMetrics(...audio);
      const truePeak = measureTruePeakDb(...audio);
      values.push([lufs, peakDbfs, truePeak].map(n => n.toFixed(2)).join(' / '));
      assert.equal(nonFinite, 0);
      assert.ok(lufs >= -27 && lufs <= -24, preset + ' ' + mode + ': ' + lufs);
      assert.ok(truePeak < -9, preset + ' ' + mode + ': ' + truePeak);
      assert.equal(audio[0].length, mode === 'solo' ? 96000 : 192000);
      assert.equal(audio[1].length, audio[0].length);
    }
    t.diagnostic(preset + ' LUFS / dBFS / dBTP — ' + values.join('  |  '));
  }
});

test('native voices respond to touch, preserve mono sub and render deterministic stereo', () => {
  for (const preset of sounds) {
    const normal = score(preset, 'solo');
    const full = render(normal, 24000);
    const soft = render(score(preset, 'soft'), 24000);
    assert.deepEqual(full, render(normal, 24000));
    assert.ok(measureStereoMetrics(...full, 24000).lufs - measureStereoMetrics(...soft, 24000).lufs > 5, preset);
    assert.equal(full[0].some((v, i) => Math.abs(v - full[1][i]) > .001), preset !== 'velvet_sub');
    assert.ok(full.every(channel => Math.abs(channel[0]) < 1e-8 && Math.abs(channel.at(-1)) < 1e-8));
  }
});

test('studio rack honors mute, solo, pan and humanization in the shared channel strip', () => {
  assert.equal(render(score('felt_piano', 'solo', { mute: true })), null);
  const song = score('prism_pad', 'phrase', { pan: -1, humanize: { seed: 11, timingMs: 11, velocity: .05 } });
  const [l, r] = render(song, 16000);
  assert.ok(l.some(v => v !== 0));
  assert.ok(r.every(v => v === 0));
  assert.deepEqual(l, render(song, 16000)[0]);
  song.tracks.push({ ...song.tracks[0], id: 'other', solo: true });
  assert.equal(render(song), null);
});

test('dense score and different sample rates preserve finite bounded, declicked frames', () => {
  const song = score('clock_celesta', 'solo');
  const notes = Array.from({ length: 48 }, (_, i) => ({
    pitch: 43 + i, velocity: .82, sec: i * .006, end: { sec: .9 },
  }));
  for (const rate of [8000, 44100, 96000]) {
    const audio = renderInstruments(song, { durationSec: 1, tracks: [{ id: 'probe', notes }] }, rate);
    for (const channel of audio) {
      assert.equal(channel.length, rate);
      assert.ok(channel.every(Number.isFinite));
      assert.equal(Math.abs(channel.at(-1)), 0);
    }
  }
});
