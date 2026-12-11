const db = (linear) => linear > 0 ? 20 * Math.log10(linear) : -Infinity;
const amp = (decibels) => 10 ** (decibels / 20);

export function mixStems(opendawAudio, sf2Audio, { opendawGain = 1, sf2Gain = 1 } = {}) {
  const frames = Math.max(opendawAudio?.[0].length ?? 0, sf2Audio?.[0].length ?? 0);
  return [0, 1].map((channel) => {
    const left = opendawAudio?.[channel];
    const right = sf2Audio?.[channel];
    const output = new Float32Array(frames);
    for (let i = 0; i < frames; i++) output[i] = (left?.[i] ?? 0) * opendawGain + (right?.[i] ?? 0) * sf2Gain;
    return output;
  });
}

const radius = 8;
const fir = [1, 2, 3].map((phase) => {
  const taps = Array.from({ length: radius * 2 }, (_, i) => {
    const x = i + 1 - radius - phase / 4;
    return Math.sin(Math.PI * x) / (Math.PI * x) * (.5 + .5 * Math.cos(Math.PI * x / radius));
  });
  const sum = taps.reduce((sum, value) => sum + value, 0);
  return taps.map((value) => value / sum);
});

function stereoFramePeaks(left, right, callback) {
  for (let i = 0; i < left.length; i++) {
    let peak = Math.max(Math.abs(left[i]), Math.abs(right[i]));
    const start = i - radius + 1;
    for (const phase of fir) {
      let l = 0;
      let r = 0;
      if (start >= 0 && start + phase.length <= left.length) {
        for (let j = 0; j < phase.length; j++) {
          l += left[start + j] * phase[j];
          r += right[start + j] * phase[j];
        }
      } else for (let j = 0; j < phase.length; j++) {
        l += (left[start + j] ?? 0) * phase[j];
        r += (right[start + j] ?? 0) * phase[j];
      }
      peak = Math.max(peak, Math.abs(l), Math.abs(r));
    }
    callback(peak, i);
  }
}

export function measureTruePeakDb(left, right) {
  let peak = 0;
  stereoFramePeaks(left, right, value => { peak = Math.max(peak, value); });
  return db(peak);
}

export function limitStereo([left, right], sampleRate = 48000, ceilingDb = -.8, report) {
  const ceiling = amp(ceilingDb);
  const lookahead = Math.max(1, Math.round(.004 * sampleRate));
  const release = Math.exp(-1 / (.065 * sampleRate));
  const peaks = new Float32Array(left.length);
  const envelope = new Float32Array(left.length);
  stereoFramePeaks(left, right, (peak, index) => { peaks[index] = peak; });

  // Sliding maximum over the lookahead window, followed by a soft knee around the ceiling.
  const width = lookahead + 2;
  const deque = new Int32Array(width);
  let head = 0;
  let tail = 0;
  let gain = 1;
  for (let i = 0; i < left.length + lookahead; i++) {
    if (i < left.length) {
      while (head < tail && peaks[deque[(tail - 1) % width]] <= peaks[i]) tail--;
      deque[tail++ % width] = i;
    }
    const out = i - lookahead;
    if (out < 0) continue;
    while (head < tail && deque[head % width] < out) head++;
    const over = db((peaks[deque[head % width]] ?? 0) / ceiling);
    const reduction = over > 1 ? over : over > -1 ? (over + 1) ** 2 / 4 : 0;
    const target = amp(-reduction);
    gain = target < gain ? target : target + release * (gain - target);
    envelope[out] = gain;
  }
  // A causal average of the lookahead envelope reaches full attenuation by
  // the transient. Sudden gain steps in the middle of a bass cycle click.
  const smooth = Math.max(1, Math.floor(lookahead * .75));
  const history = new Float32Array(smooth).fill(envelope[0] ?? 1);
  let sum = smooth * history[0];
  let minGain = 1;
  for (let i = 0; i < envelope.length; i++) {
    const slot = i % smooth;
    sum += envelope[i] - history[slot];
    history[slot] = envelope[i];
    envelope[i] = sum / smooth;
    minGain = Math.min(minGain, envelope[i]);
  }
  const output = [left.map((sample, i) => sample * envelope[i]), right.map((sample, i) => sample * envelope[i])];
  let peak = 0;
  stereoFramePeaks(...output, (value) => { peak = Math.max(peak, value); });
  if (peak > ceiling) for (const channel of output) for (let i = 0; i < channel.length; i++) channel[i] *= ceiling / peak * .9999999;
  if (report) {
    report.truePeakDbtp = db(Math.min(peak, ceiling));
    report.gainReductionDb = -db(minGain * Math.min(1, ceiling / peak));
  }
  return output;
}

function kWeighting(sampleRate) {
  // BS.1770 high shelf and RLB high pass. Coefficients are recalculated at the input sample rate.
  const shelfK = Math.tan(Math.PI * 1681.974450955533 / sampleRate);
  const shelfQ = .7071752369554196;
  const high = 10 ** (3.999843853973347 / 20);
  const mid = high ** .4996667741545416;
  const shelfDen = 1 + shelfK / shelfQ + shelfK ** 2;
  const hpK = Math.tan(Math.PI * 38.13547087602444 / sampleRate);
  const hpQ = .5003270373238773;
  const hpDen = 1 + hpK / hpQ + hpK ** 2;
  return [
    [(high + mid * shelfK / shelfQ + shelfK ** 2) / shelfDen, 2 * (shelfK ** 2 - high) / shelfDen,
      (high - mid * shelfK / shelfQ + shelfK ** 2) / shelfDen, 2 * (shelfK ** 2 - 1) / shelfDen,
      (1 - shelfK / shelfQ + shelfK ** 2) / shelfDen],
    [1, -2, 1, 2 * (hpK ** 2 - 1) / hpDen, (1 - hpK / hpQ + hpK ** 2) / hpDen],
  ];
}

function biquad([b0, b1, b2, a1, a2]) {
  let z1 = 0;
  let z2 = 0;
  return (value) => {
    const output = b0 * value + z1;
    z1 = b1 * value - a1 * output + z2;
    z2 = b2 * value - a2 * output;
    return output;
  };
}

export function measureStereoMetrics(left, right, sampleRate = 48000) {
  const coefficients = kWeighting(sampleRate);
  const [shelfL, hpL] = coefficients.map(biquad);
  const [shelfR, hpR] = coefficients.map(biquad);
  const window = Math.max(1, Math.round(sampleRate * .4));
  const hop = Math.max(1, Math.round(window / 4));
  const energies = new Float64Array(window);
  const blocks = [];
  let energy = 0;
  let peak = 0;
  let nonFinite = 0;
  for (let i = 0; i < left.length; i++) {
    const valid = Number.isFinite(left[i]) && Number.isFinite(right[i]);
    if (!valid) nonFinite++;
    const l = valid ? left[i] : 0;
    const r = valid ? right[i] : 0;
    peak = Math.max(peak, Math.abs(l), Math.abs(r));
    const weighted = hpL(shelfL(l)) ** 2 + hpR(shelfR(r)) ** 2;
    const slot = i % window;
    energy += weighted - energies[slot];
    energies[slot] = weighted;
    if (i + 1 >= window && (i + 1 - window) % hop === 0) blocks.push(energy / window);
  }
  if (!blocks.length && left.length) blocks.push(energy / left.length);
  const gated = blocks.filter((block) => block >= 10 ** ((-70 + .691) / 10));
  const mean = (values) => values.reduce((total, value) => total + value, 0) / values.length;
  const relative = mean(gated) * .1;
  const integrated = mean(gated.filter((block) => block >= relative));
  return { lufs: Number.isFinite(integrated) ? -.691 + 10 * Math.log10(integrated) : -Infinity,
    peakDbfs: db(peak), clipped: peak >= 1 || nonFinite > 0, nonFinite };
}

export function encodeStereoWav(left, right, sampleRate, bitDepth = 16) {
  if (left.length !== right.length) throw new RangeError('WAV channels must have the same frame count.');
  if (![16, 24, 32].includes(bitDepth)) throw new RangeError('WAV supports PCM16, PCM24 or Float32.');
  if (!Number.isInteger(sampleRate) || sampleRate < 8000 || sampleRate > 192000) throw new RangeError('Invalid WAV sample rate.');
  const stride = bitDepth / 4;
  const floating = bitDepth === 32;
  const header = floating ? 56 : 44;
  const size = left.length * stride;
  if (size > 0xffffffff - (header - 8)) throw new RangeError('WAV exceeds the RIFF size limit.');
  const wav = new Uint8Array(header + size);
  const view = new DataView(wav.buffer);
  const label = (text, offset) => wav.set(new TextEncoder().encode(text), offset);
  label('RIFF', 0);
  view.setUint32(4, header - 8 + size, true);
  label('WAVEfmt ', 8);
  view.setUint32(16, 16, true);
  view.setUint16(20, floating ? 3 : 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * stride, true);
  view.setUint16(32, stride, true);
  view.setUint16(34, bitDepth, true);
  if (floating) {
    label('fact', 36);
    view.setUint32(40, 4, true);
    view.setUint32(44, left.length, true);
  }
  label('data', header - 8);
  view.setUint32(header - 4, size, true);
  if (floating) {
    for (let i = 0, pos = header; i < left.length; i++, pos += 8) {
      view.setFloat32(pos, left[i], true);
      view.setFloat32(pos + 4, right[i], true);
    }
    return wav;
  }
  const max = 2 ** (bitDepth - 1);
  for (let i = 0, pos = 44; i < left.length; i++) {
    const l = Math.max(-max, Math.min(max - 1, Math.round(left[i] * max)));
    const r = Math.max(-max, Math.min(max - 1, Math.round(right[i] * max)));
    view.setInt16(pos, l, true);
    if (bitDepth === 24) wav[pos + 2] = l >> 16;
    pos += bitDepth / 8;
    view.setInt16(pos, r, true);
    if (bitDepth === 24) wav[pos + 2] = r >> 16;
    pos += bitDepth / 8;
  }
  return wav;
}
