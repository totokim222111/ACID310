import { processInsert } from './character.js';
// Shared channel strip for vocals, studio instruments, recordings and clips.
const amp = db => 10 ** (db / 20);
const mix = (a, b, x) => a + (b - a) * x;

function automation(lane, param, fallback) {
  const ramps = (lane.automation ?? []).filter(ramp => ramp.param === param);
  let index = 0;
  return sec => {
    while (index < ramps.length && sec >= ramps[index].end.sec) fallback = ramps[index++].to;
    const ramp = ramps[index];
    return !ramp || sec < ramp.start.sec ? fallback
      : mix(ramp.from, ramp.to, (sec - ramp.start.sec) / (ramp.end.sec - ramp.start.sec));
  };
}

// Four-line damped feedback network with an orthogonal scattering matrix.
function room(rate, { decay = .62, damping = .36, gain = -5 } = {}) {
  const lines = [.0311, .0377, .0419, .0533].map(t => new Float32Array(Math.round(rate * t)));
  const state = new Float64Array(4);
  const feedback = .42 + .48 * decay;
  const level = .31 * amp(gain);
  return (i, l, r, left, right) => {
    let reflected = 0;
    for (let j = 0; j < 4; j++) {
      state[j] += (1 - damping * .88) * (lines[j][i % lines[j].length] - state[j]);
      reflected += .5 * state[j];
    }
    for (let j = 0; j < 4; j++) {
      lines[j][i % lines[j].length] = (j % 2 ? r : l) + feedback * (reflected - state[j]);
    }
    left[i] += level * (state[0] - state[1] + state[2]);
    right[i] += level * (state[1] + state[2] - state[3]);
  };
}

// Topology-preserving state-variable low-pass. Integrator states are retained
// when cutoff sweeps through a section boundary.
function lowpass() {
  let s1 = 0, s2 = 0;
  return (x, g, k) => {
    const band = (s1 + g * (x - s2)) / (1 + g * (g + k));
    const low = s2 + g * band;
    s1 = 2 * band - s1;
    s2 = 2 * low - s2;
    return low;
  };
}

function chorus(rate, speed, phase) {
  const line = new Float32Array(Math.ceil(rate * .027));
  return (i, x) => {
    const at = i % line.length;
    line[at] = x;
    const read = at + line.length - rate * (.019 + .004 * Math.sin(i * (2 * Math.PI * speed / rate) + phase));
    const j = Math.floor(read);
    return mix(line[j % line.length], line[(j + 1) % line.length], read - j);
  };
}

// Mono uses constant power, stereo retains the original channel levels at
// center. Returns are added to the caller's bus. No normalization/limiter here.
export function mixStereoTrack(source, output, track, lane, song, timeline, sampleRate = 48000, hall = null) {
  const [left, right] = output;
  const [a, b] = source;
  if (a.length !== left.length || left.length !== right.length || (b && b.length !== left.length)) {
    throw new RangeError('트랙과 출력 버스의 프레임 수가 일치하지 않습니다.');
  }
  processInsert(source,track,lane,sampleRate);
  const pan = track.pan ?? 0;
  const l = pan === 1 ? 0 : Math.cos((b ? Math.max(0, pan) : (1 + pan) / 2) * Math.PI / 2);
  const r = pan === -1 ? 0 : Math.cos((b ? Math.max(0, -pan) : (1 - pan) / 2) * Math.PI / 2);
  const automated = new Set(lane.automation?.map(ramp => ramp.param));
  const volume = automation(lane, 'volume', track.volume ?? -8);
  const drive = automation(lane, 'drive', track.drive ?? 0);
  const cutoff = automation(lane, 'cutoff', track.filterCutoff ?? 1);
  const resonance = automation(lane, 'resonance', track.filterResonance ?? 0);
  const filtered = (track.filterCutoff ?? 1) < 1 || track.filterResonance || automated.has('cutoff') || automated.has('resonance');
  const filterL = lowpass(), filterR = lowpass();
  const wet = track.reverbSend || automated.has('reverbSend');
  const hallInput = wet && hall?.send(a.length);
  const reverb = wet && !hallInput && room(sampleRate, song.reverb);
  const reverbSend = automation(lane, 'reverbSend', track.reverbSend ?? 0);
  const delaySend = automation(lane, 'delaySend', track.delaySend ?? 0);
  const delayFrames = Math.round((song.delay?.beats ?? .75) * sampleRate * 60 / song.bpm);
  const delay = (track.delaySend || automated.has('delaySend')) && new Float32Array(2 * delayFrames);
  const delayGain = amp(song.delay?.gain ?? -7);
  const feedback = Math.min(.86, song.delay?.feedback ?? .36);
  const ensembleL = track.chorusSend && chorus(sampleRate, .32, 0);
  const ensembleR = track.chorusSend && chorus(sampleRate, .38, Math.PI / 2);
  const kicks = timeline.kicks ?? [];
  const release = .72 * 60 / song.bpm;
  let kick = -1;
  // Smooth the control rate, including jumps between sections, at audio rate.
  const slew = 1 - Math.exp(-1 / (.002 * sampleRate));
  let gain, g, k, distortion;
  for (let block = 0; block < a.length; block += 32) {
    const sec = block / sampleRate;
    let target = amp(volume(sec));
    if (track.sidechain) {
      while (kicks[kick + 1]?.sec <= sec) kick++;
      if (kick >= 0) target *= 1 - .82 * track.sidechain * Math.max(0, 1 - (sec - kicks[kick].sec) / release) ** 1.4;
    }
    const targetG = filtered ? Math.tan(Math.PI * Math.min(.45, 20 * 1000 ** cutoff(sec) / sampleRate)) : 0;
    const targetK = filtered ? Math.SQRT2 * .18 ** resonance(sec) : 0;
    const targetDrive = !track.driveMode || track.driveMode==='classic' ? drive(sec) : 0;
    if (!block) {
      gain = target;
      g = targetG;
      k = targetK;
      distortion = targetDrive;
    }
    const end = Math.min(a.length, block + 32);
    for (let i = block; i < end; i++) {
      gain += slew * (target - gain);
      let x = a[i], y = b ? b[i] : x;
      if (filtered) {
        g += slew * (targetG - g);
        k += slew * (targetK - k);
        x = filterL(x, g, k);
        y = b ? filterR(y, g, k) : x;
      }
      distortion += slew * (targetDrive - distortion);
      if (distortion > .00001) {
        const pre = 1 + 4 * distortion;
        const post = (1 + .32 * distortion) / pre;
        x = mix(x, Math.tanh(pre * x) * post, distortion);
        y = b ? mix(y, Math.tanh(pre * y) * post, distortion) : x;
      }
      x *= gain * l;
      y *= gain * r;
      left[i] += x;
      right[i] += y;
      if (ensembleL) {
        left[i] += ensembleL(i, x) * track.chorusSend * .36;
        right[i] += ensembleR(i, y) * track.chorusSend * .36;
      }
      if (delay) {
        const offset = (i % delayFrames) * 2;
        const send = delaySend(i / sampleRate);
        const dl = delay[offset], dr = delay[offset + 1];
        left[i] += dl * delayGain;
        right[i] += dr * delayGain;
        delay[offset] = x * send + dr * feedback;
        delay[offset + 1] = y * send + dl * feedback;
      }
      if (hallInput) {
        const send = reverbSend(i / sampleRate);
        hallInput[0][i]+=x*send;
        hallInput[1][i]+=y*send;
      } else if (reverb) {
        const send = reverbSend(i / sampleRate);
        reverb(i, x * send, y * send, left, right);
      }
    }
  }
  return output;
}
