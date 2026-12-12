// ACID310 original instruments. Oscillators, resonator modes and excitation
// signals are generated locally. MIDI programs describe portable substitutes.
import { hallBus } from './hall.js';
import { mixStereoTrack } from './vocal-mixer.js';
import { isTrackAudible } from './v4-compiler.js';

export const STUDIO_INSTRUMENTS = {
  horizon_saw: { koName:'호라이즌 쏘', program:81, range:[36,91], tips:'일곱 겹 디튠 리드. 짧은 단선율과 느린 필터 스윕을 섞고 패드로 쓰면 음량을 낮춰 사용' },
  tidal_air: { koName:'파도와 스윕', program:122, range:[36,84], tips:'낮은 음은 파도, MIDI 60 이상은 상승 스윕. 1~4마디 길게 잡고 절정 직전에 끊기' },
  reese_bass: { koName:'리스 베이스', program:38, range:[28,64], tips:'저음은 모노로 유지하고 중역의 디튠을 퍼즈와 함께 사용' },
  tide_pluck: { koName:'글라스 플럭', program:98, range:[48,91], tips:'트랜스 엇박 분산화음에 점8분 딜레이를 얹어 사용' },
  wah_clav: { koName:'와 클라비넷', program:7, range:[40,84], tips:'강세에 따라 밝아지는 뮤트 커팅과 짧은 싱코페이션' },
  felt_piano: { recorded:true, koName: '펠트 피아노', program: 0, range: [33, 96], tips: '업라이트 녹음을 펠트처럼 부드럽게 가공. 왼손 vel 0.40~0.56, 오른손 0.58~0.78' },
  prism_pad: { koName: '프리즘 패드', program: 89, range: [43, 84], tips: '한 마디 이상 이어지는 넓은 보이싱에 적합' },
  velvet_sub: { koName: '벨벳 서브', program: 38, range: [28, 55], tips: '중앙에 두고 킥과 교대로 짧게 연주' },
  air_choir: { koName: '에어 콰이어', program: 53, range: [48, 79], tips: '가사가 없는 모음 합창, 긴 화음으로 후렴 보강' },
  clock_celesta: { koName: '클록 첼레스타', program: 8, range: [55, 96], tips: '짧은 반짝임과 긴 여운 사이에 쉼표 사용' },
  tape_keys: { recorded:true, koName: '테이프 일렉 피아노', program: 4, range: [36, 88], tips: '로즈 실연에 테이프 포화와 트레몰로. 엇박 코드 vel 0.55~0.74, 강세만 0.86' },
};

const TAU = 2 * Math.PI;
const clamp = x => Math.min(1, Math.max(0, x));
const smooth = x => x * x * (3 - 2 * x);
const tuning = {
  horizon_saw:[.221,.016,.36], tidal_air:[.565,.029,.46],
  reese_bass:[.177,.003,.086], tide_pluck:[.281,.0021,.17], wah_clav:[.192,.001,.09],
  // gain, attack in seconds, release length in seconds
  felt_piano: [.25, .004, .28], prism_pad: [.191, .29, 1.25],
  velvet_sub: [.23, .007, .085], air_choir: [.189, .155, .78],
  clock_celesta: [.259, .0025, .72], tape_keys: [.247, .006, .26],
};

function seedFor(id, pitch, start) {
  let seed = (pitch << 24) ^ start ^ 0xd1310;
  for (const ch of id) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619);
  return seed;
}

// Each partial has its own decay time. Inharmonic strings and beams cannot be
// represented by a single looped cycle. The resonator recurrence avoids a sine
// call per partial per sample, retaining double precision between iterations.
function strike(x, y, n, preset, hz, velocity, rate, seed) {
  const felt = preset === 'felt_piano';
  const bell = preset === 'clock_celesta';
  const bright = .15 + .85 * velocity ** 2;
  const softness = Math.min(1.65, Math.max(.5, (260 / hz) ** .38));
  const modes = felt ? [
    [1, .82, 2.27 * softness], [1.00094, .22, 2.63 * softness], [2.0008, .45, .75],
    [3.003, .33, .51], [4.008, .14, .37], [5.018, .1, .32], [6.03, .074, .26],
    [7.05, .045, .19], [8.08, .04, .12], [10.16, .027, .095],
  ] : bell ? [
    [1, .84, 2.08], [1.0008, .18, 1.68], [2.724, .29, .32], [4.06, .19, .19],
    [5.39, .10, .09], [8.76, .056, .04], [11.1, .034, .027],
  ] : [
    [1, .91, 2.4], [1.0015, .1, 2.3], [2, .22, .64], [3, .29, .69],
    [4, .105, .23], [5.01, .12, .32], [7.013, .09, .13], [12.2, .055, .068],
  ];
  for (const [j, [ratio, amp, tau]] of modes.entries()) {
    const frequency = hz * ratio;
    if (frequency >= .455 * rate) continue;
    const decay = Math.exp(-1 / (tau * rate));
    const omega = TAU * frequency / rate;
    const c = 2 * Math.cos(omega) * decay;
    const d = decay * decay;
    const gain = amp * (j < 2 ? 1 : bright) * Math.min(1, 4200 / frequency);
    const pan = (j % 2 ? .17 : -.17) * Math.min(1, frequency / 340);
    const phase = (j === 1 ? -.45 : j * 1.27) + ((seed >>> 8) & 255) * .013;
    let prev = gain * Math.sin(phase - omega) / decay;
    let current = gain * Math.sin(phase);
    const end = Math.min(n, Math.ceil(tau * rate * 8));
    for (let k = 0; k < end; k++) {
      x[k] += current * (1 - pan);
      y[k] += current * (1 + pan);
      const next = c * current - d * prev;
      prev = current;
      current = next;
    }
  }
  // Short band-limited felt/hammer excitation. The tine pickup below adds
  // subtle staggered tremolo on the electric piano, in phase in the low end.
  let high = 0, low = 0;
  const a = 1 - Math.exp(-TAU * (felt ? 1250 : 3650) / rate);
  const b = 1 - Math.exp(-TAU * 190 / rate);
  let burst = bright * (felt ? .53 : .28);
  const damping = Math.exp(-1 / (rate * (felt ? .016 : .006)));
  for (let i = 0; i < Math.min(n, rate * .12); i++) {
    seed = Math.imul(1664525, seed) + 1013904223 | 0;
    const noise = seed / 0x80000000;
    high += a * (noise - high);
    low += b * (noise - low);
    x[i] += (high - low) * burst;
    y[i] += (high - low) * burst;
    burst *= damping;
  }
}

const SIZE = 1024;
const sine = Float32Array.from({ length: SIZE + 1 }, (_, i) => Math.sin(TAU * i / SIZE));
function read(table, phase) {
  const i = phase | 0;
  return table[i] + (phase - i) * (table[i + 1] - table[i]);
}

// Two spectra for each pitch. Harmonics above the safe bandwidth are omitted
// before synthesis, leaving margin for pitch modulation and the sub attack.
function spectra(preset, hz, rate) {
  const sub = preset === 'velvet_sub';
  const choir = preset === 'air_choir';
  const count = Math.min(sub ? 5 : 40, Math.floor(rate * (sub ? .38 : .44) / hz));
  return [0, 1].map(open => {
    const wave = new Float32Array(SIZE + 1);
    let energy = 0;
    for (let h = 1; h <= count; h++) {
      const f = hz * h;
      const formant = (center, width) => 1 / (1 + ((f - center) / width) ** 2);
      let gain;
      if (sub) gain = (open ? [1, .32, .2, .078, .035] : [1, .15, .083, .025, 0])[h - 1];
      else if (choir) {
        gain = (.08 + .9 * formant(open ? 710 : 410, 113) +
          .67 * formant(open ? 1230 : 890, 145) + .36 * formant(2710, 250)) / h ** .56;
        if (h === 1) gain += .23;
      } else gain = (h === 1 ? 1 : (h % 2 ? 1 : .67) / h ** (open ? .98 : 1.63))
          * Math.min(1, (open ? 4900 : 1950) / f);
      const offset = sub ? 0 : (h * h * 173) & (SIZE - 1);
      for (let i = 0; i < SIZE; i++) wave[i] += gain * sine[(i * h + offset) & (SIZE - 1)];
      energy += gain ** 2;
    }
    const scale = 1 / Math.sqrt(energy || 1);
    for (let i = 0; i < SIZE; i++) wave[i] *= scale;
    wave[SIZE] = wave[0];
    return wave;
  });
}

function sustain(x, y, n, preset, hz, velocity, rate, seed, tables) {
  const [dark, bright] = tables;
  const sub = preset === 'velvet_sub';
  const choir = preset === 'air_choir';
  const increment = SIZE * hz / rate;
  let center = sub ? 0 : seed & 1023;
  let left = center * .5, right = center * .75;
  let slow = (seed >> 8) & 1023, vibrato = slow;
  const speed = SIZE / rate * (choir ? .27 : .17);
  const wobble = SIZE / rate * (5.17 + (seed & 15) * .033);
  const drift = choir ? .004 : .0027;
  const movement = .45 + .55 * velocity;
  let drop = 1, noiseLow = 0, noiseHigh = 0;
  const transient = Math.exp(-1 / (rate * .021));
  const a = 1 - Math.exp(-TAU * 4700 / rate), b = 1 - Math.exp(-TAU * 1400 / rate);
  for (let i = 0; i < n; i++) {
    const sweep = sub ? drop : .5 + .49 * read(sine, slow);
    const color = sweep * movement;
    const mid = (1 - color) * read(dark, center) + color * read(bright, center);
    if (sub) {
      // Mono foundation plus short upper partials for smaller loudspeakers.
      x[i] = y[i] = mid;
      center += increment * (1 + drop * .088 * velocity);
      drop *= transient;
    } else {
      const pitch = increment * (1 + (choir ? .005 : .00085) * read(sine, vibrato));
      const l = (1 - color) * read(dark, left) + color * read(bright, left);
      const r = color * read(bright, right) + (1 - color) * read(dark, right);
      let air = 0;
      if (choir) {
        seed = Math.imul(seed, 1664525) + 1013904223 | 0;
        const noise = seed / 0x80000000;
        noiseLow += b * (noise - noiseLow);
        noiseHigh += a * (noise - noiseHigh);
        air = (noiseHigh - noiseLow) * .15;
      }
      x[i] = .86 * mid + .44 * l + air;
      y[i] = .86 * mid + .44 * r + air;
      center += pitch;
      left += increment * (1 - drift * (1 + .6 * sweep));
      right += increment * (1 + drift * (1.4 - .6 * sweep));
      slow += speed;
      vibrato += wobble;
      if (left >= SIZE) left -= SIZE;
      if (right >= SIZE) right -= SIZE;
      if (slow >= SIZE) slow -= SIZE;
      if (vibrato >= SIZE) vibrato -= SIZE;
    }
    if (center >= SIZE) center -= SIZE;
  }
}

// Detuned upper partials beat above a centered fundamental. Clav pickups
// cancel selected harmonics. The pluck's faster treble decay follows touch.
function stringVoice(x,y,n,preset,hz,vel,rate,seed) {
  const bass=preset==='reese_bass', clav=preset==='wah_clav';
  // A held key keeps the resonator open, while short arpeggios damp quickly.
  const sustainTime=.42+1.48*smooth(clamp((n/rate-.37)/1.08));
  const partials=Math.min(bass?30:18, Math.floor(.43*rate/hz));
  for (let h=1; h<=partials; h++) {
    const split=(bass ? h*hz>135 && h>1 : h<5);
    const ratio=clav ? 1 : bass ? 1 : Math.sqrt(1+.00029*h*h);
    const lifetime=bass ? 7/(1+h*.12) : (clav ? 3.4 : sustainTime)*(1+.52*vel)/h**(clav?.85:.65);
    const pickup=clav ? Math.sin(h*.37)*Math.sin(h*1.17)*2.08 : 1;
    const level=pickup*(h===1?1:Math.pow(vel,.55)*(bass?.9:1.1)/h**(clav?.74:.94));
    for (const dir of (split ? [-1,1] : [0])) {
      const w=TAU*hz*h*ratio*(1+dir*(bass?.0085:.0024))/rate;
      const damp=Math.exp(-1/(lifetime*rate)), a=2*Math.cos(w)*damp, b=damp*damp;
      const phase=h*(clav?1.18:.22)+dir*(.29+(seed&15)*.013);
      const gain=level*(split?.54:1);
      const pan=dir*(bass?.37:.25);
      let prev=Math.sin(phase-w)*gain/damp, cur=Math.sin(phase)*gain;
      const end=Math.min(n,Math.ceil(7*lifetime*rate));
      for (let i=0;i<end;i++) {
        x[i]+=cur*(1-pan);
        y[i]+=cur*(1+pan);
        const next=a*cur-b*prev;
        prev=cur; cur=next;
      }
    }
  }
  if (clav) for (const ch of [x,y]) {
    let low=0,band=0;
    const open=Math.min(.31,(470+2800*vel*vel)/rate);
    const stop=Math.min(.1,440/rate);
    const decay=Math.exp(-1/(rate*.124));
    let g=open;
    for(let i=0;i<n;i++){
      const f=Math.tan(Math.PI*g);
      const v=(band+f*(ch[i]-low))/(1+f*(f+.64));
      band=2*v-band; low+=2*f*v;
      ch[i]=.84*ch[i]+.42*v;
      g=stop+(g-stop)*decay;
    }
  }
}

// Seven drifting saws, spread symmetrically with a strong mono center.
// PolyBLEP smooths the saw reset before the two-pole, touch-sensitive filter.
function horizon(x,y,n,hz,vel,rate,seed) {
  const spread=[0,-5.1,4.6,-11.8,12.2,-21.5,20.7];
  for(let k=0;k<spread.length;k++) {
    seed=(Math.imul(seed,1664525)+1013904223)|0;
    const pan=k===0?0:(k%2===0?1:-1)*(.34+.087*k);
    const level=k===0?.69:k<3?.41:k<5?.34:.245;
    const l=level*(1-pan), r=level*(1+pan);
    const delta=hz*2**(spread[k]/1200)/rate;
    let phase=k? (seed>>>0)/4294967296:.46;
    let lfo=phase*SIZE;
    const modulation=SIZE*(.21+.061*k)/rate;
    for(let i=0;i<n;i++) {
      const step=delta*(1+.0013*read(sine,lfo));
      let v=2*phase-1;
      if (phase<step) v+=(phase/step-1)**2;
      else if (phase>1-step) v-=((phase-1)/step+1)**2;
      x[i]+=v*l; y[i]+=v*r;
      phase+=step; if(phase>=1)phase-=1;
      lfo+=modulation; if(lfo>=SIZE)lfo-=SIZE;
    }
  }
  const freq=Math.min(.41*rate,hz*3.9+600+vel*3150);
  const bright=1-Math.exp(-TAU*freq/rate);
  const dark=1-Math.exp(-TAU*Math.min(.4*rate,hz*2.9+340+vel*1100)/rate);
  const damp=Math.exp(-1/(rate*.19));
  for (const ch of [x,y]) {
    let a=0,b=0,w=bright;
    for(let i=0;i<n;i++) {
      a+=w*(ch[i]-a);b+=w*(a-b);
      ch[i]=b;
      w=dark+damp*(w-dark);
    }
  }
}

// Pitched noise control. Below C4 each note swells and falls like surf,
// C4 and up opens the band until the end of the note. No sampled ambience.
function air(x,y,n,pitch,vel,rate,held,seed) {
  const up=pitch>=60;
  const hp=1-Math.exp(-TAU*(up?640:120)/rate);
  const limit=Math.min(rate*.415,(up?6400:1960)*2**((pitch-(up?60:45))/30));
  for(const ch of [x,y]){
    let low=0,band=0,bloom=0,swell=0,coeff=0;
    for(let i=0;i<n;i++) {
      if((i&31)===0) {
        const t=clamp(i/held);
        swell=up ? .12+.88*smooth(t) : .1+.9*Math.sin(Math.PI*t)**1.6;
        const freq=225+limit*(.1+.9*swell*swell)*(.69+.31*vel);
        coeff=1-Math.exp(-TAU*freq/rate);
      }
      seed=(Math.imul(seed,1664525)+1013904223)|0;
      const sample=seed/2147483648;
      low+=hp*(sample-low);
      band+=coeff*(sample-low-band);
      bloom+=coeff*(band-bloom);
      ch[i]=bloom*swell;
    }
  }
}

function play(track, notes, output, rate) {
  const preset = track.preset;
  const [level, attack, release] = tuning[preset];
  const [l, r] = output;
  const cache = new Map();
  const sustained = ['velvet_sub', 'air_choir', 'prism_pad'].includes(preset);
  let x = new Float32Array(0), y;
  for (const [index, note] of notes.entries()) {
    const hz = 440 * 2 ** ((note.pitch - 69) / 12);
    if (hz >= rate * .445) continue;
    const start = Math.round(note.sec * rate);
    const held = Math.max(1, Math.round((note.end.sec - note.sec) * rate));
    const vel = note.velocity ?? .82;
    // Bound dense overlapping scores. A stolen voice fades before its slot
    // is reused; long sustained chords keep their natural decay.
    const steal = notes[index + 24]?.sec ?? Infinity;
    const n = Math.min(l.length - start, Math.round(steal * rate) - start, held + Math.round(release * rate));
    if (n < 3) continue;
    if (x.length < n) {
      x = new Float32Array(n);
      y = new Float32Array(n);
    } else {
      x.fill(0, 0, n);
      y.fill(0, 0, n);
    }
    const seed = seedFor(track.id, note.pitch, start);
    if (preset==='horizon_saw') horizon(x,y,n,hz,vel,rate,seed);
    else if (preset==='tidal_air') air(x,y,n,note.pitch,vel,rate,held,seed);
    else if (sustained) {
      if (!cache.has(note.pitch)) cache.set(note.pitch, spectra(preset, hz, rate));
      sustain(x, y, n, preset, hz, vel, rate, seed, cache.get(note.pitch));
    } else if (['reese_bass','wah_clav','tide_pluck'].includes(preset)) {
      stringVoice(x,y,n,preset,hz,vel,rate,seed);
    } else strike(x, y, n, preset, hz, vel, rate, seed);

    // The lowest bass fundamentals sit below the meter's weighting knee.
    // Bring their upper harmonics forward, especially in short gated notes.
    const lift=preset==='reese_bass'?Math.min(1.58,1+Math.max(0,53-note.pitch)*.026):
      preset==='tide_pluck'?Math.max(.72,1-Math.max(0,note.pitch-67)*.013):1;
    const amount = lift * level * vel ** (sustained ? 1.13 : 1.36);
    const attackFrames = Math.max(2, Math.min(held * .8, rate * attack));
    const releaseFrames = Math.max(2, n - held, Math.min(n * .4, rate * .008));
    const tape = preset === 'tape_keys';
    let modulation = start * 4.36 * SIZE / rate % SIZE;
    for (let i = 0; i < n; i++) {
      const rise = smooth(clamp(i / attackFrames));
      const fade = clamp((n - i - 1) / releaseFrames);
      const gain = amount * rise * fade * fade;
      const tremolo = tape ? .082 * read(sine, modulation) : 0;
      l[start + i] += x[i] * gain * (1 + tremolo);
      r[start + i] += y[i] * gain * (1 - tremolo);
      if (tape) {
        modulation += SIZE * 4.36 / rate;
        if (modulation >= SIZE) modulation -= SIZE;
      }
    }
  }
}

export function renderInstruments(song, timeline, sampleRate = 48000) {
  let stereo = null, scratch;
  const hall=hallBus(song.reverb,sampleRate);
  for (const track of song.tracks) {
    if (track.engine !== 'studio' || !isTrackAudible(song, track)) continue;
    const lane = timeline.tracks.find(t => t.id === track.id);
    if (!lane?.notes.length) continue;
    if (!Object.hasOwn(STUDIO_INSTRUMENTS, track.preset)) throw new RangeError('알 수 없는 내장 음색입니다.');
    if (!stereo) {
      const frames = Math.ceil(timeline.durationSec * sampleRate);
      stereo = [new Float32Array(frames), new Float32Array(frames)];
      scratch = [new Float32Array(frames), new Float32Array(frames)];
    } else for (const channel of scratch) channel.fill(0);
    play(track, lane.notes, scratch, sampleRate);
    mixStereoTrack(scratch, stereo, track, lane, song, timeline, sampleRate,hall);
  }
  hall?.finish(stereo);
  return stereo;
}
