// The score builders run once at import. Every beat, voicing and lyric is editable in
// the ordinary project JSON. Positions in the source are sixteenths within one bar.
const note = (step, pitch, len, vel, extra) => ({
  step, ...(Array.isArray(pitch) ? { notes: pitch } : { note: pitch }), len,
  vel: Math.round(vel * 1000) / 1000, ...extra,
});
const sf = (id, label, preset, volume, pan, reverbSend, timingMs = 0, extra = {}) => ({
  id, label, engine: 'sf2', preset, volume, pan, reverbSend,
  ...(timingMs && { humanize: { timingMs, velocity: .035, seed: label.charCodeAt(0) + id.length } }),
  ...extra,
});
const voice = (id, label, volume, tone, pan) => ({
  id, label, engine: 'vocal', instrument: 'voice', volume, pan, reverbSend: .32, delaySend: .115,
  params: { tone, breath: .16, vibrato: .29 },
});
const fade = (track, from, to) => ({ track, param: 'volume', from, to });
const sixteenth = (value) => Math.round(value * 10000) / 10000;

function score(settings, segments) {
  const patterns = {};
  const arrangement = [];
  for (const [pattern, name, measures, automation = []] of segments) {
    const tracks = {};
    measures.forEach((measure, bar) => {
      for (const [id, events] of Object.entries(measure)) {
        if (!events.length) continue;
        const lane = tracks[id] ??= [];
        for (const event of events) lane.push({ ...event, step: sixteenth(16 * bar + event.step) });
      }
    });
    patterns[pattern] = { bars: measures.length, tracks };
    arrangement.push({ pattern, name, bars: measures.length, automation });
  }
  return { version: 'acid310.v1', ...settings, patterns, arrangement };
}

function line(pitches, steps, lengths, velocities, lyrics = '') {
  const notes = pitches.split(' ');
  const chars = [...lyrics.replaceAll(' ', '')];
  if (notes.length !== steps.length || steps.length !== lengths.length || lengths.length !== velocities.length
    || (lyrics && notes.length !== chars.length)) throw new Error('Incomplete phrase: ' + pitches);
  return notes.map((pitch, i) => note(steps[i], pitch, lengths[i], velocities[i], lyrics ? { lyric: chars[i] } : {}));
}

// D. The four-note vocal pickup returns in the coda. The second singer only
// answers selected phrases; each lane stays monophonic for export to OpenUtau.
const lyrics = [
  [], line('C4', [14], [1.9], [.63], '이'),
  line('E4 E4 G4 A4 G4', [0, 2, 5, 8, 10], [1.9, 2.8, 2.8, 1.9, 4.4], [.66, .71, .66, .78, .67], '제 비가 그쳐'),
  line('E4 G4 B4 G4', [0, 3, 6, 10], [2.8, 2.9, 3.8, 3.9], [.76, .68, .75, .63], '유리 위로'),
  line('A4 G4 F4 A4', [1, 4, 6, 9], [2.8, 1.8, 2.9, 5.6], [.72, .69, .78, .74], '네가 보여'),
  line('G4 E4 D4 C4', [0, 3, 6, 8], [2.9, 2.7, 1.9, 4.5], [.72, .68, .71, .65], '건너편에'),
  line('D4 F4 A4 G4 F4', [0, 2, 5, 8, 10], [1.9, 2.5, 2.9, 1.9, 4.8], [.71, .66, .76, .69, .72], '젖은 운동화'),
  line('E4 D4 B3 D4 G4', [0, 3, 6, 8, 10], [2.9, 2.4, 1.8, 1.8, 4.1], [.76, .68, .72, .69, .77], '발을 구르네'),
  line('F4 A4 C5 A4', [0, 2, 5, 10], [1.9, 2.1, 3.9, 4.2], [.76, .73, .81, .79], '하나 둘 셋'),
  line('B4 A4 G4 A4 D5', [0, 3, 5, 8, 10], [2.8, 1.9, 2.6, 1.8, 5.1], [.79, .7, .68, .76, .83], '숫자가 줄어'),
  line('B4 G4 A4 B4 C5', [0, 3, 5, 8, 11], [2.9, 1.9, 2.8, 2.8, 3.9], [.76, .7, .66, .76, .81], '떨리는 맘도'),
  line('A4 F4 G4 B4', [0, 2, 5, 8], [1.9, 2.8, 2.9, 4.1], [.78, .7, .76, .8], '따라 뛰어'),
  line('G4 C5 B4 G4', [0, 3, 8, 11], [2.9, 4.6, 2.8, 4.3], [.86, .9, .83, .78], '파란 불이'),
  line('D5 B4 G4', [0, 3, 6], [2.9, 2.8, 7.2], [.87, .8, .78], '켜지면'),
  line('E4 A4 C5 B4', [0, 3, 8, 11], [2.9, 4.7, 2.8, 4.2], [.84, .88, .85, .78], '내가 먼저'),
  line('G4 E4 B4 G4', [0, 3, 6, 9], [2.8, 2.8, 2.9, 4.3], [.8, .76, .86, .8], '달려갈게'),
  line('A4 C5 A4 F4', [0, 3, 8, 11], [2.9, 4.6, 2.9, 4.5], [.82, .88, .82, .78], '우산 하나'),
  line('G4 E4 C5 G4', [0, 3, 6, 9], [2.8, 2.8, 2.9, 4.6], [.85, .76, .84, .79], '접어 두고'),
  line('F4 G4 A4 C5 A4', [0, 3, 5, 8, 11], [2.8, 1.8, 2.9, 2.9, 4.4], [.78, .75, .82, .88, .79], '너와 나란히'),
  line('G4 B4 A4', [0, 3, 6], [2.9, 2.8, 7.5], [.86, .82, .79], '걸을래'),
  line('G4 C5 E5', [0, 3, 8], [2.9, 4.7, 6.5], [.79, .84, .78], '파란 불'),
  line('D5 B4 G4', [0, 3, 6], [2.9, 2.8, 7.1], [.8, .73, .68], '사이로'),
  line('A4 G4 B4', [0, 4, 8], [3.8, 3.6, 8], [.74, .69, .74], '너와 나'),
  line('C5', [0], [8.7], [.69], '+'),
];
const harmony = {
  13: 'B4 G4 E4', 15: 'E4 C4 G4 E4', 17: 'E4 C4 G4 E4', 18: 'D4 E4 F4 A4 F4',
  19: 'D4 G4 F4', 20: 'E4 G4 C5', 21: 'B4 G4 D4', 22: 'F4 E4 G4', 23: 'E4',
};
// The bass walks C–B–A down through the opening and chorus. Voicings retain
// common tones and leave the octave above middle C open for the lyric.
const popHarmony = {
  C: ['C2', 'G2', [52, 55, 59, 62]], B: ['B1', 'G2', [50, 55, 59, 62]],
  Am: ['A1', 'E2', [52, 55, 60, 64]], Em: ['E2', 'B2', [52, 55, 59, 62]],
  F: ['F2', 'C3', [53, 57, 60, 64]], E: ['E2', 'C3', [52, 55, 60, 64]],
  Dm: ['D2', 'A2', [53, 57, 60, 64]], G: ['G2', 'D3', [50, 55, 59, 64]],
  G7: ['G2', 'D3', [53, 55, 59, 62]], Gsus: ['G2', 'D3', [53, 57, 60, 64]],
  C6: ['C2', 'G2', [52, 57, 60, 62]],
};
const popChanges = 'C B Am Em F E Dm G F G Am G7 C B Am Em F E Dm G7 C B Gsus C6'.split(' ');
const pickup = {
  0: line('G4 C5 B4 G4', [2, 5, 10, 13], [2.7, 4.3, 2.5, 2.7], [.67, .74, .62, .69]),
  1: line('D5 B4 G4', [0, 3, 6], [2.6, 2.7, 6.5], [.71, .64, .57]),
  5: line('E5 G5', [12.5, 14], [1.2, 1.8], [.55, .47]),
  11: line('D5 G5', [12, 14], [1.8, 1.3], [.54, .61]),
  15: line('B4 D5', [13, 14.5], [1.2, 1.3], [.52, .56]),
  23: line('G5 D5 C5', [4, 6, 8], [1.7, 1.7, 4.5], [.5, .46, .52]),
};

function popBar(chord, i) {
  const [root, fifth, keys] = popHarmony[chord];
  const chorus = i >= 12 && i < 20;
  const end = i >= 22;
  const stop = i === 11 || i === 19;
  const beat = i >= 4 && !end;
  const strum = { strum: { seconds: .013 } };
  const guitar = (i < 2 || chorus || i === 20)
    ? (i % 2 ? [0, 3, 6, 10, 12, 14] : [0, 2, 5, 8, 11, 14]).map((step, j) =>
      note(step, keys[[0, 2, 3, 1, 3, 2][j]] + 12, j === 5 ? 1.7 : 2.9, [.68, .52, .59, .65, .56, .49][j]))
    : [];
  const drum = [];
  if (beat) {
    for (const s of (stop ? [0, 6] : chorus ? [0, 6, 8, 11] : [0, i % 2 ? 7 : 10])) {
      drum.push(note(s, 36, .8, s === 0 ? .89 : .73));
    }
    for (const s of (stop ? [4] : [4, 12])) drum.push(note(s + .08, chorus ? 38 : 37, .6, s === 4 ? .72 : .79));
    const count = stop ? 4 : 8;
    for (let j = 0; j < count; j++) drum.push(note(j * 2, j === 7 && i % 4 === 3 ? 46 : 42, .66, j % 2 ? .54 : .38));
    if (i === 11) for (const s of [11, 12, 14, 15]) drum.push(note(s, s < 13 ? 38 : 45, .65, .54 + (s - 11) * .07));
    if (i === 12 || i === 20) drum.push(note(0, 49, 2.8, .58));
  }
  return {
    song: lyrics[i],
    reply: harmony[i] ? lyrics[i].map((event, j) => ({
      ...event, note: harmony[i].split(' ')[j], vel: sixteenth(event.vel * .9),
    })) : [],
    glass: pickup[i] ?? [],
    keys: end ? [note(0, keys, i === 22 ? 15 : 10, .61, strum)]
      : [note(0, keys, chorus ? 5.5 : 7.6, chorus ? .77 : .68, strum),
        note(chorus ? 6 : 8, keys.slice(1), stop ? 2.5 : 5.9, chorus ? .68 : .58, strum)],
    guitar,
    bass: i < 2 ? [] : [
      note(0, root, stop ? 7.4 : chorus ? 5.6 : 9.4, i < 4 ? .65 : .84),
      ...(!stop && !end ? [note(chorus ? 6 : 10, fifth, 1.7, .66),
        note(chorus ? 8 : 12, root, chorus ? 5.2 : 3.1, .74)] : []),
    ],
    strings: i >= 8 && !end ? [note(0, [keys[1], keys[3] + 12], stop ? 8 : 15.6, chorus ? .68 : .54)] : [],
    kit: drum.sort((a, b) => a.step - b.step),
  };
}

const pop = popChanges.map(popBar);
export const sampleD = score({
  title: '파란 신호', bpm: 102, key: 'C', scale: 'major', swing: .515,
  master: { balance: true, targetLufs: -15 },
  reverb: { decay: .56, damping: .53, gain: -6 }, delay: { beats: .75, feedback: .22, gain: -10 },
  tracks: [
    voice('song', '주선율', -5.8, .51, 0), voice('reply', '아래 화음', -11, .34, .19),
    sf('keys', '그랜드 피아노', 'grand_piano', -10.6, -.17, .31, 12),
    sf('guitar', '하프 아르페지오', 'harp', -13.4, .28, .36, 13),
    sf('glass', '비브라폰', 'vibraphone', -8.1, .13, .38, 6),
    sf('strings', '현악 2성', 'slow_strings', -17, -.15, .32),
    sf('bass', '콘트라베이스', 'acoustic_bass', -9.7, 0, .06, 5),
    sf('kit', '드럼', 'sf2_drums_standard', -12, 0, .12, 7),
  ],
}, [
  ['rain', '빗소리', pop.slice(0, 2), [fade('keys', -7.6, -9.6)]],
  ['verse', '횡단보도', pop.slice(2, 8), [fade('keys', -9.6, -10.6)]],
  ['count', '카운트다운', pop.slice(8, 12), [fade('strings', -22, -16)]],
  ['hook', '파란 신호', pop.slice(12, 20), [fade('reply', -14, -11)]],
  ['cross', '건너편', pop.slice(20), [fade('keys', -10.6, -16.6), fade('reply', -11, -18)]],
]);

// E. An oboe takes up the piano's theme. A violin then carries it above a
// gradually accelerating harp. The final cadence replaces F with F sharp.
const seaHarmony = [
  // Cello bass, inner strings, harp (bottom to top)
  [38, [53, 57, 64], [50, 57, 64, 65, 69]], // Dm(add9)
  [34, [53, 57, 62], [46, 53, 57, 62, 65]],
  [43, [53, 58, 62], [43, 50, 58, 62, 69]],
  [33, [52, 55, 61], [45, 52, 55, 61, 64]],
  [36, [53, 57, 62], [48, 53, 57, 62, 69]],
  [34, [53, 57, 62], [46, 53, 57, 62, 65]],
  [33, [53, 60, 64], [45, 53, 60, 64, 69]],
  [40, [52, 55, 60], [48, 55, 60, 64, 67]],
  [43, [53, 58, 62], [43, 50, 58, 62, 69]],
  [34, [53, 57, 62], [46, 53, 57, 62, 65]],
  [33, [53, 57, 64], [45, 50, 57, 64, 65]],
  [33, [52, 55, 61], [45, 52, 58, 61, 64]],
  [34, [53, 57, 62], [46, 53, 57, 62, 72]],
  [36, [52, 57, 60], [48, 55, 57, 64, 67]],
  [41, [53, 57, 60], [48, 53, 57, 60, 67]],
  [33, [55, 58, 62], [45, 52, 58, 62, 67]],
  [38, [53, 57, 64], [50, 57, 64, 65, 69]],
  [34, [53, 57, 62], [46, 53, 57, 62, 65]],
  [33, [52, 55, 61], [45, 52, 55, 58, 61]],
  [38, [54, 57, 64], [50, 57, 62, 64, 66]],
];
const theme = [
  line('A4 D5 C5 A4 F4', [2, 4, 8, 10, 12], [1.9, 3.9, 1.8, 1.9, 3.7], [.58, .73, .66, .63, .56]),
  line('Bb4 A4 D4 F4', [0, 6, 8, 12], [5.8, 1.9, 3.9, 3.6], [.67, .56, .54, .59]),
  line('G4 A4 Bb4 D5 C5', [0, 3, 6, 8, 12], [2.9, 2.8, 1.9, 3.9, 3.7], [.66, .62, .64, .75, .61]),
  line('E5 C#5 A4', [0, 4, 8], [3.8, 3.9, 5.6], [.72, .64, .54]),
];
const oboe = [
  theme[0], theme[1],
  line('A4 C5 E5 F5', [0, 4, 8, 10], [3.9, 3.8, 1.9, 4.6], [.62, .65, .69, .76]),
  line('E5 D5 C5 G4', [0, 4, 6, 8], [3.9, 1.9, 1.9, 6.2], [.68, .62, .58, .53]),
  theme[2],
  line('F5 D5 A4', [0, 6, 8], [5.8, 1.9, 6.3], [.74, .67, .61]),
  line('D5 E5 F5 A5 G5', [0, 3, 6, 8, 12], [2.9, 2.7, 1.9, 3.8, 3.6], [.67, .69, .72, .78, .74]),
  line('E5 C#5', [0, 8], [7.6, 5.8], [.7, .67]),
];
const violin = [
  line('F5 A5 D6 C6 A5', [0, 2, 4, 8, 10], [1.9, 1.9, 3.9, 1.9, 5.9], [.72, .75, .85, .76, .74]),
  line('G5 E5 G5 A5', [0, 6, 8, 12], [5.8, 1.8, 3.9, 3.9], [.76, .67, .72, .76]),
  line('C6 A5 G5 F5', [0, 5, 8, 12], [4.8, 2.9, 3.8, 3.9], [.84, .77, .74, .69]),
  line('G5 F5 E5 C#5', [0, 4, 8, 12], [3.9, 3.9, 3.9, 3.6], [.76, .72, .67, .65]),
  line('D5 A4', [0, 8], [7.7, 6.5], [.7, .54]),
];
const horn = [
  line('D4 G4', [2, 8], [5.6, 7.1], [.55, .6]),
  line('F4 D4', [0, 9], [8.7, 6.5], [.62, .55]),
  line('A3 D4 F4', [0, 4, 8], [3.9, 3.8, 7.5], [.57, .63, .68]),
  line('E4 G4 A4', [0, 4, 8], [3.9, 3.9, 5.8], [.58, .66, .71]),
  line('D4 F4 Bb4', [0, 8, 12], [7.7, 3.8, 3.7], [.74, .75, .7]),
  line('A4 G4 E4', [0, 4, 8], [3.8, 3.7, 7.7], [.69, .68, .64]),
  line('C4 F4 A4', [0, 4, 10], [3.9, 5.9, 5.3], [.71, .7, .66]),
  line('G4 E4', [0, 8], [7.7, 7.2], [.69, .63]),
  line('D4', [0], [9], [.58]),
];
function seaBar([root, chord, harp], i) {
  const bass = root < 36 ? root + 12 : root; // Open C is the cello's lowest string.
  const peak = i >= 12 && i < 16;
  const quiet = i < 4 || i >= 16;
  const f = i === 19 ? .46 : peak ? .74 : quiet ? .52 : .61;
  const piano = i < 4 ? theme[i] : i < 16 ? [] : [
    theme[0], theme[1], theme[3],
    line('D5 A4', [0, 2], [7.4, 5.1], [.61, .4]),
  ][i - 16];
  const steps = i < 2 ? [] : i < 8 ? [0, 4, 6, 8, 12, 14]
    : i < 12 ? [0, 2, 4, 6, 8, 10, 12, 14] : peak ? Array.from({ length: 12 }, (_, j) => j * 4 / 3)
    : i < 19 ? [0, 4, 8] : [0, .3, .6, .9, 1.2];
  const sweep = i === 19 ? [0, 1, 2, 3, 4] : [0, 1, 2, 3, 4, 2, 1, 2, 4, 3, 2, 1];
  const roll = i === 11 ? Array.from({ length: 14 }, (_, n) =>
    note(8 + n * .5, 45, .44, .28 + n * .029)) : [];
  return {
    piano: [
      ...(!piano.length ? [] : [note(0, [root + 12, chord[1]], i === 19 ? 8.9 : 10.4, .5)]),
      ...piano.map((event) => ({ ...event, vel: i < 16 ? event.vel : sixteenth(event.vel * .87) })),
    ],
    harp: steps.map((step, j) =>
      note(step, i === 15 && j === 9 ? 61 : harp[sweep[j]], i === 19 ? 6.2 : Math.min(peak ? 2.1 : 3.7, 15.98 - step),
        f * (j % 3 === 0 ? 1 : .82))),
    cello: quiet ? [note(0, bass, i === 19 ? 8.8 : 15.4, f + .04)]
      : [note(0, bass, 6.9, f + .07), note(8, root < 36 ? chord[0] : root + 12, 3.6, f),
        note(12, i === 11 ? 40 : bass, 3.6, f - .05)],
    middle: i === 0 ? [] : i === 15 ? [note(0, chord, 7.9, f), note(8, [52, 55, 61], 7.8, f)]
      : [note(0, chord, i === 19 ? 9 : 15.8, f)],
    oboe: oboe[i - 4] ?? [],
    violin: violin[i - 12] ?? [],
    horn: horn[i - 8] ?? [],
    timpani: roll.length ? roll : [8, 12, 14, 16].includes(i) ? [note(0, bass, 4.6, i === 12 ? .77 : .57)] : [],
  };
}
const sea = seaHarmony.map(seaBar);
export const sampleE = score({
  title: '먼 바다의 지도', bpm: 84, key: 'D', scale: 'minor', swing: .5,
  master: { balance: true, targetLufs: -18 },
  reverb: { decay: .78, damping: .41, gain: -4 },
  tracks: [
    sf('piano', '피아노', 'grand_piano', -7.6, -.09, .31, 8),
    sf('oboe', '오보에', 'oboe', -11.8, .12, .31, 4),
    sf('violin', '바이올린', 'violin', -12.3, -.33, .35, 4),
    sf('harp', '하프', 'harp', -10.4, -.44, .38, 10),
    sf('cello', '첼로', 'cello', -8.8, .23, .22, 6),
    sf('middle', '현악 합주', 'slow_strings', -16, 0, .36, 3),
    sf('horn', '호른', 'french_horn', -12.9, .35, .33, 7),
    sf('timpani', '팀파니', 'timpani', -9, .08, .3),
  ],
}, [
  ['shore', '물가', sea.slice(0, 4), [fade('middle', -24, -18)]],
  ['sails', '출항', sea.slice(4, 8), [fade('middle', -18, -16)]],
  ['current', '해류', sea.slice(8, 12), [fade('middle', -16, -13), fade('horn', -15.4, -9.4)]],
  ['horizon', '수평선', sea.slice(12, 16), [fade('horn', -9.4, -12.4)]],
  ['return', '귀항', sea.slice(16), [fade('middle', -15, -22), fade('cello', -8.8, -13.8)]],
]);

// F. A sixteenth-note pocket, call-and-response horns, four bars in half time
// and a two-bar stop ending. Only the backbeat is intentionally behind the grid.
const jamHarmony = {
  // Bass root, rootless keys voicing, guitar shell and horn response.
  Gm: [31, [53, 57, 58, 62], [58, 65, 69], [58, 74]],
  C9: [36, [52, 55, 58, 62], [58, 64, 67], [58, 76]],
  Eb: [39, [55, 58, 62, 65], [62, 67, 70], [58, 79]],
  D7: [38, [54, 57, 60, 63], [60, 66, 69], [60, 78]],
  Cm: [36, [51, 55, 58, 62], [58, 63, 67], [55, 75]],
  F7: [41, [51, 55, 57, 60], [57, 63, 67], [57, 72]],
  Bb: [34, [53, 57, 60, 62], [57, 62, 65], [57, 77]],
  Am: [33, [51, 55, 60, 63], [60, 63, 67], [55, 75]],
};
const jamChanges = 'Gm Gm C9 D7 Gm C9 Gm C9 Cm F7 Bb D7 Eb Cm Am D7 Gm C9 Gm C9 Cm D7 Gm Gm'.split(' ');
const riff = [
  line('D5 F5 G5 D5 Bb4 G4', [0, 3, 4, 7, 10, 12], [2.4, .83, 2.3, 1.6, 1.5, 2.8], [.86, .72, .89, .78, .71, .8]),
  line('E4 G4 A4 Bb4', [1, 3, 5, 6], [1.4, 1.5, .86, 2.1], [.65, .68, .67, .8]),
  line('D5 F5 G5 A5 G5 D5', [0, 3, 4, 8, 10, 13], [2.3, .8, 3.1, 1.3, 2.3, 2.1], [.84, .71, .9, .75, .8, .75]),
  line('E5 D5 Bb4 G4', [0, 2, 4, 6], [1.4, 1.3, 1.7, 2.8], [.78, .67, .75, .63]),
  line('C5 Eb5 G5 F5 Eb5 D5', [0, 2, 3, 8, 11, 13], [1.7, .85, 4.1, 1.8, 1.3, 2.6], [.82, .7, .88, .79, .75, .68]),
  line('C5 A4 F4', [0, 3, 5], [2.4, 1.4, 2.3], [.78, .69, .68]),
  line('F4 Bb4 D5 F5 C5 Bb4', [1, 3, 4, 7, 10, 12], [1.6, .8, 2.5, 2, 1.5, 2.7], [.66, .7, .86, .79, .74, .72]),
  line('A4 F#4 D4', [0, 3, 6], [2.4, 1.6, 2.7], [.81, .72, .68]),
];
const solo = [
  line('G4 Bb4 D5 F5 Eb5 D5', [0, 3, 5, 8, 10, 12], [2.5, 1.3, 2.6, 1.8, 1.7, 3.3], [.76, .71, .73, .81, .72, .69]),
  line('G4 C5 Eb5 G5 F5 Eb5 D5', [0, 2, 3, 6, 8, 9, 12], [1.8, .8, 2.4, 1.4, .8, 2.5, 3.2], [.72, .7, .84, .78, .69, .72, .65]),
  line('C5 Eb5 G5 A5 G5 Eb5 C5 A4', [0, 2, 4, 6, 8, 10, 12, 14], [1.5, 1.6, 1.7, 1.6, 1.7, 1.5, 1.7, 1.6], [.74, .66, .73, .78, .71, .73, .64, .65]),
  line('A4 C5 Eb5 D5 F#4', [0, 3, 4, 6, 9], [2.5, .86, 1.5, 2.5, 2.7], [.71, .7, .82, .77, .67]),
];
const groove = [
  [[0, 0, 2.4], [3, 12, .8], [6, 7, 1.5], [8, 0, 2.3], [11, 10, .9], [12, 12, 1.8]],
  [[0, 0, 1.7], [2, 7, .8], [3, 12, 2.3], [7, 10, .9], [8, 7, 1.8], [10, 0, 2.6]],
  [[0, 0, 2.4], [3, 7, .75], [4, 12, 1.5], [6, 10, .83], [7, 7, .8], [10, 0, 1.7], [13, 12, 1.4]],
  [[0, 0, 2.6], [3, 12, .8], [5, 7, 1.6], [8, 0, 2.6], [11, 10, 1.6]],
];
function kitBar(i, half) {
  const events = [];
  function hits(pitch, locations, vel) {
    for (const step of locations) events.push(note(step, pitch, .57, vel));
  }
  if (i === 23) {
    hits(36, [0], .91);
    hits(49, [0], .64);
  } else if (i === 22) {
    hits(36, [0, 3, 6], .85);
    hits(38, [3, 6], .8);
  } else {
    const fill = i === 3 || i === 11 || i === 15 || i === 21;
    hits(36, [0], .94);
    hits(36, half ? [7] : i % 2 ? [3, 7, 10] : [6, 8, 11], .8);
    hits(38, half ? [8.11] : fill ? [4.09] : [4.09, 12.08], .87);
    hits(38, half ? [6, 11] : i % 2 ? [2, 9] : [7], .35);
    if (fill) [38, 50, 47, 43].forEach((pitch, j) => hits(pitch, [12 + j], .62 + .073 * j));
    if (i === 4 || i === 16) hits(49, [0], .59);
    for (let j = 0; j < (fill ? 12 : 16); j++) {
      if (j % 2 && (half || j % 4 === 1)) continue;
      const open = j === 14 && i % 2 === 1;
      hits(open ? 46 : 42, [j], open ? .6 : [.46, .34, .61, .32][j % 4]);
    }
  }
  return events.sort((a, b) => a.step - b.step);
}
function jamBar(change, i) {
  const [root, keys, shell, brass] = jamHarmony[change];
  const half = i >= 12 && i < 16;
  const last = i >= 22;
  const stop = i === 22;
  const head = i >= 4 && !half && !last;
  const answer = head && i % 2;
  const accents = stop ? [0, 3, 6] : i === 23 ? [0] : !answer ? [] : i % 4 === 1 ? [9, 11, 14] : [10, 13];
  const bass = last ? accents.map((s) => note(s, root, stop ? 1.35 : 6, .91))
    : half ? [note(0, root, 6.6, .84), note(7, root + (change === 'Am' ? 6 : 7), 3.6, .73)]
    : groove[i % 4].map(([step, interval, len]) =>
      note(step, root + (interval === 10 && change === 'Bb' ? 9 : interval), len, step === 0 ? .92 : len < 1 ? .64 : .81));
  if (!last && (i % 2 || half) && i !== 15) bass.push(note(15, jamHarmony[jamChanges[i + 1]][0] - 1, .82, .7));
  const comp = last ? accents : half ? [0, 7] : i % 2 ? [0, 5, 10] : [0, 6, 11];
  const chops = last ? [] : half ? [3, 11] : i % 2 ? [2, 6, 8, 13] : [2, 5, 9, 14];
  const tenor = last ? accents.map((s, n) => note(s, stop ? [74, 77, 79][n] : 67, stop ? 1.4 : 5, .81)) :
    i === 3 ? line('D4 F#4 A4 C5', [8, 10, 12, 14], [1.5, 1.6, 1.5, 1.65], [.6, .65, .74, .79])
    : !head ? [] : riff[i < 12 ? i - 4 : [0, 3, 2, 1, 4, 7][i - 16]];
  // The sax samples get notably brighter above Eb5, especially against
  // the answering trumpet. Ease the attack without flattening the whole line.
  const sax = tenor.map(event => /^(?:Eb|E|F|G|A)5$/.test(event.note)
    ? { ...event, vel: sixteenth(event.vel * .89) } : event);
  return {
    kit: kitBar(i, half), bass, sax,
    keys: comp.map((step) => note(step, keys, i === 23 ? 7.2 : stop ? 1.3 : half ? 5.9 : step ? 2.5 : 3.3,
      step ? .63 : .75, { strum: { seconds: .009 } })),
    chops: chops.map((step, j) => note(step, j % 2 ? shell.slice(1) : shell, j % 2 ? .58 : .91,
      j % 2 ? .58 : .73, { strum: { seconds: .008 } })),
    trumpet: accents.map((step, j) => note(step, brass[1], i === 23 ? 5.6 : 1.28, j === 0 ? .79 : .72)),
    bone: accents.map((step) => note(step, brass[0], i === 23 ? 5.1 : 1.3, .75)),
    vibe: solo[i - 12] ?? [],
  };
}
const jam = jamChanges.map(jamBar);
export const sampleF = score({
  title: '막차의 잼', bpm: 108, key: 'G', scale: 'minor', swing: .56,
  master: { balance: true, targetLufs: -15 },
  reverb: { decay: .48, damping: .57, gain: -7 },
  tracks: [
    sf('kit', '펑크 드럼', 'sf2_drums_jazz', -11, 0, .12, 3),
    sf('bass', '피치카토 베이스', 'acoustic_bass', -11.2, 0, .025, 4),
    sf('keys', '그랜드 피아노', 'grand_piano', -9.6, -.29, .19, 9, { chorusSend: .13 }),
    sf('chops', '커팅 기타', 'muted_guitar', -13, .37, .17, 7),
    sf('sax', '테너 색소폰', 'tenor_sax', -6.6, -.06, .27, 6),
    sf('trumpet', '트럼펫', 'trumpet', -9.4, .28, .23, 4),
    sf('bone', '트롬본', 'trombone', -9, -.23, .24, 8),
    sf('vibe', '비브라폰', 'vibraphone', -3.6, .11, .3, 6),
  ],
}, [
  ['pickup', '승강장', jam.slice(0, 4), [fade('keys', -7.6, -10.6)]],
  ['head', '관악기 문답', jam.slice(4, 12)],
  ['break', '하프타임', jam.slice(12, 16), [fade('chops', -16, -11), fade('kit', -15, -11), fade('bass', -15, -11.2)]],
  ['reprise', '다시 합주', jam.slice(16, 22), [fade('chops', -13, -11)]],
  ['tag', '종점', jam.slice(22)],
]);
