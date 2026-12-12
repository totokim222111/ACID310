// Stable public genre keys. The order also indexes the five local sleeve sheets.
// Keep ONE profile in the prompt. A drum-and-bass brief shouldn't pull in disco rules.
export const genres = [
 ['jazzhop','재즈 힙합',/재즈\s*(힙합|합|홉|비트)|jazz[ -]?(hip.?hop|hop)|누자베스|nujabes/i,
  '82~98 BPM, swing 0.56~0.60. 도입부터 샘플처럼 끊어 친 코드와 2마디 훅. 저음이 D–G–C라면 건반 [53,57,60,64]→[53,57,59,64]→[52,55,59,62]처럼 내성만 바꾸세요. 이 예를 조성에 맞게 바꾸고 둘째 박 뒤 코드도 당겨 치세요. tape_keys -12 dB(tape 0.27, 왼쪽), grand_piano -8(오른쪽 응답), acoustic_bass -7(다음 루트 반음 아래에서 접근). sf2_drums_standard -9.3(tape 0.32, punch 0.28), 킥 0·6·10, 스네어 4.10·12.12, 직전 고스트 vel 0.27. 별도 sf2_drums_brush -12에 엇박 햇 강약과 스윕, 후렴에 룸 스네어를 겹치세요. flute -9, delaySend 0.24, 첫 두 마디의 쉼표에 피아노가 응답. 8마디째 드럼을 비우고 후반엔 비브라폰 또는 테너 색소폰이 훅을 인계. 내내 단음 하나씩 치는 메트로놈을 피하세요.'],
 ['trance','트랜스',/트랜스|발레아릭|trance|balearic|saltwater|시케인/i,
  '128~140 BPM. drumkit trance -9 dB, tightness 0.44, 킥 0·4·8·12와 엇박 열린 햇. 베이스 velvet_sub -5, 2·6·10·14에 짧게, 매 마디 근음이 달라지는 4마디 진행. reverb는 hall, delay.beats 0.75. tide_pluck -10은 중역 길이 0.7~1.2스텝에 delaySend 0.46, 3+3+2 당김음을 변주하고 고음 한 음을 반복하지 마세요. prism_pad -15, 리드 horizon_saw -8, 둘 다 sidechain 0.45, reverbSend 0.42. 멀리서 들리는 4마디 주제는 grand_piano 또는 clean_guitar -10에 delaySend 0.42로 먼저 제시. 킥을 뺀 브레이크 → 2마디 스네어 롤과 tidal_air -15(60번 음을 16스텝 길게 두면 상승 효과) → 한 박 정지 → 훅의 긴 음을 옥타브 위에서 재현하며 리듬 전부 복귀. 절정은 최소 4마디 유지.'],
 ['bigbeat','빅비트',/빅\s*비트|브레이크\s*비트|big.?beat|breakbeat|prodigy|프로디지/i,
  '126~142 BPM, 스윙 0.52. 두 드럼을 한 몸처럼. drumkit bigbeat -10 dB에 tightness 0.82, distortion 0.41, punch 0.43, 킥 0·3·6·10·14, 스네어 4·12, 고스트 7·11·15. sf2_drums_room -7, overdrive 0.36과 punch 0.3으로 룸 스네어·엇박 라이드·탐 필을 더하고 2마디째 킥 위치를 바꾸세요. reese_bass -6, overdrive 0.54, 28~43번 음역에 짧고 긴 음을 교차. overdrive_guitar -7에 fuzz 0.64, 40~57번의 5도 리프를 쉼표로 잘라 베이스와 문답. 사이렌은 supersaw lead -15, release 0.09, 두세 번만 날카롭게. 전화기 대역 도입 → 풀 브레이크 → acid303 필터 응답 → 하프타임 → 한 박 전부 스톱 → 마지막 드롭에서 같은 리프의 리듬을 뒤집고 옥타브 추가, 크래시, 기타 drive 0.46→0.82. 드럼을 덮는 긴 기타 화음 금지.'],
 ['vocal-synth','보컬 신스',/보컬\s*신스|보카?로이드|보컬로이드|보카로|동방|vocaloid|vocal.?synth|touhou/i,
  '154~178 BPM 단조. grand_piano -10 dB에 16분 분산음과 왼손 옥타브. VI–VII–i와 iv–V7–i. sf2_drums_room -10에 punch 0.23, 킥 0·3·6·8·11·14, 스네어 4·12, 라이드 또는 햇 2스텝마다. finger_bass -9.5에 overdrive 0.26, 주로 31~43의 낮은 음을 8분음표로. 절은 얇게. 후렴부터 리듬 기타 overdrive_guitar -6에 overdrive 0.48로 낮은 5도 화음, 반대쪽에 strings -11로 길게. 보컬 -4.8은 A3~D5에서 마디당 3~5음절, 마지막 후렴에만 3도 아래 화음 -12.5. 가창과 간주를 분리하고 간주의 trumpet -6.8은 보컬 동기를 변주하세요. 간주 직후 두 마디만 드럼과 베이스를 빼고, 한 박 멈춘 뒤 후렴을 재현하세요. 연주곡 요청에는 가창을 빼세요.'],
 ['disco','디스코',/디스코|disco|보니엠|boney m/i,
  '112~124 BPM. 4박 모두 킥, 2·4박 스네어, 엇박 열린 햇. sf2_drums_room -10 dB에 tape 0.2와 punch 0.16. 따로 sf2_drums_standard -12에 킥 36과 손뼉 39, 탬버린 54·콩가 62~64로 4마디째 필. finger_bass -9.5는 킥과 같이 0번에 시작. 근음 29~41, 옥타브와 5도, 마지막 16분 경과음으로 2마디 그루브. funk_guitar -13에 pan -0.55, 3화음 55~70을 길이 0.55~0.85로 커팅. muted_guitar -13은 빈 박에 pan 0.5. strings -4.5에 chorusSend 0.5, 주선율 67~82의 큰 도약과 긴 음. brass_section -10과 baritone_sax -12가 끝 한두 박에 강한 짧은 리듬으로 대답. 4마디마다 harmony 네 줄, 마지막은 다음 훅으로 이끄는 7화음. 안쪽 화음은 길게 rhodes -15.'],
 ['pop','보컬 팝',/보컬\s*팝|케이팝|[kj-]?pop|팝송/i,'보컬을 중앙에 두고 첫 절은 리듬과 건반, 프리코러스에 상승 베이스, 후렴 뒤쪽에만 별도 화음과 응답구를 넣으세요.'],
 ['acid','애시드',/애시드|애씨드|acid(?![\s-]?3(?:09|10))|303/i,'acid303 단음 16스텝 중 5칸은 쉬고 ! 강세와 ~ 슬라이드를 엇갈리게 하세요. overdrive 0.51, resonance 0.72, cutoff 0.18→0.81. 4마디마다 마지막 박을 바꾸세요.'],
 ['techno','테크노',/테크노|techno|industrial/i,'킥과 서브를 분리하고 금속성 퍼커션 3+3+2, 킥 distortion 0.24와 punch 0.4, 8마디마다 한 요소를 빼고 필터를 다시 여세요.'],
 ['house','하우스',/하우스|house/i,'피아노 스탭과 둥근 엇박 베이스, 909 킥과 열린 햇은 서로 다른 박에 두세요. 점음표 코드와 필터 브레이크로 대비하세요.'],
 ['dnb','드럼 앤 베이스',/드럼\s*(앤|엔|앤드)|dnb|drum.?(&|and|n).?bass|jungle/i,'166~178 BPM. 스네어 4·12, 킥 0·10과 2마디째 고스트 롤, reese_bass 장음과 짧은 응답을 교차하세요. 드럼 punch 0.48, 베이스 distortion 0.38.'],
 ['synthwave','신스웨이브',/신스웨이브|synth.?wave|retrowave/i,'긴 신스 패드와 8분 옥타브 페달 베이스, 게이트감 있는 스네어에 넓은 리드. 브리지에서 드럼을 반으로 줄이세요.'],
 ['ambient','앰비언트',/앰비언트|ambient|명상/i,'긴 음가와 한 음씩 교체하는 보이싱, 느린 필터 램프를 두세요. 타격 악기는 최소화하고 완전한 쉼을 남기세요.'],
 ['jazz','재즈',/재즈|jazz|swing/i,'ii–V–I, 로우 보이싱에는 3도와 7도, 베이스는 다음 화음으로 걸어가고 색소폰과 피아노가 4마디씩 교대하세요.'],
 ['classical','클래식',/클래식|고전|실내악|classical|chamber/i,'낮은 현에 대선율, 상성부에 한 동기와 전위형, 각 악구에 크레셴도와 숨을 적으세요.'],
 ['piano','피아노',/피아노|piano/i,'왼손의 10도 분산과 오른손 주제를 구별하고 여린 음의 vel은 0.4부터. 종지 직전 베이스만 남기세요.'],
 ['cinema','시네마틱',/시네마|영화|오케스트라|cinema|orchestr|soundtrack|\bost\b/i,'첼로의 짧은 반복동기에서 호른·목관으로 이관하고 절정에서는 현의 옥타브로 음역을 넓히세요.'],
 ['bossa','보사노바',/보사|bossa/i,'나일론 기타의 2마디 싱코페이션과 베이스의 1·3박을 분리하고 플루트 뒤에 여백을 두세요.'],
 ['ballad','발라드',/발라드|ballad/i,'긴 보컬 앞뒤의 호흡과 약한 첫 박, 후렴에서의 지속음으로 대비하세요. 현악은 첫 후렴 뒤에 들어옵니다.'],
 ['hiphop','힙합',/힙합|붐뱁|hip.?hop|boom.?bap|trap/i,'엇박 킥과 레이드백 스네어, 서브 장음과 짧은 샘플풍 악절을 교차하세요. 드럼에 punch 0.34.'],
 ['soul','네오 소울',/소울|알앤비|soul|r&b/i,'루트 없는 9·13화음과 뒤로 민 스네어, 빈 박에만 일렉 피아노 응답을 넣으세요.'],
 ['funk','훵크',/펑키|훵크|펑크(?!록)|funk/i,'1박 강세, 16분 고스트 커팅, finger_bass와 muted_guitar가 같은 스텝을 점유하지 않게 주고받으세요.'],
 ['rock','록',/(?:^|[^가-힣]|하드|펑크|인디|소프트|모던|얼터너티브|사이키델릭|프로그레시브)록|락밴드|펑크록|rock|punk/i,'킥과 베이스를 맞추고 5도 리프 두 성부를 좌우로 다르게 연주하세요. 기타 distortion 0.55, 드럼 punch 0.45.'],
 ['metal','메탈',/메탈|metal/i,'뮤트한 저음 기타 16분 유니즌을 스톱과 엇박으로 끊으세요. 킥 더블, 기타 distortion 0.75.'],
 ['folk','포크',/포크|어쿠스틱|folk|acoustic/i,'스틸 기타에 strum.seconds 0.013과 상하행 번갈아 치기, 2절엔 낮은 응답 선율을 넣으세요.'],
 ['lofi','로파이',/로파이|lo.?fi|칠합/i,'킥·스네어를 뒤로 밀고 tape_keys에 tape 0.32, 도입 동기를 끝에 한 옥타브 위로 되돌리세요.'],
 ['citypop','시티 팝',/시티\s*팝|city.?pop/i,'메이저7 코드와 세컨더리 도미넌트, 엇박 베이스, 후렴 뒤에 색소폰 간주를 배치하세요.'],
 ['reggae','레게',/레게|reggae|dub\b/i,'3박 원드롭과 짧은 기타 엇박, 베이스 선율 사이에만 딜레이를 여세요.'],
 ['latin','라틴',/라틴|살사|latin|salsa/i,'2마디 클라베를 기준으로 피아노 몬투노와 베이스 당김음을 나누세요.'],
 ['korean','국악',/국악|민요|gugak/i,'5음 음계에 시김새를 짧은 앞꾸밈음으로 적고 관악기와 뜯는 현의 문답을 배치하세요.'],
 ['game','칩튠',/칩튠|게임|게임음악|chiptune|game|8.?bit/i,'짧은 음가의 분산화음과 사각파 모티프를 쓰세요. 루프 요청이면 끝음을 첫 박으로 연결하세요.'],
].map(([id,name,match,tip],i)=>({id,name,match,tip,index:i}));

const priority = 'vocal-synth bigbeat jazzhop trance disco dnb acid techno house synthwave citypop lofi bossa ambient cinema metal rock soul funk hiphop reggae latin korean game folk ballad classical jazz pop piano'.split(' ');
const lookup = new Map(genres.map(g=>[g.id,g]));
export const genreFor = id => lookup.get(id);
export function identifyGenre(text='') {
  return lookup.get(text.toLowerCase().trim()) ?? genres.find(g=>g.name===text.trim()) ?? priority.map(genreFor).find(g=>g.match.test(text));
}
export function classifySong(song) {
  const named = identifyGenre(song.genre ?? '') ?? identifyGenre(song.title);
  if (named) return named;
  const has = id => song.tracks.some(t=>[t.preset,t.instrument,t.params?.kitStyle,t.engine].includes(id));
  const guess=has('vocal') ? (song.bpm>=150?'vocal-synth':'pop') :
    has('bigbeat')?'bigbeat':has('trance')?'trance':has('techno')?'techno':has('lofi')?'lofi':
    has('acid303')?'acid':has('reese_bass') && song.bpm>=158?'dnb':
    has('dist_guitar')?'rock':has('wah_clav')||has('slap_bass')?'funk':
    has('sf2_drums_jazz')?'jazz':has('supersaw')?'synthwave':
    has('drumkit') ? (song.bpm<104?'hiphop':'house') :has('strings')?'cinema':
    has('grand_piano')||has('felt_piano')?'piano':'ambient';
  return genreFor(guess);
}
