import test from 'node:test';
import assert from 'node:assert/strict';
import { STUDIO_PRESETS } from '../src/v4/v4-presets.js';
import { importMidi } from '../src/v4/midi-import.js';
import { exportV4Midi } from '../src/v4/v4-midi.js';
import { compileToTimeline } from '../src/v4/v4-compiler.js';
import { isDrumTrack } from '../src/v4/v4-catalog.js';
import { validateAndNormalizeV4Song } from '../src/v4/v4-schema.js';

const vlq = (n) => n < 128 ? [n] : [...vlq(n >> 7).map((b) => b | 128), n & 127];
const track = (...events) => {
  const data = Buffer.from([...events.flat(), 0, 255, 47, 0]);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(data.length);
  return Buffer.concat([Buffer.from('MTrk'), size, data]);
};
const midi = (...chunks) => Buffer.concat([
  Buffer.from('MThd'), Buffer.from([0, 0, 0, 6, 0, Number(chunks.length > 1), 0, chunks.length, 0, 96]), ...chunks,
]);

test('SMF 0 separates channels and patches, decodes running status, chords, pedal and zero-velocity offs', () => {
  const data = midi(track(
    [0, 0xc0, 4], [0, 0xb0, 10, 32], [0, 64, 127],
    [0, 0x90, 60, 64], [0, 64, 95], [0, 0x99, 36, 120], [15, 36, 0],
    [9, 0x90, 60, 0], [0, 64, 0], [72, 0xb0, 64, 0],
    [0, 0xc0, 73], [0, 0x90, 72, 108], [96, 0x80, 72, 0],
  ));
  const { song, warnings } = importMidi(data, { title: '밴드' });
  assert.equal(song.title, '밴드');
  assert.deepEqual(warnings, []);
  assert.deepEqual(song.tracks.map((t) => t.preset), ['rhodes', 'sf2_drums_standard', 'flute']);
  assert.equal(song.tracks[0].pan, -.5);
  const [keys, drums, lead] = compileToTimeline(song).tracks;
  assert.deepEqual(keys.notes.map((n) => [n.pitch, n.end.sec]), [[60, .5], [64, .5]]);
  assert.equal(drums.notes[0].velocity, 120 / 127);
  assert.equal(lead.notes[0].sec, .5);
});

test('SMF 1 projects changing tempo onto one grid, handles long delta times and non-4/4', () => {
  const data = midi(
    track([0, 255, 88, 4, 3, 2, 24, 8], [0, 255, 81, 3, 7, 161, 32],
      [96, 255, 81, 3, 15, 66, 64]),
    track([0, 144, 64, 100], [...vlq(288), 128, 64, 0]),
  );
  const { song, warnings } = importMidi(new Uint8Array(data).buffer);
  assert.equal(song.bpm, 120);
  assert.equal(compileToTimeline(song).tracks[0].notes[0].end.sec, 2.5);
  assert.ok(warnings.some((w) => w.includes('4/4')));
  assert.ok(warnings.some((w) => w.includes('템포')));
});

test('import prefers clean boundaries over re-triggering sustained notes at bar 16', () => {
  const result = importMidi(midi(track(
    [0, 255, 6, 1, 65], [0, 144, 52, 100], [...vlq(16 * 384 + 1), 128, 52, 0],
    [...vlq(2 * 384), 144, 55, 80], [48, 128, 55, 0],
  )));
  assert.equal(result.song.arrangement[0].name, 'A');
  assert.deepEqual(result.song.arrangement.map((s) => s.bars), [17, 2]);
  assert.equal(compileToTimeline(result.song).tracks[0].notes.length, 2);
});

test('export omits audio, muted and unsoloed tracks; Korean text, key and section markers round-trip', () => {
  const raw = {
    version: 'acid310.v1', title: '노래', bpm: 120, key: 'Eb', scale: 'minor',
    tracks: [
      { id: 'v', engine: 'vocal', instrument: 'voice', label: '목소리', solo: true },
      { id: 'a', engine: 'audio', clipId: 'take', solo: true },
      { id: 'p', engine: 'sf2', preset: 'grand_piano', mute: true, solo: true },
      { id: 'q', engine: 'sf2', preset: 'strings' },
    ],
    patterns: { verse: { bars: 1, tracks: {
      v: [{ step: 0, len: 3, note: 63, lyric: '노' }, { step: 4.25, len: 2, note: 65, lyric: '래' }],
      p: [{ step: 0, note: 71 }], q: [{ step: 2, note: 60 }],
    } } },
    arrangement: [{ name: '전반', pattern: 'verse', bars: 1 }, { name: '후반', pattern: 'verse', bars: 1 }],
  };
  const result = validateAndNormalizeV4Song(raw);
  assert.ok(result.valid, result.errors.join('\n'));
  const bytes = exportV4Midi(result.song);
  assert.equal(new DataView(bytes.buffer).getUint16(10), 2);
  const { song } = importMidi(bytes);
  assert.equal(song.title, '노래');
  assert.equal(song.key, 'Eb');
  assert.equal(song.scale, 'minor');
  assert.equal(song.tracks[0].label, '목소리');
  assert.equal(song.tracks[0].engine, 'vocal');
  assert.deepEqual(song.arrangement.map((s) => s.name), ['전반', '후반']);
  assert.deepEqual(compileToTimeline(song).tracks[0].notes.map((n) => [n.lyric, n.step]),
    [['노', 0], ['래', 4.25], ['노', 16], ['래', 20.25]]);
});

test('32 melodic parts and additional GS drum kits get unique port/channel pairs', () => {
  for (const drumCount of [0, 1, 3, 32]) {
    const tracks = Array.from({ length: 32 }, (_, i) => ({
      id: 't' + i, engine: 'sf2', preset: i < drumCount ? 'sf2_drums_brush' : 'rhodes',
    }));
    const result = validateAndNormalizeV4Song({
      version: 'acid310.v1', title: 'Ports', bpm: 120, tracks,
      patterns: { seq: { bars: 2, tracks: Object.fromEntries(tracks.map((t) =>
        [t.id, [{ step: 0, note: 44, len: 2 }]])) } },
      arrangement: [{ pattern: 'seq', bars: 2 }],
    });
    assert.ok(result.valid, result.errors.join('\n'));
    const bytes = Buffer.from(exportV4Midi(result.song));
    const routes = new Set();
    let pos = 14;
    for (let i = 0; i <= tracks.length; i++) {
      const size = bytes.readUInt32BE(pos + 4);
      const chunk = bytes.subarray(pos + 8, pos + 8 + size);
      pos += size + 8;
      if (!i) continue;
      const port = chunk[chunk.indexOf(Buffer.from([255, 33, 1])) + 3];
      const channel = chunk.find((b) => (b & 240) === 192) & 15;
      routes.add(port + '/' + channel);
    }
    assert.equal(routes.size, 32);
    const imported = importMidi(bytes).song;
    assert.equal(imported.tracks.filter(isDrumTrack).length, drumCount);
  }
});

test('parser rejects broken chunks, unsupported formats, illegal status, overlong deltas and unbounded timelines', () => {
  const empty = midi(track());
  assert.throws(() => importMidi(empty), /음표가 없습니다/);
  const broken = Buffer.from(empty);
  broken[8 + 1] = 2;
  assert.throws(() => importMidi(broken), /형식/);
  broken[9] = 0;
  broken[12] = 128;
  assert.throws(() => importMidi(broken), /SMPTE/);
  assert.throws(() => importMidi(empty.subarray(0, -1)), /잘렸/);
  assert.throws(() => importMidi(midi(track([0, 144, 65, 128]))), /7비트/);
  assert.throws(() => importMidi(midi(track([0, 144, 62, 90, 0, 255, 1, 0, 0, 62, 0]))), /러닝/);
  assert.throws(() => importMidi(midi(track([128, 128, 128, 128, 0]))), /4바이트/);
  assert.throws(() => importMidi(midi(track([0, 144, 65, 100, ...vlq(300 * 384), 128, 65, 0]))), /256/);
});

test('Korean legacy lyrics, CC expression and banked patches use a one-bar arrangement', () => {
  const bytes = midi(track(
    [0, 0xff, 0x05, 2, 0xb0, 0xa1], [0, 144, 60, 100], [24, 128, 60, 0],
    [0, 177, 0, 8], [0, 193, 38], [0, 145, 36, 112], [24, 129, 36, 0],
    [0, 177, 11, 0], [0, 145, 38, 112], [24, 129, 38, 0],
    [0, 177, 11, 63], [0, 145, 40, 112], [24, 129, 40, 0],
  ));
  const { song, warnings } = importMidi(bytes);
  assert.ok(warnings.some((w) => w.includes('EUC-KR')));
  assert.equal(song.arrangement[0].bars, 1);
  assert.equal(song.patterns.part1.tracks.midi1[0].lyric, '가');
  assert.equal(song.tracks[1].preset, 'acid_bass_sf2');
  const bass = song.patterns.part1.tracks.midi2;
  assert.equal(bass.length, 2);
  assert.ok(Math.abs(bass[1].vel / bass[0].vel - 63 / 127) < 1e-6);
});

test('all studio arrangements retain note-on ticks, pitches, syllables and bar counts through a MIDI round trip', () => {
  // Events within the same MIDI tick may have been humanized by fractions of a tick.
  const signature = (timeline) => timeline.tracks.map((t) =>
    t.notes.map((n) => [n.ppqn, n.pitch, n.lyric]).sort((a, b) => a[0] - b[0] || a[1] - b[1]));
  for (const preset of STUDIO_PRESETS) {
    const { song } = validateAndNormalizeV4Song(preset.song);
    const original = compileToTimeline(song);
    const restored = compileToTimeline(importMidi(exportV4Midi(song)).song);
    assert.equal(restored.totalBars, original.totalBars, preset.id);
    assert.deepEqual(signature(restored), signature(original), preset.id);
  }
});

test('small legato overlaps preserve lyrics while actual chords remain polyphonic', () => {
  const { song, warnings } = importMidi(midi(
    track([0, 255, 5, 1, 65], [0, 144, 60, 96], [96, 255, 5, 1, 66],
      [0, 144, 62, 110], [10, 128, 60, 0], [86, 128, 62, 0]),
    track([0, 255, 5, 1, 67], [0, 145, 64, 76], [0, 145, 67, 88],
      [96, 129, 64, 0], [0, 129, 67, 0]),
  ));
  assert.equal(song.tracks[0].engine, 'vocal');
  assert.equal(song.tracks[1].engine, 'sf2');
  assert.deepEqual(song.patterns.part1.tracks.midi1.map((n) => [n.lyric, n.len]), [['A', 4], ['B', 4]]);
  assert.ok(warnings.some((w) => w.includes('레가토')));
});
