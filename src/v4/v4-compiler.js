import {
  DRUMS, DRUM_KITS, OPENDAW_INSTRUMENTS, isDrumTrack, sf2Patch,
} from './v4-catalog.js';

export const PPQN = 960;
const BAR = PPQN * 4;
const STEP = PPQN / 4;
const hold = { type: 'none' };
const dbGain = (db) => 10 ** (db / 20);
const cutoffHz = (value) => 20 * 1000 ** value;
const resonanceQ = (value) => .01 * 1000 ** value;
const sendDb = (level) => level > 0 ? Math.max(-96, 20 * Math.log10(level)) : -96;
const midiValue = (value) => Math.max(0, Math.min(127, Math.round(value)));
const ccCutoff = (value) => midiValue(value * 64);
const ccResonance = (value) => midiValue(64 + value * 63);

// A stable stream per lane keeps an edit to one instrument from shifting another.
function expression(track, startBar=0) {
  const h = track.humanize;
  if (!h || !(h.timingMs || h.velocity)) return null;
  // Moving or adding a note in the bridge must not reseed the next chorus.
  let state = (h.seed+1)^Math.imul(startBar,0x9e3779b1);
  for (const char of track.id) state = Math.imul(state ^ char.charCodeAt(0), 16777619);
  const next = () => ((state = Math.imul(state, 1664525) + 1013904223 >>> 0) / 2147483648 - 1);
  return () => ({
    sec: (track.instrument === 'acid303' ? 0 : next() * h.timingMs * .001),
    vel: next() * h.velocity,
  });
}

export function compileToTimeline(song) {
  const streams = new Map();
  const legacyFeel=song.version==='acid309.v4';
  const secondsPerBeat = 60 / song.bpm;
  const swingStep = (step) => {
    const pair = Math.floor(step / 2);
    const offset = step - pair * 2;
    return (2 * pair + (offset < 1 ? offset * 2 * song.swing : 2 * song.swing + (offset - 1) * 2 * (1 - song.swing))) / 4;
  };
  const time = (beat) => ({ beat, ppqn: Math.round(beat * PPQN), sec: beat * secondsPerBeat });
  const tracks = song.tracks.map((track) => ({ id: track.id, engine: track.engine, notes: [], automation: [] }));
  const byId = new Map(tracks.map((track) => [track.id, track]));
  const sections = [];
  let totalBars = 0;
  for (const [index, section] of song.arrangement.entries()) {
    const startBar = totalBars;
    if(!legacyFeel||!index) for(const track of song.tracks) streams.set(track.id,expression(track,startBar));
    totalBars += section.bars;
    const start = time(startBar * 4);
    const end = time(totalBars * 4);
    sections.push({ index, name: section.name, pattern: section.pattern, startBar, endBar: totalBars, bars: section.bars, start, end });
    for (const ramp of section.automation) byId.get(ramp.track)?.automation.push({ ...ramp, start, end });
    const pattern = song.patterns[section.pattern];
    for (let bar = 0; bar < section.bars; bar += pattern.bars) {
      const baseStep = (startBar + bar) * 16;
      for (const [id, events] of Object.entries(pattern.tracks)) {
        const lane = byId.get(id);
        if (!lane) continue; // muted, solo-excluded or unselected part
        for (const event of events) {
          const step = baseStep + event.step;
          if (step >= totalBars * 16) continue;
          const feel = streams.get(id)?.();
          const nominal = swingStep(step);
          const jitter = Math.min(.4 * (end.beat - nominal), Math.max(start.beat - nominal, (feel?.sec ?? 0) / secondsPerBeat));
          const base = nominal + jitter;
          const noteEnd = swingStep(step + event.len * (event.slide && lane.engine !== 'vocal' ? 1.15 : 1)) + jitter;
          const velocity = Math.max(.01, Math.min(1, event.vel + (feel?.vel ?? 0)));
          const strum = typeof event.strum === 'number' ? event.strum
            : event.strum?.beats ?? ((event.strum?.seconds ?? 0) / secondsPerBeat);
          for (const [voice, pitch] of event.notes.entries()) {
            const offset = voice * strum;
            const beat = base + offset;
            if (beat >= end.beat) continue;
            lane.notes.push({ step, pitch, velocity, ...(event.phonemes && {phonemes:event.phonemes}), ...(event.articulation && {articulation:event.articulation}), ...(event.lyric && { lyric: event.lyric }), ...(event.inhale && {inhale:event.inhale}), slide: Boolean(event.slide), lenSteps: event.len,
              ...time(beat), end: time(Math.min(end.beat, noteEnd + offset)) });
          }
        }
      }
    }
  }
  for (const track of tracks) {
    track.notes.sort((a, b) => a.beat - b.beat || a.pitch - b.pitch);
    if (track.engine === 'vocal') for (let i = 1; i < track.notes.length; i++) {
      const prev = track.notes[i - 1], note = track.notes[i];
      if (prev.end.beat > note.beat) prev.end = time(note.beat);
    }
  }
  const kicks = [...new Set(song.tracks.flatMap((track, i) => isDrumTrack(track)
    ? tracks[i].notes.filter(({ pitch }) => pitch === 36 || pitch === 35).map(({ beat }) => beat) : []))]
    .sort((a, b) => a - b).map(time);
  return { ppqnPerBeat: PPQN, bpm: song.bpm, totalBars, durationSec: time(totalBars * 4).sec,
    totalPpqn: totalBars * BAR, sections, tracks, kicks };
}

function parameterAt(lane, param, beat, fallback) {
  let value = fallback;
  for (const ramp of lane.automation) {
    if (ramp.param !== param) continue;
    if (beat < ramp.start.beat) break;
    value = ramp.to;
    if (beat < ramp.end.beat) return ramp.from + (ramp.to - ramp.from) * (beat - ramp.start.beat) / (ramp.end.beat - ramp.start.beat);
  }
  return value;
}

const MIDI_CC = { cutoff: 74, resonance: 71, volume: 7, reverbSend: 91, delaySend: 94 };
export const GS_RESET = [0x41, 0x10, 0x42, 0x12, 0x40, 0, 0x7f, 0, 0x41, 0xf7];

export function trackControls(track, lane, timeline) {
  const acid = track.instrument === 'acid303';
  const defaults = {
    cutoff: acid ? track.params.cutoff : track.filterCutoff,
    resonance: acid ? track.params.resonance : track.filterResonance,
    volume: track.volume, reverbSend: track.reverbSend, delaySend: track.delaySend, drive: track.drive,
  };
  const time = new Map([[0, 1]]);
  for (const { start, end } of lane.automation) {
    for (let beat = start.beat; beat < end.beat; beat += .125) if (!time.has(beat)) time.set(beat, 1);
    if (!time.has(end.beat)) time.set(end.beat, 1);
  }
  if (track.sidechain) for (const [index, { beat }] of timeline.kicks.entries()) {
    const release = Math.min(beat + .72, timeline.kicks[index + 1]?.beat ?? Infinity, timeline.totalBars * 4);
    for (let j = 0; j <= 8; j++) {
      const point = beat + (release - beat) * j / 8;
      time.set(point, Math.min(time.get(point) ?? 1, 1 - .82 * track.sidechain * (1 - j / 8) ** 1.4));
    }
  }
  const state = new Map();
  const events = [];
  let kickIndex = -1;
  for (const [beat, duckAtPoint] of [...time].sort(([a], [b]) => a - b)) {
    while (timeline.kicks[kickIndex + 1]?.beat <= beat) kickIndex++;
    const lastKick = timeline.kicks[kickIndex]?.beat;
    const kickRelease = Math.min(.72, (timeline.kicks[kickIndex + 1]?.beat ?? Infinity) - lastKick);
    const duck = track.sidechain && Number.isFinite(lastKick) && beat - lastKick < kickRelease
      ? 1 - .82 * track.sidechain * (1 - (beat - lastKick) / kickRelease) ** 1.4 : 1;
    for (const [param, fallback] of Object.entries(defaults)) {
      const value = parameterAt(lane, param, beat, fallback);
      const mapped = param === 'volume' ? midiValue(dbGain(value - 6) * Math.min(duck, duckAtPoint) * 127)
        : param === 'cutoff' ? ccCutoff(value) : param === 'resonance' ? ccResonance(value) : midiValue(value * 127);
      const linear = param === 'volume' ? dbGain(value) * Math.min(duck, duckAtPoint) : undefined;
      if (state.get(param) !== (linear ?? mapped)) {
        state.set(param, linear ?? mapped);
        events.push({ beat, ppqn: Math.round(beat * PPQN), sec: beat * 60 / timeline.bpm, param, cc: MIDI_CC[param], value: mapped, ...(linear !== undefined && { linear }) });
      }
    }
  }
  return events;
}

export function withNoteOffs(notes, toPosition, minLength = 1) {
  const active = new Map();
  const events = [];
  for (const note of notes) {
    const position = toPosition(note);
    const previous = active.get(note.pitch);
    const off = { position: Math.max(position + minLength, toPosition(note.end)), note, on: false };
    if (previous?.on.position === position) {
      previous.off.position = Math.max(previous.off.position, off.position);
      if (note.velocity > previous.on.note.velocity) previous.on.note = note;
      continue;
    }
    if (previous && previous.off.position > position) previous.off.position = position;
    const on = { position, note, on: true };
    active.set(note.pitch, { on, off });
    events.push(on, off);
  }
  return events.sort((a, b) => a.position - b.position || Number(a.on) - Number(b.on));
}

export function slideSources(notes) {
  const sources = new Map();
  let previous;
  for (const note of notes) {
    if (previous?.slide && previous.end.beat >= note.beat - .04 &&
      previous.beat < note.beat && previous.pitch !== note.pitch) sources.set(note, previous.pitch);
    previous = note;
  }
  return sources;
}

// Scripting facades expose dB, but their automation lane values use normalized knob positions.
function normalizedDb(db, min, mid, max) {
  if (db <= min) return 0;
  if (db >= max) return 1;
  // Invert the SDK's rational curve through (0,min), (0.5,mid), (1,max).
  const center = (mid - min) / (max - min);
  const shape = (1 - center) / center;
  const level = (db - min) / (max - min);
  return shape * level / (1 - level + shape * level);
}

const fmPresets = {
  epiano: { algorithm: 4, ratios: [1, 1, 7, 1, 3, 1], levels: [69, 95, 61, 84, 68, 99], sustain: 40 },
  bell: { algorithm: 4, ratios: [3, 1, 7, 2, 5, 1], levels: [67, 88, 59, 76, 72, 99], sustain: 16 },
  bass: { algorithm: 15, ratios: [1, 1, 2, 1, 1, 1], levels: [48, 90, 52, 72, 63, 99], sustain: 56 },
  metallic: { algorithm: 4, ratios: [7, 1, 11, 3, 13, 2], levels: [85, 90, 86, 87, 84, 99], sustain: 24 },
  organ: { algorithm: 31, ratios: [1, 2, 3, 4, 6, 8], levels: [85, 78, 72, 69, 62, 57], sustain: 92 },
};
const phasePresets = {
  synthBass: { wave: 0, lines: 0, rate: 65, depth: 66 },
  glassLead: { wave: 5, lines: 2, rate: 78, depth: 55 },
  brassPad: { wave: 4, lines: 3, rate: 38, depth: 82 },
  pluck: { wave: 1, lines: 0, rate: 90, depth: 43 },
};
const korpusPresets = {
  marimba: { exciter: 0, objectA: 0, dampingA: .38, position: .27 },
  kalimba: { exciter: 0, objectA: 1, dampingA: .53, position: .17, stroke: .2 },
  steel: { exciter: 0, objectA: 4, dampingA: .27, position: .32 },
  pluck: { exciter: 3, objectA: 0, dampingA: .44, position: .22 },
};
const delayIndices = new Map([[.25, 8], [.5, 11], [.75, 13], [1, 14], [1.5, 17], [2, 19]]);

function openDawVoice(track, lane, legacy) {
  const p = track.params;
  const slide = lane.notes.some((note) => note.slide);
  switch (track.instrument) {
    case 'acid303': return {
      waveform: p.waveform === 'saw' ? 0 : 1, cutoff: p.cutoff * track.filterCutoff,
      resonance: Math.max(p.resonance, track.filterResonance), envMod: p.envMod, decay: p.decay, accent: p.accent, volume: -2,
    };
    case 'supersaw': {
      const mono = p.role === 'bass' || p.glide > 0 || slide && p.role === 'lead';
      return {
        voicingMode: mono ? 0 : 1, unisonCount: p.unison, unisonDetune: p.detune, unisonStereo: p.role === 'bass' ? .24 : .95,
        cutoff: cutoffHz(Math.min(p.cutoff, track.filterCutoff)), resonance: resonanceQ(legacy ?
          Math.max(p.resonance, track.filterResonance) : .59 + .18 * Math.max(p.resonance, track.filterResonance)),
        filterOrder: legacy ? 4 : 1, filterEnvelope: p.role === 'stab' ? .55 : p.role === 'pluck' ? .66 : .12,
        attack: p.attack, decay: p.decay, sustain: p.sustain, release: p.release,
        glideTime: p.glide || (slide ? .11 : 0),
      };
    }
    case 'fm': {
      const { algorithm, ratios, levels, sustain } = fmPresets[p.preset];
      return { algorithm, oscKeySync: 1, volume: legacy ? .86 : 1, operators: (legacy ? ratios : ratios.toReversed()).map((coarse, i) => ({
        coarse, mode: 0, enabled: 1, fine: 0, detune: 7, velocitySens: legacy ? 3 : 2,
        outputLevel: Math.min(99, Math.round(legacy ? levels[i] * (i === 5 ? 1 : .66 + p.brightness * .46) :
          levels[5 - i] * (p.preset === 'organ' || i % 2 === 0 ? 1 : .76 + p.brightness * .4))),
        rate1: 96, rate2: Math.round(85 - 59 * p.decay), rate3: 49, rate4: 51,
        level1: 99, level2: sustain, level3: sustain, level4: 0,
      })) };
    }
    case 'phase': {
      const { wave, lines, rate, depth } = phasePresets[p.preset];
      const dcw = { rate1: 98, level1: Math.round(depth * (.45 + p.brightness * .55)), rate2: rate, level2: 24, rate3: 74, level3: 0, sustain: 2, end: 3 };
      const dca = { rate1: p.preset === 'brassPad' ? 61 : 98, level1: 99, rate2: !legacy && p.preset === 'pluck' ? 64 : rate, level2: p.preset === 'pluck' ? 12 : 78,
        rate3: 65, level3: 0, sustain: 2, end: 3 };
      return { lineSelect: lines, detune: lines ? 9 : 0, glideTime: slide ? .1 : 0, voicingMode: slide ? 0 : 1,
        lines: [{ wave1: wave }, { wave1: wave }], envelopes: [{}, dcw, dca, {}, dcw, dca] };
    }
    case 'guitar': return { mode: 1, damping: p.damping, pluck: p.brightness, body: 2 };
    default: return undefined;
  }
}

function cubedBanks(lane, timeline) {
  const silent = Array.from({ length: 64 }, () => ({ active: false }));
  const blocks = Array.from({ length: Math.ceil(timeline.totalBars / 4) }, () => silent.map((step) => ({ ...step })));
  for (const note of lane.notes) {
    const step = Math.min(timeline.totalBars * 16 - 1, Math.round(note.step));
    const steps = blocks[Math.floor(step / 64)];
    const index = step % 64;
    const count = Math.min(64 - index, Math.max(1, Math.ceil(note.lenSteps)));
    for (let j = 0; j < count; j++) {
      if (steps[index + j].active && j > 0) continue;
      steps[index + j] = { note: note.pitch, active: true, accent: j === 0 && note.velocity >= .95,
        slide: j < count - 1 || note.slide };
    }
  }
  // Cubed has sixteen slots. Reserve one slot per unit for silence during other banks.
  const keys = new Map();
  const unique = [];
  const order = blocks.map((steps) => {
    const key = JSON.stringify(steps);
    if (keys.has(key)) return keys.get(key);
    const index = unique.length;
    keys.set(key, index);
    unique.push(steps);
    return index;
  });
  return Array.from({ length: Math.ceil(unique.length / 15) }, (_, bank) => ({
    patterns: [silent, ...unique.slice(bank * 15, (bank + 1) * 15)],
    order: order.map((id) => Math.floor(id / 15) === bank ? id % 15 + 1 : 0),
  }));
}

function addAutomation(unit, target, property, points, duration) {
  const region = unit.addValueTrack(target, property).addRegion({ position: 0, duration, loopDuration: duration });
  region.addEvents(points);
}

function addUnit(project, track, lane, timeline, aux, bank, mapping, legacy) {
  const device = OPENDAW_INSTRUMENTS[track.instrument].device;
  const unit = project.addInstrumentUnit(device, { label: track.label, volume: track.volume, panning: track.pan }, openDawVoice(track, lane, legacy));
  if (track.instrument === 'drumkit') {
    const kit = DRUM_KITS[track.params.kitStyle];
    for (const [id, pad] of Object.entries(DRUMS)) {
      const params = { ...pad.params, ...kit[id] };
      const tight=track.params.tightness;
      if (tight) {
        // Shorten tails without moving transients or changing the MIDI gate.
        if (params.decay) params.decay*=1-tight*(id==='bd'?.62:id==='sd'?.42:.25);
        if (params.rumble) params.rumble*=1-.88*tight;
        if (params.wireDecay) params.wireDecay*=1-.53*tight;
      }
      params.volume += track.padDb?.[pad.note] ?? 0;
      unit.instrument.addPad(pad.device, params, { note: pad.note, exclude: Boolean(pad.choke) });
    }
  }
  if (track.instrument === 'korpus') project.context.edit(() => {
    for (const [field, value] of Object.entries(korpusPresets[track.params.preset])) unit.instrument.box[field].setValue(value);
  });
  if (track.instrument === 'supersaw') {
    unit.instrument.oscillators[0].waveform = 2; // ClassicWaveform.saw
    unit.instrument.oscillators[0].volume = -2;
    unit.instrument.oscillators[1].volume = track.params.role === 'stab' ? -7 : -10;
    unit.instrument.oscillators[1].waveform = unit.instrument.oscillators[0].waveform;
    unit.instrument.oscillators[1].tune = track.params.role === 'stab' ? 700 : 5;
  }
  const automation = new Set(lane.automation.map(({ param }) => param));
  const drive = Math.max(track.drive, track.params.drive ?? 0);
  const shaper = drive || automation.has('drive') ? unit.addAudioEffect('Waveshaper',
    { equation: 'tanh', inputGain: 14, outputGain: -5, mix: drive }) : null;
  const nativeFilter = track.instrument === 'supersaw' || track.instrument === 'acid303';
  const filter = !nativeFilter && (track.filterCutoff < 1 || track.filterResonance || automation.has('cutoff') || automation.has('resonance'))
    ? unit.addAudioEffect('Revamp', { lowPass: { enabled: true, frequency: cutoffHz(track.filterCutoff),
      order: 1, q: resonanceQ(track.filterResonance || .62) } }) : null;
  // Calibration after tone processing, independent of the user's fader and automation.
  // StereoTool trim is bounded. Cascade small stages for quiet FM carriers.
  for (let trim = track.trimDb ?? 0; Math.abs(trim) > .001;) {
    const volume = Math.min(6, Math.max(-48, trim));
    unit.addAudioEffect('StereoTool', { volume });
    trim -= volume;
  }
  const reverb = track.reverbSend || automation.has('reverbSend') ? unit.addSend(aux.reverb, { amount: sendDb(track.reverbSend) }) : null;
  const delay = track.delaySend || automation.has('delaySend') ? unit.addSend(aux.delay, { amount: sendDb(track.delaySend) }) : null;

  if (bank) {
    bank.patterns.forEach((steps, index) => unit.instrument.patterns[index].setSteps(steps));
    unit.instrument.patternIndex = bank.order[0];
    if (project.groove.kind === 'Shuffle') unit.instrument.groove = project.groove;
    addAutomation(unit, unit.instrument, 'patternIndex', bank.order.map((index, block) =>
      ({ position: block * 4 * BAR, value: index / 15, interpolation: hold })), timeline.totalPpqn);
  } else if (lane.notes.length) {
    const region = unit.noteTracks[0].addRegion({ position: 0, duration: timeline.totalPpqn, loopDuration: timeline.totalPpqn });
    region.addEvents(lane.notes.map(({ ppqn, end, pitch, velocity }) =>
      ({ position: ppqn, duration: Math.max(1, end.ppqn - ppqn), pitch, velocity })));
  }

  const volumeCurve = mapping?.volume ?? ((db) => normalizedDb(db, -96, -9, 6));
  const sendCurve = mapping?.send ?? ((db) => normalizedDb(db, -72, -12, 0));
  const bindings = {
    volume: [unit, 'volume', volumeCurve],
    cutoff: [filter ?? unit.instrument, filter ? 'lowPass.frequency' : 'cutoff', (value) => value],
    resonance: [filter ?? unit.instrument, filter ? 'lowPass.q' : 'resonance', (v) => !legacy && track.instrument === 'supersaw' ? .59 + .18 * v : v],
    reverbSend: [reverb, 'amount', (value) => sendCurve(sendDb(value))],
    delaySend: [delay, 'amount', (value) => sendCurve(sendDb(value))],
    drive: [shaper, 'mix', (value) => value],
  };
  for (const param of automation) {
    if (param === 'volume' && track.sidechain) continue;
    const [target, path, convert] = bindings[param];
    const ramps = lane.automation.filter((ramp) => ramp.param === param);
    const points = [];
    const current = path.startsWith('lowPass.') ? target.lowPass[path.split('.')[1]] : target[path];
    if (ramps[0].start.ppqn > 0) {
      const fallback = param === 'reverbSend' ? track.reverbSend : param === 'delaySend' ? track.delaySend
        : param === 'cutoff' ? (current > 1 ? Math.log(current / 20) / Math.log(1000) : current)
          : param === 'resonance' && track.instrument === 'supersaw' ? Math.max(track.params.resonance, track.filterResonance)
          : param === 'resonance' && track.instrument !== 'acid303' ? Math.log(current / .01) / Math.log(1000) : current;
      points.push({ position: 0, value: convert(fallback), interpolation: hold });
    }
    for (const ramp of ramps) {
      const end = Math.min(timeline.totalPpqn - 1, ramp.end.ppqn - 1);
      points.push({ position: ramp.start.ppqn, value: convert(ramp.from) },
        { position: end, value: convert(ramp.to), interpolation: hold });
    }
    addAutomation(unit, target, path, points, timeline.totalPpqn);
  }
  if (track.sidechain && (timeline.kicks.length || automation.has('volume'))) {
    const controls = trackControls(track, lane, timeline).filter(({ param, ppqn }) => param === 'volume' && ppqn < timeline.totalPpqn);
    const points = new Map(controls.map(({ ppqn, linear, value }) => [ppqn,
      { position: ppqn, value: volumeCurve(legacy ? (value ? 6 + 20 * Math.log10(value / 127) : -96)
        : (linear ? 20 * Math.log10(linear) : -96)) }]));
    for (const kick of timeline.kicks) if (kick.ppqn > 0 && points.has(kick.ppqn)) {
      points.set(kick.ppqn - 1, { position: kick.ppqn - 1, value: volumeCurve(parameterAt(lane, 'volume', kick.beat, track.volume)), interpolation: hold });
    }
    addAutomation(unit, unit, 'volume', [...points.values()].sort((a, b) => a.position - b.position), timeline.totalPpqn);
  }
}

export function buildOpenDawProject(api, song, timeline, mapping) {
  const project = api.newProject(song.title);
  project.bpm = song.bpm;
  project.duration = timeline.totalPpqn;
  if (project.groove.kind === 'Shuffle') {
    // SDK shuffle maps the midpoint of each cell to its amount after a 1% margin.
    project.groove.duration = STEP * 2;
    project.groove.amount = (song.swing - .01) / .98;
  }
  const reverb = project.addAuxUnit({ label: 'Reverb', volume: song.reverb.gain });
  reverb.addAudioEffect('DattorroReverb', { decay: song.reverb.decay, damping: song.reverb.damping, wet: 0, dry: -96 });
  const delay = project.addAuxUnit({ label: 'Delay', volume: song.delay.gain });
  delay.addAudioEffect('Delay', { delay: delayIndices.get(song.delay.beats), feedback: song.delay.feedback, wet: 0, dry: -96 });
  for (const [i, track] of song.tracks.entries()) {
    if (track.engine !== 'opendaw') continue;
    const lane = timeline.tracks[i];
    const banks = track.instrument === 'acid303' ? cubedBanks(lane, timeline) : [null];
    for (const bank of banks) addUnit(project, track, lane, timeline, { reverb, delay }, bank, mapping, song.master?.legacyTone);
  }
  project.output.volume = 0;
  return project;
}

function gsDelayTime(milliseconds) {
  // Roland GS center delay uses 5, 10, 20 and 50 ms increments in this range.
  if (milliseconds < 100) return 70 + Math.round((milliseconds - 50) / 5);
  if (milliseconds < 200) return 80 + Math.round((milliseconds - 100) / 10);
  if (milliseconds < 500) return 90 + Math.round((milliseconds - 200) / 20);
  return Math.min(115, 105 + Math.round((milliseconds - 500) / 50));
}

export async function renderSf2Tracks(spessaSynthModule, sf2ArrayBuffer, song, timeline, sampleRate = 48000) {
  const tracks = song.tracks.filter(({ engine }) => engine === 'sf2');
  if (!tracks.length) return null;
  // A GM part has 16 channels. Render banks serially and accumulate rather
  // than aliasing channel 17 onto the first instrument or losing its effects.
  if (tracks.length > 16) {
    let bus;
    for (let i = 0; i < tracks.length; i += 16) {
      const stem = await renderSf2Tracks(spessaSynthModule, sf2ArrayBuffer, { ...song, tracks: tracks.slice(i, i + 16) }, timeline, sampleRate);
      if (!bus) { bus = stem; continue; }
      bus.peak = 0;
      for (let f = 0; f < bus.left.length; f++) {
        bus.left[f] += stem.left[f];
        bus.right[f] += stem.right[f];
        bus.peak = Math.max(bus.peak, Math.abs(bus.left[f]), Math.abs(bus.right[f]));
      }
    }
    return bus;
  }
  const { MIDIUtils, SoundBankLoader, SpessaSynthProcessor } = spessaSynthModule;
  const bank = SoundBankLoader.fromArrayBuffer(sf2ArrayBuffer);
  const synth = new SpessaSynthProcessor(sampleRate, { effectsEnabled: true, initialTime: 0 });
  try {
    await synth.ready;
    synth.soundBankManager.addSoundBank(bank, 'acid309');
    synth.systemExclusive(new Uint8Array(GS_RESET));
    synth.setSystemParameter('masterGain', 2.05);
    synth.setSystemParameter('reverbGain', dbGain(song.reverb.gain));
    synth.setSystemParameter('delayGain', dbGain(song.delay.gain));
    synth.systemExclusive(MIDIUtils.setGSReverbParameter(0, 'time', midiValue(song.reverb.decay * 127)).data);
    synth.systemExclusive(MIDIUtils.setGSReverbParameter(0, 'preLowpass', Math.round(song.reverb.damping * 7)).data);
    synth.systemExclusive(MIDIUtils.setGSDelayParameter(0, 'timeCenter', gsDelayTime(song.delay.beats * 60000 / song.bpm)).data);
    synth.systemExclusive(MIDIUtils.setGSDelayParameter(0, 'feedback', midiValue(64 + song.delay.feedback * 63)).data);
    const frames = Math.ceil(timeline.durationSec * sampleRate);
    const left = new Float32Array(frames);
    const right = new Float32Array(frames);
    const events = [];
    const drive = new Float32Array(tracks.length);
    const hasDrive = tracks.some((track) => track.drive ||
      timeline.tracks.find(({ id }) => id === track.id).automation.some(({ param }) => param === 'drive'));
    const blockSize = 128;
    const block = () => [new Float32Array(blockSize), new Float32Array(blockSize)];
    const summed = hasDrive ? block() : null;
    const channels = hasDrive ? tracks.map(block) : null;
    const scratch = hasDrive ? [...summed, ...channels.flat()] : null;
    const toFrame = ({ sec }) => Math.round(sec * sampleRate);
    for (const [channel, track] of tracks.entries()) {
      const patch = sf2Patch(track);
      synth.midiChannels[channel].setDrums(Boolean(patch.drum));
      synth.controllerChange(channel, 0, patch.bank === 128 ? 0 : patch.bank);
      synth.controllerChange(channel, 32, 0);
      synth.programChange(channel, patch.program);
      // Spessa's MIDI CC7 has a squared amplitude response. Hold it at the
      // calibrated -8 dB reference, use a floating gain for the actual fader.
      const part = synth.midiChannels[channel];
      const referenceGain = dbGain(6 + 8 + (track.trimDb ?? 0));
      if (song.master?.legacyTone) part.setSystemParameter('gain',dbGain(6 + (track.trimDb ?? 0)));
      else synth.controllerChange(channel, 7, 25);
      for (const [pitch, db] of Object.entries(track.padDb ?? {})) {
        const pad = part.drumParams[pitch];
        if (pad) pad.level = 120 * dbGain(db / 2);
      }
      synth.controllerChange(channel, 10, midiValue(64 + track.pan * (track.pan < 0 ? 64 : 63)));
      synth.controllerChange(channel, 93, midiValue(track.chorusSend * 127));
      const lane = timeline.tracks.find(({ id }) => id === track.id);
      const glides = patch.drum ? new Map() : slideSources(lane.notes);
      if (glides.size) synth.controllerChange(channel, 5, 29);
      for (const entry of trackControls(track, lane, timeline)) {
        events.push({ position: toFrame(entry), order: 0, run: entry.param === 'drive'
          ? () => { drive[channel] = entry.value / 127; }
          : entry.param === 'volume' && !song.master?.legacyTone ? () => part.setSystemParameter('gain', referenceGain * entry.linear)
          : () => synth.controllerChange(channel, entry.cc, entry.value) });
      }
      for (const { position, note, on } of withNoteOffs(lane.notes, toFrame)) {
        events.push({ position, order: on ? 2 : 1, run: () => {
          if (on) {
            if (glides.has(note)) synth.controllerChange(channel, 84, glides.get(note));
            synth.noteOn(channel, note.pitch, Math.max(1, midiValue(note.velocity * 127)));
          } else synth.noteOff(channel, note.pitch);
        } });
      }
    }
    events.sort((a, b) => a.position - b.position || a.order - b.order);
    let next = 0;
    for (let pos = 0; pos < frames;) {
      while (events[next]?.position <= pos) events[next++].run();
      const count = Math.min(blockSize, frames - pos, (events[next]?.position ?? Infinity) - pos);
      if (!hasDrive) synth.process(left, right, pos, count);
      else {
        for (const channel of scratch) channel.fill(0);
        synth.process(...summed, 0, count, channels);
        for (const [index, [dryL, dryR]] of channels.entries()) {
          const mix = drive[index];
          if (!mix) continue;
          const input = 1 + 3 * mix;
          for (let i = 0; i < count; i++) {
            summed[0][i] += (Math.tanh(dryL[i] * input) - dryL[i]) * mix;
            summed[1][i] += (Math.tanh(dryR[i] * input) - dryR[i]) * mix;
          }
        }
        left.set(summed[0].subarray(0, count), pos);
        right.set(summed[1].subarray(0, count), pos);
      }
      pos += count;
    }
    let peak = 0;
    for (let i = 0; i < frames; i++) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
    return { left, right, sampleRate, peak };
  } finally {
    synth.destroy();
  }
}

export function isTrackAudible(song, track) {
  return !track.mute && (Boolean(track.solo) || !song.tracks.some(other => other.solo && !other.mute));
}
