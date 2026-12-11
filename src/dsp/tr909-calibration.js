import { getDrumSampleKit } from './tr909-samples.js';

// Per-source trim (dB), bell center (Hz), Q and bell gain (dB).
// Measured with the factory envelope, pan and faders. See docs/live-calibration.md.
const profiles = {
  '909-detroit': {
    bd: [-1, 2970, 1.1, -1.4],
    sd: [.1, 7200, .95, -1.9],
    ch: [-3, 3850, 1.45, -2.3],
    oh: [-3.3, 3850, 1.2, -2.6],
    cp: [-.1, 5900, .9, -2],
    rs: [-2.5, 480, 2, -1.4],
  },
  '909-sp1200': {
    bd: [-4.2, 86, 1.2, -1.2],
    sd: [-.2, 240, 1.6, -1.2],
    ch: [-1.9, 4700, 1.3, -2.4],
    oh: [-1.7, 4400, 1.1, -2.4],
    cp: [1.1, 980, 1.6, -1],
    rs: [-.2, 3700, 1.2, -2.5],
  },
};

// Apply a peaking biquad once at the recorded sample rate. Keep the generated
// PCM immutable, and let pitch changes transpose the EQ with the original hit.
function corrected({ rate, data }, [trim, hz, q, db]) {
  const gain = 10 ** (trim / 20);
  const a = 10 ** (db / 40);
  const angle = 2 * Math.PI * hz / rate;
  const alpha = Math.sin(angle) / (2 * q);
  const a0 = 1 + alpha / a;
  const b0 = (1 + alpha * a) / a0;
  const b1 = -2 * Math.cos(angle) / a0;
  const b2 = (1 - alpha * a) / a0;
  const a2 = (1 - alpha / a) / a0;
  let z1 = 0, z2 = 0;
  const out = new Float32Array(data.length);
  for (let i = 0; i < data.length; i++) {
    const x = data[i];
    const y = b0 * x + z1;
    z1 = b1 * (x - y) + z2;
    z2 = b2 * x - a2 * y;
    out[i] = y * gain;
  }
  return { rate, data: out };
}

const cache = new Map();

export function getCalibratedKit(id) {
  if (!Object.hasOwn(profiles, id)) return null;
  if (!cache.has(id)) {
    const raw = getDrumSampleKit(id);
    cache.set(id, Object.fromEntries(Object.entries(profiles[id]).map(([part, trim]) =>
      [part, corrected(raw[part], trim)])));
  }
  return cache.get(id);
}
