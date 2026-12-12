// These are fragments for humans and LLMs, never an accompaniment generator.
// The notation contains all pitches, rhythm, durations and expression.
export const sourceRule='기본은 실연 녹음입니다. master.recordings를 유지하고, 전자음이 곡의 핵심이거나 요청에 명시된 경우에만 신스를 쓰세요. 건반은 sf2의 grand_piano·bright_piano·rhodes 또는 studio의 felt_piano·tape_keys. 건반 화음에서는 안쪽 음을 vel 0.42~0.58, 선율은 0.65~0.83으로 나눠 치고, 긴 음과 짧은 쉼을 섞으세요. 같은 세기의 코드 반복은 피하세요. 보컬 요청이 없으면 연주곡으로 쓰세요. 가창 요청이 있으면 가사와 음표를 보존하세요. 일치하는 가창 테이크가 없을 때 자동 재생은 해당 성부를 생략합니다. 임의의 합성 보컬·합창·오디오 참조를 만들지 마세요.';
export const singingRule='한국어 가창은 {"lines":[[0,"별65/3 이67/3 떠69/4 올72/3 라74/6 +72/6"]]}처럼 적습니다. lines의 한 행은 [시작 step,"음절MIDI/길이 음절MIDI/길이 …"]. 예를 들어 별65/3은 별을 MIDI 65로 세 스텝. 길이는 16분음표 단위, 세기를 원하면 별65/3/0.84도 됩니다. +72/6은 앞 모음을 이어 부릅니다. 음 사이만 한 칸 띄우세요. 행 안은 연속으로 노래하며 마지막 음의 끝에서 다음 행의 시작까지 쉽니다. 4마디 패턴 하나에 두 행이면 시작은 0과 32뿐, 각 행의 길이 합 26~28입니다. 그 다음 줄은 새 패턴의 0에서 시작합니다. 원문 가사가 있으면 공백을 빼고 음절을 하나씩 그대로 붙이세요.';
export const arraySingingRule='보컬은 음표 배열 또는 {"lines":[[0,"별이 떠올라+",[65,67,69,72,74,72],[3,3,4,3,6,6],[0.84,0.65,0.77,0.69,0.88,0.71]]]}로 씁니다. 각 행은 [패턴 시작에서 센 step,한글 가사,음 배열,길이 배열,세기 배열(생략 가능)]입니다. 한 행은 쉼 없이 음을 이으며 끝은 시작+길이 합. 공백은 빼고 +를 포함한 글자 수와 배열 길이가 같아야 합니다. 다음 행의 시작까지가 쉼입니다. 4마디에서 두 행이면 0과 32에서 시작하고 각각 길이 합은 26~28. 여러 글자를 단일 음에 넣지 마세요.';
export const articulationRule='녹음된 sf2의 strings, slow_strings, violin, viola, cello, pizzicato, tremolo_strings, trumpet, trombone, muted_trumpet, brass_section, tenor_sax, baritone_sax, flute에는 음표 객체 {"step":12,"note":67,"len":3,"vel":0.88,"articulation":"fall"}처럼 주법을 적을 수 있습니다. 연주에 필요한 곳만 legato, tenuto, staccato, accent, fall(음 끝에서 미끄러져 내려감). 기본은 음 길이와 앞뒤 쉼에 따라 자동 선택.';
export const breathRule='특별한 연출 요청이 없으면 숨을 자동으로 둡니다. 한 문장을 3~6초로 부르고 말이 끝나는 곳에 0.30~0.50초(120 BPM에서 3~4스텝, 166 BPM에서 4~5스텝)를 비우세요. 어절·받침·"+" 사이를 자르거나 매 마디를 끊지 마세요. 예를 들어 앞 음이 step 28에 끝나면 [32,69,3,0.8,"다"] 앞의 쉼에서 들이쉽니다. 가사에 숨·<breath>·AP를 추가하지 마세요. 실제 호흡 지정이 필요할 때만 여섯째 칸 또는 음표의 inhale에 "quick"|"normal"|"deep"|"none"을 쓰세요. 더블과 화음의 params.inhaleLevel은 0.1~0.25 정도로 작게. params.breath는 노래하는 음색의 공기감입니다.';
export const harmonyRule='코드가 움직일 때는 패턴의 bars, tracks 옆에 harmony를 적으세요. 한 줄이 한 마디 [베이스 MIDI, 화음 아래음, 가운데음, 위음, …]. 예를 들어 [38,53,57,60,64]에서 "@bass"=38, "@bass+12"=50, "@chord"=[53,57,60,64], "@1"=53, "@2"=57, "@top"=64. "@next-1"은 다음 줄 베이스보다 반음 아래(마지막 줄에서는 첫 줄 기준). 숫자 MIDI도 섞어 쓸 수 있습니다. 화음만큼 줄을 쓰지 말고 마디 수만큼 적으세요. "@…"는 음표의 음 자리에만 큰따옴표로 씁니다. loop 속 음표도 매 마디 해당 줄을 읽습니다. 드럼은 GM 번호, 주선율과 보컬은 직접 쓴 음높이를 권장합니다.';

export const focusRules={
  jazzhop:'4마디마다 3종 이상의 화음을 harmony로 쓰고 tape_keys 코드와 베이스를 연결하세요. 반주를 세게 칠 곳은 vel 0.7 이상. 플루트는 62~79번 음역에서 쉼·짧은 꾸밈음·길이 5 이상 장음을 섞고 vel 0.54~0.75로. 피아노는 그 쉼을 받는 독립적인 2~4마디 선율로 만드세요. 모든 마디에서 똑같은 박에 들어오는 훅은 피하세요.',
  trance:'드롭의 4마디마다 4줄의 harmony로 베이스 28~40, 화음 50~70, 리드 60~79, 플럭 53~74번을 지키세요. 주제의 고음도 81 이내, 한 번에 1음. 킥은 스네어가 있는 4·12에도 동시에 쳐야 합니다. 메인 드롭은 긴 패드와 별도의 변화하는 16분 아르페지오, 보조 햇·라이드와 크래시까지 사용하세요. 흰 노이즈 스윕은 한 음을 길게. 긴 브레이크에도 주제와 움직이는 코드가 남습니다.',
  disco:'연주곡에서는 말하듯 흥얼거릴 두 마디를 만들고 strings로 부르세요. 제목을 소리 내 읽었을 때의 강세가 첫 리듬입니다. 앞의 짧은 음들과 점프 뒤 긴 음이 대비되어야 합니다. 그 숨에 금관이 대답한 뒤 다음 네 마디에서는 서로 주고받는 길이를 뒤집으세요. 마디 첫 박을 매번 현으로 채우지 마세요. 베이스는 매 두 마디 끝에서 다음 코드를 예고하고 한 번쯤 멜로디를 대신합니다. 킥과 손뼉만 남기는 시간은 한 마디 이내, 드롭 직전에는 마지막 한 박만 다 같이 쉬세요. 후반부는 첫 훅과 리듬이 다른 4마디의 중간 주제를 거쳐 원래 선율로 돌아오세요.',
  'vocal-synth':'첫 후렴을 먼저 만드세요. 한글 네 글자 안팎의 제목이 두 번 돌아오고 두 번째에는 마지막 고음을 한 박 끌었다가 해소하세요. 같은 시작 리듬과 첫 3음이 있어야 다시 따라 부를 수 있습니다. 절은 그보다 5~8반음 낮고 숨 길이는 고르게. 절에서는 각 행의 첫 음 길이와 강세를 다르게 두세요. 전주를 그대로 반복해 절을 만들지 마세요. 달릴 때 16분 피아노를 빠뜨리지 말고, 기타 리프는 빈 박도 충분히 두세요. 피아노 옥타브는 반주 53~74, 간주 69~88로. 금관 2마디 뒤에는 피아노로 답하세요. 단조의 V7에서만 7음을 반음 올렸다가 i로 푸세요.',
  bigbeat:'화음이 멈춰도 리듬이 움직여야 합니다. 드롭 패턴은 4마디로 쓰고 드럼을 두 번째 마디에서 잘라 뒤집고, 저음 리프의 시작과 끝을 4마디에 걸쳐 변주하세요. 기타를 겹칠 때는 단음과 5도, 짧은 뮤트를 교대. 악센트 바로 뒤 한 칸 쉬고 크래시는 첫 박에만.',
};
function kitFor(id){
  if (id==='trance'||id==='disco') return [[0,36,1,.94],[2,46,1,.55],[4,36,1,.91],[4,39,1,.75],[6,46,1,.63],[8,36,1,.92],[10,46,1,.53],[12,36,1,.9],[12,39,1,.77],[14,46,1,.65]];
  if (id==='bigbeat') return [[0,36,1,.97],[2,42,1,.55],[3,36,1,.73],[4,38,1,.93],[6,36,1,.81],[7,38,.6,.36],[9,42,1,.62],[10,36,1,.92],[11,38,.6,.33],[12,38,1,.96],[14,36,1,.75],[15,42,.7,.42]];
  return [[0,36,1,.91],[2,42,.6,.41],[4,38,1,.8],[6,36,1,.66],[8,42,.6,.61],[10,36,1,.78],[11,38,.6,.28],[12,38,1,.86],[14,46,1,.45]];
}
export function guideScore(id,vocal){
  if(id==='disco'&&!vocal)return discoPhrase();
  if(id==='vocal-synth'&&vocal)return sungPhrase();
  const trance=id==='trance';
  const kitStyle=trance?'trance':id==='bigbeat'?'bigbeat':id==='jazzhop'?'lofi':'909';
  const bass=trance ? [[2,'@bass',1.65,.8],[6,'@bass',1.5,.77],[10,'@bass',1.55,.81],[14,'@bass',1.64,.75]] :
    [[0,'@bass',4,.79],[7,'@bass+12',1.6,.6],[10,'@bass+7',2.8,.67],[15,'@next-1',1,.44]];
  return { version:'acid310.v1', title:'화성·리듬 형식 예제', bpm:trance?134:104, key:'D', scale:'minor',
    master:{targetLufs:-15}, tracks:[
      {id:'p',engine:'sf2',preset:'grand_piano',volume:-10,humanize:{timingMs:6,velocity:.04,seed:12}},
      {id:'b',...(trance ? {engine:'studio',preset:'velvet_sub',volume:-5}:{engine:'sf2',preset:'finger_bass',volume:-10})},
      trance||id==='bigbeat' ? {id:'k',engine:'opendaw',instrument:'drumkit',params:{kitStyle,tightness:.5},volume:-10}
        : {id:'k',engine:'sf2',preset:'sf2_drums_room',volume:-10,punch:.18},
      ...(vocal ? [{id:'v',engine:'vocal',instrument:'voice',volume:-6}] : []),
    ], patterns:{a:{bars:4,harmony:[[38,53,57,60,64],[34,53,57,60,62],[31,53,58,62,65],[33,52,55,58,61]],tracks:{
      p:{loop:1,events:[[0,'@chord',4,.73],[7,'@2',1,.6],[10,'@top',2,.66],[14,'@1',1,.51]],last:[[0,'@chord',8,.8],[10,61,2,.67]]},
      b:{loop:1,events:bass},
      k:{loop:1,events:kitFor(id),last:[[0,36,1,.92],[4,38,1,.8],[8,36,1,.76],[10,38,1,.62],[11,38,1,.74]]},
      ...(vocal ? {v:[[0,65,3,.72,'바'],[3,69,5,.81,'람'],[8,67,3,.74,'+'],[11,65,3,.7,'아'],[16,69,4,.73,'불'],[20,70,3,.72,'어'],[23,72,5,.8,'라'],
        [32,70,3,.79,'젖'],[35,69,5,.73,'은'],[40,65,3,.77,'길'],[43,67,4,.72,'을'],[48,69,3,.76,'지'],[51,67,3,.72,'나'],[54,65,6,.68,'+']]} : {})
    }}},arrangement:[{name:'예제',bars:4,pattern:'a'}] };
}

function discoPhrase(){
  return {version:'acid310.v1',title:'반주와 짧은 연결구',genre:'disco',bpm:119,key:'D',scale:'minor',master:{targetLufs:-15},
    tracks:[
      {id:'k',engine:'sf2',preset:'sf2_drums_room',volume:-10,driveMode:'tape',drive:.19,punch:.16},
      {id:'h',engine:'sf2',preset:'sf2_drums_standard',volume:-12},
      {id:'b',engine:'sf2',preset:'finger_bass',volume:-9.5,compression:.44},
      {id:'g',engine:'sf2',preset:'funk_guitar',volume:-13,pan:-.55,humanize:{timingMs:6,velocity:.04,seed:82}},
      {id:'c',engine:'sf2',preset:'muted_guitar',volume:-13,pan:.5},
      {id:'s',engine:'sf2',preset:'strings',volume:-4.5,chorusSend:.5,reverbSend:.32},
      {id:'r',engine:'sf2',preset:'brass_section',volume:-10,reverbSend:.21}
    ],patterns:{a:{bars:4,harmony:[[38,57,60,65],[36,55,60,64],[34,57,62,65],[33,55,61,64]],tracks:{
      k:{loop:1,events:[[0,36,1,.94],[2,46,1,.59],[4,36,1,.91],[4,38,1,.81],[6,46,1,.66],[8,36,1,.94],[10,46,1,.56],[12,36,1,.89],[12,38,1,.86],[14,46,1,.64]]},
      h:{loop:1,events:[[0,36,1,.82],[4,39,1,.83],[8,36,1,.76],[12,39,1,.82]],last:[[0,36,1,.81],[4,39,1,.83],[8,36,1,.78],[10,62,1,.6],[11,63,1,.7],[12,39,1,.84],[14,64,1,.66]]},
      b:{loop:1,events:[[0,'@bass',2.4,.91],[3,'@bass+12',.86,.54],[4,'@bass',1.8,.78],[6,'@bass+12',1.4,.81],[8,'@bass',2.5,.85],[11,'@bass+7',.8,.61],[12,'@bass+12',1.9,.85],[15,'@next-1',.92,.64]]},
      g:{loop:1,events:[[2,'@chord',.7,.83],[5,'@chord',.56,.51],[6,'@chord',.7,.81],[10,'@chord',.8,.78],[13,'@chord',.61,.57]]},
      c:{loop:1,events:[[3,'@2',.84,.62],[7,'@top',1.3,.74],[12,'@1',.75,.55],[14,'@2',1.4,.73]]},
      s:[[39,65,1.4,.64],[41,67,1.3,.69],[43,69,1.8,.77],[45,72,2.2,.87],[48,73,7.5,.84]],
      r:[[26,[55,64,72],1.3,.8],[29,[60,67,76],1.6,.91],[58,[55,61,69],1.1,.84],{step:60,note:76,len:3.5,vel:.94,articulation:'fall'}]
    }}},arrangement:[{name:'훅',bars:4,pattern:'a'}]};
}

function sungPhrase(){
  return {version:'acid310.v1',title:'바람결에',genre:'vocal-synth',bpm:164,key:'D',scale:'minor',master:{targetLufs:-15},
    tracks:[
      {id:'v',engine:'vocal',instrument:'voice',volume:-4.8,highpassHz:110,deEss:.36,compression:.42},
      {id:'p',engine:'sf2',preset:'grand_piano',volume:-10,pan:.31},
      {id:'b',engine:'sf2',preset:'finger_bass',volume:-9.5,driveMode:'overdrive',drive:.26},
      {id:'k',engine:'sf2',preset:'sf2_drums_room',volume:-10,punch:.23},
      {id:'g',engine:'sf2',preset:'overdrive_guitar',volume:-6.4,pan:-.51,driveMode:'overdrive',drive:.48},
      {id:'s',engine:'sf2',preset:'strings',volume:-11,pan:.48}
    ],patterns:{a:{bars:4,harmony:[[34,53,58,62,69],[36,55,60,64,67],[38,53,57,62,69],[38,57,62,65,69]],tracks:{
      v:{lines:[[0,'바69/2/0.82 람69/4/0.68 결74/5/0.93 에72/3 실67/3 려64/3 오67/5 는64/2/0.7'],
        [32,'바69/2 람69/4 결74/8/0.95 에72/2 작69/4 은65/2 빛64/2 +62/4/0.7']]},
      p:{loop:1,events:[[0,'@1',1,.84],[1,'@2',1,.63],[2,'@3',1,.71],[3,'@top',1.7,.78],[5,'@3',1,.6],[6,'@2',1,.67],[7,'@3',1,.74],[8,'@1',1,.82],[9,'@2',1,.69],[10,'@3',1,.73],[11,'@top',2,.85],[13,'@3',1,.69],[14,'@2',1.7,.65]]},
      b:{loop:1,events:[[0,'@bass',1.85,.88],[2,'@bass',1.4,.69],[4,'@bass',1.65,.77],[6,'@bass+7',1.5,.72],[8,'@bass',1.8,.89],[10,'@bass',1.5,.67],[12,'@bass+12',1.6,.82],[14,'@bass+7',1.6,.76]]},
      k:{loop:1,events:[[0,36,1,.95],[0,51,1,.68],[2,51,1,.56],[3,36,1,.71],[4,38,1,.93],[4,51,1,.7],[6,36,1,.84],[6,51,1,.52],[8,36,1,.95],[8,51,1,.67],[10,51,1,.56],[11,36,1,.71],[12,38,1,.94],[12,51,1,.68],[14,36,1,.81],[14,51,1,.54]]},
      g:{loop:1,events:[[0,['@bass+12','@bass+19'],5.5,.9],[6,'@bass+12',1.5,.66],[8,['@bass+12','@bass+19'],3.4,.82],[12,'@bass+12',1.6,.78],[14,'@bass+12',1.4,.72]]},
      s:[[0,[58,65],15,.73],[16,[60,67],13.2,.78],[32,[57,65],15.5,.75],[48,[57,62],11,.69]]
    }}},arrangement:[{name:'후렴',bars:4,pattern:'a'}]};
}
