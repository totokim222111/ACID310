import {guideScore,sourceRule} from './score-guide.js';

// Phrases belong to the score that defines them. No hidden accompaniment,
// default bass or automatic chord choice is involved in playing a reference.
export const phraseRule='여러 구간에서 쓰는 반주는 곡 최상위 phrases에 "walk":{"loop":1,"events":[[0,"@bass",3,0.82],[8,"@bass+12",2,0.66]]}처럼 한 번 적어도 됩니다. 각 구간의 베이스 트랙에 "b":"$walk"로 연결하면 그 구간의 harmony로 연주합니다. 모든 사용처의 음표를 독립적으로 편집할 수 있게 펼칩니다.';

const templates={
  'vocal-synth':{
    bpm:164,voice:true,
    shape:'후렴에서 같은 짧은 제목과 앞 세 음을 두 번 들려주고 뒤는 바꾸세요. 절의 음역은 낮게. 간주에서는 노래를 쉬고, 따로 작곡한 금관 선율이 제목의 리듬을 받아 갑니다.',
    palette:'sf2는 예시 외에 trumpet, brass_section, violin, sf2_drums_standard도 가능. 보컬보다 높은 악기가 가사와 경쟁하지 않게. 금관은 reverbSend 0.3.'
  },
  disco:{
    bpm:118,
    shape:'한 악기가 노래하듯 2~4마디에 걸쳐 주제를 맡고 금관은 그 쉼에만 대답. strings는 1·2스텝짜리 앞꾸밈 뒤 6~10스텝을 잇고, 같은 음에서 짧게만 끊지 마세요. 리듬만 남기는 구간과 다시 현악이 펼쳐지는 구간을 대비하세요.',
    palette:'sf2는 예시 외에 muted_trumpet, brass_section, baritone_sax, pizzicato, slow_strings, rhodes, sf2_drums_jazz도 가능. muted_guitar는 sf2. 기타 커팅은 -14 부근. 킥과 스네어를 같은 드럼 구절 안에 함께 쓰세요.'
  },
  jazzhop:{
    bpm:88,
    shape:'긴장음이 있는 4마디 건반 진행에 느슨한 어택을 두세요. 플루트와 건반은 서로의 쉼에 대답합니다. 플루트의 첫 두 음이 마지막에는 다른 리듬으로 되돌아오게.',
    palette:'studio는 tape_keys. sf2는 grand_piano, flute, vibraphone, tenor_sax, acoustic_bass, sf2_drums_brush, sf2_drums_room. 저음은 한 악기만.'
  },
  trance:{
    bpm:132,
    shape:'주제는 짧은 픽업 뒤 6~14스텝의 장음에 닿는 4마디 선율입니다. 브레이크 중간까지 킥을 참으세요. 마지막에 긴 음을 감싸는 아르페지오와 주제를 복귀시키세요.',
    palette:'studio는 tide_pluck, velvet_sub, horizon_saw, prism_pad, tidal_air. sf2는 grand_piano, clean_guitar, strings, flute, sf2_drums_standard. 넓은 리버브는 곡 최상위 "reverb":{"space":"hall","decay":0.72,"gain":-5}.'
  },
  bigbeat:{
    bpm:136,
    shape:'2마디짜리 찢어진 브레이크는 두 번째 마디의 킥과 고스트를 바꾸세요. 데드 스톱 직후에 기타와 베이스가 교대로 치는 2박 리프를 재현합니다. 섹션마다 새 리듬이 들어오게 하세요.',
    palette:'studio는 reese_bass. sf2는 overdrive_guitar, sf2_drums_room, brass_section, baritone_sax. opendaw의 supersaw는 params:{"role":"lead","unison":3}, acid303은 params:{"waveform":"saw","resonance":0.6}. 긴 서스테인보다 강한 어택과 쉼.'
  }
};
const sf=(id,preset,volume,opts)=>({id,engine:'sf2',preset,volume,...opts});
const studio=(id,preset,volume,opts)=>({id,engine:'studio',preset,volume,...opts});

export function phraseExample(id){
  const {voice=false,bpm}=templates[id];
  const {patterns,arrangement,...head}=guideScore(id,voice);
  const {harmony,tracks}=patterns.a;
  const phrases={},band={};
  const names={p:'run',b:'walk',k:'beat',g:'cut',h:'clap',c:'clav'};
  for(const [track,lane] of Object.entries(tracks)){
    if(!lane.loop)continue;
    const name=names[track];
    phrases[name]=lane;
    band[track]='$'+name;
  }
  if(voice){
    band.v={lines:[[0,'바69/3 람67/2 이65/4 불69/4 어72/4 오70/3 네69/6'],[32,'어65/2 제67/2 의69/2 골72/6 목70/2 길69/5 에65/4 +62/4']]};
    band.s=[[27,72,2,.55],[29,74,3,.66]];
  }else if(id==='disco'){
    band.s=[[13,65,1,.68],[14,69,1,.7],[15,72,6,.87]];
    band.r=[[22,'@chord',1,.77],[25,'@chord',1.2,.67]];
    Object.assign(head.tracks.find(t=>t.id==='b'),{filterCutoff:.84,highpassHz:36,compression:.48});
  }else if(id==='bigbeat'){
    const kit=head.tracks[2];
    Object.assign(kit,{driveMode:'distortion',drive:.41,punch:.43,params:{kitStyle:'bigbeat',tightness:.82}});
    head.tracks=[kit,studio('b','reese_bass',-6,{driveMode:'overdrive',drive:.54}),
      sf('g','overdrive_guitar',-7,{driveMode:'fuzz',drive:.64,highpassHz:108}),
      sf('r','sf2_drums_room',-7,{driveMode:'overdrive',drive:.36,punch:.3})];
    head.swing=.52;
    delete phrases.run;
    delete band.p;
    band.g=[[5,[50,57],1.3,.91],[8,[50,57],2,.87],[15,53,.87,.77],[19,[46,53],1.3,.87]];
    phrases.room={loop:1,events:[[2,51,1,.53],[4,38,1,.91],[7,38,.42,.33],[12,38,1,.88],[14,46,.7,.55]]};
    band.r='$room';
  }else if(id==='trance'){
    head.tracks.push(studio('a','tide_pluck',-10,{delaySend:.46}),studio('s','prism_pad',-15,{sidechain:.45,reverbSend:.42}));
    phrases.arp={loop:1,events:[[0,'@1',.8,.76],[3,'@2',.8,.54],[6,'@3',1,.71],[8,'@top',.9,.79],[11,'@2',1,.6],[14,'@1',.8,.67]]};
    band.a='$arp';
    band.s={loop:1,events:[[0,'@chord',15.9,.66]]};
  }else{
    head.swing=.57;
    head.tracks[0]=studio('p','tape_keys',-12,{driveMode:'tape',drive:.27,pan:-.19});
    head.tracks[1]=sf('b','acoustic_bass',-7);
    head.tracks.push(sf('f','flute',-9,{delaySend:.24,reverbSend:.21}));
    band.f=[[13,65,1.25,.55],[14.5,69,4.7,.74],[21,67,2,.57],[24,65,5.2,.65]];
  }
  return {...head,title:'표기 예',genre:id,bpm,phrases,sections:[['이어지는 네 마디',4,harmony,band]]};
}

function formatted(score){
  const {tracks,phrases,sections,...head}=score;
  const json=JSON.stringify,rows=list=>list.join(',\n');
  return ['```json',json(head).slice(0,-1)+',','"tracks":[',rows(tracks.map(t=>json(t))),'],','"phrases":{',
    rows(Object.entries(phrases).map(([id,part])=>json(id)+':'+json(part))),'},','"sections":[',
    rows(sections.map(s=>json(s))),']}','```'].join('\n');
}

function duration(length,reference,description){
  if(length.bars){
    const total=length.bars;
    return '정확히 '+total+'마디, 4/4박자입니다. '+(total%4===0?'sections에 4마디짜리 '+(total/4)+'행을 연주 순서대로 쓰세요.':'sections 각 행의 마디 수 합을 확인하세요.')+
      (total>120?' 12분 안에 끝나도록 '+Math.ceil(total/3)+' BPM 이상으로 쓰세요.':'');
  }
  const seconds=length.seconds;
  const request=Number(/(\d+(?:\.\d+)?)\s*bpm\b/i.exec(description.split('\n')[0])?.[1]);
  const fixed=request>=40&&request<=220;
  const wanted=fixed?request:reference;
  const bars=Math.min(256,Math.max(1,Math.round(seconds*wanted/240)));
  const suggested=Math.round(240*bars/seconds*100)/100;
  const bpm=fixed?wanted:Math.min(220,Math.max(suggested,40));
  const actual=+(bars*240/bpm).toFixed(2);
  return '목표 '+seconds+'초, 4/4박자. 전체 마디 수 × 240 ÷ BPM = 재생 초. '+bars+'마디를 '+bpm+' BPM으로 쓰면 '+actual+'초입니다. 사용자 템포를 우선하고 1~256마디, 12분 이내로 맞추세요. sections는 4마디 단위로 적고 남는 마디 수만큼 마지막 행을 조정하세요.';
}

// Keep a single dialect in a brief. The full catalog, audio clips, foreign
// diction and the legacy pattern interchange remain available separately.
export function phrasePrompt(description,length,genre,voice,includeExample){
  const id=genre?.id, plan=Object.hasOwn(templates,id)?templates[id]:null;
  if(!plan||!!plan.voice!==voice)return;
  const outline=duration(length,plan.bpm,description);
  return [
    'ACID310에서 편집할 한 곡을 직접 작곡하세요. 설명 없이 완성된 JSON 객체 하나만 출력하세요.',
    '사용자 요청',description,outline,
    '사용자 설명 우선. 제목의 강세에서 출발해 2~4마디 훅을 지으세요. 훅의 첫 리듬이 다시 들려야 하고, 돌아올 때 끝음과 반주를 바꾸세요. 예시의 조성·악기·리듬을 그대로 베끼지 마세요.',
    'genre="'+id+'" 권장. '+genre.tip,sourceRule,plan.shape,
    '최상위는 version="acid310.v1", title, genre, bpm 40~220, key(예 D), scale(major 또는 minor), swing 0.50~0.72, master, tracks, phrases, sections입니다.',
    'tracks에 영어 id가 다른 악기 7~10개. volume은 dB(-48~6), pan -1~1, reverbSend·delaySend·punch 0~1. driveMode="tape"|"overdrive"|"distortion"|"fuzz", drive 0~1. 기타 fuzz 0.7이면 트랙에 "driveMode":"fuzz","drive":0.7. 저역 정리 highpassHz 0~550, compression 0~1.',
    'sf2와 studio는 preset을, opendaw는 instrument를 씁니다. '+plan.palette,
    '음표=[시작step,MIDI음,길이,세기0.01~1]. 동시음은 같은 step 또는 MIDI음 자리에 배열. 1마디=16step, 4마디=64. step+길이는 구간 이내. 드럼 36 킥, 38 스네어, 39 손뼉, 42·46 햇, 49 크래시, 51 라이드.',
    'phrases에 여러 번 쓸 반주를 이름별로 한 번 씁니다. {"loop":1,"events":[...],"last":[...]}는 1마디를 반복하고 마지막 한 마디만 선택 항목 last로 대체. 두 배열 모두 step 0~15, step+길이≤16. last:[]는 마지막 마디 쉼. 반주가 바뀌는 곳은 새 이름을 만드세요.',
    'sections는 연주 순서대로 한 행에 한 구간 ["구간명",마디수,harmony 배열,{트랙id:"$이름" 또는 음표 배열}]. 매 행 step 0부터. "b":"$walk"는 phrases.walk를 그 행의 화음으로 연주합니다. 생략한 트랙은 쉽니다. 악기마다 독립적으로 쓴 주선율은 반복 대신 4마디 전체를 펼치세요.',
    'harmony는 한 마디에 [베이스MIDI,화음첫음,둘째음,셋째음,…] 한 줄. [38,53,57,60,65]라면 "@bass"=38, "@bass+12"=50, "@1"=53, "@2"=57, "@top"=65, "@chord"는 베이스를 뺀 화음 전체, "@next"는 다음 마디 베이스. MIDI음 대신 사용하세요.',
    ...(voice?[
      '노래는 engine:"vocal", instrument:"voice". 트랙마다 단선율. {"lines":[[0,"봄65/3 이67/2 와69/7"],[32,"…"]]}에서 봄65/3은 봄 한 글자를 MIDI 65로 3스텝. 한글 한 글자마다 숫자를 붙입니다. 잠74/2 시72/2처럼. +는 앞 모음 연장. 한 음에 단어를 통째로 넣지 마세요.',
      '4마디당 두 줄을 step 0,32에서 시작. 한 줄 6~9글자에 길이 합 25~28, 나머지는 자동 호흡. 첫 줄을 짧게 치고 두 번째는 길게 받으세요. 모든 음절을 4씩 나누지 말고 조사보다 중요한 말에 장음을 줍니다. 문장을 자연스럽게 끝내세요.',
      '주선율 57~77, 마지막도 79 이내 권장. 마지막 후렴은 지나친 고음 대신 아래 화음과 반주로 키우세요. 화음은 별도 vocal 트랙에 같은 가사와 길이, 코드에 맞는 다른 음높이를 적으세요.'
    ]:[]),
    ...(includeExample?['한 구간의 문법 예시입니다. 요청한 길이까지 새 구간과 선율을 작곡하세요.',formatted(phraseExample(id))]:[]),
    '최종 점검. 드럼은 실제 연주하는 구간에 연결해야 들립니다. 정의한 phrases가 모두 $이름으로 호출됐는지 보세요. 루프 요청이 없으면 마지막 한 마디를 별도로 종지하고 끝 한 박을 모든 트랙에서 비우세요.',
    '소수는 0.8처럼, 모든 키는 큰따옴표, 쉼표는 항목 사이에만. 각 구간을 한 줄씩 쓰고 행 사이를 쉼표로 연결합니다. JSON만 출력하세요.'
  ].join('\n');
}
