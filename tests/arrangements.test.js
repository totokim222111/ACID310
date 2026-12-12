import test from 'node:test';
import assert from 'node:assert/strict';
import { STUDIO_PRESETS, V4_PRESETS, getV4Preset } from '../src/v4/v4-presets.js';
import { buildLlmPrompt, buildRevisionPrompt } from '../src/v4/v4-prompt.js';
import { extractJsonFromText, validateAndNormalizeV4Song } from '../src/v4/v4-schema.js';
import { compileToTimeline } from '../src/v4/v4-compiler.js';
import { exportUstx, renderVocals } from '../src/v4/vocal.js';
import { masterBuses } from '../src/v4/studio-mix.js';
import { STUDIO_INSTRUMENTS, renderInstruments } from '../src/v4/studio-instruments.js';
import { SF2_PRESETS, isDrumTrack } from '../src/v4/v4-catalog.js';

function check(input) {
  const result = validateAndNormalizeV4Song(input);
  assert.equal(result.valid, true, result.errors.join('\n'));
  assert.deepEqual(result.warnings, []);
  return result;
}

test('ACID310 demos round-trip as editable scores and leave v4 source masters untouched', () => {
  assert.deepEqual(STUDIO_PRESETS.map(p => p.id), ['sample-a', 'sample-b', 'sample-c', 'sample-d', 'sample-e', 'sample-f',
    'letters', 'shallows', 'pressure', 'paper-moon', 'carousel']);
  for (const preset of V4_PRESETS) assert.equal(preset.song.master.targetLufs, undefined);
  for (const p of STUDIO_PRESETS) {
    const { song, stats } = check(JSON.parse(JSON.stringify(p.song)));
    assert.equal(getV4Preset(p.id), p);
    assert.equal(stats.totalBars, p.bars);
    assert.equal(song.bpm, p.bpm);
    assert.ok(Number.isFinite(song.master.targetLufs));
    assert.deepEqual(check(song).song, song);
  }
});

test('Studio pieces contain section changes, expressive dynamics, playable ranges and time for tails', () => {
  for (const p of STUDIO_PRESETS.slice(3)) {
    const { song, stats } = check(p.song);
    assert.ok(stats.dynamicVariety > .4);
    assert.ok(new Set(song.arrangement.map(s => s.pattern)).size >= 5);
    const timeline = compileToTimeline(song);
    const texture = timeline.sections.map(({ start, end }) =>
      timeline.tracks.filter(t => t.notes.some(n => n.beat >= start.beat && n.beat < end.beat)).map(t => t.id).join(','));
    assert.ok(new Set(texture).size >= 3);
    for (const track of song.tracks) {
      const lane = timeline.tracks.find(t => t.id === track.id);
      assert.ok(lane.notes.length, track.id);
      for (const n of lane.notes) {
        assert.ok(n.end.sec > n.sec && n.end.sec < timeline.durationSec - .35, track.id);
        if (track.engine !== 'sf2' || isDrumTrack(track)) continue;
        const [lo, hi] = SF2_PRESETS[track.preset].range;
        assert.ok(lo <= n.pitch && n.pitch <= hi, p.id + ' ' + track.id + ' ' + n.pitch);
      }
    }
  }
});

test('Korean duet keeps syllables and continuous melisma through the compiler and USTX', () => {
  const { song } = check(getV4Preset('sample-d').song);
  const timeline = compileToTimeline(song);
  const lines = timeline.tracks.filter(t => t.engine === 'vocal');
  assert.equal(lines.length, 2);
  assert.match(lines[0].notes.map(n => n.lyric).join(''), /파란불이켜지면내가먼저달려갈게/);
  for (const { notes } of lines) {
    for (const [i, n] of notes.entries()) {
      assert.match(n.lyric, /^[가-힣+]$/u);
      if (i) assert.ok(n.beat >= notes[i - 1].end.beat);
      if (n.lyric === '+') assert.equal(n.ppqn, notes[i - 1].end.ppqn);
    }
  }
  const ustx = exportUstx(song, timeline);
  assert.deepEqual([...ustx.matchAll(/lyric: "([^"]+)"/g)].map(m=>m[1]).filter(l=>l!=='[AP]'),
    lines.flatMap(lane=>lane.notes.map(n=>n.lyric)));
  assert.ok(ustx.match(/lyric: "\[AP\]"/g).length>2);
});

test('prompt examples normalize, distinguish numeric chords and explain external clips', () => {
  const vocal = buildLlmPrompt({ description: '한국어 가사와 하모니', bars: 256 });
  const { song, stats } = check(extractJsonFromText(vocal));
  assert.equal(song.version, 'acid310.v1');
  assert.equal(stats.vocalTrackCount, 1);
  assert.equal(stats.totalBars, 8);
  assert.equal(song.patterns.intro.tracks.saw[1].notes.length, 4);
  assert.equal(song.patterns.variation.tracks.saw[1].notes.length, 4);
  for (const field of ['clipId', 'startBeat', 'targetLufs', 'humanize', 'lyric']) assert.ok(vocal.includes(field));
  for (const id of Object.keys(STUDIO_INSTRUMENTS)) assert.ok(vocal.includes(id));
  const instrumental = buildLlmPrompt({ description: '보컬 없이 피아노 중심의 연주곡' });
  assert.equal(check(extractJsonFromText(instrumental)).stats.vocalTrackCount, 0);
  assert.match(vocal, /86 BPM/);
  assert.match(buildLlmPrompt({ bars: 1 }), /정확히 1마디/);
  assert.match(buildLlmPrompt({ lengthMode: 'seconds', targetSeconds: 720 }), /720초/);
  assert.throws(() => buildLlmPrompt({ lengthMode: 'seconds', targetSeconds: 721 }), RangeError);
  assert.throws(() => buildLlmPrompt({ bars: 257 }), RangeError);
  assert.throws(() => buildRevisionPrompt([], '조옮김'), TypeError);
  const revised = buildRevisionPrompt(song, '후렴에 화음 추가');
  assert.match(revised, /후렴에 화음 추가/);
  assert.deepEqual(check(extractJsonFromText(revised)).song, song);
});

test('the composition guide contains a playable two-bar project', async () => {
  const { readFile } = await import('node:fs/promises');
  const guide = await readFile(new URL('../docs/composition.md', import.meta.url), 'utf8');
  const { stats, song } = check(extractJsonFromText(guide));
  assert.equal(stats.totalBars, 2);
  assert.equal(stats.vocalTrackCount, 1);
  assert.equal(stats.studioTrackCount, 1);
  const timeline = compileToTimeline(song);
  assert.ok(timeline.tracks.every(lane => lane.notes.length > 0));
  const rate = 24000;
  const stems = [renderInstruments(song, timeline, rate), renderVocals(song, timeline, rate, undefined, 'guide')];
  for (const stem of stems) assert.ok(stem[0].some(sample => Math.abs(sample) > .01));
  const { metrics } = masterBuses(stems, song.master, Math.ceil(timeline.durationSec * rate), rate);
  assert.equal(metrics.nonFinite, 0);
  assert.ok(metrics.truePeakDbtp <= song.master.ceilingDb + 1e-5);
  assert.ok(Math.abs(metrics.lufs - song.master.targetLufs) < .25);
});
