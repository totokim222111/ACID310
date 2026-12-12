import { reference } from './calibration-data.js';
import { OPENDAW_INSTRUMENTS, SF2_PRESETS } from './v4-catalog.js';

// Trim a reference phrase, never the user's performance. All values are dB
// relative to the pre-master stereo stems (fader -8 dB, pan centered).
const round = (db) => Math.round(db * 10) / 10;
const clamp = (db, lo, hi) => Math.max(lo, Math.min(hi, db));
const center = Object.freeze({ trimDb: 0, pan: 0, padDb: null });
const positions = {
  violin: -.26, viola: -.1, cello: .19, harp: -.22, glockenspiel: .16, vibraphone: -.12,
  flute: -.12, oboe: -.05, clarinet: .08, bassoon: .14, french_horn: -.18, solo_horn: -.16,
  trumpet: .1, trombone: .17, nylon_guitar: -.14, steel_guitar: .14, clean_guitar: .12,
  muted_guitar: -.12, funk_guitar: -.14, jazz_guitar: .12, mandolin: .15, rhodes: -.06,
};
const drumTargets = {
  36: -23, 37: -32, 38: -26, 39: -29, 42: -37, 45: -28, 46: -34,
  49: -32, 51: -34, 56: -34, 70: -37, 75: -34,
};

function target(key) {
  const patch = SF2_PRESETS[key];
  if (patch) {
    const program = patch.program;
    if (program >= 120) return -32; // ambience and sound effects
    if (program >= 112) return -30;
    if (program >= 88 && program < 104) return -29;
    if (program >= 80 && program < 88) return -23;
    if (program >= 64 && program < 80) return [72, 78].includes(program) ? -27 : -24;
    if (program >= 48 && program < 56) return -28;
    if (program >= 32 && program < 40 || [43, 58].includes(program)) return -24;
    if (program >= 8 && program < 16) return -28;
    return -26;
  }
  if (key === 'supersaw.pad' || key === 'phase.brassPad') return -29;
  if (key === 'supersaw.lead') return -27;
  if (key === 'phase.glassLead') return -23;
  if (key.endsWith('.bass') || key === 'phase.synthBass' || key.startsWith('acid303.')) return -24;
  if (key === 'fm.metallic' || key === 'fm.bell') return -28;
  return -26;
}

function profile(key, measurement) {
  if (!Array.isArray(measurement)) {
    // Leave headroom for uncovered GM notes. The pad offsets are relative
    // to this channel trim and never change MIDI velocity or sample layers.
    const sf = Boolean(SF2_PRESETS[key]);
    const trimDb = sf ? 12 : 0;
    const padDb = {};
    for (const [pitch, [lufs, peak]] of Object.entries(measurement)) {
      const ceiling = pitch === '36' ? -9 : pitch === '38' || pitch === '39' ? -10 : -13;
      // The reference sweep is two hits over two seconds. Its integrated
      // loudness understated the role of a dance kick under sustained leads.
      const target = sf ? drumTargets[pitch] : pitch==='36' ? -18.5 :
        pitch==='38' ? -24 : pitch==='39' ? -27 : drumTargets[pitch];
      const correction = Math.min(target - lufs, ceiling - peak);
      padDb[pitch] = round(clamp(correction - trimDb, -14, sf ? 6 : 11));
    }
    return Object.freeze({ trimDb, pan: 0, padDb: Object.freeze(padDb) });
  }
  const [lufs, peak] = measurement;
  // A peak guard takes precedence on short, high-crest sounds. Avoid raising
  // hiss between notes or over-amplifying ambience sampled near silence.
  const ceiling = key.startsWith('acid303.') ? -9 : -11;
  const trimDb = round(clamp(Math.min(target(key) - lufs, ceiling - peak), -14, 19));
  return Object.freeze({ trimDb, pan: positions[key] ?? 0, padDb: null });
}

const profiles = new Map(Object.entries(reference).map(([key, data]) => [key, profile(key, data)]));

export function mixProfile(track) {
  if (track.engine === 'sf2') return profiles.get(track.preset) ?? center;
  if (track.engine !== 'opendaw') return center;
  const { instrument, params } = track;
  const spec = OPENDAW_INSTRUMENTS[instrument]?.params;
  const selector = spec && ['kitStyle', 'role', 'preset', 'waveform'].find(name => Object.hasOwn(spec, name));
  const variant = selector && (params?.[selector] ?? spec[selector].default);
  const measured = profiles.get(variant ? `${instrument}.${variant}` : instrument) ?? center;
  // The reference saw has a 70 ms attack and a half-open filter. A wide
  // open, fast, sustained lead can mask an entire rhythm section at this trim.
  if (instrument==='supersaw' && variant==='lead') {
    const bright = clamp(((params?.cutoff??.55)-.55)/.3,0,1);
    const body = clamp(((params?.sustain??.48)-.48)/.32,0,1);
    const attack = clamp((.07-(params?.attack??.07))/.06,0,1);
    const reduction = bright*(1.65*attack+2.45*body);
    if (reduction) return { ...measured, trimDb:round(measured.trimDb-reduction) };
  }
  return measured;
}
