import assert from 'node:assert/strict';
import test from 'node:test';
import { packProject, unpackProject } from '../src/v4/project-archive.js';
import { validateAndNormalizeV4Song } from '../src/v4/v4-schema.js';

const song = {
  version: 'acid310.v1', title: '두 개의 테이크', bpm: 108,
  tracks: [
    { id: 'a', engine: 'audio', clipId: 'voice' },
    { id: 'b', engine: 'audio', clipId: 'music', mute: true },
    { id: 'c', engine: 'audio', clipId: 'voice', startBeat: 1 },
  ],
  patterns: { p: { bars: 1, tracks: {} } }, arrangement: [{ pattern: 'p', bars: 1 }],
};
const clips = new Map([
  ['voice', [Float32Array.of(0, -0, .12345, -1.1, 2.4)]],
  ['music', [Float32Array.of(.1, .2), Float32Array.of(.3, .4)]],
  ['unused', [Float32Array.of(1)]],
]);

test('archive preserves mono/stereo float values, includes muted clips once and omits unused sources', () => {
  const bytes = packProject(song, clips);
  const wrapped = Buffer.concat([Buffer.of(1), bytes, Buffer.of(9)]);
  const project = unpackProject(wrapped.subarray(1, -1));
  assert.deepEqual(project.song, validateAndNormalizeV4Song(song).song);
  assert.deepEqual([...project.files.keys()], ['voice', 'music']);
  assert.deepEqual(project.audioClips.get('voice'), clips.get('voice'));
  assert.deepEqual(project.audioClips.get('music'), clips.get('music'));
  assert.deepEqual(packProject(project.song, project.audioClips), bytes);
  const raw = unpackProject(bytes.buffer, { decode: false });
  assert.equal(raw.audioClips.size, 0);
  for (const [id, wav] of raw.files) {
    const header = Buffer.from(wav);
    assert.equal(header.toString('ascii', 0, 4), 'RIFF');
    assert.equal(header.readUInt16LE(20), 3);
    assert.equal(header.readUInt16LE(22), clips.get(id).length);
    assert.equal(header.readUInt32LE(24), 48000);
    assert.equal(header.readUInt16LE(34), 32);
    assert.equal(header.readUInt32LE(44), clips.get(id)[0].length);
  }
});

test('archive refuses missing muted media, nonfinite samples and malformed audio', () => {
  for (const invalid of [undefined, [], [new Float32Array()], [new Float32Array(1), new Float32Array(2)], [Float32Array.of(NaN)]]) {
    const broken = new Map(clips);
    broken.set('music', invalid);
    assert.throws(() => packProject(song, broken), /music|샘플/);
  }
  assert.throws(() => packProject({ ...song, tracks: [{ id: 'x', engine: 'audio', clipId: '../escape' }] }, clips), /clipId/);
});

test('ZIP reader checks CRC, bounds, flags, path, directory and trailing bytes before import', () => {
  const bytes = Buffer.from(packProject(song, clips));
  const central = bytes.readUInt32LE(bytes.length - 6);
  const broken = pos => {
    const copy = Buffer.from(bytes);
    copy[pos] ^= 1;
    return copy;
  };
  for (const pos of [0, 6, 8, 18, 26, 30, central, central + 42, central + 46, bytes.length - 1])
    assert.throws(() => unpackProject(broken(pos)), /ZIP/);
  for (const pos of [41, central - 1])
    assert.throws(() => unpackProject(broken(pos), { decode: false }), /CRC/);
  assert.throws(() => unpackProject(bytes.subarray(0, -1)), /ZIP/);
  assert.throws(() => unpackProject(Buffer.concat([bytes, Buffer.of(1)])), /ZIP/);
});

test('score without audio needs no clips or soundfont bytes', () => {
  const input = { ...song, tracks: [{ id: 'keys', engine: 'sf2', preset: 'grand_piano' }] };
  const { song: restored, files } = unpackProject(packProject(input));
  assert.equal(restored.tracks[0].preset, 'grand_piano');
  assert.equal(files.size, 0);
});
