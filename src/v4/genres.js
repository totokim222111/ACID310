// Stable public genre keys. The order also indexes the five local sleeve sheets.
// Keep ONE profile in the prompt. A drum-and-bass brief shouldn't pull in disco rules.
export const genres = [
 ['jazzhop','재즈 힙합',/재즈\s*(힙합|합|홉|비트)|jazz[ -]?(hip.?hop|hop)|누자베스|nujabes/i,
  '82~98 BPM, swing 0.56~0.60. tape_keys로 3·7·9음 위주의 전위, acoustic_bass는 짧게 루트→반음 접근. 킥 0·6·10, 스네어 4.10·12.12, 직전 고스트 vel 0.28. 하이햇 강약을 바꾸세요. 피아노 2마디와 플루트 응답을 교대하고 8마디째 드럼을 비우세요. 건반 tape 0.22, 드럼 punch 0.22. 베이스 -8, 건반 -9, 플루트 -8, 킷 -12 dB부터. 4마디 안에 최소 3개의 코드, 보이싱 사이 공통음을 붙잡고 내성 한 음을 움직이세요. 짧은 현 또는 비브라폰 픽업은 후반에만.'],
 ['trance','트랜스',/트랜스|발레아릭|trance|balearic|saltwater|시케인/i,
  '128~140 BPM. kitStyle trance, 킥 0·4·8·12, 베이스 2·6·10·14. tide_pluck에 delaySend 0.30과 delay.beats 0.75. 패드·리드 sidechain 0.38~0.55. 잔향이 긴 단선율 → 킥 없는 브레이크 → 2마디 스네어 롤과 cutoff 0.26→0.86 → 한 박 쉼 → supersaw 리드와 대선율. 리드 -14 dB, pad -18, 킷 -8, 플럭 -6, 베이스 -5, 플루트 -6부터. 리드는 단음에 unison 3, release 0.36초 이내. 4마디 베이스 음을 바꾸고 파도처럼 3+3+2로 이어지는 플럭을 변주하세요.'],
 ['bigbeat','빅비트',/빅\s*비트|브레이크\s*비트|big.?beat|breakbeat|prodigy|프로디지/i,
  '126~142 BPM. kitStyle bigbeat, 킥 0·3·6·10·14, 스네어 4·12, 고스트 7·11·15, 2마디째 킥 변위. 드럼 distortion 0.32~0.48 + punch 0.55, reese_bass 또는 acid303 overdrive 0.45, dist_guitar 5도 리프에 fuzz 0.72. 베이스와 리프는 번갈아 치세요. 전화기 대역 도입 → 풀 브레이크 → 드럼 독주 → 하프타임 스톱 → 옥타브 리프와 크래시 복귀. 기타 드롭에만 drive 램프 0.42→0.82. 킷 -11, 베이스 -4, 기타 -6, 사이렌 -15 dB부터. 라이브 스네어(sf2_drums_power)와 엇박 라이드로 거친 룸을 섞고, 사이렌은 짧은 단음 두세 번만. 후반에 리프의 쉼표를 바꾸세요.'],
 ['vocal-synth','보컬 신스',/보컬\s*신스|보카?로이드|보컬로이드|보카로|동방|vocaloid|vocal.?synth|touhou/i,
  '154~178 BPM 단조. 피아노 16분음표와 trumpet 응답, VI–VII–i 및 iv–V7–i 해소. 주선율 A3~E5, 8분음표와 긴 모음의 대비, 단어 끝은 2~4스텝 쉬고 후렴에서만 아래 화음. 가사 구간에는 금관을 쉬게 하고 간주에서 보컬 동기를 변주하세요. 밴드 드럼 punch 0.32, 기타 overdrive 0.35. 가창 -7, 하모니 -14, 피아노 -11, 킷 -9, 관악 -10, 베이스 -8 dB부터. 1마디에 3~5음절, 받침 많은 단어를 연달아 부르지 말고 장음의 마지막 모음을 +로 연결하세요.'],
 ['disco','디스코',/디스코|disco|보니엠|boney m/i,
  '112~124 BPM. 4박 킥과 2·4박 손뼉, 엇박 열린 햇. finger_bass의 옥타브 도약/반음 접근, muted_guitar 또는 wah_clav에 짧은 16분 커팅, 좌우 응답. 현악 옥타브 상승 뒤 브라스 두 박, 후렴 마지막 박은 합주 정지. sf2_drums_jazz에 punch 0.26, 기타 tape 0.18. 킷 -11, 베이스 -8, 기타/클라비넷 -9, 현 -7, 금관 -11 dB부터. 탐 필과 탬버린 54로 후반의 속도감, 4마디 동안 3개 이상 코드 전환, 기타가 쉴 때 건반이 받는 당김음을 넣으세요.'],
 ['pop','보컬 팝',/보컬\s*팝|케이팝|[kj-]?pop|팝송/i,'보컬을 중앙에 두고 첫 절은 리듬과 건반, 프리코러스에 상승 베이스, 후렴 뒤쪽에만 별도 화음과 응답구를 넣으세요.'],
 ['acid','애시드',/애시드|애씨드|acid|303/i,'acid303 단음 16스텝 중 5칸은 쉬고 ! 강세와 ~ 슬라이드를 엇갈리게 하세요. overdrive 0.51, resonance 0.72, cutoff 0.18→0.81. 4마디마다 마지막 박을 바꾸세요.'],
 ['techno','테크노',/테크노|techno|industrial/i,'킥과 서브를 분리하고 금속성 퍼커션 3+3+2, 킥 distortion 0.24와 punch 0.4, 8마디마다 한 요소를 빼고 필터를 다시 여세요.'],
 ['house','하우스',/하우스|house/i,'피아노 스탭과 둥근 엇박 베이스, 909 킥과 열린 햇은 서로 다른 박에 두세요. 점음표 코드와 필터 브레이크로 대비하세요.'],
 ['dnb','드럼 앤 베이스',/드럼\s*(앤|엔|앤드)|dnb|drum.?(&|and|n).?bass|jungle/i,'166~178 BPM. 스네어 4·12, 킥 0·10과 2마디째 고스트 롤, reese_bass 장음과 짧은 응답을 교차하세요. 드럼 punch 0.48, 베이스 distortion 0.38.'],
 ['synthwave','신스웨이브',/신스웨이브|synth.?wave|retrowave/i,'긴 신스 패드와 8분 옥타브 페달 베이스, 게이트감 있는 스네어에 넓은 리드. 브리지에서 드럼을 반으로 줄이세요.'],
 ['ambient','앰비언트',/앰비언트|ambient|명상/i,'긴 음가와 한 음씩 교체하는 보이싱, 느린 필터 램프를 두세요. 타격 악기는 최소화하고 완전한 쉼을 남기세요.'],
 ['jazz','재즈',/재즈|jazz|swing/i,'ii–V–I, 로우 보이싱에는 3도와 7도, 베이스는 다음 화음으로 걸어가고 색소폰과 피아노가 4마디씩 교대하세요.'],
 ['classical','클래식',/클래식|고전|실내악|classical|chamber/i,'낮은 현에 대선율, 상성부에 한 동기와 전위형, 각 악구에 크레셴도와 숨을 적으세요.'],
 ['piano','피아노',/피아노|piano/i,'왼손의 10도 분산과 오른손 주제를 구별하고 여린 음의 vel은 0.4부터. 종지 직전 베이스만 남기세요.'],
 ['cinema','시네마틱',/시네마|영화|오케스트라|cinema|orchestr|soundtrack|ost\b/i,'첼로의 짧은 반복동기에서 호른·목관으로 이관하고 절정에서는 현의 옥타브로 음역을 넓히세요.'],
 ['bossa','보사노바',/보사|bossa/i,'나일론 기타의 2마디 싱코페이션과 베이스의 1·3박을 분리하고 플루트 뒤에 여백을 두세요.'],
 ['ballad','발라드',/발라드|ballad/i,'긴 보컬 앞뒤의 호흡과 약한 첫 박, 후렴에서의 지속음으로 대비하세요. 현악은 첫 후렴 뒤에 들어옵니다.'],
 ['hiphop','힙합',/힙합|붐뱁|hip.?hop|boom.?bap|trap/i,'엇박 킥과 레이드백 스네어, 서브 장음과 짧은 샘플풍 악절을 교차하세요. 드럼에 punch 0.34.'],
 ['soul','네오 소울',/소울|알앤비|soul|r&b/i,'루트 없는 9·13화음과 뒤로 민 스네어, 빈 박에만 일렉 피아노 응답을 넣으세요.'],
 ['funk','펑크',/펑키|훵크|funk/i,'1박 강세, 16분 고스트 커팅, slap_bass와 wah_clav가 같은 스텝을 점유하지 않게 주고받으세요.'],
 ['rock','록',/록|락밴드|펑크|rock|punk/i,'킥과 베이스를 맞추고 5도 리프 두 성부를 좌우로 다르게 연주하세요. 기타 distortion 0.55, 드럼 punch 0.45.'],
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
