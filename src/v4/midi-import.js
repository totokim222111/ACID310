import { SF2_PRESETS } from './v4-catalog.js';
import { MIDI_KEYS } from './v4-midi.js';
import { validateAndNormalizeV4Song } from './v4-schema.js';

const utf8 = new TextDecoder();
function decode(bytes, file, max = 160) {
  const prefix = bytes.subarray(0, 1024);
  let value = utf8.decode(prefix);
  if (value.includes('\ufffd')) {
    try {
      value = new TextDecoder('euc-kr', { fatal: true }).decode(prefix);
      file.warn('UTF-8이 아닌 텍스트를 EUC-KR로 해석했습니다. 가사를 확인하세요.');
    } catch {
      file.warn('글자 인코딩을 식별하지 못했습니다. 가사를 확인하세요.');
    }
  }
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}
const fail = (message) => { throw new RangeError(`MIDI · ${message}`); };
const bounded = (value, lo, hi) => Math.max(lo, Math.min(hi, value));

// A track is a bounded sub-reader. No delta, payload or variable-length integer
// can consume another track, even when the outer file is otherwise complete.
function reader(data) {
  let pos = 0;
  const take = (count) => {
    if (count > data.length - pos) fail('파일이 잘렸거나 청크 길이가 잘못되었습니다.');
    pos += count;
    return data.subarray(pos - count, pos);
  };
  const byte = () => pos < data.length ? data[pos++] : fail('이벤트가 잘렸습니다.');
  const u16 = () => byte() * 256 + byte();
  function vlq() {
    let n = 0;
    for (let i = 0; i < 4; i++) {
      const b = byte();
      n = n * 128 + (b & 127);
      if (!(b & 128)) return n;
    }
    fail('가변 길이 숫자가 4바이트를 넘습니다.');
  }
  return {
    byte, u16, vlq, get remaining() { return data.length - pos; },
    payload: () => take(vlq()),
    chunk: () => ({ type: utf8.decode(take(4)), bytes: take(u16() * 65536 + u16()) }),
  };
}

function readTrack(bytes, index, file) {
  const input = reader(bytes);
  const channels = new Map();
  let tick = 0;
  let running = 0;
  let port = 0;
  let ended = false;
  const channelAt = (number) => {
    const key = port * 16 + number;
    if (!channels.has(key)) channels.set(key, {
      number, port, drum: number === 9, bank: 0, program: 0, cc: new Map(),
      active: new Map(), held: new Map(), patches: new Map(),
    });
    return channels.get(key);
  };
  function close(notes) {
    for (const note of notes.values()) note.end = Math.max(note.tick + 1, tick);
    notes.clear();
  }
  function noteOn(ch, pitch, vel) {
    if (++file.noteCount > 65536) fail('음표는 최대 65,536개까지 불러올 수 있습니다.');
    const key = [ch.bank, ch.program, ch.drum].join('/');
    if (!ch.patches.has(key)) {
      if (file.parts.length === 32) fail('포트·트랙·채널·악기별로 나눈 파트가 32개를 넘습니다.');
      const { number, port, drum, bank, program } = ch;
      const part = { index, number, port, drum, bank, program, cc: new Map(ch.cc), notes: [] };
      ch.patches.set(key, part);
      file.parts.push(part);
    }
    // Same-key retriggers terminate the previous sustain without disturbing other voices.
    for (const notes of [ch.active, ch.held]) {
      const previous = notes.get(pitch);
      if (previous) previous.end = Math.max(previous.tick + 1, tick);
      notes.delete(pitch);
    }
    const level = (ch.cc.get(7) ?? 100) / 127 * (ch.cc.get(11) ?? 127) / 127;
    const note = { tick, pitch, vel, level };
    ch.active.set(pitch, note);
    ch.patches.get(key).notes.push(note);
  }
  while (input.remaining) {
    if (++file.events > 500000) fail('이벤트가 50만 개를 넘습니다.');
    tick += input.vlq();
    const first = input.byte();
    const status = first < 128 ? running : first;
    if (!status) fail('이전 채널 명령이 없는 러닝 스테이터스입니다.');
    running = status < 240 ? status : 0;
    if (status === 0xff) {
      const type = input.byte();
      const data = input.payload();
      if (type === 0x2f) {
        ended = true;
        if (input.remaining) file.warn('트랙 종료 뒤의 데이터는 무시했습니다.');
        break;
      }
      if (type === 0x03) file.names[index] ||= decode(data, file);
      if (type === 0x05 && file.lyrics.length < 65536) {
        const lyric = decode(data, file, 64);
        if (lyric) file.lyrics.push({ tick, index, lyric });
      }
      if (type === 0x06 && file.markers.length < 4096) file.markers.push({ tick, name: decode(data, file) });
      if (type === 0x21 && data.length === 1) port = data[0];
      if (type === 0x51) {
        const us = data[0] * 65536 + data[1] * 256 + data[2];
        if (data.length !== 3 || !us) fail('템포 값이 올바르지 않습니다.');
        file.tempos.set(tick, us);
      }
      if (type === 0x58 && (data[0] !== 4 || data[1] !== 2)) file.warn('4/4 이외의 박자를 4/4 격자에 시간순으로 배치했습니다.');
      if (type === 0x59 && data.length === 2 && data[1] <= 1) {
        const scale = data[1] ? 'minor' : 'major';
        const key = MIDI_KEYS[scale][(data[0] > 127 ? data[0] - 256 : data[0]) + 7];
        if (key && tick === 0) Object.assign(file, { key, scale });
        if (tick > 0) file.warn('중간 조표 변경은 음높이에만 반영됩니다.');
      }
      continue;
    }
    if (status === 0xf0 || status === 0xf7) {
      const msg = input.payload();
      // Recognize Roland GS rhythm parts, including extra drum kits exported by ACID310.
      if (msg.length === 10 && msg[0] === 65 && msg[2] === 66 && msg[3] === 18 &&
          msg[4] === 64 && (msg[5] >> 4) === 1 && msg[6] === 21) {
        const part = msg[5] & 15;
        channelAt(part === 0 ? 9 : part <= 9 ? part - 1 : part).drum = msg[7] !== 0;
      }
      continue;
    }
    if (status >= 240) fail('지원하지 않는 시스템 이벤트입니다.');
    const kind = status >> 4;
    const ch = channelAt(status & 15);
    const a = first < 128 ? first : input.byte();
    const b = kind === 12 || kind === 13 ? 0 : input.byte();
    if (a >= 128 || b >= 128) fail('채널 데이터가 7비트 범위를 벗어났습니다.');
    if (kind === 9 && b) noteOn(ch, a, b);
    else if (kind === 8 || kind === 9) {
      const note = ch.active.get(a);
      if (!note) continue;
      ch.active.delete(a);
      if (ch.cc.get(64) >= 64 && !ch.drum) ch.held.set(a, note);
      else note.end = Math.max(note.tick + 1, tick);
    } else if (kind === 12) ch.program = a;
    else if (kind === 11) {
      if (a === 0) ch.bank = b;
      if (a === 32 && b) file.warn('뱅크 선택은 MSB 기준입니다. LSB는 무시했습니다.');
      if (a === 64 && b < 64) close(ch.held);
      if (a === 120 || a === 123) { close(ch.held); close(ch.active); }
      if (a === 121) { close(ch.held); ch.cc.clear(); }
      if (ch.patches.size && [7, 10, 11, 71, 74, 91, 93, 94].includes(a) && ch.cc.get(a) !== b)
        file.warn('볼륨·익스프레션 변화는 음 시작 시점에 적용하고 팬·효과는 첫 설정을 사용했습니다.');
      ch.cc.set(a, b);
    } else file.warn('피치 벤드와 애프터터치는 가져오지 않았습니다.');
  }
  if (!ended) file.warn('트랙 종료 이벤트가 없어 청크 끝에서 종료했습니다.');
  for (const ch of channels.values()) {
    if (ch.active.size) file.warn('건반을 놓는 이벤트가 없는 음을 트랙 끝에서 종료했습니다.');
    close(ch.active);
    close(ch.held);
  }
  file.end = Math.max(file.end, tick);
}

// Integrate tempo segments in their own PPQ clock before projecting onto one BPM.
// Tempo changes preserve elapsed time, including notes spanning a change.
function makeClock(file, ppq) {
  const firstUs = file.tempos.get(0);
  const bpm = bounded(Math.round(60_000_000 / firstUs * 1000) / 1000, 40, 220);
  const targetUs = firstUs > 1500000 || firstUs < 272727 ? 60_000_000 / bpm : firstUs;
  if (file.tempos.size > 1 || firstUs !== targetUs)
    file.warn(`템포를 ${bpm} BPM으로 고정하고 원래 연주 시간에 맞춰 음표 위치를 조정했습니다.`);
  const segments = [];
  let previous = { tick: 0, start: 0, slope: 0 };
  for (const [tick, us] of [...file.tempos].sort(([a], [b]) => a - b)) {
    const start = previous.start + (tick - previous.tick) * previous.slope;
    previous = { tick, start, slope: 4 * us / (ppq * targetUs) };
    segments.push(previous);
  }
  function step(tick) {
    let lo = 0;
    let hi = segments.length;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (segments[mid].tick > tick) hi = mid;
      else lo = mid;
    }
    const segment = segments[lo];
    return Math.round((segment.start + (tick - segment.tick) * segment.slope) * 1e7) / 1e7;
  }
  return { bpm, step };
}

function assignLyrics(file) {
  if (!file.lyrics.length) return;
  const local = new Map();
  const global = new Map();
  for (const part of file.parts) if (!part.drum) for (const note of part.notes) {
    const key = part.index + '/' + note.tick;
    local.set(key, local.has(key) ? null : note);
    global.set(note.tick, global.has(note.tick) ? null : note);
  }
  for (const { index, tick, lyric } of file.lyrics) {
    const note = local.get(index + '/' + tick) ?? global.get(tick);
    if (note && !note.lyric) note.lyric = lyric;
    else file.warn('같은 시점에 대상 음을 하나로 정할 수 없는 가사는 건너뛰었습니다.');
  }
}

function convertPart(file, part, i, step) {
  const { notes, drum, bank, program, cc } = part;
  const track = { id: 'midi' + (i + 1) };
  const vocal = notes.some((n) => n.lyric);
  const polyphonic = notes.some((n, j) => j > 0 &&
    (n.tick === notes[j - 1].tick || notes[j - 1].end - n.tick > file.ppq / 8));
  if (vocal && !polyphonic) {
    Object.assign(track, { engine: 'vocal', instrument: 'voice' });
    // Small legato overlaps are common in sung MIDI. Preserve the syllable
    // onset and shorten the preceding note without quantizing the phrase.
    for (let j = 1; j < notes.length; j++) if (notes[j - 1].end > notes[j].tick) {
      notes[j - 1].end = notes[j].tick;
      file.warn('보컬 레가토에서 살짝 겹친 음은 다음 음절이 시작할 때 끝냈습니다.');
    }
  } else {
    if (vocal) file.warn('음이 겹치는 성부는 가사를 제외하고 악기로 불러왔습니다.');
    const preset = Object.entries(SF2_PRESETS).find(([, p]) =>
      Boolean(p.drum) === drum && p.bank === bank && p.program === program)?.[0];
    if (preset) Object.assign(track, { engine: 'sf2', preset });
    else {
      Object.assign(track, { engine: 'sf2', preset: 'custom', bank, program, isDrum: drum });
      file.warn('카탈로그 밖의 뱅크·프로그램은 custom으로 유지했습니다. 원래 음색에 맞는 SF2가 필요할 수 있습니다.');
    }
  }
  track.label = file.names[part.index] || SF2_PRESETS[track.preset]?.koName || `MIDI ${i + 1}`;
  if (cc.has(10)) track.pan = (cc.get(10) - 64) / (cc.get(10) < 64 ? 64 : 63);
  for (const [n, name] of [[91, 'reverbSend'], [93, 'chorusSend'], [94, 'delaySend']])
    if (cc.has(n)) track[name] = cc.get(n) / 127;
  const peak = notes.reduce((max, note) => Math.max(max, note.level), 0);
  if (!peak) track.mute = true;
  if (cc.has(7) || cc.has(11) || notes.some((n) => n.level !== peak))
    track.volume = bounded(20 * Math.log10(peak), -48, 0);
  if (cc.has(74)) track.filterCutoff = Math.min(1, cc.get(74) / 64);
  if (cc.has(71)) track.filterResonance = Math.max(0, (cc.get(71) - 64) / 63);
  const events = notes.filter((n) => !peak || n.level > 0).map((n) => ({
    step: step(n.tick), end: step(n.end), note: n.pitch,
    vel: bounded(n.vel / 127 * n.level / (peak || 1), .01, 1),
    ...(track.engine === 'vocal' && { lyric: n.lyric ?? '아' }),
  }));
  return { track, events };
}

// Prefer original section markers, then 16-bar phrases. Avoid cutting a sounding
// note unless the pattern would exceed the engine limit of 128 bars.
function arrange(file, parts, step, bpm) {
  let end = step(file.end);
  for (const part of parts) for (const event of part.events) end = Math.max(end, event.end);
  const bars = Math.max(1, Math.ceil(end / 16));
  if (bars > 256 || bars * 240 / bpm > 720) fail('최대 256마디, 12분까지 불러올 수 있습니다.');
  const crossing = new Int32Array(bars + 1);
  for (const part of parts) for (const n of part.events) {
    const first = Math.floor(n.step / 16) + 1;
    const after = Math.ceil(n.end / 16);
    if (after > first) { crossing[first]++; crossing[after]--; }
  }
  for (let i = 1; i <= bars; i++) crossing[i] += crossing[i - 1];
  const markers = new Map();
  for (const marker of file.markers) {
    const bar = step(marker.tick) / 16;
    if (!marker.name || bar >= bars) continue;
    if (Number.isInteger(bar) && !crossing[bar] && markers.size < 100) markers.set(bar, marker.name);
    else file.warn('마디 경계 밖이거나 긴 음을 가르는 마커, 초과 마커는 생략했습니다.');
  }
  const arrangement = [];
  const patterns = {};
  for (let from = 0; from < bars;) {
    let to = Math.min(from + 16, bars);
    for (let i = from + 1; i < to; i++) if (markers.has(i)) { to = i; break; }
    const limit = Math.min(from + 128, bars);
    while (to < limit && crossing[to]) to++;
    if (crossing[to]) file.warn('128마디 경계에 걸친 긴 음은 다음 패턴에서 다시 연주합니다.');
    const id = 'part' + (arrangement.length + 1);
    const section = { name: markers.get(from) || `마디 ${from + 1}–${to}`, pattern: id, bars: to - from };
    arrangement.push(section);
    const tracks = {};
    for (const part of parts) {
      const events = [];
      for (const n of part.events) {
        if (n.step >= to * 16) break;
        if (n.end <= from * 16) continue;
        const start = Math.max(n.step, from * 16);
        events.push({ note: n.note, vel: n.vel, step: start - from * 16,
          len: Math.min(n.end, to * 16) - start, ...(n.lyric && { lyric: n.lyric }) });
      }
      if (events.length) tracks[part.track.id] = events;
    }
    patterns[id] = { bars: section.bars, tracks };
    from = to;
  }
  return { arrangement, patterns };
}

/** Import a PPQ Standard MIDI File (format 0 or 1) without external dependencies. */
export function importMidi(bytes, { title } = {}) {
  const data = bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes;
  if (!(data instanceof Uint8Array)) throw new TypeError('MIDI 파일 바이트가 필요합니다.');
  if (data.byteLength > 16 * 1024 * 1024) fail('파일 크기가 16 MiB를 넘습니다.');
  const input = reader(data);
  const header = input.chunk();
  if (header.type !== 'MThd' || header.bytes.length < 6) fail('표준 MIDI 파일 헤더를 찾을 수 없습니다.');
  const head = reader(header.bytes);
  const format = head.u16();
  const count = head.u16();
  const ppq = head.u16();
  if (format > 1) fail('SMF 형식 0과 1만 지원합니다.');
  if (count < 1 || count > 256 || (format === 0 && count !== 1)) fail('트랙 청크 수가 올바르지 않습니다.');
  if (!(ppq > 0 && ppq < 32768)) fail('PPQ 분해능이 필요합니다. SMPTE 타임코드는 지원하지 않습니다.');
  const warnings = new Set();
  const file = {
    names: [], parts: [], events: 0, noteCount: 0, end: 0, lyrics: [], markers: [], ppq,
    key: 'C', scale: 'chromatic', tempos: new Map([[0, 500000]]),
    warn: (message) => warnings.add(message),
  };
  for (let index = 0, chunks = 0; index < count;) {
    if (++chunks > 4096) fail('파일에 불필요한 청크가 너무 많습니다.');
    const chunk = input.chunk();
    if (chunk.type === 'MTrk') readTrack(chunk.bytes, index++, file);
  }
  if (!file.parts.length) fail('음표가 없습니다.');
  const { bpm, step } = makeClock(file, ppq);
  assignLyrics(file);
  const parts = file.parts.map((part, i) => convertPart(file, part, i, step));
  const result = validateAndNormalizeV4Song({
    version: 'acid310.v1', title: file.names[0] || String(title || '').trim().slice(0, 160) || 'MIDI',
    bpm, key: file.key, scale: file.scale, swing: .5, tracks: parts.map((part) => part.track),
    ...arrange(file, parts, step, bpm),
  });
  if (!result.valid) fail(result.errors.slice(0, 3).join(' '));
  return { song: result.song, warnings: [...warnings, ...result.warnings] };
}
