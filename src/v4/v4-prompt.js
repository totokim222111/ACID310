import { recordedPresets } from './recordings.js';
import {
  AUTOMATION_PARAMS, DELAY_PARAMS, DRUMS, HUMANIZE_PARAMS, MASTER_PARAMS, OPENDAW_INSTRUMENTS,
  REVERB_PARAMS, SCALES, SF2_PRESETS, TRACK_PARAMS, VOICE_PARAMS,
} from './v4-catalog.js';
import { STUDIO_INSTRUMENTS } from './studio-instruments.js';

const golden = {
  version: 'acid310.v1', title: '저녁 파도', bpm: 108, key: 'A', scale: 'minor', swing: .53,
  master: { balance: true, targetLufs: -16 },
  tracks: [
    { id: 'beat', engine: 'opendaw', instrument: 'drumkit', params: { kitStyle: 'lofi' }, volume: -6 },
    { id: 'saw', engine: 'opendaw', instrument: 'supersaw', params: { role: 'pad', unison: 3 }, volume: -13, reverbSend: .32 },
    { id: 'acid', engine: 'opendaw', instrument: 'acid303', params: { waveform: 'square', resonance: .35, drive: .1 }, volume: -9 },
    { id: 'guitar', engine: 'sf2', preset: 'nylon_guitar', volume: -7, pan: -.24, reverbSend: .22,
      humanize: { timingMs: 7, velocity: .04, seed: 31 } },
    { id: 'choir', engine: 'sf2', preset: 'concert_choir', volume: -14, pan: .19, reverbSend: .36 },
  ],
  patterns: {
    intro: { bars: 2, tracks: {
      guitar: 'A4 . C5 . E5 - . G4 A4 . E5 . D5 - C5 . G4 . B4 . D5 - . E5 D5 - B4 . G4 - . .',
      saw: 'Am7 - - - - - - - - - - - . . . . G:6 - - - - - - - - - - - . . . .',
    } },
    chorus: { bars: 2, tracks: {
      beat: { bd: 'X......x..x.....X.....x...x...g.', sd: '....x.......X.......x....g..X...', ch: '..x...x...x...x...x...x...x...x.' },
      saw: '[A3,C4,E4,G4] - - - - - - - . . . . . . . . [A3,C4,E4,F4] - - - - - - - - - - - . . . .',
      acid: 'A2! - . . E3 . A2? . A2 - . G2~ A2 . . . F2! - . . C3 . F2? . F2 - . C3 . . E2 .',
      guitar: [{ step: .4, notes: ['A3', 'E4', 'A4'], len: 5, vel: .76, strum: { seconds: .014 } },
        { step: 13, note: 'E5', len: 2, vel: .68 }, { step: 16, notes: ['A3', 'E4', 'F4'], len: 6, vel: .67 },
        { step: 28.25, note: 'C5', len: 3, vel: .64 }],
      choir: 'Am7 - - - - - - - - - - - - - - . Fmaj7 - - - - - - - - - - - - - - .',
    } },
    variation: { bars: 2, tracks: {
      beat: { bd: 'X......x..x.....X.....x.........', sd: '....x.......X.......x.......r...' },
      saw: 'Dm7 - - - - - - - - - - - . . . . G:7 - - - - - - - - - - - . . . .',
      acid: 'D2! - A2 . . D3 . . D2 . . A2 . . F2 . G2! - . . D3 . . . G2 - - - . . . .',
      guitar: 'A4 . C5 . F5 - . A4 D5 . A4 . C5 - . . B4 . D5 . G5 - . E5 D5 - B4 . G4 - . .',
    } },
    outro: { bars: 2, tracks: {
      choir: 'Am - - - - - - - - - - - - - - - - - - - - - - - . . . . . . . .',
      guitar: 'E5 - - . C5 - . . A4 - - - . . . . [A3,E4,B4] - - - - - - - . . . . . . . .',
    } },
  },
  arrangement: [
    { name: 'Intro', bars: 2, pattern: 'intro' },
    { name: 'Chorus', bars: 2, pattern: 'chorus', automation: [{ track: 'acid', param: 'cutoff', from: .22, to: .57 }] },
    { name: 'Variation', bars: 2, pattern: 'variation', automation: [{ track: 'saw', param: 'cutoff', from: .62, to: .45 }] },
    { name: 'Outro', bars: 2, pattern: 'outro', automation: [{ track: 'choir', param: 'volume', from: -14, to: -22 }] },
  ],
};

function exampleFor(description) {
  const decision=description.split('곡 유형은 다음 지시를 우선해 줘.').at(-1);
  const vocal=!/보컬\s*없|가사\s*없|연주곡|instrumental|no vocals?/iu.test(decision) &&
    /보컬|가사|노래|가창|\bsing(?:er|ing)?\b|vocals?\b|lyrics?\b/iu.test(decision);
  // Keep the acid example for explicit electronic briefs. For a general
  // request demonstrate a smaller, acoustic arrangement and a clear handoff.
  const song=structuredClone(golden);
  if (!/트랜스|테크노|브레이크비트|하우스|303|909|acid|trance|techno|edm|breakbeat|house/iu.test(description)) {
    song.tracks = [
      {id:'beat',engine:'sf2',preset:'sf2_drums_standard',volume:-12},
      {id:'saw',label:'피아노',engine:'sf2',preset:'grand_piano',volume:-10,pan:-.14,reverbSend:.24},
      {id:'bass',engine:'sf2',preset:'acoustic_bass',volume:-11},
      {id:'harp',engine:'sf2',preset:'harp',volume:-11,pan:.25,reverbSend:.32,
        humanize:{timingMs:6,velocity:.035,seed:31}},
      {id:'strings',engine:'sf2',preset:'slow_strings',volume:-17,pan:.12,reverbSend:.28},
    ];
    const {intro,chorus,variation,outro}=song.patterns;
    for(const pattern of [intro,chorus,variation,outro]) {
      const t=pattern.tracks;
      if(t.guitar)t.harp=t.guitar;
      if(t.choir)t.strings=t.choir;
      delete t.guitar;delete t.choir;delete t.acid;
    }
    chorus.tracks.bass='A1 - - - - - . . E2 - - . . . . . F2 - - - - - . . C3 - - . . . E2 .';
    variation.tracks.bass='D2 - - - - - . . A2 - - . . . . . G2 - - - - - . . D3 - - . . . . .';
    song.arrangement[1].automation=[{track:'strings',param:'volume',from:-21,to:-16}];
    song.arrangement[2].automation=[];
    song.arrangement[3].automation=[{track:'strings',param:'volume',from:-16,to:-24}];
    if(vocal) {
      chorus.tracks.harp=chorus.tracks.harp.filter(n=>n.step>=28);
      variation.tracks.harp=[{step:25,note:'B4',len:2,vel:.64},{step:28,note:'G4',len:2.7,vel:.58}];
    }
  }
  if (!vocal) return song;
  song.tracks.push({ id: 'lead', engine: 'vocal', instrument: 'voice', volume: -7, params: { breath: .14, tone: .5, vibrato: .31 } });
  song.patterns.chorus.tracks.lead = [
    { step: 0, note: 'A4', len: 3, vel: .78, lyric: '저' }, { step: 3, note: 'C5', len: 4, vel: .81, lyric: '녁' },
    { step: 8, note: 'B4', len: 3, vel: .76, lyric: '파' }, { step: 11, note: 'A4', len: 4, vel: .73, lyric: '도' },
    { step: 16, note: 'F4', len: 3, vel: .79, lyric: '너' }, { step: 19, note: 'G4', len: 3, vel: .73, lyric: '머' },
    { step: 22, note: 'A4', len: 6, vel: .72, lyric: '+' },
  ];
  song.patterns.variation.tracks.lead = [
    { step: 0, note: 'F4', len: 3, vel: .77, lyric: '네' }, { step: 3, note: 'A4', len: 4, vel: .81, lyric: '가' },
    { step: 8, note: 'C5', len: 3, vel: .77, lyric: '보' }, { step: 11, note: 'A4', len: 4, vel: .73, lyric: '여' },
    { step: 16, note: 'G4', len: 8, vel: .72, lyric: '요' },
  ];
  return song;
}

const formatParams = (rules) => Object.entries(rules).map(([key, rule]) =>
  `${key} ${rule.values ? rule.values.join('|') : `${rule.min}..${rule.max}`} (기본 ${rule.default})`).join(', ');

const projectRules = [
  '- 4/4 한 곡 안에서 템포는 고정입니다. tracks 1–32개, arrangement 1–128구간, 구간당 1–128마디, 전체 1–256마디, 최장 720초입니다. 화음·반복을 펼친 뒤 15만 음 이내로 구성하세요.',
  '- track.id와 패턴 이름은 영숫자로 시작하고 영숫자, _, -만 쓰며 최대 64자입니다. 각 트랙에는 고유한 id와 engine을 쓰고 필요하면 label을 붙이세요.',
  `- master에는 ${formatParams(MASTER_PARAMS)}를 쓸 수 있습니다. gain과 각 엔진의 Gain은 dB입니다.`,
  `- 실제 악기 녹음이 있는 engine "sf2"의 preset은 ${recordedPresets.join(', ')}입니다. 어쿠스틱 악기는 이 목록에서 우선 선택하세요. master.recordings의 기본값은 true입니다.`,
  '- 동시에 앞에 나올 선율은 하나만 정하세요. 주선율보다 반주를 5–9 dB 작게 시작하고, 같은 박자와 음역에서 같은 코드를 여러 음색으로 계속 겹치지 마세요. 구간마다 악기를 쉬게 하고 마지막 한두 박에 잔향을 남기세요.',
  '- 한국어 가창은 한글 완성형 음절을 쓰고 한 음절에 대개 0.18초 이상을 주세요. 긴 모음은 +로 잇고, 숨을 쉴 때는 0.25초 이상 비우세요. 받침이 있는 빠른 가사는 박자를 나누어 발음할 시간을 주세요.',
  '- master.balance는 음색별 레벨 보정입니다. 최종 음량을 맞출 때만 master.targetLufs(-24..-10)를 추가하세요. 팝은 -15, 실내악은 -18에서 시작하고 피크 여유를 남기세요.',
  `- 믹서 필드는 트랙 최상위에 둡니다. ${formatParams(TRACK_PARAMS)}. volume은 dB, pan은 -1 왼쪽과 +1 오른쪽입니다. sidechain은 킥 덕킹, chorusSend는 SF2용입니다.`,
  `- 연주 트랙의 선택 필드 humanize는 {\"timingMs\":6,\"velocity\":0.04,\"seed\":17}처럼 씁니다. ${formatParams(HUMANIZE_PARAMS)}. seed는 정수입니다.`,
  `- 가창 트랙은 engine "vocal", instrument "voice"입니다. params에는 ${formatParams(VOICE_PARAMS)}를 씁니다.`,
  '- 가사는 음 하나당 한 음절씩 [{"step":0,"note":"C4","len":3,"vel":0.8,"lyric":"노"},{"step":3,"note":"E4","len":4,"vel":0.76,"lyric":"래"}]로 적습니다. 붙은 다음 음의 lyric을 "+"로 쓰면 앞 모음을 이어 부릅니다. 주선율은 A3–E5 안에서 시작하고 숨 쉴 틈을 두세요. 겹치는 음, 화음, strum은 피하고 화음은 별도 트랙에 두세요.',
  '- 외부 녹음은 사용자가 제공한 clipId가 있을 때만 engine "audio" 트랙에 둡니다. startBeat는 곡 처음부터 센 0 기반 4분음표 수입니다. offsetSec, lengthSec, fadeInSec, fadeOutSec은 초 단위입니다. 파일 경로나 음표, humanize를 넣지 마세요. 오디오만 있으면 patterns 안의 tracks는 {}입니다.',
];
const studioList = [
  '- engine "studio"에는 아래 preset을 지정하세요. 별도 params는 쓰지 않습니다.',
  ...Object.entries(STUDIO_INSTRUMENTS).map(([id, item]) =>
    `  - **${id}** (${item.koName}, MIDI ${item.range.join('–')}) ${item.tips}`),
];
const instrumentList = Object.entries(OPENDAW_INSTRUMENTS).map(([id, item]) =>
  `  - **${id}** (${item.device}, ${item.role}) — ${formatParams(item.params)}.`);
const sfCatalog = Object.entries(Object.groupBy(Object.entries(SF2_PRESETS), ([, patch]) => patch.category))
  .map(([category, entries]) => `  - **${category}** ${entries.map(([id]) => id).join(', ')}. ${entries[0][1].tips}.`);
const patternRules = [
  '- patterns의 각 값은 {"bars":1,"tracks":{"트랙ID":패턴}} 형태입니다. 패턴의 bars는 1–128 정수입니다. 생략한 연주 트랙은 쉽니다.',
  '- arrangement는 [{"name":"도입","bars":4,"pattern":"intro","automation":[]}] 형태입니다. 구간이 패턴보다 길면 패턴 전체가 반복됩니다. 짧으면 그 구간 끝에서 연주가 잘립니다.',
  `- 구간별 automation에는 {"track":"lead","param":"volume","from":-12,"to":-8}처럼 시작과 끝을 지정합니다. ${formatParams(AUTOMATION_PARAMS)}. 같은 구간에서 트랙별로 같은 param은 한 번만 쓰세요. 가창과 녹음은 volume 위주로 조절하세요.`,
  '- 멜로디 문자열은 공백으로 나눈 토큰 16개(1마디) 또는 32개(2마디)입니다. . 쉼, - 직전 음 연장, ! 강세, ~ 슬라이드, ? 고스트입니다. ! ~ ?는 음표 또는 코드 뒤에 붙입니다.',
  '- C4, F#3, Eb2는 음이름입니다. [F#3,A3,C#4]는 동시 연주입니다. F#m7, Dmaj7, E, Dm, Cm9, Asus2, Bbdim도 쓸 수 있습니다. 숫자 한 자리는 옥타브로 읽으므로 코드에는 G:7, G:6, C:9, D:5처럼 구분자를 붙입니다. Eb5는 파워 코드, [Eb5]는 높은 미♭입니다.',
  '- 이벤트 배열은 [{"step":0.25,"notes":["C4","E4"],"len":3.5,"vel":0.86,"strum":{"seconds":0.015}}]처럼 씁니다. step은 패턴의 처음부터 0으로 세는 16분음표 위치이며 len도 같은 단위입니다. 소수 허용, len > 0, step + len ≤ bars × 16입니다.',
  '- 음 하나는 note, 화음은 notes(1–16음)로 쓰고 MIDI 번호 0–127도 가능합니다. vel은 0.01–1입니다. strum 숫자나 {"beats":0.05}는 박 단위, {"seconds":0.015}는 초 단위입니다.',
  `- 드럼 레인은 ${Object.keys(DRUMS).join(', ')} 중 고릅니다. 각 레인은 16/32자의 ASCII 문자열입니다. . 쉼, g 고스트, x 히트, X 강세, r 플램입니다. 또는 [{"step":4,"vel":0.9}]처럼 해당 드럼의 이벤트 배열을 쓰세요.`,
  '- 3마디 이상은 이벤트 배열로 마디마다 16을 더하세요. 4마디 패턴에서 1마디 문자열만 쓰면 남은 3마디는 쉽니다.',
];

export function buildLlmPrompt({ bars = 16, lengthMode = 'bars', targetSeconds = null, description = '', includeExample = true } = {}) {
  if (lengthMode !== 'bars' && lengthMode !== 'seconds') throw new RangeError('lengthMode는 bars 또는 seconds입니다.');
  if (lengthMode === 'bars' && (!Number.isInteger(bars) || bars < 1 || bars > 256)) throw new RangeError('bars는 1–256 정수입니다.');
  if (lengthMode === 'seconds' && (!Number.isFinite(targetSeconds) || targetSeconds < 240 / 220 || targetSeconds > 720)) {
    throw new RangeError('targetSeconds는 1마디·220 BPM부터 최장 720초까지입니다.');
  }
  if (typeof description !== 'string' || typeof includeExample !== 'boolean') throw new TypeError('description은 문자열, includeExample은 불리언입니다.');
  const length = lengthMode === 'seconds'
    ? `목표 연주 시간은 ${targetSeconds}초입니다. 길이(초) = 전체 마디 수 × 240 ÷ bpm입니다. 1–256마디 안에서 정수 마디 수와 40–220 BPM을 골라 목표 시간에 맞추세요. bpm 소수도 가능합니다.`
    : `요청 길이는 정확히 ${bars}마디입니다. arrangement의 bars 합을 ${bars}로 맞추세요. 12분 안에 끝나도록 최소 ${Math.max(40, Math.ceil(bars / 3))} BPM으로 쓰세요.`;
  return [
    'ACID310에서 재생할 한 곡을 작곡하세요.', length, '', '## 사용자의 설명', description, '',
    '## 작곡과 믹스',
    '- 먼저 사용자가 원하는 장르에 맞춰 곡의 중심이 될 2–4마디 모티프를 정하세요. 리듬이나 끝음 하나를 바꿔 다시 들려주고, 다른 악기가 답할 공간을 남기세요.',
    '- 구간마다 리듬, 코드 전위, 음역, 악기 출입 중 하나 이상을 바꾸세요. 절정 앞에서는 반주를 잠깐 덜어내고 마지막 화음 뒤에는 잔향이 사라질 시간을 두세요.',
    '- 킥과 베이스, 주선율은 중앙에 두고 반주와 대선율을 좌우로 벌리세요. 저음에는 좁은 화음을 피하고 건반과 현악이 같은 옥타브에서 같은 코드를 계속 쌓지 않게 하세요.',
    '- 주선율은 -7 dB, 반주는 -13 dB 부근에서 출발하세요. 악센트는 vel 0.8–0.95, 약박은 0.5–0.7부터 조절하고 현과 관악기의 긴 음에는 볼륨 곡선을 주세요.',
    '', '## 프로젝트',
    '- 최상위에 version "acid310.v1", title(1–160자), bpm(40–220), key(C, F#, Eb 등), scale, swing(0.50–0.72, 기본 0.50), tracks, patterns, arrangement를 씁니다.',
    `- scale은 ${Object.keys(SCALES).join(', ')} 중 하나입니다. key 기본 C, scale 기본 minor입니다.`,
    `- 선택 효과 객체 reverb에 ${formatParams(REVERB_PARAMS)}를 쓸 수 있습니다.`,
    `- 선택 효과 객체 delay에 ${formatParams(DELAY_PARAMS)}를 쓸 수 있습니다. beats의 단위는 4분음표입니다.`,
    ...projectRules,
    '', '## 악기', ...studioList,
    '- engine "opendaw"에 instrument와 선택 params 객체를 씁니다.',
    ...instrumentList,
    '- supersaw의 attack, decay, release는 초, detune은 센트입니다. acid303은 한 스텝에 음 하나만 씁니다.',
    '- engine "sf2"의 preset은 아래 키를 그대로 쓰세요.',
    ...sfCatalog,
    '- preset "custom"에는 bank(0–127, 드럼은 128도 가능), program(0–127), isDrum(true/false)을 트랙에 추가해 SF2의 다른 패치를 선택할 수 있습니다.',
    '', '## 패턴과 편곡', ...patternRules,
    '- 마디 수 합, 트랙 ID와 패턴 참조, step 범위, 가창 음절 수를 확인하세요. 설명과 주석을 생략하고 유효한 JSON 객체 하나만 ```json 코드 블록으로 반환하세요.',
    ...(includeExample ? ['', '## 8마디 예제', '아래 예제는 형식 참고용입니다. 실제 곡의 길이와 음악은 사용자 요청에 맞추세요.',
      '```json', JSON.stringify(exampleFor(description)), '```'] : []),
  ].join('\n');
}

export function buildRevisionPrompt(currentSong, revisionRequest, { includeCatalog = true } = {}) {
  if (!currentSong || typeof currentSong !== 'object' || Array.isArray(currentSong)) {
    throw new TypeError('수정할 현재 곡 JSON 객체가 필요합니다.');
  }
  const request = String(revisionRequest || '').trim();
  if (!request) throw new RangeError('수정 요청 내용을 입력하세요.');
  return [
    '아래 곡을 수정해 ACID310에서 재생할 수 있는 완전한 acid310.v1 JSON으로 반환하세요.',
    '', '## 수정 요청', request, '',
    '## 수정 원칙',
    '- 요청한 부분을 고치고 기존 조성, 핵심 모티프, 마디 수와 트랙 ID는 요청에 맞는 한 유지하세요.',
    '- 가사 변경 지시가 없으면 기존 가사를 유지하세요. 오디오 clipId를 보존하세요. 외부 녹음을 사용할 경우 템포를 바꾸면 startBeat의 실제 시간이 바뀌므로 녹음 위치와 길이도 확인하세요.',
    '- 동일한 패턴을 여러 구간에서 참조하는 경우 특정 구간만 고치려면 패턴을 새 이름으로 복제해 그 구간에 연결하세요.',
    '- 설명과 주석을 생략하고 곡 전체를 JSON 객체 하나로 ```json 코드 블록에 반환하세요.',
    ...(includeCatalog ? [
      '', '## 스키마 요약',
      `- version "acid310.v1", bpm 40–220, scale ${Object.keys(SCALES).join(', ')}, swing 0.50–0.72.`,
      ...projectRules, ...patternRules, ...studioList,
      '- engine "opendaw"의 instrument와 params', ...instrumentList,
      `- engine "sf2"의 preset은 ${Object.keys(SF2_PRESETS).join(', ')} 중 선택하세요. custom은 bank, program, isDrum이 필요합니다.`,
    ] : []),
    '', '## 현재 곡 JSON', '```json', JSON.stringify(currentSong), '```',
  ].join('\n');
}
