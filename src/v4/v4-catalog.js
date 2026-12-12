const unit = (defaultValue) => ({ min: 0, max: 1, default: defaultValue });
const number = (min, max, defaultValue) => ({ min, max, default: defaultValue });
const oneOf = (values) => ({ values, default: values[0] });

export const DRUMS = {
  bd: { note: 36, device: 'OpenDrumKick', params: { tune: 54, pitch: 26, sweep: .04, decay: .42, punch: .7, click: .48, drive: 9, volume: 1 } },
  sd: { note: 38, device: 'OpenDrumSnare', params: { tune: 206, decay: .21, wireDecay: .24, drive: 6, volume: -2 } },
  cp: { note: 39, device: 'OpenDrumClap', params: { hands: 4, gap: .011, decay: .14, snap: .78, room: -14, roomDecay: .35, volume: -2 } },
  ch: { note: 42, device: 'OpenDrumHat', choke: true, params: { tune: 1.05, color: 7200, decay: .055, ring: .32, volume: -6 } },
  oh: { note: 46, device: 'OpenDrumHat', choke: true, params: { tune: 1.05, color: 7600, decay: .31, ring: .45, volume: -4 } },
  cr: { note: 49, device: 'OpenDrumCymbal', params: { tune: 1, tone: .65, decay: 1.8, volume: -8 } },
  rd: { note: 51, device: 'OpenDrumCymbal', params: { tune: 1.4, tone: .72, decay: .78, volume: -9 } },
  tm: { note: 45, device: 'OpenDrumTom', params: { tune: 132, decay: .27, volume: -5 } },
  rm: { note: 37, device: 'OpenDrumRim', params: { decay: .09, volume: -6 } },
  sh: { note: 70, device: 'OpenDrumShaker', params: { decay: .1, volume: -9 } },
  bl: { note: 56, device: 'OpenDrumBell', params: { decay: .18, volume: -8 } },
  pc: { note: 75, device: 'OpenDrumPerc', params: { decay: .12, volume: -7 } },
};

export const DRUM_KITS = {
  '909': {},
  '808': { bd: { tune: 49, pitch: 15, decay: .68, click: .24, drive: 3 }, sd: { wireDecay: .16 }, ch: { color: 5800, ring: .48 } },
  bigbeat: { bd: { tune: 52, decay: .48, drive: 14, rumble: .25 }, sd: { tune: 195, decay: .24, wireDecay: .28, drive: 10, volume: 0 }, cr: { decay: 2.2 } },
  techno: { bd: { tune: 52, decay: .5, drive: 12, rumble: .25, duck: .75 }, oh: { decay: .38 }, rd: { volume: -7 } },
  trance: { bd: { tune: 57, decay: .35, click: .56, drive: 7 }, oh: { color: 8200, decay: .24 }, sh: { volume: -8 } },
  lofi: { bd: { tune: 58, pitch: 17, decay: .23, punch: .43, click: .2, drive: 3, volume: -2 }, sd: { tune: 165, decay: .15, drive: 3, volume: -8 }, ch: { color: 4700, volume: -13 }, sh: { volume: -14 } },
};

export const OPENDAW_INSTRUMENTS = {
  drumkit: { device: 'Playfield', role: '전자 드럼', params: { kitStyle: oneOf(Object.keys(DRUM_KITS)), tightness:unit(0) } },
  acid303: { device: 'Cubed', role: '모노 애시드 베이스/리드', params: {
    waveform: oneOf(['saw', 'square']), cutoff: unit(.35), resonance: unit(.7),
    envMod: unit(.78), decay: unit(.45), accent: unit(.86), drive: unit(0),
  } },
  supersaw: { device: 'Vaporisateur', role: '스테레오 유니즌', params: {
    role: oneOf(['pad', 'lead', 'stab', 'bass', 'pluck']), unison: { values: [1, 3, 5], default: 5 },
    detune: number(1, 1200, 26), cutoff: unit(.55), resonance: unit(.15),
    attack: number(.001, 5, .07), decay: number(.001, 5, .28), sustain: unit(.48),
    release: number(.001, 5, .42), glide: unit(0),
  } },
  fm: { device: 'Tubular', role: '6오퍼레이터 FM', params: {
    preset: oneOf(['epiano', 'bell', 'bass', 'metallic', 'organ']), brightness: unit(.6), decay: unit(.5),
  } },
  phase: { device: 'Neon', role: 'CZ 위상 왜곡', params: {
    preset: oneOf(['synthBass', 'glassLead', 'brassPad', 'pluck']), brightness: unit(.55),
  } },
  guitar: { device: 'Guitar', role: '물리 모델 기타', params: { damping: unit(.34), brightness: unit(.55) } },
  korpus: { device: 'Korpus', role: '물리 모델 공명 악기', params: { preset: oneOf(['marimba', 'kalimba', 'steel', 'pluck']) } },
};

// GM programs use zero-based numbers. GS variations retain their actual bank
// select MSB. Drum presets use the synth's setDrums flag (SF2 bank 128).
const sf2Groups = [
  ['건반', [33, 96], '멜로디와 반주에 서로 다른 음역 사용', [
    ['grand_piano', 0, '그랜드 피아노'], ['bright_piano', 1, '브라이트 피아노'],
    ['electric_grand', 2, '일렉트릭 그랜드'], ['honky_tonk', 3, '홍키통크 피아노'],
    ['rhodes', 4, '로즈'], ['dx_epiano', 5, 'DX 일렉 피아노'],
    ['harpsichord', 6, '하프시코드'], ['clavinet', 7, '클라비넷'],
    ['chorus_rhodes', 4, '코러스 로즈', 8], ['chorus_fm_ep', 5, '코러스 FM 피아노', 8],
    ['piano_strings', 0, '피아노와 스트링', 11], ['layered_ep', 4, '틴과 FM 피아노', 11],
    ['bell_piano', 0, '벨 피아노', 12], ['bell_ep', 4, '벨 일렉 피아노', 12],
  ]],
  ['선율 타악기', [48, 88], '고역 벨의 잔향을 고려해 음 사이에 공간 두기', [
    ['celesta', 8, '첼레스타'], ['glockenspiel', 9, '글로켄슈필'], ['music_box', 10, '오르골'],
    ['vibraphone', 11, '비브라폰'], ['marimba', 12, '마림바'], ['xylophone', 13, '실로폰'],
    ['tubular_bells', 14, '튜블러 벨'], ['dulcimer', 15, '덜시머'],
    ['church_bells', 14, '교회 종', 8], ['carillon', 14, '카리용', 9],
    ['dry_vibes', 11, '비브라폰 무진동', 11], ['synth_mallet', 98, '신스 말렛', 1],
  ]],
  ['오르간과 리드', [41, 84], '롱톤을 짧은 코드와 교차 배치', [
    ['hammond_organ', 16, '해먼드 오르간'], ['percussive_organ', 17, '퍼커시브 오르간'],
    ['rock_organ', 18, '록 오르간'], ['church_organ', 19, '파이프 오르간'], ['reed_organ', 20, '리드 오르간'],
    ['accordion', 21, '아코디언'], ['harmonica', 22, '하모니카'], ['bandoneon', 23, '반도네온'],
    ['detuned_organ', 16, '디튠 오르간', 8], ['italian_accordion', 21, '이탈리안 아코디언', 8],
  ]],
  ['기타', [40, 88], '보이싱을 벌리고 짧은 스트럼을 사용', [
    ['nylon_guitar', 24, '나일론 기타'], ['steel_guitar', 25, '스틸 기타'], ['jazz_guitar', 26, '재즈 기타'],
    ['clean_guitar', 27, '클린 일렉 기타'], ['muted_guitar', 28, '뮤트 기타'],
    ['overdrive_guitar', 29, '오버드라이브 기타'], ['dist_guitar', 30, '디스토션 기타'],
    ['guitar_harmonics', 31, '기타 하모닉스'], ['ukulele', 24, '우쿨렐레', 8],
    ['twelve_string', 25, '12현 기타', 8], ['hawaiian_guitar', 26, '하와이안 기타', 8],
    ['chorus_guitar', 27, '코러스 기타', 8], ['funk_guitar', 28, '펑크 기타', 8],
    ['feedback_guitar', 30, '피드백 기타', 8], ['mandolin', 25, '만돌린', 16],
  ]],
  ['베이스', [28, 60], '킥과 음역 및 리듬을 분담하고 저역 중심은 한 트랙에 두기', [
    ['acoustic_bass', 32, '어쿠스틱 베이스'], ['finger_bass', 33, '핑거 베이스'], ['pick_bass', 34, '피크 베이스'],
    ['fretless_bass', 35, '프렛리스 베이스'], ['slap_bass', 36, '슬랩 베이스'], ['slap_bass_2', 37, '슬랩 베이스 2'],
    ['synth_bass_1', 38, '신스 베이스 1'], ['synth_bass_2', 39, '신스 베이스 2'],
    ['bass_101', 38, '101 베이스', 1], ['acid_bass_sf2', 38, '애시드 베이스', 8],
    ['fm_bass', 39, 'FM 베이스', 8], ['techno_bass_sf2', 38, '테크노 베이스', 11],
    ['pulse_bass', 39, '펄스 베이스', 11], ['mean_saw_bass', 38, '쏘 베이스', 12],
  ]],
  ['현악', [43, 88], '각 성부를 따로 연주하고 활을 바꾸는 지점에 여백 두기', [
    ['violin', 40, '바이올린', 0, [55, 96]], ['viola', 41, '비올라', 0, [48, 81]],
    ['cello', 42, '첼로', 0, [36, 76]], ['double_bass', 43, '콘트라베이스', 0, [28, 60]],
    ['tremolo_strings', 44, '트레몰로 스트링'], ['pizzicato', 45, '피치카토'], ['harp', 46, '하프'],
    ['timpani', 47, '팀파니', 0, [36, 57]],
  ]],
  ['앙상블과 보컬', [43, 88], '느린 어택에는 긴 음가를 사용하고 저역은 비워 두기', [
    ['strings', 48, '스트링'], ['slow_strings', 49, '슬로 스트링'], ['synth_strings', 50, '신스 스트링'],
    ['synth_strings_2', 51, '신스 스트링 2'], ['concert_choir', 52, '콘서트 합창'], ['voice_oohs', 53, '우 보컬'],
    ['synth_voice', 54, '신스 보이스'], ['orch_hit', 55, '오케스트라 히트'],
    ['orchestra_pad', 48, '오케스트라 패드', 8], ['velo_strings', 49, '벨로시티 스트링', 11],
    ['full_orchestra', 48, '풀 오케스트라', 12], ['woodwind_choir', 48, '목관 합주', 13],
  ]],
  ['금관', [48, 82], '짧은 악센트와 긴 화성을 나누어 연주', [
    ['trumpet', 56, '트럼펫'], ['trombone', 57, '트롬본', 0, [40, 72]], ['tuba', 58, '튜바', 0, [28, 58]],
    ['muted_trumpet', 59, '뮤트 트럼펫'], ['french_horn', 60, '프렌치 호른'], ['brass_section', 61, '브라스 섹션'],
    ['synth_brass', 62, '신스 브라스'], ['synth_brass_2', 63, '신스 브라스 2'],
    ['solo_horn', 60, '솔로 호른', 1], ['brass_section_2', 61, '브라스 섹션 2', 8],
  ]],
  ['목관', [48, 86], '프레이즈 사이에 숨 쉴 여백 두기', [
    ['soprano_sax', 64, '소프라노 색소폰'], ['alto_sax', 65, '알토 색소폰'], ['tenor_sax', 66, '테너 색소폰'],
    ['baritone_sax', 67, '바리톤 색소폰', 0, [36, 68]], ['oboe', 68, '오보에'], ['english_horn', 69, '잉글리시 호른'],
    ['bassoon', 70, '바순', 0, [34, 69]], ['clarinet', 71, '클라리넷'],
    ['piccolo', 72, '피콜로', 0, [74, 100]], ['flute', 73, '플루트', 0, [60, 94]], ['recorder', 74, '리코더'],
    ['pan_flute', 75, '팬 플루트'], ['bottle_blow', 76, '병 입구 소리'], ['shakuhachi', 77, '샤쿠하치'],
    ['whistle', 78, '휘파람'], ['ocarina', 79, '오카리나'], ['tin_whistle', 75, '틴 휘슬', 24],
  ]],
  ['신스 리드', [45, 84], '훅을 강조하고 높은 음이 겹칠 때 벨로시티 낮추기', [
    ['square_lead', 80, '스퀘어 리드'], ['saw_lead_sf2', 81, '쏘 리드'], ['calliope', 82, '칼리오페'],
    ['chiffer', 83, '치퍼 리드'], ['charang', 84, '차랑'], ['solo_vox', 85, '솔로 복스'],
    ['fifths_lead', 86, '5도 쏘 리드'], ['bass_lead', 87, '베이스 리드'],
    ['sine_wave', 80, '사인파', 8], ['doctor_solo', 81, '닥터 솔로', 8], ['saw_stab', 81, '쏘 스탭', 11],
  ]],
  ['패드', [43, 84], '중역을 비우고 넓은 전위로 연결', [
    ['fantasia', 88, '판타지아'], ['warm_pad_sf2', 89, '웜 패드'], ['polysynth', 90, '폴리신스'],
    ['space_voice', 91, '스페이스 보이스'], ['bowed_glass', 92, '보우드 글라스'], ['metal_pad', 93, '메탈 패드'],
    ['halo_pad', 94, '헤일로 패드'], ['sweep_pad', 95, '스윕 패드'],
    ['harpsi_pad', 88, '하프시코드 패드', 11], ['solar_wind', 89, '태양풍', 11],
    ['mystery_pad', 96, '미스터리 패드', 11], ['night_vision', 88, '나이트 비전', 13],
  ]],
  ['신스 효과', [48, 84], '전환부에 짧게 사용하거나 길게 페이드', [
    ['ice_rain', 96, '아이스 레인'], ['soundtrack', 97, '사운드트랙'], ['crystal_pluck', 98, '크리스탈 플럭'],
    ['atmosphere_pad', 99, '앰비언트 패드'], ['brightness', 100, '브라이트니스'], ['goblin', 101, '고블린'],
    ['echo_drops', 102, '에코 드롭'], ['star_theme', 103, '스타 테마'], ['synth_chime', 98, '신스 차임', 11],
    ['bright_stack', 100, '브라이트 쏘 스택', 11],
  ]],
  ['세계 악기', [48, 84], '프레이즈 끝에 짧은 꾸밈음을 사용', [
    ['sitar', 104, '시타르'], ['banjo', 105, '밴조'], ['shamisen', 106, '샤미센'], ['koto', 107, '고토'],
    ['kalimba', 108, '칼림바'], ['bagpipes', 109, '백파이프'], ['fiddle', 110, '피들'], ['shanai', 111, '샤나이'],
    ['taisho_koto', 107, '다이쇼 고토', 8],
  ]],
  ['타악 효과', [36, 80], '한 번씩 짧게 찍어 리듬에 강약 추가', [
    ['tinkle_bell', 112, '팅클 벨'], ['agogo', 113, '아고고'], ['steel_drums', 114, '스틸 드럼'],
    ['wood_block', 115, '우드 블록'], ['taiko', 116, '다이코'], ['melodic_tom', 117, '멜로딕 톰'],
    ['synth_drum', 118, '신스 드럼'], ['reverse_cymbal', 119, '리버스 심벌'],
    ['castanets', 115, '캐스터네츠', 8], ['concert_bass_drum', 116, '콘서트 베이스 드럼', 8, [36, 60]],
    ['tom_808', 118, '808 톰', 8], ['cymbal_crash', 119, '크래시 심벌', 11], ['tambourine', 119, '탬버린', 12],
  ]],
  ['환경음과 효과', [48, 72], '간주나 장면 전환에 드물게 배치', [
    ['fret_noise', 120, '프렛 노이즈'], ['breath_noise', 121, '숨소리'], ['seashore', 122, '파도'],
    ['birds', 123, '새소리'], ['telephone', 124, '전화벨'], ['helicopter', 125, '헬리콥터'],
    ['applause', 126, '박수'], ['gunshot_fx', 127, '총성 효과음'], ['rain', 122, '비', 1],
    ['thunder', 122, '천둥', 2], ['wind', 122, '바람', 3], ['stream', 122, '시냇물', 4],
    ['scratch', 124, '스크래치', 4], ['heartbeat', 126, '심장 박동', 4], ['wind_chime', 124, '풍경 소리', 5],
  ]],
  ['드럼', [35, 81], '드럼 레인 또는 GM 타악기 MIDI 번호 사용', [
    ['sf2_drums_standard', 0, '표준 킷'], ['sf2_drums_standard_2', 1, '표준 킷 2'], ['sf2_drums_standard_3', 2, '표준 킷 3'],
    ['sf2_drums_room', 8, '룸 킷'], ['sf2_drums_power', 16, '파워 킷'], ['sf2_drums_electronic', 24, '일렉트로닉 킷'],
    ['sf2_drums_808_909', 25, '808/909 킷'], ['sf2_drums_dance', 26, '댄스 킷'],
    ['sf2_drums_jazz', 32, '재즈 킷'], ['sf2_drums_brush', 40, '브러시 킷'], ['sf2_drums_orchestra', 48, '오케스트라 킷'],
  ]],
];

export const SF2_PRESETS = Object.fromEntries(sf2Groups.flatMap(([category, range, tips, entries]) =>
  entries.map(([key, program, koName, bank = 0, instrumentRange = range]) =>
    [key, { bank, program, ...(category === '드럼' && { drum: true }), category, koName, range: instrumentRange, tips }])));

export const STRIP_PARAMS=Object.fromEntries(Object.entries({
  highpassHz:number(0,550,0),eqLow:number(-12,12,0),eqMid:number(-12,12,0),midHz:number(250,8800,1750),
  eqHigh:number(-12,12,0),compression:unit(0),deEss:unit(0),width:number(0,1.65,1),
}).map(([key,value])=>[key,{...value,optional:true}]));
export const TRACK_PARAMS = {
  ...STRIP_PARAMS,
  driveMode: oneOf(['classic','tape','overdrive','distortion','fuzz']), punch: unit(0),
  volume: number(-48, 6, -8), mute: oneOf([false, true]), solo: oneOf([false, true]), pan: number(-1, 1, 0), reverbSend: unit(0), delaySend: unit(0),
  chorusSend: unit(0), drive: unit(0), sidechain: unit(0), filterCutoff: unit(1), filterResonance: unit(0),
};
export const REVERB_PARAMS = { space:oneOf(['room','hall']), decay: unit(.62), damping: unit(.36), gain: number(-24, 0, -5) };
export const DELAY_PARAMS = { beats: { values: [.25, .5, .75, 1, 1.5, 2], default: .75 }, feedback: unit(.36), gain: number(-24, 0, -7) };
export const VOICE_PARAMS = { vibrato: unit(.32), breath: unit(.15), tone: unit(.48),
  formant: {...number(-1,1,0), optional:true}, enunciation:{...number(.72,1.35,1), optional:true},
  breathMode: {...oneOf(['auto','manual','off']), optional:true}, inhaleLevel: {...unit(.52), optional:true} };
export const HUMANIZE_PARAMS = { timingMs: number(0, 30, 0), velocity: number(0, .2, 0), seed: number(0, 65535, 1) };
export const MASTER_PARAMS = { balance: oneOf([true, false]), recordings: oneOf([true, false]), legacyTone: oneOf([false,true]), ceilingDb: number(-6, -.5, -1.2),
  studioGain: number(-24, 12, 0), vocalGain: number(-24, 12, 0), audioGain: number(-24, 12, 0), opendawGain: number(-24, 12, 0), sf2Gain: number(-24, 12, 0), gain: number(-24, 12, 0) };
export const AUTOMATION_PARAMS = {
  cutoff: TRACK_PARAMS.filterCutoff, resonance: TRACK_PARAMS.filterResonance, volume: TRACK_PARAMS.volume,
  reverbSend: TRACK_PARAMS.reverbSend, delaySend: TRACK_PARAMS.delaySend, drive: TRACK_PARAMS.drive,
};

export const PITCH_CLASSES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10], phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11], mixolydian: [0, 2, 4, 5, 7, 9, 10],
  locrian: [0, 1, 3, 5, 6, 8, 10], harmonicMinor: [0, 2, 3, 5, 7, 8, 11],
  majorPentatonic: [0, 2, 4, 7, 9], minorPentatonic: [0, 3, 5, 7, 10],
  chromatic: Array.from({ length: 12 }, (_, i) => i),
};

export function sf2Patch(track) {
  return track.preset === 'custom'
    ? { bank: track.bank, program: track.program, drum: track.isDrum }
    : SF2_PRESETS[track.preset];
}

export const isDrumTrack = (track) => track.engine === 'opendaw'
  ? track.instrument === 'drumkit'
  : track.engine === 'sf2' && Boolean(sf2Patch(track)?.drum);
