// Narrow, deterministic ZIP profile. Never extracts to disk, inflates data,
// or treats an untrusted archive entry as a path. Only ACID310's own layout
// (song.json, then unique clip IDs in track order) is accepted.
import { validateAndNormalizeV4Song } from './v4-schema.js';

export const MAX_PROJECT_BYTES = 320 * 1024 * 1024;
const maxSong = 16 * 1024 * 1024;
const utf8 = new TextEncoder();
const view = b => new DataView(b.buffer, b.byteOffset, b.byteLength);
const check = (ok, message = 'ACID310 프로젝트 ZIP의 구조가 올바르지 않습니다.') => {
  if (!ok) throw new RangeError(message);
};
const equal = (bytes, offset, expected) => check(expected.every((v, i) => bytes[offset + i] === v));
const ids = song => [...new Set(song.tracks.filter(t => t.engine === 'audio').map(t => t.clipId))];

function normalize(song) {
  const result = validateAndNormalizeV4Song(song);
  check(result.valid, result.errors.slice(0, 3).join(' '));
  return result.song;
}

const crcTable = Uint32Array.from({ length: 256 }, (_, c) => {
  for (let bit = 0; bit < 8; bit++) c = (c >>> 1) ^ ((c & 1) ? 0xedb88320 : 0);
  return c;
});
function crc32(data) {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = crcTable[(c ^ data[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function wavHeader(count, frames) {
  const bytes = new Uint8Array(56), v = view(bytes);
  const stride = count * 4;
  for (const [pos, text] of [[0, 'RIFF'], [8, 'WAVEfmt '], [36, 'fact'], [48, 'data']])
    bytes.set(utf8.encode(text), pos);
  for (const [pos, n] of [[4, 48 + stride * frames], [16, 16], [24, 48000], [28, 48000 * stride],
    [40, 4], [44, frames], [52, stride * frames]]) v.setUint32(pos, n, true);
  for (const [pos, n] of [[20, 3], [22, count], [32, stride], [34, 32]]) v.setUint16(pos, n, true);
  return bytes;
}

function encodeClip(data, channels) {
  data.set(wavHeader(channels.length, channels[0].length));
  const v = view(data);
  for (let i = 0, pos = 56; i < channels[0].length; i++) {
    for (let c = 0; c < channels.length; c++, pos += 4) {
      const sample = channels[c][i];
      if (!Number.isFinite(sample)) throw new RangeError('클립에 잘못된 샘플이 있습니다.');
      v.setFloat32(pos, sample, true);
    }
  }
}

function readClip(bytes, decode) {
  check(bytes.length > 56);
  const v = view(bytes);
  const count = v.getUint16(22, true);
  check(count === 1 || count === 2);
  const frames = (bytes.length - 56) / (count * 4);
  check(Number.isInteger(frames));
  equal(bytes, 0, wavHeader(count, frames));
  const audio = decode && Array.from({ length: count }, () => new Float32Array(frames));
  for (let i = 0, pos = 56; i < frames; i++) {
    for (let c = 0; c < count; c++, pos += 4) {
      const sample = v.getFloat32(pos, true);
      if (!Number.isFinite(sample)) throw new RangeError('클립에 잘못된 샘플이 있습니다.');
      if (decode) audio[c][i] = sample;
    }
  }
  return audio;
}

// ZIP local and central records share the 26 bytes after the version-made-by
// field. Keep all options zero and use a fixed DOS date of 1980-01-01.
function header(central, name, size, crc, offset) {
  const base = central ? 46 : 30;
  const bytes = new Uint8Array(base + name.length), v = view(bytes);
  v.setUint32(0, central ? 0x02014b50 : 0x04034b50, true);
  const k = central ? 2 : 0;
  if (central) {
    v.setUint16(4, 20, true);
    v.setUint32(42, offset, true);
  }
  v.setUint16(4 + k, 20, true);
  v.setUint16(12 + k, 33, true);
  v.setUint32(14 + k, crc, true);
  v.setUint32(18 + k, size, true);
  v.setUint32(22 + k, size, true);
  v.setUint16(26 + k, name.length, true);
  bytes.set(name, base);
  return bytes;
}

function footer(count, start, end) {
  const bytes = new Uint8Array(22), v = view(bytes);
  v.setUint32(0, 0x06054b50, true);
  v.setUint16(8, count, true);
  v.setUint16(10, count, true);
  v.setUint32(12, end - start, true);
  v.setUint32(16, start, true);
  return bytes;
}

export function packProject(input, audioClips = new Map()) {
  const song = normalize(input);
  const json = utf8.encode(JSON.stringify(song));
  check(json.length <= maxSong, 'song.json이 16 MiB를 넘습니다.');
  const entries = [{ name: utf8.encode('song.json'), size: json.length, write: dest => dest.set(json) }];
  for (const id of ids(song)) {
    const channels = audioClips.get(id);
    check(Array.isArray(channels) && [1, 2].includes(channels.length) &&
      Array.from(channels).every(c => c instanceof Float32Array && c.length && c.length === channels[0].length),
    '오디오 클립 ' + id + '에 48 kHz 모노 또는 스테레오 파일을 연결하세요.');
    entries.push({ name: utf8.encode('clips/' + id + '.wav'), size: 56 + channels.length * channels[0].byteLength,
      write: dest => encodeClip(dest, channels) });
  }
  const start = entries.reduce((n, e) => n + 30 + e.name.length + e.size, 0);
  const end = entries.reduce((n, e) => n + 46 + e.name.length, start);
  check(end + 22 <= MAX_PROJECT_BYTES, '프로젝트가 320 MiB를 넘습니다.');
  // Write samples straight into the final allocation, with no full-size WAV copy.
  const bytes = new Uint8Array(end + 22);
  let pos = 0, dir = start;
  for (const { name, size, write } of entries) {
    const body = pos + 30 + name.length;
    const data = bytes.subarray(body, body + size);
    write(data);
    const crc = crc32(data);
    bytes.set(header(false, name, size, crc, pos), pos);
    bytes.set(header(true, name, size, crc, pos), dir);
    pos = body + size;
    dir += 46 + name.length;
  }
  bytes.set(footer(entries.length, start, end), end);
  return bytes;
}

export function unpackProject(input, { decode = true } = {}) {
  const bytes = input instanceof ArrayBuffer ? new Uint8Array(input) : input;
  check(bytes instanceof Uint8Array && bytes.length >= 22 && bytes.length <= MAX_PROJECT_BYTES,
    '320 MiB 이하의 ACID310 프로젝트 ZIP이 필요합니다.');
  const v = view(bytes), end = bytes.length - 22;
  const start = v.getUint32(end + 16, true);
  const count = v.getUint16(end + 10, true);
  check(count >= 1 && count <= 33 && start < end);
  equal(bytes, end, footer(count, start, end));
  let pos = 0, dir = start;
  function read(path, maxSize) {
    const name = utf8.encode(path);
    const body = pos + 30 + name.length;
    check(body <= start && dir + 46 + name.length <= end);
    const size = v.getUint32(pos + 18, true);
    const crc = v.getUint32(pos + 14, true);
    check(size > 0 && size <= maxSize && body + size <= start);
    equal(bytes, pos, header(false, name, size, crc, pos));
    equal(bytes, dir, header(true, name, size, crc, pos));
    const data = bytes.subarray(body, body + size);
    check(crc32(data) === crc, path + ' CRC 오류가 있습니다.');
    pos = body + size;
    dir += 46 + name.length;
    return data;
  }
  const text = new TextDecoder('utf-8', { fatal: true }).decode(read('song.json', maxSong));
  const song = normalize(JSON.parse(text));
  const keys = ids(song);
  check(keys.length + 1 === count);
  const files = new Map(), audioClips = new Map();
  for (const id of keys) {
    const data = read('clips/' + id + '.wav', MAX_PROJECT_BYTES);
    const audio = readClip(data, decode);
    files.set(id, data);
    if (decode) audioClips.set(id, audio);
  }
  check(pos === start && dir === end);
  return { song, audioClips, files };
}
