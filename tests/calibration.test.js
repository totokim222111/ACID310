import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { bankSha256, reference } from '../src/v4/calibration-data.js';
import { mixProfile } from '../src/v4/calibration.js';
import { DRUMS, SF2_PRESETS, OPENDAW_INSTRUMENTS } from '../src/v4/v4-catalog.js';
import { validateAndNormalizeV4Song } from '../src/v4/v4-schema.js';

function* chunks(bytes) {
  for (let i = 4; i + 8 <= bytes.length;) {
    const id = bytes.toString('ascii', i, i + 4);
    const size = bytes.readUInt32LE(i + 4);
    yield [id, bytes.subarray(i + 8, i + 8 + size)];
    i += 8 + size + (size & 1);
  }
}

test('all GM programs and named variations exist at the requested GeneralUser GS addresses', () => {
  const file = readFileSync(new URL('../public/v4/vendor/soundfonts/GeneralUser-GS.sf2', import.meta.url));
  assert.equal(createHash('sha256').update(file).digest('hex'), bankSha256, 'Repeat the reference sweep after replacing the bank');
  const [, pdta] = [...chunks(file.subarray(8))].find(([id, buf]) => id === 'LIST' && buf.toString('ascii', 0, 4) === 'pdta');
  const [, phdr] = [...chunks(pdta)].find(([id]) => id === 'phdr');
  const available = new Set();
  // 38-byte SF2 preset records, excluding the terminal EOP marker.
  for (let i = 0; i < phdr.length - 38; i += 38) {
    available.add(`${phdr.readUInt16LE(i + 22)}:${phdr.readUInt16LE(i + 20)}`);
  }
  const used = new Set();
  for (const [name, patch] of Object.entries(SF2_PRESETS)) {
    const address = `${patch.drum ? 128 : patch.bank}:${patch.program}`;
    assert.ok(available.has(address), name);
    assert.ok(!used.has(address), name);
    used.add(address);
    assert.ok(patch.koName && patch.category && patch.range[1] > patch.range[0]);
  }
  for (let n = 0; n < 128; n++) assert.ok(used.has(`0:${n}`), `GM program ${n}`);
});

test('each named instrument has a measured reference and each kit covers the named drum lanes', () => {
  const tracks = new Map(Object.keys(SF2_PRESETS).map(preset => [preset, { engine: 'sf2', preset }]));
  for (const [instrument, { params }] of Object.entries(OPENDAW_INSTRUMENTS)) {
    const selector = ['kitStyle', 'role', 'preset', 'waveform'].find(k => Object.hasOwn(params, k));
    for (const value of params[selector]?.values ?? [null]) {
      const key = value ? instrument + '.' + value : instrument;
      tracks.set(key, { engine: 'opendaw', instrument, params: selector ? { [selector]: value } : {} });
    }
  }
  assert.deepEqual(new Set(Object.keys(reference)), new Set(tracks.keys()));
  const pitches = new Set(Object.values(DRUMS).map(pad => String(pad.note)));
  for (const [key, track] of tracks) {
    const { trimDb, pan, padDb } = mixProfile(track);
    assert.ok(trimDb >= -14 && trimDb <= 19 && Math.abs(pan) <= .3, key);
    const measurement = reference[key];
    if (Array.isArray(measurement)) {
      const [lufs, peak] = measurement;
      assert.ok(Number.isFinite(lufs) && Number.isFinite(peak), key);
      assert.ok(peak + trimDb <= -8.9, key);
      assert.ok(lufs + trimDb <= -22.9, key);
    } else {
      assert.deepEqual(new Set(Object.keys(measurement)), pitches);
      assert.deepEqual(new Set(Object.keys(padDb)), pitches);
      for (const [pitch, [lufs, peak]] of Object.entries(measurement)) {
        assert.ok(Number.isFinite(lufs) && Number.isFinite(peak), key);
        assert.ok(peak + trimDb + padDb[pitch] <= -8.9, key + ' ' + pitch);
      }
    }
  }
});

test('the seating suggestion applies only to unpanned tracks with balance enabled', () => {
  const normalize = (balance, overrides) => {
    const input = {
      title: 'Seating', bpm: 120, master: { balance },
      tracks: [{ id: 'v', engine: 'sf2', preset: 'violin', ...overrides }],
      patterns: { verse: { bars: 1, tracks: { v: [{ step: 0, note: 60, len: 3 }] } } },
      arrangement: [{ pattern: 'verse', bars: 2 }],
    };
    const result = validateAndNormalizeV4Song(input);
    assert.ok(result.valid, result.errors.join(' '));
    return result.song.tracks[0];
  };
  assert.ok(normalize(true).pan < 0);
  assert.equal(normalize(false).pan, 0);
  assert.equal(normalize(true, { pan: 0 }).pan, 0);
  assert.equal(normalize(true, { pan: .72 }).pan, .72);
  for (const track of [{ engine: 'sf2', preset: 'custom' }, { engine: 'audio' }, { engine: 'vocal' }]) {
    assert.deepEqual(mixProfile(track), { trimDb: 0, pan: 0, padDb: null });
  }
});
