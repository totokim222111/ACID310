// Offline guide singer. All oscillators and vocal-tract responses are synthesized
// here. No recorded voice, phoneme database, model weights or network access.
import { hallBus } from './hall.js';
import { planBreaths, addGuideInhales, balanceInhales } from './breath.js';
import { mixStereoTrack } from './vocal-mixer.js';
import { isTrackAudible } from './v4-compiler.js';
export { exportUstx } from './vocal-ustx.js';

const TAU = 2 * Math.PI;
const clamp = x => Math.max(0, Math.min(1, x));
function smooth(value) {
  const x = clamp(value);
  return x * x * (3 - 2 * x);
}
const mix = (a, b, x) => a + (b - a) * x;

// Formant center frequencies in Hz. m/n/ng/l are voiced closures, not vowels.
const formants = {
  a: [815, 1340, 2780, 3650], ae: [670, 1970, 2730, 3540],
  e: [470, 2180, 2830, 3590], i: [300, 2470, 3090, 3800],
  eo: [650, 1140, 2550, 3430], eu: [365, 1500, 2580, 3460],
  o: [480, 890, 2520, 3430], u: [345, 785, 2330, 3350],
  m: [245, 950, 2160, 3020], n: [290, 1620, 2520, 3650],
  ng: [285, 1150, 2750, 3150], l: [395, 1130, 2870, 3490],
};
const initials = 'g kk n d tt l m b pp s ss - j jj ch k t p h'.split(' ');
const nuclei = 'a ae ia iae eo ieo e ie o ua uae ue io u ueo ue ui iu eu eui i'.split(' ');
const finals = '- k k k n n n t l k m l l l p l m p p t t ng t t k t p t'.split(' ');

function syllable(text) {
  const value = (text || '아').trim().normalize('NFC').toLowerCase();
  const code = value.charCodeAt(0) - 0xac00;
  if (code >= 0 && code < 11172) {
    const vowel = nuclei[Math.floor(code / 28) % 21];
    const glide = vowel.length > 2 || ['ia', 'ie', 'io', 'iu', 'ua', 'ue', 'ui'].includes(vowel);
    return { initial: initials[Math.floor(code / 588)], final: finals[code % 28],
      glide: glide ? vowel === 'eui' ? 'eu' : vowel[0] : null,
      vowel: !glide ? vowel : vowel === 'eui' ? 'i' : vowel.slice(1) };
  }
  // ASCII syllables / phonetic hints, not an English word-to-phoneme dictionary.
  const [, start, vowel, end] = value.match(/^([^aeiou]*)(ae|eo|eu|ee|oo|ou|[aeiou])([a-z]*)/u) ?? [];
  return { initial: start?.match(/ch|sh|th|ng|[bcdfghjklmnpqrstvxz]/)?.[0] ?? '-',
    glide: start?.endsWith('y') ? 'i' : start?.endsWith('w') ? 'u' : null,
    vowel: ({ ee: 'i', oo: 'u', ou: 'u' })[vowel] ?? vowel ?? 'a',
    final: end?.match(/^(ng|[mnlsktp])/u)?.[0] ?? '-' };
}

const tableSize = 512;
const sine = Float64Array.from({ length: tableSize }, (_, i) => Math.sin(i * TAU / tableSize));

// Weight only harmonics below Nyquist, leaving room for scoops and vibrato.
// Normalize each cycle, not each phrase, to retain the performed dynamics.
function voiceTable(vowel, pitch, tone, rate) {
  const frequency = 440 * 2 ** ((pitch - 69) / 12);
  const formant = formants[vowel];
  const partials = Math.min(64, Math.floor(Math.min(7600, rate * .413) / frequency));
  const table = new Float32Array(tableSize + 1);
  const widths = [85, 115, 155, 240];
  const levels = [1, .83, .42, .14];
  for (let h = 1; h <= partials; h++) {
    const hz = frequency * h;
    let weight = .014 + (h === 1 ? .15 : 0);
    let phase = 0;
    for (let i = 0; i < 4; i++) {
      // Broader resonances keep vowels audible above the speaking register.
      const distance = (hz - formant[i] * (.9 + tone * .22)) / (widths[i] + frequency * .36);
      weight += levels[i] / (1 + distance * distance);
      phase -= Math.atan(distance);
    }
    const amplitude = weight * h ** (-.58 + tone * .55);
    const shift = Math.round(phase * tableSize / TAU);
    for (let j = 0; j < tableSize; j++) table[j] += amplitude * sine[(h * j + shift) & (tableSize - 1)];
  }
  const rms = Math.sqrt(table.reduce((sum, sample) => sum + sample * sample, 0) / tableSize);
  const scale = .29 / Math.max(.0001, rms);
  for (let j = 0; j < tableSize; j++) table[j] *= scale;
  table[tableSize] = table[0];
  return table;
}

function read(table, phase) {
  const i = phase | 0;
  return mix(table[i], table[i + 1], phase - i);
}

function synthesize(track, lane, rate, samples) {
  const { tone:color = .48, formant = 0, breath = .15, vibrato = .32 } = track.params ?? {};
  const tone=Math.max(0,Math.min(1,color+.42*formant));
  const cache = new Map();
  let seed = 37;
  for (const c of track.id) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619);
  let phase = (seed >>> 0) * tableSize / 0x100000000;
  let previous;
  const notes = lane.notes;
  for (const [index, note] of notes.entries()) {
    const start = Math.round(note.sec * rate);
    const next = notes[index + 1];
    const end = Math.min(samples.length, Math.round(Math.min(note.end.sec, next?.sec ?? Infinity) * rate));
    const length = end - start;
    if (length < 2) continue;
    const time = length / rate;
    const table = vowel => {
      const key = note.pitch + vowel;
      if (!cache.has(key)) cache.set(key, voiceTable(vowel, note.pitch, tone, rate));
      return cache.get(key);
    };
    const linked = previous?.end === start;
    const extend = linked && note.lyric === '+';
    const { initial, vowel, glide, final } = extend
      ? { initial: '-', vowel: previous.vowel, final: previous.final } : syllable(note.lyric);
    const body = table(vowel);
    const sonorant = ['n', 'm', 'l', 'r', 'ng'].includes(initial);
    const fricative = ['s', 'ss', 'sh', 'ch', 'j', 'jj', 'z', 'x', 'c'].includes(initial);
    const tense = ['kk', 'tt', 'pp', 'jj', 'ss'].includes(initial);
    const aspirated = ['ch', 'k', 'p', 't', 'h', 'th', 'f'].includes(initial);
    const onset = Math.min(time * .33, initial === '-' ? 0 : fricative ? .092 : sonorant ? .074
      : tense ? .038 : aspirated ? .083 : .059);
    const lead = sonorant ? table(initial === 'r' ? 'l' : initial) : null;
    const place = ['m', 'p', 'pp', 'b', 'v', 'f'].includes(initial) ? 'u'
      : ['g', 'k', 'kk'].includes(initial) ? 'eu' : initial === '-' || initial === 'h' ? null : 'i';
    const transition = (glide || place) && table(glide || place);
    const slur = next?.lyric === '+' && Math.round(next.sec * rate) === end;
    const coda = final !== '-' && !slur;
    const nasal = coda && ['m', 'n', 'ng', 'l'].includes(final) && table(final);
    const tail = coda ? Math.min(time * .26, nasal ? .09 : .047) : 0;
    const crossfade = Math.min(.028, time / 3);
    const legato = linked && previous.smooth;
    const toNext = next && Math.round(next.sec * rate) === end && !coda
      && (slur || syllable(next.lyric).initial === '-');
    const approach = linked ? Math.max(-1.7, Math.min(1.7, previous.pitch - note.pitch)) : -.72;
    const increment = 440 * 2 ** ((note.pitch - 69) / 12) * tableSize / rate;
    const velocity = note.velocity ?? .82;
    let low = 0, high = 0;
    const lowK = 1 - Math.exp(-TAU * (fricative ? 3150 : place === 'i' ? 1530 : 680) / rate);
    const highK = 1 - Math.exp(-TAU * (fricative ? 8100 : place === 'u' ? 2950 : 4650) / rate);
    for (let i = 0; i < length; i++) {
      const t = i / rate;
      const left = (length - i - 1) / rate;
      const lfo = Math.sin(TAU * (5.35 * note.sec + 5.28 * t + .027 * Math.sin(t * 8)));
      const vibratoAmount = vibrato * smooth((t - .13) / .2) * smooth(left / .075);
      const scoop = approach * (1 - smooth(t / Math.min(.128, time * .49)));
      const bend = scoop + vibratoAmount * .48 * lfo + .018 * Math.sin(14.3 * t + note.sec) + .074 * Math.sin(8.75 * t + note.sec * 4.23);
      phase += increment * 2 ** (bend / 12);
      phase -= Math.floor(phase / tableSize) * tableSize;

      // A deterministic, band-limited air source also excites stops and sibilants.
      seed = Math.imul(seed, 1664525) + 1013904223 | 0;
      const air = seed / 0x80000000;
      low += lowK * (air - low);
      high += highK * (air - high);
      const noise = high - low;
      let voice = read(body, phase);
      if (transition) {
        const progress = smooth((t - onset * .65) / Math.min(glide ? .103 : .061, time * .42));
        voice = mix(read(transition, phase), voice, progress);
      }
      if (onset && t < onset) {
        const ratio = t / onset;
        const burst = initial === 'h' || fricative ? 1 : smooth((ratio - .18) / .09);
        const consonant = lead ? read(lead, phase) * .62
          : noise * burst * (fricative ? .63 : aspirated ? .56 : .38);
        voice = mix(consonant, voice, smooth((ratio - .48) / .52));
      }
      if (tail && left < tail) {
        const closed = nasal ? read(nasal, phase) * .57 : final === 's' ? noise * .27 : 0;
        voice = mix(closed, voice, smooth(left / tail));
      }
      const attack = smooth(t / Math.min(.009, .25 * time));
      const release = toNext ? 1 : smooth(left / Math.min(.037, time * .32));
      const emphasis = 1 + .08 * smooth(t / .09) - .12 * smooth(t / time);
      let sample = (voice * (emphasis + vibratoAmount * .07 * lfo) + noise * breath * .23) * velocity;
      if (legato && t < crossfade) sample = mix(read(previous.body, phase) * previous.velocity, sample, smooth(t / crossfade));
      samples[start + i] = sample * (legato ? 1 : attack) * release;
    }
    previous = { end, smooth: toNext, pitch: note.pitch, body, vowel, final, velocity };
  }
}

export function renderVocals(song, timeline, sampleRate = 48000, takes, singer='auto') {
  let stereo = null, scratch;
  const hall=hallBus(song.reverb,sampleRate);
  for (const track of song.tracks) {
    if (track.engine !== 'vocal' || !isTrackAudible(song, track)) continue;
    const lane = timeline.tracks.find(t => t.id === track.id);
    if (!lane?.notes.length || (!takes?.has(track.id) && singer!=='guide')) continue;
    if (!stereo) {
      const frames = Math.ceil(timeline.durationSec * sampleRate);
      stereo = [new Float32Array(frames), new Float32Array(frames)];
      scratch = new Float32Array(frames);
    } else scratch.fill(0);
    const sung=takes?.get(track.id);
    if (sung) {
      scratch.set(sung.subarray(0,scratch.length));
      balanceInhales(scratch,sampleRate,planBreaths(track,lane).events);
    } else {
      synthesize(track, lane, sampleRate, scratch);
      addGuideInhales(scratch,sampleRate,planBreaths(track,lane).events);
    }
    mixStereoTrack([scratch], stereo, track, lane, song, timeline, sampleRate,hall);
  }
  hall?.finish(stereo);
  return stereo;
}
