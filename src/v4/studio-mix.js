import { limitStereo, measureStereoMetrics } from './v4-wav.js';
import { hallBus } from './hall.js';
import { mixStereoTrack } from './vocal-mixer.js';

const amp = db => 10 ** (db / 20);
const pair = n => [new Float32Array(n), new Float32Array(n)];

export function renderAudioClips(song, timeline, clips, sampleRate) {
  const frames = Math.ceil(timeline.durationSec * sampleRate);
  let bus = null;
  const hall=hallBus(song.reverb,sampleRate);
  for (const track of song.tracks) {
    if (track.engine !== 'audio') continue;
    const source = clips?.get(track.clipId);
    if (!Array.isArray(source) || ![1, 2].includes(source.length)
      || !source.every(ch => ch instanceof Float32Array && ch.length && ch.length === source[0].length)) {
      throw new Error(`오디오 클립 '${track.clipId}'을 연결하세요. 프로젝트와 같은 샘플레이트의 모노 또는 스테레오 파일이 필요합니다.`);
    }
    const first = Math.round(track.startBeat * 60 / song.bpm * sampleRate);
    const offset = Math.round(track.offsetSec * sampleRate);
    const count = Math.min(frames - first, source[0].length - offset, Math.round((track.lengthSec ?? Infinity) * sampleRate));
    if (count < 1) throw new RangeError(track.clipId + ' 재생할 오디오가 없습니다. 시작 위치를 확인하세요.');
    const attack = Math.round(track.fadeInSec * sampleRate);
    const release = Math.round(track.fadeOutSec * sampleRate);
    const channels = source.map(input => {
      const out = new Float32Array(frames);
      for (let i = 0; i < count; i++) {
        const sample = input[offset + i];
        if (!Number.isFinite(sample)) throw new Error(track.clipId + ' 클립에 잘못된 샘플이 있습니다.');
        const fade = Math.min(1, attack ? i / attack : 1, release ? (count - i - 1) / release : 1);
        out[first + i] = sample * fade;
      }
      return out;
    });
    bus ??= pair(frames);
    mixStereoTrack(channels, bus, track, timeline.tracks.find(l => l.id === track.id), song, timeline, sampleRate,hall);
  }
  hall?.finish(bus);
  return bus;
}

// Pre-master stems retain headroom. Do not limit or normalize each one independently.
export function matchFrames(stem, frames, db) {
  if (!stem) return null;
  const gain = amp(db);
  return stem.map(ch => {
    const out = ch.length === frames ? ch : new Float32Array(frames);
    for (let i = 0, n = Math.min(frames, ch.length); i < n; i++) out[i] = ch[i] * gain;
    return out;
  });
}

export function masterBuses(stems, settings, frames, sampleRate) {
  const mix = pair(frames);
  for (const bus of stems) {
    if (!bus) continue;
    for (let c = 0; c < 2; c++) {
      const channel = mix[c], src = bus[c];
      for (let i = 0; i < frames; i++) channel[i] += src[i];
    }
  }
  const fade = Math.min(frames, Math.round(.025 * sampleRate));
  for (const ch of mix) for (let i = 0; i < fade; i++) ch[frames - i - 1] *= i / fade;
  const pre = measureStereoMetrics(...mix, sampleRate);
  if (pre.nonFinite) throw new RangeError('믹스에 비정상 샘플이 있어 출력을 중단했습니다.');
  // Apply one bounded whole-song gain. Master gain is a manual offset after
  // loudness matching, so the user's fader is never cancelled by normalization.
  const matchDb = Number.isFinite(settings.targetLufs) && pre.lufs > -60
    ? Math.max(-36, Math.min(15, settings.targetLufs - pre.lufs)) : 0;
  const multiplier = amp(matchDb + settings.gain);
  for (const ch of mix) for (let i = 0; i < frames; i++) ch[i] *= multiplier;
  const report = { preLufs: pre.lufs, matchDb, targetLufs: settings.targetLufs ?? null };
  const master = limitStereo(mix, sampleRate, settings.ceilingDb, report);
  const metrics = { ...measureStereoMetrics(...master, sampleRate), ...report };
  return { master, metrics };
}
