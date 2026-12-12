// Shared live, static and headless renderer. The SDK is generated from the pinned
// upstream runtime by src/server/engine-sdk.js. No song logic runs in that bundle.
import {
  DefaultObservableValue, Option, ValueMapping, LiveStreamReceiver, BoxGraph,
  BoxIO, AudioUnitBoxAdapter, ProjectSkeleton, OfflineEngineRenderer, WasmEngine,
  ApiImpl, spessaSynth,
} from '/v4/vendor/acid310-sdk.js';
import { buildOpenDawProject, compileToTimeline, isTrackAudible, renderSf2Tracks } from './v4-compiler.js';
import { splitPerformance, playRecordings } from './recordings.js';
import { mixProfile } from './calibration.js';
import { hasInsert, processInsert } from './character.js';
import { renderInstruments } from './studio-instruments.js';
import { prepareVocals } from './singing.js';
import { renderVocals } from './vocal.js';
import { renderAudioClips, masterBuses, matchFrames } from './studio-mix.js';
export { exportUstx } from './vocal.js';
export { encodeStereoWav, limitStereo, measureStereoMetrics, measureTruePeakDb, mixStems } from './v4-wav.js';
export { exportV4Midi } from './v4-midi.js';

const defaults = { wasmBaseUrl: '/v4/vendor/wasm', sf2Url: '/v4/vendor/soundfonts/GeneralUser-GS.sf2' };
let config;
let defaultSoundfont;
let customSoundfont;

class ProjectHost {
  graph;
  openProject(buffer) {
    this.graph = new BoxGraph(Option.wrap(BoxIO.create));
    this.graph.fromArrayBuffer(buffer, false);
  }
}

export function initV4Engine({ wasmBaseUrl = defaults.wasmBaseUrl, sf2Url = defaults.sf2Url } = {}) {
  const base = new URL(wasmBaseUrl.replace(/\/+$/, ''), globalThis.location?.href).href;
  const soundfont = new URL(sf2Url, globalThis.location?.href).href;
  if (config?.sf2Url !== soundfont) defaultSoundfont = undefined;
  if (config?.wasmBaseUrl !== base) WasmEngine.install({
    processorUrl: `${base}/wasm-processor.js`,
    offlineWorkerUrl: `${base}/wasm-offline-worker.js`,
    wasmUrl: base,
  });
  config = { wasmBaseUrl: base, sf2Url: soundfont };
}

export function loadCustomSoundfont(arrayBuffer, name = 'Custom SoundFont', { factory = false } = {}) {
  if (arrayBuffer === null) {
    customSoundfont = undefined;
    return null;
  }
  if (!(arrayBuffer instanceof ArrayBuffer) || arrayBuffer.byteLength < 12) throw new TypeError('유효한 SF2 ArrayBuffer가 필요합니다.');
  // Parse before swapping the active bank so an invalid upload cannot replace a working one.
  const bank = spessaSynth.SoundBankLoader.fromArrayBuffer(arrayBuffer);
  if (!bank.presets.length) throw new RangeError('이 사운드폰트에는 프리셋이 없습니다.');
  customSoundfont = { buffer: arrayBuffer.slice(0), name, factory };
  return { name, presetCount: bank.presets.length };
}

function getDefaultSoundfont() {
  const pending = defaultSoundfont ?? fetch(config.sf2Url).then((response) => {
    if (!response.ok) throw new Error(`SoundFont 다운로드 실패 (HTTP ${response.status}).`);
    return response.arrayBuffer();
  });
  defaultSoundfont = pending;
  return pending.catch((error) => {
    if (defaultSoundfont === pending) defaultSoundfont = undefined;
    throw error;
  });
}

function encodeProject(song, timeline) {
  const host = new ProjectHost();
  const api = new ApiImpl(host);
  const project = buildOpenDawProject(api, song, timeline, {
    volume: (db) => AudioUnitBoxAdapter.VolumeMapper.x(db),
    send: (db) => ValueMapping.DefaultDecibel.x(db),
  });
  project.openInStudio();
  return ProjectSkeleton.encode(host.graph);
}

async function renderOpenDaw(song, timeline, sampleRate, report) {
  const projectBuffer = encodeProject(song,timeline);
  const decoded = ProjectSkeleton.decode(projectBuffer);
  const source = {
    boxGraph: decoded.boxGraph,
    timelineBox: decoded.mandatoryBoxes.timelineBox,
    toArrayBuffer: () => projectBuffer,
    liveStreamReceiver: new LiveStreamReceiver(),
    sendMIDIFromEngine: () => {},
    tempoMap: { intervalToSeconds: (a, b) => (b - a) / timeline.ppqnPerBeat * 60 / song.bpm },
    sampleManager: { getOrCreate: () => { throw new Error('Unexpected openDAW sample dependency.'); } },
    soundfontManager: { getOrCreate: () => { throw new Error('Unexpected openDAW SoundFont dependency.'); } },
  };
  const progress = new DefaultObservableValue(0);
  const subscription = progress.subscribe((value) => report(value));
  try {
    const audio = await OfflineEngineRenderer.renderSection(source, Option.None,
      { start: 0, end: timeline.totalPpqn, passes: 1, tail: false }, progress, undefined, sampleRate);
    report(1);
    return { stem: [audio.frames[0], audio.frames[1] ?? audio.frames[0].slice()], projectBuffer };
  } finally {
    subscription.terminate();
  }
}

// Both external engines normally render one stereo sum. Split out only
// channels that requested an insert. Keep ALL kick events and the original
// timeline, so the same sidechain applies to the master and isolated stems.
async function renderBank(engine, song, timeline, rate, render) {
  const all = song.tracks.filter(t => t.engine === engine);
  if (!all.length) return { stem:null, projectBuffer:null };
  const ordinary = all.filter(t=>!hasInsert(t));
  const groups = all.filter(hasInsert).map(t=>[t]);
  if (ordinary.length) groups.unshift(ordinary);
  const lanes = new Map(timeline.tracks.map(l=>[l.id,l]));
  let stem = null, projectBuffer;
  for (const [i,tracks] of groups.entries()) {
    const track = tracks[0], lane = lanes.get(track.id);
    const inserted = hasInsert(track);
    const custom = inserted && track.driveMode !== 'classic';
    const routed = custom ? [{ ...track, drive:0,
      params:track.params?.drive ? { ...track.params,drive:0 } : track.params }] : tracks;
    const sub = { ...timeline, tracks:custom ? [{...lane,automation:lane.automation.filter(a=>a.param!=='drive')}]
      : tracks.map(t=>lanes.get(t.id)) };
    const pass = await render({ ...song, tracks:routed }, sub, i, groups.length);
    if (inserted) processInsert(pass.stem, track, lane, rate);
    if (groups.length === 1 && !custom) projectBuffer=pass.projectBuffer;
    if (!stem) stem=pass.stem;
    else for (let ch=0;ch<2;ch++) {
      const a = stem[ch], b = pass.stem[ch];
      for (let j=0;j<Math.min(a.length,b.length);j++) a[j]+=b[j];
    }
  }
  // OD carries the editable native project. ACID310-only inserts are printed
  // in WAV/MP3 and stems and fully recallable in JSON/project ZIP.
  if (engine==='opendaw' && !projectBuffer) projectBuffer=encodeProject(song,timeline);
  return { stem, projectBuffer };
}

export async function renderV4Song(input, {
  sampleRate = 48000, onProgress, audioClips, isolateTrack, stemsOnly = false, singer, installed, signal,
} = {}) {
  if (!Number.isInteger(sampleRate) || sampleRate < 8000 || sampleRate > 96000)
    throw new RangeError('지원 샘플레이트는 8–96 kHz입니다.');
  if (!config) initV4Engine();
  const enabled = input.tracks.filter(t => isTrackAudible(input, t));
  if (isolateTrack !== undefined && !enabled.some(t => t.id === isolateTrack))
    throw new RangeError('재생할 수 없는 트랙입니다. ' + isolateTrack);
  const song = { ...input, tracks: enabled.map(track => {
    if (!input.master.balance || (track.engine === 'sf2' && customSoundfont && !customSoundfont.factory)) return track;
    const { trimDb, padDb } = mixProfile(track);
    return { ...track, trimDb, padDb };
  }) };
  const timeline = compileToTimeline(song);
  // Keep the full kick envelope in isolated renders for side-chain continuity.
  if (isolateTrack !== undefined) {
    song.tracks = song.tracks.filter(t => t.id === isolateTrack);
    timeline.tracks = timeline.tracks.filter(t => t.id === isolateTrack);
  }
  const frames = Math.ceil(timeline.durationSec * sampleRate);
  const m = song.master;
  onProgress?.(0, 'render');
  const audioStem = matchFrames(renderAudioClips(song, timeline, audioClips, sampleRate), frames, m.audioGain);
  const performance = splitPerformance(song,timeline,customSoundfont && !customSoundfont.factory);
  const hasSf2 = performance.rest.tracks.some(t => t.engine === 'sf2');
  const bank = hasSf2 && (customSoundfont?.buffer ?? getDefaultSoundfont());
  const [{ stem, projectBuffer }, {stem:sf2}] = await Promise.all([
    renderBank('opendaw',song,timeline,sampleRate,(group,sub,i,n)=>
      renderOpenDaw(group,sub,sampleRate,v => onProgress?.(.6*(i+v)/n,'opendaw'))),
    renderBank('sf2',performance.rest,performance.timeline,sampleRate,async (group,sub)=>{
      const result=await renderSf2Tracks(spessaSynth,await bank,group,sub,sampleRate);
      return {stem:[result.left,result.right]};
    }),
  ]);
  const {pcm,singers,missingVocals} = await prepareVocals(song,timeline,sampleRate,{singer,installed,onProgress,signal});
  onProgress?.(.77, 'vocal');
  const opendawStem = matchFrames(stem, frames, m.opendawGain - 5);
  const sf2Stem = await playRecordings(performance.parts.filter(p=>p.track.engine==='sf2'), song, timeline, sampleRate,
    matchFrames(sf2, frames, m.sf2Gain + 8.5));
  // Render studio keys once, on the studio stem. A custom SF2 affects
  // only SF2 tracks and never replaces the studio keyboard recordings.
  const studio = await playRecordings(performance.parts.filter(p=>p.track.engine==='studio'),
    song,timeline,sampleRate,renderInstruments(performance.rest, timeline, sampleRate));
  const studioStem = matchFrames(studio, frames, m.studioGain);
  const vocalStem = matchFrames(renderVocals(song, timeline, sampleRate, pcm, singer), frames, m.vocalGain);
  const data = { sampleRate, durationSec: timeline.durationSec, frames,
    opendawStem, sf2Stem, studioStem, vocalStem, audioStem, timeline, projectBuffer, singers, missingVocals, recordedTracks:performance.parts.map(t=>t.track.id) };
  if (stemsOnly) return data;
  onProgress?.(.82, 'master');
  const mix = masterBuses([opendawStem, sf2Stem, studioStem, vocalStem, audioStem], m, frames, sampleRate);
  onProgress?.(1, 'complete');
  return { ...data, ...mix };
}
