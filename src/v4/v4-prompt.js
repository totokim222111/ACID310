import {phrasePrompt,phraseRule as namedPhraseRule} from './phrase-guide.js';
import { focusRules, guideScore, harmonyRule, breathRule, singingRule, arraySingingRule, articulationRule } from './score-guide.js';
import { vocalLanguage, soundRule, foreignExample } from './diction.js';
import { lyricRequest } from './lyrics.js';
import { identifyGenre } from './genres.js';
import { compactScore, mixPrompt, sectionPrompt } from './score-edit.js';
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

// The UI may append lyrics verbatim. Never use words inside the lyrics
// to infer genre or to overrule a separate "instrumental" selection.
const brief=description=>description.split('곡 유형은 다음 지시를 우선해 줘.')[0];
function wantsVocal(description) {
  const choice=description.split('곡 유형은 다음 지시를 우선해 줘.');
  const decision=choice.length>1?choice.at(-1).trim().split('\n')[0]:description;
  if(/보컬\s*없|가사\s*없|연주곡|instrumental|no vocals?/iu.test(decision))return false;
  return /보컬|가사|노래|가창|목소리|보카로|가수|\bsing(?:er|ing)?\b|vocals?\b|lyrics?\b/iu.test(decision) ||
    identifyGenre(brief(description))?.id==='vocal-synth';
}
function exampleFor(description) {
  const vocal=wantsVocal(description);
  // Keep the acid example for explicit electronic briefs. For a general
  // request demonstrate a smaller, acoustic arrangement and a clear handoff.
  const song=structuredClone(golden);
  if (!/트랜스|테크노|브레이크비트|하우스|303|909|acid(?![\s-]?3(?:09|10))|trance|techno|edm|breakbeat|house/iu.test(brief(description))) {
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
  breathRule,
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
const tupleRule = '음표 배열의 각 원소는 [step,음,len,vel] 또는 [step,음,len,vel,"가사"]입니다. step=패턴 안의 0부터 센 16분음표 위치, 1마디=16스텝, len>0, step+len≤패턴 마디×16, vel=0.01~1. 음은 MIDI 0~127, "F#4" 또는 [60,64,67] 같은 화음입니다.';
const patternRules = [
  tupleRule,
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

function direction(description) {
  const g=identifyGenre(brief(description));
  return g ? 'genre="' + g.id + '" 권장. ' + g.tip : 'genre에 장르 이름을 쓰고 도입의 동기를 끝에서 변주하세요.';
}
const driveRule='트랙 최상위 driveMode는 "classic"|"tape"|"overdrive"|"distortion"|"fuzz", drive와 punch는 0~1. 예를 들어 “기타 fuzz 0.72”는 기타 트랙에 "driveMode":"fuzz","drive":0.72. punch는 어택 강조. 장르 지침은 사용자 설명과 충돌하지 않을 때만 사용하세요.';
const mixRule='drumkit의 params.tightness는 0~1로 큰 값일수록 킥과 스네어가 짧아집니다. 긴 공간이 필요하면 최상위에 "reverb":{"space":"hall","decay":0.72,"damping":0.38,"gain":-5}를 쓰고 트랙별 reverbSend를 여세요. 킥·서브에는 적게, 넓은 패드와 응답 선율에는 0.25~0.5. 짧은 기타 커팅은 len을 줄이고 닫힌 햇으로 열린 햇을 끊으세요. 강박과 고스트의 vel 차이를 0.3 이상 두세요.';
const stripRule='트랙 최상위에 필요한 처리만 고르세요. 저역 정리 highpassHz 0~550, eqLow/eqMid/eqHigh ±12 dB, midHz 250~8800, compression·deEss 0~1, 스테레오 폭 width 0~1.65(기본1). 시작 예: 보컬 highpassHz 110, compression 0.3, deEss 0.4. 킥과 베이스는 중앙 저역을 보존.';
const phraseRule='리듬을 그대로 복사해 전곡을 채우지 마세요. 16마디 이상이면 최소 4개의 서로 다른 패턴, 32마디 이상이면 6개 이상. 첫 2마디에 기억할 리듬 하나를 심고 A와 A′는 끝 두 박을 다르게. 도입/브레이크/절정의 동시 악기 수와 음역을 달리하세요. 킥과 베이스를 중앙에 두되 장르에 따라 타이밍을 분리하고, 동시 발음은 트랙의 volume으로 정리하세요. 4~8마디마다 필, 픽업, 액센트 중 하나를 바꾸세요.';
const loopRule='반복하는 반주는 음표 배열 대신 {"loop":1,"events":[[0,36,1,0.96],[4,38,1,0.84],[10,36,1,0.79],[12,38,1,0.9]],"last":[[0,36,1,0.93],[4,38,1,0.8],[8,38,1,0.6],[10,38,1,0.74]]} 가능. loop는 반복 단위 마디 수(패턴 길이의 약수)입니다. events는 단위 안의 음표 배열입니다. 선택 속성 last가 있으면 마지막 한 번만 이를 대신 연주합니다. loop:1이면 events와 last 모두 step 0~15, step+len≤16. 다른 트랙에도 쓸 수 있습니다.';
function foreignGuide(language){
  const score=guideScore('',true);
  score.patterns.a.tracks.v=foreignExample(language);
  return score;
}
function compactPrompt(description, length, includeExample, language) {
  // Choose a single relevant guide, including an explicit instrumental override.
  const vocal=wantsVocal(description);
  const genre=identifyGenre(brief(description))?.id;
  const foreign=vocal&&language!=='ko';
  const ordered=vocal&&genre==='vocal-synth'&&!foreign;
  let example=guideScore(genre,vocal);
  if(foreign){
    example.patterns.a.tracks.v=foreignExample(language);
    example.title='발음 예제';
  }
  if(ordered){
    const {patterns,arrangement,...head}=example;
    example={...head,sections:arrangement.map(s=>{
      const p=patterns[s.pattern];
      return [s.name,p.bars,p.harmony??null,p.tracks];
    })};
  }
  return [
    'ACID310에서 바로 고칠 수 있는 독창적인 악보 한 곡을 쓰세요. ' + length,
    '사용자 요청', description,
    '설계 과정은 출력하지 마세요. 2~4마디 훅을 먼저 만들고 재등장할 때 끝음·리듬·악기 중 두 가지를 바꾸세요. 저음은 한 파트, 주선율은 한 번에 하나. 절정 직전에 비우고 끝에서는 잔향 한 박 이상을 남기세요.',
    direction(description), ...(focusRules[genre]?[focusRules[genre]]:[]), driveRule, mixRule, phraseRule,
    ...(vocal||['disco','jazzhop','orchestral'].includes(genre)?[stripRule]:[]),
    ...(['disco','jazzhop','vocal-synth','orchestral'].includes(genre)?[articulationRule]:[]),
    '32마디 이상은 반주를 1~2마디 loop로 아끼고 주제·코드·베이스는 실제 4마디를 쓰세요. 도입·브레이크를 제외한 마디마다 리듬·저음·화성·주선율 또는 응답이 함께 들리게 하세요. 훅은 노래로 기억할 수 있게 쉼표와 긴 음을 쓰고, 반대쪽 악기의 응답은 빈 박에 두세요. 반복 4마디째는 필 또는 멈춤. 32마디 예시는 4 도입 + 8 전개 + 4 리프트 + 4 절정 + 4 브레이크 + 6 변주 + 2 결말. 사용자 지시와 장르별 레벨을 아래 일반값보다 우선하세요.',
    'version="acid310.v1", title, bpm 40~220 고정, key(예 D), scale(' + Object.keys(SCALES).join(', ') + '), swing 0.50~0.72, master:{targetLufs:-15}, tracks, '+(ordered?'sections':'patterns, arrangement')+'. 4/4, 1~256마디, 최대 720초.',
    '트랙 1~32개, 밴드와 댄스 곡은 서로 다른 역할 7~10개 권장. 악기 이름을 label에 적으세요. id와 패턴명은 영숫자로 시작하고 영숫자·_·-만 사용. label은 한글 가능. volume은 dB(-48~6, 주선율 -7 반주 -13부터), pan -1~1, reverbSend/delaySend/sidechain 0~1. 건반·기타에는 humanize: {timingMs:7,velocity:0.04,seed:3} 가능.',
    'engine="sf2"의 preset 우선 목록 ' + [...new Set([...recordedPresets,'acoustic_bass','vibraphone','trombone','tenor_sax','slow_strings','rhodes','clavinet','muted_guitar','clean_guitar','dist_guitar','finger_bass','slap_bass','brass_section','trumpet','flute','warm_pad_sf2','concert_choir','sf2_drums_standard','sf2_drums_power','sf2_drums_jazz'])].filter(id=>SF2_PRESETS[id]).join(', '),
    'engine="studio"의 preset ' + Object.keys(STUDIO_INSTRUMENTS).join(', ') + '. engine="opendaw"는 instrument를 drumkit(params.kitStyle=808|909|bigbeat|techno|trance|lofi 문자열), acid303(한 번에 한 음), supersaw(params.role=pad|lead|stab|bass|pluck), fm, phase, guitar, korpus 중 선택.',
    ...(vocal ? [projectRules.find(s=>s.includes('instrument "voice"')),...(foreign?[soundRule(language)]:['가사는 맞춤법대로 한글 한 음절씩 적으세요(바람이→바/람/이, 연음은 엔진이 처리). 단선율로 쓰고 붙은 음의 "+"로 이어 부르세요. 화음은 별도 트랙, 한 음절 0.16초 이상 권장.',singingRule]),breathRule,'기본 breathMode는 auto입니다. manual은 표시한 곳만, off는 들숨을 끄는 실험용입니다. 특별한 지시가 없으면 이 설정을 생략하세요.'] : ['연주곡은 가사·보컬 트랙을 생략하세요.']),
    ordered?'곡은 sections에 연주 순서대로 씁니다. 한 줄이 한 구간 [구간명,마디 수,harmony 배열 또는 null,{트랙ID:음표 배열 또는 loop 또는 lines}]. 처음에 곡의 tracks를 한 번만 쓰세요. 한 행이 하나의 패턴이므로 매 행 step 0으로 새로 시작합니다. 이름은 한글 가능, 각 구간은 1~128마디.': 'patterns는 {이름:{bars:1~128,tracks:{트랙ID:음표 배열}}}.',
    tupleRule, ordered?harmonyRule.replace('패턴의 bars, tracks 옆에 harmony를','각 행의 세 번째 칸에 harmony를'):harmonyRule,
    '값을 모르면 params를 생략하세요. studio와 sf2는 preset만, opendaw는 instrument와 허용된 params만 씁니다. acid303은 waveform="saw"|"square", cutoff/resonance/envMod/decay/accent 0~1. supersaw는 role, unison=1|3|5, detune=1~1200센트, cutoff/resonance/sustain 0~1, attack/decay/release 0.001~5초. 나머지 신스 params는 생략. 딜레이는 최상위 delay:{beats:0.75,feedback:0.3,gain:-8}.',
    '드럼은 다른 트랙처럼 음표 배열로 씁니다. GM 번호 36 킥, 38 스네어, 39 손뼉, 42 닫힌 햇, 46 열린 햇, 49 크래시, 51 라이드. 드럼 문자열은 쓰지 마세요. 반복에 loop를 활용하세요.',loopRule,
    ordered?'모든 행을 한 번씩 재생합니다. 32마디 곡은 4마디씩 8행을 권장합니다. 4마디라면 보컬 2줄, 시작 step 0과 32입니다. 64부터는 다음 행으로 옮기세요. 4마디 내내 치는 반주에는 loop 또는 step 0~63을 모두 활용하세요. 별도의 편곡 순서나 패턴 정의는 쓰지 마세요.':'arrangement는 [{name:"후렴",bars:8,pattern:"a",automation:[{track:"p",param:"volume",from:-14,to:-9}]}] 형태. automation의 param은 volume(-48~6 dB), cutoff/resonance/drive/reverbSend/delaySend(0~1). 램프 끝값은 다음 구간에도 유지. automation 생략 가능. 긴 구간은 패턴 전체를 반복하고 구간별 변화는 새 패턴으로 만드세요. loop가 없는 트랙은 두 번째 마디부터 step에 16씩 더하세요. 한 마디만 적으면 이후에는 침묵합니다. 스텝이 같아도 다른 악기는 다른 트랙에 쓰세요.',
    ...(includeExample ? ['아래 4마디는 표기법 참고용입니다. 예제의 조성·진행·주선율 리듬을 세트로 복사하지 마세요. 새 곡의 제목과 강세에서 출발하세요.', '```json', JSON.stringify(example), '```'] : []),
    ...(foreign?['요청한 언어로 부르는 음표마다 lyric과 phonemes 두 필드를 모두 적었는지 확인하세요.']:vocal?['보컬은 예제의 lines가 간단합니다. 한글 한 글자마다 MIDI/길이를 붙여 쓰고 조사보다 의미 있는 단어를 길게 부르세요. 한 행 6~10음, 마지막 모음은 이어 불러도 됩니다. lines는 보컬에만, 악기는 가사 칸 없이 쓰세요.']:['16마디 이상일 때 중심 구간은 반드시 길이 4~8마디인 패턴으로 스텝 0~63 이상에 걸쳐 멜로디를 써 주세요. 반주 리듬을 반복할 때도 1마디 패턴의 단순 복사를 피하고 4마디 패턴 속에 loop:1과 매 마디 다른 harmony를 쓰세요. 배열 길이가 1인 harmony는 한 코드로 고정됩니다.']),
    ...(genre==='disco'&&!vocal?['예제에는 반주와 짧은 연결부만 있습니다. 실제 곡에는 2마디를 넘어 이어지는 현악 주제와 듬성듬성 대답하는 금관을 직접 쓰세요. 벌스와 훅에서 주선율 악기, 화성 진행, 기타 커팅 중 최소 두 가지를 바꾸세요.']:[]),
    ...(genre==='vocal-synth'&&vocal?['후렴 화음을 요청하면 tracks에 별도 vocal 트랙과 마지막 후렴 패턴에 같은 길이·같은 가사·다른 음높이의 화음을 모두 넣으세요. 화음 음은 코드에 맞춰 3도나 6도로 고르고 처음부터 끝까지 주선율과 겹치지 마세요. 한국어 지시가 있으면 외국어 표기는 쓰지 마세요.']:[]),
    '루프 요청이 아니라면 맨 끝에는 전용 종지 패턴을 쓰세요. 마지막 마디의 12~15스텝은 모든 트랙에서 비우세요. 반주의 마지막 반복은 last로 바꾸세요. 새 곡의 genre에는 장르명이나 권장 키를 쓰고 cover는 생략하세요. 응답 마지막까지 쓸 수 있게 반복 반주에는 loop를 쓰세요. 명시된 BPM과 마디 수를 우선하세요. 시간 요청과 BPM이 모두 있으면 가장 가까운 정수 마디로 맞추세요.',
    ordered?'소수 앞 0을 쓰세요. loop:1의 step 15에서 길이는 최대 1. 연주할 마디 수 합과 step+len을 검산하세요. 새 행은 ["구간명",4, 로 시작하고 음표 객체와 행을 닫습니다. 마지막 행 뒤에 sections와 곡을 닫으세요. 빈 가사와 설명, 주석, 생략 없이 큰따옴표로 쓴 JSON 객체 하나만 출력하세요.':'소수 앞 0을 생략하지 마세요. loop:1의 step 15에서는 길이가 최대 1입니다. 패턴마다 줄을 바꾸고, arrangement 앞에서 마지막 tracks와 패턴, patterns만 닫고 곡 전체는 끝에서 닫으세요. 마디 수 합, step+len, ID 일치, 쉼표와 괄호를 검산하세요. 마크다운 설명·주석·생략 없이 큰따옴표를 쓴 JSON 객체 하나만 출력하세요.',
  ].join('\n');
}

export function buildLlmPrompt({ bars = 16, lengthMode = 'bars', targetSeconds = null, description = '', lyrics = '', includeExample = true, compact = false } = {}) {
  if (lengthMode !== 'bars' && lengthMode !== 'seconds') throw new RangeError('lengthMode는 bars 또는 seconds입니다.');
  if (lengthMode === 'bars' && (!Number.isInteger(bars) || bars < 1 || bars > 256)) throw new RangeError('bars는 1–256 정수입니다.');
  if (lengthMode === 'seconds' && (!Number.isFinite(targetSeconds) || targetSeconds < 240 / 220 || targetSeconds > 720)) {
    throw new RangeError('targetSeconds는 1마디·220 BPM부터 최장 720초까지입니다.');
  }
  if (typeof description !== 'string' || typeof includeExample !== 'boolean') throw new TypeError('description은 문자열, includeExample은 불리언입니다.');
  if(typeof lyrics!=='string')throw new TypeError('lyrics에 직접 쓴 가사를 줄바꿈으로 나누어 입력하세요.');
  const language=vocalLanguage(description,lyrics);
  if(lyrics.trim())description=description.trim()+'\n'+lyricRequest(lyrics,lengthMode==='bars'?bars:null,description);
  const length = lengthMode === 'seconds'
    ? `목표 연주 시간은 ${targetSeconds}초입니다. 길이(초) = 전체 마디 수 × 240 ÷ bpm입니다. 1–256마디 안에서 정수 마디 수와 40–220 BPM을 골라 목표 시간에 맞추세요. bpm 소수도 가능합니다.`
    : `요청 길이는 정확히 ${bars}마디입니다. arrangement의 bars 합을 ${bars}로 맞추세요. 12분 안에 끝나도록 최소 ${Math.max(40, Math.ceil(bars / 3))} BPM으로 쓰세요.`;
  if (compact) {
    const longEnough=lengthMode==='bars'?bars>=16:targetSeconds>=30;
    if(longEnough && !lyrics.trim() && language==='ko') {
      const details=lengthMode==='bars'?{bars}:{seconds:targetSeconds};
      const prompt=phrasePrompt(description,details,identifyGenre(brief(description)),wantsVocal(description),includeExample);
      if(prompt)return prompt;
    }
    return compactPrompt(description,length,includeExample,language);
  }
  return [
    'ACID310에서 재생할 한 곡을 작곡하세요.', length, '', '## 사용자의 설명', description, '',
    '## 작곡과 믹스', direction(description), driveRule, mixRule, phraseRule,
    '- 먼저 사용자가 원하는 장르에 맞춰 곡의 중심이 될 2–4마디 모티프를 정하세요. 리듬이나 끝음 하나를 바꿔 다시 들려주고, 다른 악기가 답할 공간을 남기세요.',
    '- 구간마다 리듬, 코드 전위, 음역, 악기 출입 중 하나 이상을 바꾸세요. 절정 앞에서는 반주를 잠깐 덜어내고 마지막 화음 뒤에는 잔향이 사라질 시간을 두세요.',
    '- 킥과 베이스, 주선율은 중앙에 두고 반주와 대선율을 좌우로 벌리세요. 저음에는 좁은 화음을 피하고 건반과 현악이 같은 옥타브에서 같은 코드를 계속 쌓지 않게 하세요.',
    '- 주선율은 -7 dB, 반주는 -13 dB 부근에서 출발하세요. 악센트는 vel 0.8–0.95, 약박은 0.5–0.7부터 조절하고 현과 관악기의 긴 음에는 볼륨 곡선을 주세요.',
    '', '## 프로젝트',
    '- 최상위에 version "acid310.v1", title(1–160자), bpm(40–220), key(C, F#, Eb 등), scale, swing(0.50–0.72, 기본 0.50), tracks, patterns, arrangement를 씁니다.',
    `- scale은 ${Object.keys(SCALES).join(', ')} 중 하나입니다. key 기본 C, scale 기본 minor입니다.`,
    `- 선택 효과 객체 reverb에 ${formatParams(REVERB_PARAMS)}를 쓸 수 있습니다.`,
    `- 선택 효과 객체 delay에 ${formatParams(DELAY_PARAMS)}를 쓸 수 있습니다. beats의 단위는 4분음표입니다.`,
    ...projectRules, stripRule, ...(language==='ko'?[singingRule,arraySingingRule]:[soundRule(language)]), articulationRule,
    '', '## 악기', ...studioList,
    '- engine "opendaw"에 instrument와 선택 params 객체를 씁니다.',
    ...instrumentList,
    '- supersaw의 attack, decay, release는 초, detune은 센트입니다. acid303은 한 스텝에 음 하나만 씁니다.',
    '- engine "sf2"의 preset은 아래 키를 그대로 쓰세요.',
    ...sfCatalog,
    '- preset "custom"에는 bank(0–127, 드럼은 128도 가능), program(0–127), isDrum(true/false)을 트랙에 추가해 SF2의 다른 패치를 선택할 수 있습니다.',
    '', '## 패턴과 편곡', tupleRule,loopRule,harmonyRule,namedPhraseRule,...patternRules,
    '- 구간을 공유하지 않는 짧은 곡은 patterns와 arrangement 두 필드를 빼고 sections 배열 하나를 사용해도 됩니다. 각 행은 [구간 이름, 마디 수, harmony 또는 null, 트랙별 음표 객체, automation 배열(선택)]이며 매 행을 한 번씩 순서대로 재생합니다.',
    '- 마디 수 합, 트랙 ID와 패턴 참조, step 범위, 가창 음절 수를 확인하세요. 설명과 주석을 생략하고 유효한 JSON 객체 하나만 ```json 코드 블록으로 반환하세요.',
    ...(includeExample ? ['', language!=='ko'&&wantsVocal(description)?'## 4마디 예제':'## 8마디 예제', '아래 예제는 형식 참고용입니다. 실제 곡의 길이와 음악은 사용자 요청에 맞추세요.',
      '```json', JSON.stringify(language!=='ko'&&wantsVocal(description)?foreignGuide(language):exampleFor(description)), '```'] : []),
  ].join('\n');
}

export function buildRevisionPrompt(currentSong, revisionRequest, { includeCatalog = true, compact = false, mixOnly = false, section = null } = {}) {
  if (!currentSong || typeof currentSong !== 'object' || Array.isArray(currentSong)) {
    throw new TypeError('수정할 현재 곡 JSON 객체가 필요합니다.');
  }
  const request = String(revisionRequest || '').trim();
  if (!request) throw new RangeError('수정 요청 내용을 입력하세요.');
  if(mixOnly && section!=null) throw new RangeError('믹스 전용 요청과 구간 요청은 분리하세요.');
  if(mixOnly)return mixPrompt(currentSong,request);
  if (section != null) return sectionPrompt(currentSong,request,section);
  return [
    '아래 곡을 수정해 ACID310에서 재생할 수 있는 완전한 acid310.v1 JSON으로 반환하세요.',
    '', '## 수정 요청', request, '',
    '## 수정 원칙', direction(request + ' ' + (currentSong.genre ?? '')), driveRule,
    '- 요청한 부분을 고치고 기존 조성, 핵심 리듬, 핵심 모티프, 마디 수와 트랙 ID는 요청에 맞는 한 유지하세요.',
    '- 가사 변경 지시가 없으면 기존 가사를 유지하세요. 오디오 clipId를 보존하세요. 외부 녹음을 사용할 경우 템포를 바꾸면 startBeat의 실제 시간이 바뀌므로 녹음 위치와 길이도 확인하세요.',
    '- 동일한 패턴을 여러 구간에서 참조하는 경우 특정 구간만 고치려면 패턴을 새 이름으로 복제해 그 구간에 연결하세요.',
    '- 설명과 주석을 생략하고 곡 전체를 JSON 객체 하나로 ```json 코드 블록에 반환하세요.',
    ...(compact ? [tupleRule, loopRule, harmonyRule, namedPhraseRule, '여러 패턴에서 같은 $구절을 쓰더라도 일부만 바꿀 때는 해당 패턴에 새 음표를 직접 쓰세요. 다른 사용처를 함께 바꾸지 마세요.', ...(currentSong.tracks.some(t=>t.engine==='vocal')?[breathRule,singingRule]:[]), '배열과 기존 이벤트 객체를 함께 쓸 수 있습니다. 변경하지 않는 음표와 믹서 설정을 그대로 유지하세요.', ...studioList.slice(0,1), Object.keys(STUDIO_INSTRUMENTS).join(', ')] : includeCatalog ? [
      '', '## 스키마 요약',
      `- version "acid310.v1", bpm 40–220, scale ${Object.keys(SCALES).join(', ')}, swing 0.50–0.72.`,
      ...projectRules, ...patternRules, ...studioList,
      '- engine "opendaw"의 instrument와 params', ...instrumentList,
      `- engine "sf2"의 preset은 ${Object.keys(SF2_PRESETS).join(', ')} 중 선택하세요. custom은 bank, program, isDrum이 필요합니다.`,
    ] : []),
    '', '## 현재 곡 JSON', '```json', JSON.stringify(compact ? compactScore(currentSong) : currentSong), '```',
  ].join('\n');
}
